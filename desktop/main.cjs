const { app, BrowserWindow, Menu, ipcMain, shell, dialog } = require('electron');
const { join, delimiter } = require('node:path');
const { access, mkdir, writeFile, readFile, rm } = require('node:fs/promises');
const fs = require('node:fs');
const git = require('isomorphic-git');
const http = require('isomorphic-git/http/node');

app.setName('CDP Studio');
app.setPath('userData', join(app.getPath('appData'), 'CDP Studio'));

let studio;
let setup;
let tokenWindow;
let origin;
let stopServer;

// Bumped only when a content update needs shell changes this build can't
// run (new IPC, new native resource) -- see applyContentUpdate().
const SHELL_VERSION = 1;
const CONTENT_BRANCH = 'main';
// The public release mirror: built content only, pushed when a release is approved (the source repo stays private).
const MIRROR_URL = 'https://github.com/star-rekt/CDP-Studio-Release.git';

const root = () => app.getAppPath();
// Packaged builds read templates/server/plugin code from a writable git
// clone instead of the asar, so a template or server fix is `git push` to
// the mirror, not a new installer. Unpackaged (dev) runs read straight from
// the source tree as before.
const contentRoot = () => app.isPackaged ? join(app.getPath('userData'), 'content') : root();
const manifest = () => join(contentRoot(), 'plugin', 'manifest.json');
const setupFile = () => join(app.getPath('userData'), 'setup-complete.json');
// The designer's own Figma and Wrike tokens, in CDP Studio's settings folder: outside
// the content clone (which updates replace) and never in any repo. The
// server reads it from here (SAC_STUDIO_ENV); without it the studio still
// runs on the default library and local uploads.
const envFile = () => join(app.getPath('userData'), '.env');
const exists = path => access(path).then(() => true, () => false);

// The release mirror is private to the org: the computer's own git, with whatever GitHub access the designer already
// has (gh, a credential helper, an SSH key), reaches it -- no token in the app. Never a prompt nobody can see
// (GIT_TERMINAL_PROMPT=0); never Apple's /usr/bin/git stub without the developer tools (it would offer to install
// them). Without a usable git, the bundled library (isomorphic-git), which reaches only a public mirror.
const { execFile } = require('node:child_process');
let systemGit;
async function gitBinary() {
  if (systemGit !== undefined) return systemGit;
  const candidates = process.platform === 'win32' ? ['git']
    : ['/opt/homebrew/bin/git', '/usr/local/bin/git', ...(fs.existsSync('/Library/Developer/CommandLineTools') || fs.existsSync('/Applications/Xcode.app') ? ['/usr/bin/git'] : [])];
  for (const bin of candidates) {
    if (bin !== 'git' && !fs.existsSync(bin)) continue;
    const ok = await new Promise(done => execFile(bin, ['--version'], { timeout: 10000 }, e => done(!e)));
    if (ok) return (systemGit = bin);
  }
  return (systemGit = null);
}
const runGit = (bin, args) => new Promise((ok, bad) => execFile(bin, args,
  { timeout: 180000, env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' } },
  (e, out, err) => e ? bad(Object.assign(e, { stderr: String(err || '') })) : ok(String(out).trim())));
// A refusal from GitHub (no access to the private repo) said in words a designer can act on.
const noAccess = e => /authentication|could not read username|repository not found|403|permission denied|terminal prompts disabled/i.test(`${e?.message} ${e?.stderr}`);

// Seeds the content directory by cloning the mirror repo, which gives us a real git repo with origin configured so
// applyContentUpdate() can fetch later. Falls back to the bundled content-seed (no .git) when the mirror can't be
// reached (offline, or no access) so the app still launches -- updates wait until it can be.
async function seedContentIfMissing() {
  const dir = contentRoot();
  if (await exists(join(dir, '.git'))) return;
  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true });
  try {
    const bin = await gitBinary();
    if (bin) await runGit(bin, ['clone', '--depth', '1', '--single-branch', '--branch', CONTENT_BRANCH, MIRROR_URL, dir]);
    else await git.clone({ fs, http, dir, url: MIRROR_URL, ref: CONTENT_BRANCH, singleBranch: true, depth: 1 });
  } catch (_cloneErr) {
    await rm(dir, { recursive: true, force: true });
    const { cp } = await import('node:fs/promises');
    await cp(join(process.resourcesPath, 'content-seed'), dir, { recursive: true });
  }
}

// Brings the content clone to the mirror's latest. Nothing else writes to this clone, so it's set to what was fetched
// (a shallow clone can't always fast-forward). Network and access failures are left to the caller: a designer who
// can't reach the mirror still launches on what's on disk.
async function applyContentUpdate() {
  const dir = contentRoot();
  const bin = await gitBinary();
  let before, after;
  // Content copied from the bundled seed has no .git when the mirror couldn't be cloned at install (it was private):
  // it's made a clone of the mirror here, so Check for Updates fetches into it instead of failing.
  const healed = !(await exists(join(dir, '.git')));
  if (healed) {
    if (bin) {
      await runGit(bin, ['-C', dir, 'init', '-q']);
      await runGit(bin, ['-C', dir, 'remote', 'add', 'origin', MIRROR_URL]);
    } else {
      await git.init({ fs, dir, defaultBranch: CONTENT_BRANCH });
      await git.addRemote({ fs, dir, remote: 'origin', url: MIRROR_URL });
      await git.fetch({ fs, http, dir, remote: 'origin', ref: CONTENT_BRANCH, singleBranch: true, depth: 1 });
      await git.checkout({ fs, dir, ref: CONTENT_BRANCH, remote: 'origin', force: true });
    }
  }
  if (bin) {
    before = await runGit(bin, ['-C', dir, 'rev-parse', 'HEAD']).catch(() => null);
    await runGit(bin, ['-C', dir, 'fetch', '--depth', '1', 'origin', CONTENT_BRANCH]);
    await runGit(bin, ['-C', dir, 'reset', '--hard', 'FETCH_HEAD']);
    after = await runGit(bin, ['-C', dir, 'rev-parse', 'HEAD']);
  } else {
    before = await git.resolveRef({ fs, dir, ref: 'HEAD' }).catch(() => null);
    await git.fastForward({ fs, http, dir, ref: CONTENT_BRANCH, remote: 'origin', singleBranch: true });
    after = await git.resolveRef({ fs, dir, ref: 'HEAD' });
  }
  if (before === after && !healed) return { updated: false };
  const pkg = JSON.parse(await readFile(join(dir, 'package.json'), 'utf8'));
  const required = pkg.minShellVersion ?? 1;
  return { updated: true, incompatible: required > SHELL_VERSION };
}

function secureWindow(options) {
  const window = new BrowserWindow({
    ...options,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      ...(options.webPreferences || {}),
    },
  });
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  return window;
}

function openStudio() {
  if (studio && !studio.isDestroyed()) return studio.focus();
  studio = secureWindow({ width: 1440, height: 950, minWidth: 960, minHeight: 700,
    title: 'CDP Studio', backgroundColor: '#f6f5f1' });
  studio.webContents.on('will-navigate', (event, target) => {
    if (!target.startsWith(origin + '/')) event.preventDefault();
  });
  // A page that crashes (out of memory, say) leaves a white window and runs no code of its own to say why: written to
  // the app's error log (as the page's own errors are, src/studio/Guard.tsx) and the page reloaded -- campaigns are
  // saved as they're edited.
  studio.webContents.on('render-process-gone', (_event, details) => {
    try {
      const dir = join(process.env.SAC_STUDIO_DATA_DIR || app.getPath('userData'), 'logs');
      fs.mkdirSync(dir, { recursive: true });
      fs.appendFileSync(join(dir, 'app-errors.log'), `${new Date().toISOString()} [window] page process gone: ${details.reason} (exit ${details.exitCode})\n\n`);
    } catch { /* the reload matters more than the log */ }
    if (details.reason !== 'clean-exit' && studio && !studio.isDestroyed()) studio.reload();
  });
  studio.loadURL(origin);
}

function openToken() {
  if (tokenWindow && !tokenWindow.isDestroyed()) return tokenWindow.focus();
  tokenWindow = secureWindow({ width: 580, height: 640, minWidth: 460, minHeight: 560,
    title: 'Tokens', backgroundColor: '#f7f7f4',
    webPreferences: { preload: join(__dirname, 'token-preload.cjs') } });
  tokenWindow.webContents.on('will-navigate', event => event.preventDefault());
  tokenWindow.loadFile(join(__dirname, 'token.html'));
}

// The two tokens, each its own line in the .env (owner-only): saving or removing one keeps the other.
const TOKENS = {
  figma: { key: 'FIGMA_TOKEN', name: 'Figma', shape: /^[\w-]{20,}$/,
    check: t => fetch('https://api.figma.com/v1/me', { headers: { 'X-Figma-Token': t } }).then(r => r.ok ? r.json() : null, () => undefined),
    who: me => me.handle || me.email,
    help: 'https://help.figma.com/hc/en-us/articles/8085703771159-Manage-personal-access-tokens' },
  wrike: { key: 'WRIKE_TOKEN', name: 'Wrike', shape: /^[\w.-]{20,}$/,
    check: t => fetch('https://www.wrike.com/api/v4/contacts?me=true', { headers: { Authorization: `Bearer ${t}` } }).then(r => r.ok ? r.json() : null, () => undefined),
    who: me => { const c = me.data?.[0]; return c ? `${c.firstName ?? ''} ${c.lastName ?? ''}`.trim() || c.id : 'your account'; },
    help: 'https://help.wrike.com/hc/en-us/articles/210409445-Wrike-API' },
};
async function writeEnvKey(key, value) {
  await mkdir(app.getPath('userData'), { recursive: true });
  const lines = (await readFile(envFile(), 'utf8').catch(() => '')).split(/\r?\n/)
    .filter(l => l.trim() && !l.startsWith(`${key}=`) && !(key === 'FIGMA_TOKEN' && /^figd_/.test(l.trim())));
  if (value) lines.push(`${key}=${value}`);
  await writeFile(envFile(), lines.length ? `${lines.join('\n')}\n` : '', { mode: 0o600 });
  if (value) process.env[key] = value; else delete process.env[key];
}

// Saves a token, puts it in this process's environment so the studio uses it at once (the server runs in this
// process), and asks the service whose it is -- a wrong token is still saved, but the designer is told.
async function saveToken(kind, value) {
  const t = TOKENS[kind], token = value.trim();
  if (!t.shape.test(token)) return { saved: false, message: `That doesn\u2019t look like a ${t.name} token.` };
  await writeEnvKey(t.key, token);
  const me = await t.check(token);
  if (me === undefined) return { saved: true, valid: null, message: `Saved. ${t.name} couldn\u2019t be reached to check it; it\u2019ll be used when you\u2019re online.` };
  if (!me) return { saved: true, valid: false, message: `Saved, but ${t.name} rejected it. Check the token and save again.` };
  return { saved: true, valid: true, message: `Saved: connected to ${t.name} as ${t.who(me)}.` };
}

function openSetup() {
  if (setup && !setup.isDestroyed()) return setup.focus();
  setup = secureWindow({ width: 680, height: 680, minWidth: 560, minHeight: 600,
    title: 'Set up CDP Studio', backgroundColor: '#f7f7f4',
    webPreferences: { preload: join(__dirname, 'preload.cjs') } });
  setup.webContents.on('will-navigate', event => event.preventDefault());
  setup.loadFile(join(__dirname, 'setup.html'));
}

async function checkForUpdates() {
  if (!app.isPackaged) {
    dialog.showMessageBox({ message: 'Content updates only apply to packaged builds.' });
    return;
  }
  try {
    const result = await applyContentUpdate();
    if (!result.updated) {
      dialog.showMessageBox({ message: 'CDP Studio is already up to date.' });
      return;
    }
    if (result.incompatible) {
      dialog.showMessageBox({ type: 'warning', message: 'An update was applied, but it '
        + 'needs a newer version of CDP Studio itself. Please reinstall from the latest package.' });
      return;
    }
    const { response } = await dialog.showMessageBox({ type: 'info', buttons: ['Restart Now', 'Later'],
      message: 'An update was applied. Restart CDP Studio to use it?' });
    if (response === 0) { app.relaunch(); app.exit(); }
  } catch (error) {
    dialog.showMessageBox({ type: 'error', message: noAccess(error)
      ? 'This computer can\u2019t reach CDP Studio\u2019s update repo, which is private to the org. Sign in to GitHub on this computer with your org account (for example, run `gh auth login` in Terminal), then check again. Until then CDP Studio keeps working on the version you have.'
      : `Could not check for updates: ${error.message}` });
  }
}

app.whenReady().then(async () => {
  process.env.PATH = [join(app.getPath('home'), '.local', 'bin'), process.env.PATH || '']
    .join(delimiter);
  process.env.SAC_STUDIO_DESKTOP = '1';
  // The background remover's native modules ship in the app (unpacked), not in the content clone the server runs from.
  process.env.SAC_STUDIO_NATIVE = join(app.getAppPath(), 'node_modules');
  // Visible, user-owned storage rather than buried in Application Support --
  // a campaign is a thing a designer copies, backs up or mails to someone,
  // not app-internal state. app.getPath('documents') resolves the real,
  // localized Documents folder on whatever OS and account this runs under.
  process.env.SAC_STUDIO_DATA_DIR = join(app.getPath('documents'), 'CDP_Studio');
  process.env.SAC_AI_PORT = '0';
  process.env.SAC_STUDIO_ENV = envFile();

  if (app.isPackaged) {
    await seedContentIfMissing();
    // Best-effort: a designer with no network, or the mirror unreachable,
    // still launches on whatever content is already on disk.
    await applyContentUpdate().catch(() => ({ updated: false }));
  }

  const backend = await import(join(contentRoot(), 'dist-desktop', 'server.mjs'));
  const port = await backend.ready;
  origin = `http://127.0.0.1:${port}`;
  stopServer = backend.close;

  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'CDP Studio', submenu: [
      { label: 'Open Studio', click: openStudio },
      { label: 'Setup and Figma Plugin', click: openSetup },
      { label: 'Tokens (Figma, Wrike)\u2026', click: openToken },
      { label: 'Open Campaign Data', click: () => shell.openPath(process.env.SAC_STUDIO_DATA_DIR) },
      { label: 'Check for Updates', click: checkForUpdates },
      { role: 'quit' },
    ] },
    { role: 'editMenu' }, { role: 'viewMenu' }, { role: 'windowMenu' },
  ]));

  ipcMain.handle('setup:status', async () => {
    const health = await fetch(`${origin}/ai/health`).then(r => r.json()).catch(() => ({}));
    return { claude: health.claude || null, chrome: health.chrome || null,
      plugin: await exists(manifest()) };
  });
  // The background remover's model: the studio's server fetches and checks it (server/cutoutModel.ts).
  ipcMain.handle('setup:model-status', () => fetch(`${origin}/api/cutout-model`).then(r => r.json()).catch(e => ({ ready: false, error: String(e) })));
  ipcMain.handle('setup:model-get', () => fetch(`${origin}/api/cutout-model`, { method: 'POST' }).then(r => r.json()).catch(e => ({ ready: false, error: String(e) })));
  ipcMain.handle('setup:plugin', () => shell.showItemInFolder(manifest()));
  ipcMain.handle('setup:tokens', () => openToken());
  ipcMain.handle('setup:claude', () => shell.openExternal('https://code.claude.com/docs/en/setup'));
  ipcMain.handle('setup:figma', () => shell.openExternal(
    'https://help.figma.com/hc/en-us/articles/360042786733-Create-a-plugin-for-development'));
  ipcMain.handle('token:status', () => Object.fromEntries(Object.entries(TOKENS).map(([kind, t]) => {
    const token = process.env[t.key]?.trim();
    return [kind, { saved: !!token, tail: token ? token.slice(-4) : '' }];
  })));
  ipcMain.handle('token:save', (_event, kind, value) => saveToken(TOKENS[kind] ? kind : 'figma', String(value)));
  ipcMain.handle('token:remove', (_event, kind) => writeEnvKey(TOKENS[kind]?.key ?? 'FIGMA_TOKEN', ''));
  ipcMain.handle('token:help', (_event, kind) => shell.openExternal((TOKENS[kind] ?? TOKENS.figma).help));
  ipcMain.handle('setup:continue', async () => {
    await mkdir(app.getPath('userData'), { recursive: true });
    await writeFile(setupFile(), JSON.stringify({ completedAt: new Date().toISOString() }));
    setup?.close();
    openStudio();
  });

  if (await exists(setupFile())) openStudio();
  else openSetup();
});

app.on('window-all-closed', () => app.quit());
app.on('before-quit', () => { if (stopServer) void stopServer(); });
