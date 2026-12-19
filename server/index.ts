/** The AI connector: `claude -p` behind three HTTP routes, and nothing else.
 *
 *  Deliberately thin. The studio already holds the deterministic brief parser,
 *  the sheet and the renderer, so putting the reconciliation here would mean a
 *  second copy of all three -- which is the mistake this repo has already paid
 *  for once. The server runs the model and hands back what it said. Deciding
 *  whether to believe it happens in the app, next to the parser that
 *  disagrees.
 *
 *  No dependencies: Node 24 runs TypeScript as it stands and serves HTTP on
 *  its own, so the connector adds nothing to install.
 *
 *    GET  /ai/health          is claude on PATH, is there a browser to shoot with
 *    POST /ai/brief   {text}  the brief, read as intent
 *    POST /ai/judge   {url,width,height,what}  a PNG of that view, and a verdict on it
 *    POST /ai/fix     {…,issues}  what to move, resize or retype to answer them
 *    GET  /ai/shot/<campaign>/<asset>.png  the PNG the judge was looking at,
 *                                           which is also the export on disk
 *
 *  It also keeps the sessions, which are not an AI job but do need a disk the
 *  browser does not have:
 *
 *    GET    /api/sessions      every campaign on disk, newest first
 *    GET    /api/sessions/:id  one sheet
 *    PUT    /api/sessions/:id  save it
 *    DELETE /api/sessions/:id
 *    POST   /api/export      a folder of PNGs to drag into Figma
 *    GET    /api/brief/:id   the same manifest, for the Figma plugin to build
 *    GET    /api/export-file/:path  one image the manifest names
 *    GET    /api/figma/:id    the campaign as one .figma.json for the plugin
 *    POST   /api/contrast    the first pass's colour check of one asset: which lines switch to black or white
 *    GET    /api/figma-token   whether a Figma token is saved (and its last 4 characters)
 *    PUT    /api/figma-token {token}  save it (checked with Figma); DELETE  remove it
 *    GET    /api/figma-gallery              the Figma gallery: its pictures, files, files still scraping
 *    POST   /api/figma-gallery/sources      add a Figma file by its link
 *    DELETE /api/figma-gallery/sources/:key take a file out
 *    GET    /api/figma-gallery/thumb/:id    a ~240px thumbnail (a redirect to Figma's render)
 *    POST   /api/figma-gallery/full/:id     the picture at its original size, into the file store
 *    GET    /api/figma-logos              the Figma vendor logo library (every variant listed)
 *    GET    /api/figma-logos/thumb/:node  a ~240px PNG, rendered when a search shows it
 *    GET    /api/figma-logos/full/:node   the logo as SVG, fetched on first pick
 *    POST   /ai/photo {image}  where the people/subject are, for a photo the
 *                              on-device detectors found nothing in (small JPEG)
 *    GET    /api/photo-analysis        every cached photo analysis, by src hash
 *    PUT    /api/photo-analysis/:hash  keep one (worked out in the studio)
 */
import { createServer } from 'node:http';
import { readFile, writeFile, rm, mkdtemp, mkdir, appendFile } from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { tmpdir } from 'node:os';
import { randomUUID } from 'node:crypto';
import { join, normalize, relative, isAbsolute } from 'node:path';
import { execFile } from 'node:child_process';
import { UI, PUBLIC, DATA } from './paths.ts';
import { ask, firstJson } from './claude.ts';
import { understand, correct, type FileIn } from './understand.ts';
import { conceptsFor, contentCached, type TemplateIn } from './concepts.ts';
import { shoot, chrome, EXPORTS } from './shot.ts';
import { PARSE, JUDGE, CLASSIFY, FIX, LOCATE } from './prompts.ts';
import { rules, count, names, digest, geometry } from './rules.ts';
import * as sessions from './sessions.ts';
import { contrastOf } from './contrast.ts';
import * as media from './media.ts';
import * as photoAnalysis from './photoAnalysis.ts';
import * as gallery from './figmaGallery.ts';
import { modelImage } from './figmaModelImages.ts';
import * as logos from './figmaLogos.ts';
import * as cutoutModel from './cutoutModel.ts';
import * as nodeRuntime from './nodeRuntime.ts';
import * as cutout from './cutout.ts';
import { exportCampaign, briefOnly, figmaDocument, pngZip } from './export.ts';
import { gifFor } from './gif/route.ts';
import * as wrike from './wrike.ts';
import { intake } from './intake.ts';
import { checkProducts, fetchProducts, type Wanted } from './catalogue.ts';
import { fitLines, type FitLine } from './fitCopy.ts';
import { socialCopy, type SocialAsk, type SocialGiven } from './socialCopy.ts';
import { strToU8, zipSync } from 'fflate';
import { understandCampaign, type CampaignIn, type Campaign } from './campaign.ts';
import { composeCampaign } from './compose.ts';
import type { Composition } from '../src/sheet/compose.ts';
import { planCampaign, type PlanIn } from './planCampaign.ts';
import { saveToken, type TokenKind } from './tokens.ts';
import { readBytes, sendStored, storeFile, storedFile, storedName } from './gif/files.ts';

const PORT = Number(process.env.SAC_AI_PORT ?? 5189);
const DESKTOP = process.env.SAC_STUDIO_DESKTOP === '1';
const within = (root: string, file: string) => {
  const path = relative(root, file);
  return path !== '..' && !path.startsWith(`..${process.platform === 'win32' ? '\\' : '/'}`)
    && !isAbsolute(path);
};
const mime = (file: string) => {
  if (/\.html$/i.test(file)) return 'text/html; charset=utf-8';
  if (/\.js$/i.test(file)) return 'text/javascript; charset=utf-8';
  if (/\.css$/i.test(file)) return 'text/css; charset=utf-8';
  if (/\.svg$/i.test(file)) return 'image/svg+xml';
  if (/\.png$/i.test(file)) return 'image/png';
  if (/\.webp$/i.test(file)) return 'image/webp';
  if (/\.jpe?g$/i.test(file)) return 'image/jpeg';
  if (/\.json$/i.test(file)) return 'application/json';
  return 'application/octet-stream';
};
const studioOrigin = () => `http://127.0.0.1:${(server.address() as { port: number } | null)?.port ?? PORT}`;

/** Measured on one email hero, same rules, same image:
 *
 *    prose, default model, 860KB png   199s   excellent
 *    classifier, haiku, 860KB png       56s   poor, self-contradictory
 *    classifier, haiku, 84KB jpeg      119s   poor
 *    classifier, default, 860KB png     46s   accurate
 *    classifier, default, 84KB jpeg     37s   accurate
 *
 *  So the small model is both slower and worse here and is not used. What
 *  bought the time was the shape of the answer, not the size of the brain:
 *  five short tuples instead of eight paragraphs. SAC_QUICK_MODEL is left as
 *  an override for anyone who wants to try again when the models change.
 */
const QUICK_MODEL = process.env.SAC_QUICK_MODEL || undefined;

type Tight = { v?: string; s?: string; i?: [number, string, string, string][] };

const SEV: Record<string, 'high' | 'medium' | 'low'> =
  { H: 'high', M: 'medium', L: 'low' };
const WHERE: Record<string, string> =
  { L: 'left third', C: 'centre', R: 'right third', none: 'no clear subject' };

/** The classifier's one line, opened back out into the shape the studio reads.
 *  Expanding here rather than in the app keeps the compact form an
 *  implementation detail of being fast. */
function expand(t: Tight, label: Record<number, string>, n: number) {
  // Which rules failed is derived from the issues rather than asked for
  // separately. Asked for both, it returned 'FFFFFFFF' beside five issues
  // naming five rules -- two answers to one question, disagreeing.
  const broke = new Set((t.i ?? []).map(x => Number(x[0])));
  return {
    verdict: (['ship', 'fix', 'reject'].includes(t.v ?? '') ? t.v : 'fix') as
      'ship' | 'fix' | 'reject',
    reads: '',
    subject: WHERE[t.s ?? 'none'] ?? t.s,
    hierarchy: '',
    rules: Array.from({ length: n }, (_, k) => ({
      n: k + 1, pass: !broke.has(k + 1), note: '',
    })),
    issues: (t.i ?? []).slice(0, 5).map(([rule, sev, where, what]) => ({
      rule, severity: SEV[String(sev).toUpperCase()] ?? 'medium',
      where: String(where ?? '').slice(0, 60),
      what: String(what ?? '').slice(0, 160),
      fix: '', 
    })),
    label,
  };
}

const body = (req: import('node:http').IncomingMessage, maxChars = 4_000_000) => new Promise<string>((res, rej) => {
  // Past the limit, stop keeping the bytes but let the request finish, so the
  // studio gets a real error back instead of a dropped connection (which it
  // could only report as "Unexpected end of JSON input").
  let s = '', over = false;
  req.on('data', c => { if (over) return; s += c; if (s.length > maxChars) { over = true; s = ''; } });
  req.on('end', () => over
    ? rej(new Error(`That upload is too large (over ${Math.round(maxChars / 1_000_000)} MB).`)) : res(s));
  req.on('error', rej);
});

const claudeVersion = () => new Promise<string | null>(res =>
  execFile('claude', ['--version'], { timeout: 10_000 },
    (e, out) => res(e ? null : out.trim())));

/** A screenshot name that cannot escape the shots directory, derived from the
 *  asset id so re-judging the same asset overwrites rather than piles up. */
/** A content hash of the decisions, so a built board can say which version of
 *  the campaign it came from. Same shape as the studio's own. */
function sheetHashOf(sheet: { templateId?: string; brief?: { text?: string }; assets?: unknown[] }) {
  const stable = JSON.stringify({ t: sheet.templateId, b: sheet.brief?.text, n: sheet.assets?.length });
  let h = 0x811c9dc5;
  for (let i = 0; i < stable.length; i++) { h ^= stable.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, '0');
}

const safeName = (s: string) => s.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').slice(0, 80) || 'shot';

const server = createServer(async (req, res) => {
  const send = (code: number, data: unknown) => {
    res.writeHead(code, { 'content-type': 'application/json',
                          'x-content-type-options': 'nosniff' });
    res.end(JSON.stringify(data));
  };

  const host = req.headers.host ?? '';
  const origin = req.headers.origin;
  const allowedOrigin = !origin || origin === studioOrigin() ||
    // The dev placement lab (vite.bump-preview, :5181) proxies here too.
    (!DESKTOP && (origin === `http://localhost:${process.env.SAC_PORT ?? 5188}` || origin === 'http://localhost:5181'));
  if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host) || !allowedOrigin)
    return send(403, { error: 'local studio requests only' });

  if (req.method === 'OPTIONS') {
    res.writeHead(204, { 'allow': 'GET,POST,PUT,DELETE,OPTIONS' });
    return res.end();
  }

  const url = new URL(req.url ?? '/', studioOrigin());

  try {
    if (url.pathname === '/ai/health') {
      const book = await rules();
      return send(200, { claude: await claudeVersion(), chrome: chrome(), rules: count(book) });
    }

    if (url.pathname === '/ai/rules')
      return send(200, { text: await rules() });

    if (url.pathname.startsWith('/ai/shot/')) {
      const rel = normalize(decodeURIComponent(url.pathname.slice('/ai/shot/'.length)));
      const file = join(EXPORTS, rel.replace(/^(\.\.[/\\])+/, ''));
      if (!within(EXPORTS, file)) return send(403, { error: 'outside the exports directory' });
      const png = await readFile(file).catch(() => null);
      if (!png) return send(404, { error: 'no such shot' });
      res.writeHead(200, { 'content-type': 'image/png', 'cache-control': 'no-store' });
      return res.end(png);
    }

    // Export is a long call -- forty-one browsers' worth -- so it answers
    // once at the end rather than streaming. The UI says how long to expect.
    if (url.pathname === '/api/export' && req.method === 'POST') {
      const { session, origin } = JSON.parse(await body(req)) as
        { session?: string; origin?: string };
      if (!session || !sessions.legal(session)) return send(400, { error: 'no campaign named' });
      const sheet = await sessions.get(session);
      if (!sheet) return send(404, { error: `no session ${session}` });
      const out = await exportCampaign(session, sheet.name ?? session, sheet.assets,
        origin ?? studioOrigin(), undefined, sheetHashOf(sheet));
      return send(200, out);
    }

    // One file carrying the whole campaign: layers, photographs as base64,
    // vector marks as SVG. The plugin needs no network permission to read it,
    // so it can be shared rather than only run from a checkout.
    if (url.pathname.startsWith('/api/figma/') && req.method === 'GET') {
      const id = decodeURIComponent(url.pathname.slice('/api/figma/'.length));
      if (!sessions.legal(id)) return send(400, { error: `not a session id: ${id}` });
      const sheet = await sessions.get(id);
      if (!sheet) return send(404, { error: `no session ${id}` });
      // This connector is a separate process from whatever actually serves
      // the studio's pages -- Vite's own port in dev, this same server only
      // in the packaged desktop build. Defaulting to studioOrigin() (this
      // server's own port) meant the screenshot step navigated to a 404 in
      // dev every time, failing with a baffling "no editable layers
      // returned" rather than an origin error. The caller names its own
      // origin instead; local-only, same as the rest of this server.
      const reqOrigin = url.searchParams.get('origin');
      const shotOrigin = reqOrigin && /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(reqOrigin)
        ? reqOrigin : studioOrigin();
      // One zip: the campaign file, and every video clip as its own file beside it (as it would be dropped on a page).
      const videos = new Map<string, Buffer>();
      const doc = await figmaDocument(id, sheet.name ?? id, sheetHashOf(sheet),
        sheet.assets, shotOrigin, undefined, videos);
      const zipped = zipSync({
        'campaign.figma.json': strToU8(JSON.stringify(doc)),
        ...Object.fromEntries([...videos].map(([file, raw]) => [file, [new Uint8Array(raw), { level: 0 }]])),
      });
      res.writeHead(200, {
        'content-type': 'application/zip',
        'content-disposition': `attachment; filename="${safeName(sheet.name ?? id)}.figma.zip"`,
        'x-sac-media-complete': '1',
      });
      return res.end(Buffer.from(zipped));
    }

    // The first pass's colour check, one asset at a time (src/studio/contrastPass.ts asks; contrast.ts measures). The page
    // is the studio's own, at the origin the caller names (Vite's in dev), drawn from the campaign as saved.
    if (url.pathname === '/api/contrast' && req.method === 'POST') {
      const { session, asset, origin: from, skip, madeBg } = JSON.parse(await body(req)) as { session?: string; asset?: string; origin?: string; skip?: string[]; madeBg?: string[] };
      if (!session || !sessions.legal(session)) return send(400, { error: 'not a session id' });
      const sheet = await sessions.get(session);
      const a = sheet?.assets.find((x: { id: string }) => x.id === asset);
      if (!a) return send(404, { error: `no asset ${asset}` });
      const shotOrigin = from && /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(from) ? from : studioOrigin();
      try { return send(200, { lines: await contrastOf(shotOrigin, session, a, Array.isArray(skip) ? skip : [], Array.isArray(madeBg) ? madeBg : []) }); }
      catch (e) { return send(500, { error: e instanceof Error ? e.message : String(e) }); }
    }

    // Every asset as a PNG, in one zip. Same origin rule as the Figma file.
    if (url.pathname.startsWith('/api/png/') && req.method === 'GET') {
      const id = decodeURIComponent(url.pathname.slice('/api/png/'.length));
      if (!sessions.legal(id)) return send(400, { error: `not a session id: ${id}` });
      const sheet = await sessions.get(id);
      if (!sheet) return send(404, { error: `no session ${id}` });
      const reqOrigin = url.searchParams.get('origin');
      const shotOrigin = reqOrigin && /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(reqOrigin)
        ? reqOrigin : studioOrigin();
      try {
        const zip = await pngZip(id, sheet.name ?? id, sheet.assets, shotOrigin);
        res.writeHead(200, { 'content-type': 'application/zip',
          'content-disposition': `attachment; filename="${safeName(sheet.name ?? id)}-png.zip"` });
        return res.end(zip);
      } catch (e) {
        return send(500, { error: e instanceof Error ? e.message : String(e) });
      }
    }

    // A picture a GIF is drawn from that is not in the photo library (a keyed cut-out): stored once by content.
    // The background remover's model (cutoutModel.ts): its state, a download started once (setup), the file itself.
    // In the desktop app the remover also needs its Node runtime (nodeRuntime.ts): both download together, one state.
    const remover = (m: ReturnType<typeof cutoutModel.status>, r: ReturnType<typeof nodeRuntime.status>) => ({
      ready: m.ready && r.ready, downloading: m.downloading || r.downloading,
      received: m.received + r.received, total: m.total + r.total, error: m.error ?? r.error,
    });
    if (url.pathname === '/api/cutout-model' && req.method === 'GET') return send(200, remover(cutoutModel.status(), nodeRuntime.status()));
    if (url.pathname === '/api/cutout-model' && req.method === 'POST') return send(200, remover(cutoutModel.download(), nodeRuntime.download()));
    if (url.pathname === '/api/cutout-model/file' && req.method === 'GET') {
      if (!cutoutModel.status().ready) return send(404, { error: 'the background remover is not downloaded yet' });
      res.writeHead(200, { 'content-type': 'application/octet-stream', 'cache-control': 'private, max-age=31536000, immutable' });
      return res.end(await readFile(cutoutModel.MODEL));
    }
    // A product cut out of its picture (cutout.ts), kept by its source's key: made once, ever. 503: the model or its
    // runtime isn't on this machine -- the page cuts by colour instead.
    if (url.pathname === '/api/cutout' && req.method === 'POST') {
      const { src, key } = JSON.parse(await body(req, 64_000_000)) as { src?: string; key?: string };
      if (!src || !key || !/^[0-9a-f]{32,64}$/.test(key)) return send(400, { error: 'src and key' });
      const hit = await cutoutModel.cached(key);
      if (hit) return send(200, { src: hit });
      if (!(await cutout.ready())) return send(503, { error: 'the background remover is not set up on this machine' });
      // The picture's bytes: a data URL, a stored picture, or a file the studio serves.
      const data = /^data:image\/[\w+.-]+;base64,(.+)$/.exec(src);
      const stored = data ? null : storedName(src.split('?')[0]);
      const file = data ? null : stored !== null ? storedFile(stored) : join(PUBLIC, decodeURIComponent(src.split('?')[0]).replace(/^\/+/, ''));
      if (!data && (!file || !file.startsWith(PUBLIC) && stored === null)) return send(400, { error: 'not a picture the studio has' });
      const bytes = data ? Buffer.from(data[1], 'base64') : await readFile(file!);
      try {
        const kept = storeFile(await cutout.cutOut(bytes));
        await cutoutModel.remember(key, kept.src);
        return send(200, kept);
      } catch (e) { return send(422, { error: e instanceof Error ? e.message : String(e) }); }
    }
    if (url.pathname === '/api/gif/file' && req.method === 'POST') {
      try { return send(200, storeFile(await readBytes(req))); }
      catch (e) { return send(e instanceof TypeError ? 415 : 500, { error: e instanceof Error ? e.message : String(e) }); }
    }
    const stored = storedName(url.pathname);
    if (stored !== null && req.method === 'GET') {
      const file = storedFile(stored);
      if (!file) return send(404, { error: 'no such picture' });
      return sendStored(req, res, file);
    }

    // One module of one asset as a GIF: ?module=<id>&slides=<n>&w=&h=&origin=. Same
    // origin rule and session check as the PNG zip; one GIF is made at a time.
    if (url.pathname.startsWith('/api/gif/') && req.method === 'GET') {
      // An asset's id has slashes in it (cb/all/main-campaign/base): the session is the first segment, the asset the rest.
      const [id, ...rest] = url.pathname.slice('/api/gif/'.length).split('/').map(decodeURIComponent);
      const assetId = rest.join('/');
      if (!id || !assetId) return send(400, { error: 'expected /api/gif/:session/:asset' });
      if (!sessions.legal(id)) return send(400, { error: `not a session id: ${id}` });
      const sheet = await sessions.get(id);
      if (!sheet) return send(404, { error: `no session ${id}` });
      if (!sheet.assets.some(a => a.id === assetId)) return send(404, { error: `no asset ${assetId} in ${id}` });
      const moduleId = url.searchParams.get('module');
      const [slides, w, h] = ['slides', 'w', 'h'].map(k => Number(url.searchParams.get(k)));
      if (!moduleId) return send(400, { error: 'module is required' });
      if (!Number.isInteger(slides) || slides < 2 || slides > 40) return send(400, { error: 'slides must be a whole number from 2 to 40' });
      if (![w, h].every(n => Number.isInteger(n) && n >= 1 && n <= 4096)) return send(400, { error: 'w and h must be whole numbers from 1 to 4096' });
      const reqOrigin = url.searchParams.get('origin');
      const shotOrigin = reqOrigin && /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(reqOrigin)
        ? reqOrigin : studioOrigin();
      try {
        const file = await gifFor(id, assetId, moduleId, { origin: shotOrigin, slides, box: { w, h } });
        res.writeHead(200, { 'content-type': 'image/gif',
          'content-disposition': `inline; filename="${safeName(sheet.name ?? id)}-${safeName(moduleId)}.gif"` });
        return res.end(await readFile(file));
      } catch (e) {
        return send(500, { error: e instanceof Error ? e.message : String(e) });
      }
    }

    // What the plugin builds from. Same manifest the folder carries, without
    // writing a folder: the plugin reads the images from this server too, so
    // putting them on disk first is a detour back to the same bytes.
    if (url.pathname.startsWith('/api/brief/') && req.method === 'GET') {
      const id = decodeURIComponent(url.pathname.slice('/api/brief/'.length));
      if (!sessions.legal(id)) return send(400, { error: `not a session id: ${id}` });
      const sheet = await sessions.get(id);
      if (!sheet) return send(404, { error: `no session ${id}` });
      const origin = req.headers['x-studio-origin'] as string | undefined;
      return send(200, await briefOnly(id, sheet.name ?? id, sheet.assets,
        origin ?? studioOrigin()));
    }

    // One picture the manifest names, by the path it names it by. The plugin
    // turns these into Figma images itself, so there is no upload step.
    if (url.pathname.startsWith('/api/export-file/') && req.method === 'GET') {
      const rel = normalize(decodeURIComponent(url.pathname.slice('/api/export-file/'.length)));
      if (!/^(media\/(photos|reference|logos|graphics|figma-assets)|photographs|logos|graphics)\//.test(rel)
          || rel.includes('..'))
        return send(400, { error: 'only exported media' });
      const leaf = rel.split('/').pop()!;
      const source = rel.startsWith('media/') ? rel.slice('media/'.length)
        : `${rel.startsWith('photographs/') ? 'photos' : rel.split('/')[0]}/${leaf}`;
      const file = join(PUBLIC, source);
      const bytes = await readFile(file).catch(() => null);
      if (!bytes) return send(404, { error: `no such file: ${rel}` });
      res.writeHead(200, {
        'content-type': /\.svg$/i.test(leaf) ? 'image/svg+xml'
          : /\.png$/i.test(leaf) ? 'image/png'
          : /\.webp$/i.test(leaf) ? 'image/webp' : 'image/jpeg',
        'cache-control': 'no-store',
      });
      return res.end(bytes);
    }

    // A CDP brief from Wrike: the project's description and its attachments' names.
    if (url.pathname === '/api/wrike/brief' && req.method === 'GET') {
      try { return send(200, await wrike.fetchBrief(url.searchParams.get('link') ?? '')); }
      catch (e) { return send(400, { error: e instanceof Error ? e.message : String(e) }); }
    }

    // A brief's files into the media library: one Wrike attachment by id, or a
    // file dropped on the brief (streamed to disk: vendor zips run to gigabytes).
    // One at a time, so the studio can say which it is on.
    if ((url.pathname === '/api/intake/wrike' || url.pathname === '/api/intake/file') && req.method === 'POST') {
      const dir = await mkdtemp(join(tmpdir(), 'cdp-in-'));
      try {
        const file = join(dir, 'received');
        let name: string, brand: string, campaign: string;
        if (url.pathname === '/api/intake/wrike') {
          const ask = JSON.parse(await body(req)) as { id?: string; name?: string; brand?: string; campaign?: string };
          ({ name = 'attachment', brand = '', campaign = '' } = ask);
          await wrike.download(String(ask.id ?? ''), file);
        } else {
          ({ name = 'upload', brand = '', campaign = '' } = Object.fromEntries(url.searchParams) as Record<string, string>);
          await pipeline(req, createWriteStream(file));
        }
        const got = await intake(file, name, brand.trim().toLowerCase(), campaign.trim().toLowerCase());
        return send(200, { added: await media.addStored(got.media), documents: got.documents, skipped: got.skipped });
      } catch (e) {
        return send(500, { error: e instanceof Error ? e.message.split('\n')[0] : String(e) });
      } finally {
        await rm(dir, { recursive: true, force: true });
      }
    }

    // Which of a brief's SKUs the catalogue has (nothing downloaded): the brief screen's product list.
    if (url.pathname === '/api/catalogue/check' && req.method === 'POST') {
      const ask = JSON.parse(await body(req)) as { skus?: Wanted[] };
      return send(200, { items: await checkProducts(Array.isArray(ask.skus) ? ask.skus : []) });
    }
    // Catalogue pictures for a brief's SKUs.
    if (url.pathname === '/api/catalogue' && req.method === 'POST') {
      const ask = JSON.parse(await body(req)) as { skus?: Wanted[]; brand?: string; campaign?: string };
      const { found, missing } = await fetchProducts(Array.isArray(ask.skus) ? ask.skus : [],
        String(ask.brand ?? '').toLowerCase(), String(ask.campaign ?? '').toLowerCase());
      return send(200, { added: await media.addStored(found), missing });
    }

    if (url.pathname === '/api/media' && req.method === 'GET')
      return send(200, { items: await media.list() });
    if (url.pathname === '/api/media' && req.method === 'POST')
      return send(201, { item: await media.add(JSON.parse(await body(req, 64_000_000))) });
    if (url.pathname.startsWith('/api/media/')) {
      const id = decodeURIComponent(url.pathname.slice('/api/media/'.length));
      if (!/^user-[a-f0-9-]{36}$/.test(id)) return send(400, { error: 'invalid media id' });
      if (req.method === 'PATCH') {
        const { tags } = JSON.parse(await body(req)) as { tags?: unknown };
        const item = await media.retag(id, tags);
        return item ? send(200, { item }) : send(404, { error: 'media not found' });
      }
      if (req.method === 'DELETE')
        return send(200, { ok: await media.remove(id) });
    }

    // A Figma-model template's picture: from disk, or fetched from Figma the first time (figmaModelImages.ts).
    const fi = url.pathname.match(/^\/api\/figma-model\/img\/([\w-]+)\/([0-9a-f]+)$/);
    if (fi && req.method === 'GET') {
      const file = await modelImage(fi[1], fi[2]);
      if (!file) return send(404, { error: 'no such template picture' });
      res.writeHead(200, { 'content-type': file.endsWith('.png') ? 'image/png' : file.endsWith('.gif') ? 'image/gif' : 'image/jpeg',
        'cache-control': 'max-age=31536000, immutable', 'x-content-type-options': 'nosniff' });
      return res.end(await readFile(file));
    }

    // A Figma-model run's overrides, saved back from the editor (?model=<slug>&run=<run>&edit=1).
    const fm = url.pathname.match(/^\/api\/figma-model\/([\w-]+)\/runs\/([\w-]+)$/);
    if (fm && req.method === 'PUT') {
      const j = JSON.parse(await body(req, 4_000_000)) as { over?: unknown };
      if (!j || typeof j !== 'object' || !j.over || typeof j.over !== 'object') return send(400, { error: 'no overrides' });
      await writeFile(join(PUBLIC, 'figma-model', fm[1], 'runs', `${fm[2]}.json`), JSON.stringify(j, null, 1) + '\n');
      return send(200, { ok: true });
    }

    if (url.pathname === '/api/figma-token') {
      if (req.method === 'GET') return send(200, gallery.tokenStatus());
      if (req.method === 'PUT') {
        const { token } = JSON.parse(await body(req, 4_000)) as { token?: string };
        return send(200, await gallery.saveToken(String(token ?? '')));
      }
      if (req.method === 'DELETE') { await gallery.removeToken(); return send(200, gallery.tokenStatus()); }
    }

    if (url.pathname === '/api/figma-gallery' && req.method === 'GET') {
      try { return send(200, await gallery.list()); }
      catch (e) {
        if (e instanceof gallery.NoToken) return send(503, { error: e.message });
        throw e;
      }
    }
    // The gallery's files: add one by its link, or take one out.
    if (url.pathname === '/api/figma-gallery/sources' && req.method === 'POST') {
      const { link } = JSON.parse(await body(req, 4_000)) as { link?: string };
      try { return send(200, { sources: await gallery.addSource(String(link ?? '')) }); }
      catch (e) { return send(400, { error: e instanceof Error ? e.message : String(e) }); }
    }
    const source = url.pathname.match(/^\/api\/figma-gallery\/sources\/([0-9A-Za-z]{10,40})$/);
    if (source && req.method === 'DELETE') return send(200, { sources: await gallery.removeSource(source[1]) });
    // A thumbnail: Figma's own render, the browser sent to it.
    const thumbed = url.pathname.match(/^\/api\/figma-gallery\/thumb\/([^/]+)$/);
    if (thumbed && req.method === 'GET') {
      const to = await gallery.thumbOf(decodeURIComponent(thumbed[1]));
      if (!to) return send(404, { error: 'not in the Figma gallery' });
      res.writeHead(302, { location: to, 'cache-control': 'private, max-age=3600' });
      return res.end();
    }
    // A picked picture: its original from Figma, into the file store.
    const picked = url.pathname.match(/^\/api\/figma-gallery\/full\/([^/]+)$/);
    if (picked && req.method === 'POST') {
      const bytes = await gallery.original(decodeURIComponent(picked[1]));
      if (!bytes) return send(404, { error: 'Figma no longer has that picture' });
      try { return send(200, storeFile(bytes)); }
      catch (e) { return send(415, { error: e instanceof Error ? e.message : String(e) }); }
    }

    if (url.pathname === '/api/figma-logos' && req.method === 'GET') {
      try {
        const { items } = await logos.list();
        return send(200, { items });
      } catch (e) {
        if (e instanceof gallery.NoToken) return send(503, { error: e.message });
        throw e;
      }
    }
    const logo = url.pathname.match(/^\/api\/figma-logos\/(thumb|full)\/([^/]+)$/);
    if (logo && req.method === 'GET') {
      const id = decodeURIComponent(logo[2]);
      if (!logos.validId(id)) return send(400, { error: 'invalid node id' });
      const bytes = await logos.image(id, logo[1] as 'thumb' | 'full');
      if (!bytes) return send(404, { error: 'not in the Figma logo library' });
      res.writeHead(200, { 'content-type': logo[1] === 'full' ? 'image/svg+xml' : 'image/png',
        'cache-control': 'private, max-age=86400' });
      return res.end(bytes);
    }

    if (url.pathname === '/ai/photo' && req.method === 'POST') {
      const { image } = JSON.parse(await body(req, 2_000_000)) as { image?: string };
      const jpeg = image?.match(/^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/);
      if (!jpeg) return send(400, { error: 'send a small JPEG data URL' });
      const file = join(tmpdir(), `sac-photo-${randomUUID()}.jpg`);
      await writeFile(file, Buffer.from(jpeg[1], 'base64'));
      try {
        const run = await ask(LOCATE(file), 'Read', 3, 90_000, QUICK_MODEL);
        if (!run.ok) return send(502, { error: run.error });
        const found = firstJson<{ p?: unknown; h?: unknown; s?: unknown }>(run.text);
        if (!found) return send(502, { error: 'Claude did not answer with JSON' });
        const box = (b: unknown) => Array.isArray(b) && b.length === 4
          && b.every(n => typeof n === 'number' && n >= 0 && n <= 1) ? b as number[] : null;
        const boxes = (v: unknown) => Array.isArray(v) ? v.map(box).filter((b): b is number[] => !!b) : [];
        return send(200, { p: boxes(found.p), h: boxes(found.h), s: box(found.s), ms: run.ms });
      } finally { await rm(file, { force: true }); }
    }

    if (url.pathname === '/api/photo-analysis' && req.method === 'GET')
      return send(200, { items: await photoAnalysis.all() });
    if (url.pathname.startsWith('/api/photo-analysis/') && req.method === 'PUT') {
      const hash = url.pathname.slice('/api/photo-analysis/'.length);
      if (!/^[a-f0-9]{64}$/.test(hash)) return send(400, { error: 'invalid photo hash' });
      await photoAnalysis.put(hash, JSON.parse(await body(req)));
      return send(200, { ok: true });
    }

    // The page's errors, appended to <data>/logs/app-errors.log (src/studio/Guard.tsx): what broke, where, in which campaign.
    if (url.pathname === '/api/log' && req.method === 'POST') {
      const x = JSON.parse(await body(req, 50_000)) as Record<string, unknown>;
      const line = `${new Date().toISOString()} [${String(x.where ?? '')}] session ${String(x.session ?? '')}\n${String(x.message ?? '')}\n${String(x.stack ?? '')}${x.extra ? `\ncomponents:${String(x.extra)}` : ''}\n\n`;
      await mkdir(join(DATA, 'logs'), { recursive: true }); await appendFile(join(DATA, 'logs', 'app-errors.log'), line);
      return send(200, { ok: true });
    }
    if (url.pathname === '/api/sessions' && req.method === 'GET')
      return send(200, { sessions: await sessions.list() });

    if (url.pathname.startsWith('/api/sessions/')) {
      const id = decodeURIComponent(url.pathname.slice('/api/sessions/'.length));
      if (!sessions.legal(id)) return send(400, { error: `not a session id: ${id}` });

      if (req.method === 'GET') {
        const sheet = await sessions.get(id);
        return sheet ? send(200, { sheet }) : send(404, { error: `no session ${id}` });
      }
      if (req.method === 'PUT') {
        // Uploaded images travel as data URLs inside the campaign file. The
        // old 4MB request cap rejected an otherwise valid image on autosave.
        // A base file (the CDP templates) is read-only: the studio makes a new campaign from it instead.
        if ((await sessions.get(id))?.base) return send(409, { error: 'This is the read-only base file: a change makes a new campaign.' });
        const sheet = JSON.parse(await body(req, 64_000_000));
        // The id in the path is the one that counts, so a sheet cannot be
        // saved over a different session by carrying the wrong id inside.
        await sessions.put(id, { ...sheet, id });
        return send(200, { ok: true, id });
      }
      if (req.method === 'DELETE' && (await sessions.get(id))?.base) return send(409, { error: 'The base file can\'t be deleted.' });
      if (req.method === 'DELETE')
        return send(200, { ok: await sessions.remove(id) });
    }

    // What each of a brief's files is (understand.ts).
    if (url.pathname === '/ai/understand' && req.method === 'POST') {
      const { files, products } = JSON.parse(await body(req)) as { files?: FileIn[]; products?: string[] };
      return send(200, await understand(Array.isArray(files) ? files : [], Array.isArray(products) ? products : []));
    }
    if (url.pathname === '/ai/understand/kind' && req.method === 'POST') {
      const { file, kind } = JSON.parse(await body(req)) as { file?: string; kind?: string };
      if (!file || !['lifestyle', 'product', 'logo', 'finished', 'reference', 'texture'].includes(kind ?? '')) return send(400, { error: 'file and kind' });
      await correct(file, kind as 'logo');
      return send(200, { ok: true });
    }
    // A brief's content by role (content.ts): one small call, verbatim; the app checks it.
    // A token pasted in the studio (the brief screen asks for Wrike's when a fetch needs it): checked, saved, used.
    if (url.pathname === '/api/tokens' && req.method === 'POST') {
      const { kind, value } = JSON.parse(await body(req)) as { kind?: TokenKind; value?: string };
      if (kind !== 'wrike' && kind !== 'figma') return send(400, { error: 'which token' });
      return send(200, await saveToken(kind, String(value ?? '')));
    }
    // Which picture goes where (a classifier's ids, cached by its inputs).
    // The campaign understood (layer 1, campaign.ts): one call per brief and its files, kept.
    if (url.pathname === '/ai/campaign' && req.method === 'POST') {
      const x = JSON.parse(await body(req)) as CampaignIn;
      if (!x?.brief || !Array.isArray(x.files)) return send(400, { error: 'no brief or files' });
      const r = await understandCampaign(x);
      return r.campaign ? send(200, r) : send(502, r);
    }
    // The campaign composed (compose.ts): one call for its emails and every other asset, kept; once more with what the
    // app's check found wrong.
    if (url.pathname === '/ai/compose' && req.method === 'POST') {
      const x = JSON.parse(await body(req)) as { campaign: Campaign; styles: string; rules: string[]; assets: string; fix?: { previous: Composition; problems: string[] } };
      if (!x?.campaign || !x.styles) return send(400, { error: 'no campaign or styles' });
      const r = await composeCampaign(x.campaign, x.styles, x.rules ?? [], x.fix, x.assets ?? '');
      return r.composition ? send(200, r) : send(502, r);
    }
    if (url.pathname === '/ai/plan' && req.method === 'POST') {
      const x = JSON.parse(await body(req)) as PlanIn;
      if (!Array.isArray(x?.files)) return send(400, { error: 'no files' });
      const r = await planCampaign(x);
      return r.plan ? send(200, r) : send(502, r);
    }
    // Lines over their contract, fitted to their budgets by Claude (cached by line and budget).
    if (url.pathname === '/ai/fit' && req.method === 'POST') {
      const { lines } = JSON.parse(await body(req)) as { lines?: FitLine[] };
      return send(200, await fitLines(Array.isArray(lines) ? lines : []));
    }
    // The socials' copy, written by Claude where they'd repeat one another (socialCopy.ts): once per brief and ask.
    if (url.pathname === '/ai/social-copy' && req.method === 'POST') {
      const { brief, want, given } = JSON.parse(await body(req)) as { brief?: string; want?: SocialAsk[]; given?: SocialGiven };
      if (!brief?.trim() || !Array.isArray(want) || !want.length) return send(400, { error: 'no brief or nothing to write' });
      const r = await socialCopy(brief, want.slice(0, 12), given ?? {});
      return r.copy ? send(200, r) : send(502, r);
    }

    if (url.pathname === '/ai/content' && req.method === 'POST') {
      const { brief } = JSON.parse(await body(req)) as { brief?: string };
      if (!brief?.trim()) return send(400, { error: 'no brief' });
      // Once per brief: the same brief read again (a campaign made over) costs no call.
      const r = await contentCached(brief);
      return r.content ? send(200, r) : send(502, r);
    }

    // Concept tags for templates (concepts.ts): one call for those not yet read, kept by slug + facts hash.
    if (url.pathname === '/ai/concepts' && req.method === 'POST') {
      const { templates, images } = JSON.parse(await body(req)) as { templates?: TemplateIn[]; images?: boolean };
      if (!Array.isArray(templates) || !templates.length) return send(400, { error: 'no templates' });
      return send(200, await conceptsFor(templates, { images: !!images }));
    }

    if (url.pathname === '/ai/brief' && req.method === 'POST') {
      const { text } = JSON.parse(await body(req)) as { text?: string };
      if (!text?.trim()) return send(400, { error: 'no brief text' });
      // No tools at all: a brief is untrusted text and this call cannot act on
      // anything it says even if it asks to.
      const r = await ask(PARSE(text), '', 3);
      if (!r.ok) return send(502, { error: r.error, ms: r.ms });
      const parse = firstJson(r.text);
      return parse
        ? send(200, { parse, ms: r.ms })
        : send(502, { error: 'Claude replied without JSON', raw: r.text.slice(0, 2000), ms: r.ms });
    }

    // Export and judge are one call because they are one act: the PNG the
    // judge opens is the export, so a verdict can never be about a render
    // nobody else can see. `look: false` exports without spending 30s on an
    // opinion, which is what reviewing 41 assets wants.
    if (url.pathname === '/ai/judge' && req.method === 'POST') {
      const { url: target, width, height, what, name, session, look = true, deep = false } =
        JSON.parse(await body(req)) as {
          url?: string; width?: number; height?: number; what?: string;
          name?: string; session?: string; look?: boolean; deep?: boolean };
      if (!target) return send(400, { error: 'no url to shoot' });
      if (!session || !sessions.legal(session)) return send(400, { error: 'no campaign named' });

      const leaf = `${safeName(name ?? what ?? 'asset')}.png`;
      const file = join(EXPORTS, session, leaf);
      const png = `/ai/shot/${session}/${leaf}`;

      // One retry, because the only failure seen in practice is a timeout
      // under contention -- three browsers at once, and the smallest asset
      // (375x83) was the one that stalled. On its own it renders in a second.
      let shot = await shoot(target, width ?? 1200, height ?? 900, file);
      if (!shot.ok && /never finished|did not return/.test(shot.error)) {
        const first = shot.ms;
        shot = await shoot(target, width ?? 1200, height ?? 900, file);
        if (shot.ok) shot.ms += first;
      }
      if (!shot.ok) return send(502, { error: `screenshot failed: ${shot.error}`, ms: shot.ms });
      if (!look) return send(200, { png, w: shot.w, h: shot.h, parts: shot.parts,
                                    band: shot.band, ms: shot.ms });

      // `Read` and nothing else: the judge can open the PNG it was handed and
      // has no way to reach the rest of the machine.
      const book = await rules();
      const n = count(book);
      const geo = geometry(shot.w, shot.h, shot.parts, shot.band);
      const label = names(book);

      const r = deep
        ? await ask(JUDGE(shot.file, what ?? 'marketing asset', book, geo, n), 'Read')
        : await ask(CLASSIFY(shot.small, what ?? 'marketing asset', digest(book), geo, n),
                    'Read', 4, 120_000, QUICK_MODEL);
      if (!r.ok) return send(502, { error: r.error, png, ms: shot.ms + r.ms });

      const raw = firstJson<Tight & Record<string, unknown>>(r.text);
      if (!raw) return send(502, { error: 'Claude replied without JSON',
        raw: r.text.slice(0, 2000), png, ms: shot.ms + r.ms });

      const verdict = deep ? { ...raw, label } : expand(raw, label, n);
      return send(200, { verdict, png, w: shot.w, h: shot.h, parts: shot.parts,
                         band: shot.band, deep, ms: shot.ms + r.ms });
    }

    // Answering a verdict with edits. It shoots again rather than trusting a
    // PNG from before, because the designer may have changed something since
    // -- and a fix computed against a stale picture lands in the wrong place.
    if (url.pathname === '/ai/fix' && req.method === 'POST') {
      const { url: target, width, height, what, name, session, issues } =
        JSON.parse(await body(req)) as {
          url?: string; width?: number; height?: number; what?: string;
          name?: string; session?: string; issues?: string[] };
      if (!target) return send(400, { error: 'no url to shoot' });
      if (!session || !sessions.legal(session)) return send(400, { error: 'no campaign named' });
      if (!issues?.length) return send(400, { error: 'nothing to fix' });

      const leaf = `${safeName(name ?? 'asset')}.png`;
      const file = join(EXPORTS, session, leaf);
      const shot = await shoot(target, width ?? 1200, height ?? 900, file);
      if (!shot.ok) return send(502, { error: `screenshot failed: ${shot.error}`, ms: shot.ms });
      if (!shot.parts.length)
        return send(200, { ops: [], cannotFix: issues.map(p => ({ problem: p,
          needs: 'this asset has no element the studio can move, resize or retype' })),
          png: `/ai/shot/${session}/${leaf}`, ms: shot.ms });

      // The small copy and a higher ceiling, for the same reasons as the
      // review: the picture is re-sent on every turn, and this is the longest
      // prompt in the studio -- the whole rulebook, the geometry, the issues
      // and a schema. At eight turns it ran out and said so.
      const r = await ask(FIX(shot.small, what ?? 'marketing asset',
        issues.map((x, i) => `${i + 1}. ${x}`).join('\n'),
        await rules(), geometry(shot.w, shot.h, shot.parts, shot.band)), 'Read', 20);
      if (!r.ok) return send(502, { error: r.error, ms: shot.ms + r.ms });

      const out = firstJson<{ ops?: unknown[]; cannotFix?: unknown[] }>(r.text);
      if (!out) return send(502, { error: 'Claude replied without JSON',
        raw: r.text.slice(0, 2000), ms: shot.ms + r.ms });

      // Anything naming an element that is not on the asset is dropped here
      // rather than being applied to nothing in the studio.
      const known = new Set(shot.parts.map(p => p.id));
      const ops = (out.ops ?? []).filter((o): o is { id: string } =>
        !!o && typeof o === 'object' && known.has((o as { id: string }).id));
      return send(200, { ops, cannotFix: out.cannotFix ?? [],
        dropped: (out.ops ?? []).length - ops.length,
        png: `/ai/shot/${session}/${leaf}`, parts: shot.parts, ms: shot.ms + r.ms });
    }

    if (DESKTOP && req.method === 'GET' && !url.pathname.startsWith('/api/') &&
        !url.pathname.startsWith('/ai/')) {
      const leaf = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname).slice(1);
      const file = join(UI, leaf);
      if (!within(UI, file)) return send(403, { error: 'outside the studio' });
      const bytes = await readFile(file).catch(() => null);
      if (!bytes) return send(404, { error: `no file ${url.pathname}` });
      res.writeHead(200, { 'content-type': mime(file), 'x-content-type-options': 'nosniff' });
      return res.end(bytes);
    }
    return send(404, { error: `no route ${req.method} ${url.pathname}` });
  } catch (e) {
    return send(500, { error: e instanceof Error ? e.message : String(e) });
  }
});

export const ready = new Promise<number>((resolve, reject) => {
  server.on('error', (e: NodeJS.ErrnoException) => {
  // Saying which port and what to do beats a stack trace, because the usual
  // cause is a connector from the last run that never exited.
  console.error(e.code === 'EADDRINUSE'
    ? `Port ${PORT} is taken — another connector is probably still running.\n`
      + `  lsof -nP -iTCP:${PORT} -sTCP:LISTEN     to see what has it\n`
      + `  SAC_AI_PORT=5199 npm run ai             to use a different one`
    : String(e));
    reject(e);
    if (!DESKTOP) process.exitCode = 1;
  });
  server.listen(PORT, '127.0.0.1', () => {
    const port = (server.address() as { port: number }).port;
    console.log(`CDP Studio → http://127.0.0.1:${port}/`);
    resolve(port);
  });
});

export const close = () => new Promise<void>((resolve, reject) =>
  server.close(error => error ? reject(error) : resolve()));
