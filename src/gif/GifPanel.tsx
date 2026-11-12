/** A GIF slot's controls, as the gif-lab has them: its look (Shuffle, or the
 *  motion and the framing picked by hand), Remove background for all its
 *  images, its timing, and its images, each cut-out with its own shadow. The
 *  slot's GIF also has its place in the slot and what's behind it: nothing, a
 *  picture, or another GIF. The two are layers side by side, picked at the
 *  top: the GIF, or what's behind it (another GIF edited with these same
 *  controls, `inner`). Images are added from the library, or uploaded,
 *  several at once or dropped on the panel. On socials (`video`) a GIF can
 *  hold clips too, each with its own in point and length, and a slot can be
 *  a Video: one clip (`as: 'video'`), with only the clip's own controls. */
import { useEffect, useRef, useState } from 'react';
import { galleryPhotos } from '../model/boardPhotos';
import { useEdits } from '../edit/store';
import { TRANSITIONS } from '../../server/gif/transitions.mjs';
import { FRAMINGS, MOTIONS, lookName, lookOf, shuffle, startGif, withLook } from './looks';
import { cutOut as removeBackgroundOf } from '../edit/cutout';
import { Thumb } from '../edit/Thumb';
import { pauseOn, subjectOf, usePaused } from './focus';
import { WHOLE, type GifBox, type GifImage, type GifRecipe } from './recipe';

/** A picture into the GIF store (server/gif/files.ts): the recipe keeps its URL, not its bytes. */
/** Where a GIF usually sits in a header: its preset places in the slot (fractions of it). */
const PLACES: [string, GifBox][] = [
  ['Left half', { x: 0, y: 0, w: 0.5, h: 1 }], ['Right half', { x: 0.5, y: 0, w: 0.5, h: 1 }],
  ['Centre', { x: 0.2, y: 0.15, w: 0.6, h: 0.7 }], ['Bottom band', { x: 0, y: 0.6, w: 1, h: 0.4 }],
];

const store = (body: Blob) => fetch('/api/gif/file', { method: 'POST', body })
  .then(r => r.ok ? r.json() as Promise<{ src: string }> : r.json().then(e => { throw new Error(e.error ?? r.statusText); }))
  .then(r => r.src);

/** The pictures (and videos) among the files picked or dropped. */
const media = (files: FileList | null) => [...files ?? []].filter(f => /^(image|video)\//.test(f.type));
const isClip = (f: File) => f.type.startsWith('video/');

/** A stored video as a clip: from its start, for 3 s or less (as long as it is, up to a hold's 10 s). */
const clipOf = (src: string) => new Promise<GifImage>((ok, bad) => {
  const v = Object.assign(document.createElement('video'), { preload: 'metadata', muted: true });
  v.onloadedmetadata = () => ok({ src, kind: 'video', start: 0, duration: v.duration, length: Math.min(3, v.duration, 10) });
  v.onerror = () => bad(new Error('not a video this browser can play'));
  v.src = src;
});

/** A picture as the store keeps it, PNG or JPEG by its bytes (not its name: a ".jpg" saved from a
 *  web page is often WebP). Anything else the browser can draw is redrawn as a PNG, at full size. */
async function storable(f: File): Promise<Blob> {
  // A video is kept as it is; the store checks its bytes.
  if (isClip(f)) return f;
  const b = new Uint8Array(await f.slice(0, 4).arrayBuffer());
  if ((b[0] === 0x89 && b[1] === 0x50) || (b[0] === 0xff && b[1] === 0xd8)) return f;
  const bitmap = await createImageBitmap(f).catch(() => { throw new Error(`${f.name}: not a picture this browser can read`); });
  const canvas = Object.assign(document.createElement('canvas'), { width: bitmap.width, height: bitmap.height });
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0);
  return new Promise((ok, bad) => canvas.toBlob(png => png ? ok(png) : bad(new Error(`${f.name}: could not be redrawn`)), 'image/png'));
}

const SHADOWS: { id: NonNullable<GifImage['shadow']>; name: string }[] =
  [{ id: 'contact', name: 'Contact shadow' }, { id: 'drop', name: 'Drop shadow' }, { id: 'none', name: 'No shadow' }];

/** `slot`: the slot's id (with "#behind" for the GIF behind), for pausing it on a picture. */
/** `video`: clips are allowed (socials). */
export function GifPanel({ slot, gif, onChange: set, inner, video }: { slot: string; gif: GifRecipe;
  onChange: (g: GifRecipe) => void; inner?: boolean; video?: boolean }) {
  const asVideo = gif.as === 'video';
  const file = useRef<HTMLInputElement>(null), behindFile = useRef<HTMLInputElement>(null);
  // Keying in progress; an upload's failure.
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState('');
  // The layer being edited (the GIF, or what's behind it), and a drop on its way in.
  const [layer, setLayer] = useState<'gif' | 'behind'>('gif');
  const [over, setOver] = useState(false);
  const [motionId, framingId] = lookOf(gif);
  const framing = usePaused(slot);
  // Leaving the panel lets the GIF play again.
  useEffect(() => () => pauseOn(null), []);
  // A picture without a focus gets its subject's (the photo's analysis, on-device, cached): new
  // ones, and the slot's own photo. Applied to the recipe as it is by then, not as it was.
  const latest = useRef({ gif, set }); latest.current = { gif, set };
  const unframed = gif.images.filter(i => !i.focus && !i.source && !i.kind).map(i => i.src).join('\n');
  useEffect(() => {
    if (!unframed) return;
    let live = true;
    void Promise.all(unframed.split('\n').map(async src => [src, await subjectOf(src)] as const)).then(found => {
      const at = new Map(found), { gif: g, set: save } = latest.current;
      if (live) save({ ...g, images: g.images.map(i => !i.focus && !i.source && at.has(i.src)
        ? { ...i, focus: at.get(i.src) ?? { x: 0.5, y: 0.5 } } : i) });
    });
    return () => { live = false; };
  }, [unframed]);
  // Every change goes through the look, so a new or re-keyed image is framed as the others are.
  const framed = (images: GifImage[]) => set(withLook({ ...gif, images }, motionId, framingId));
  const setImage = (i: number, patch: Partial<GifImage>) => framed(gif.images.map((x, k) => k === i ? { ...x, ...patch } : x));
  const move = (i: number, by: number) => {
    const images = [...gif.images]; const [x] = images.splice(i, 1); images.splice(i + by, 0, x);
    set({ ...gif, images });
  };

  // Each image cut out (the colour key, key.ts, in the browser; the cut-out stored),
  // or left as shot where it has no flat background to key.
  const cutOut = async (images: GifImage[]) => {
    setBusy(true);
    const out: GifImage[] = [];
    for (const im of images) {
      // A clip is kept as shot: keying every frame isn't built.
      if (im.source || im.kind) { out.push(im); continue; }
      // A new cut-out starts with the default shadow (a photo shown as shot has none).
      // The background remover (BiRefNet once set up, else the colour key): the picture back unchanged means it couldn't.
      const cut = await removeBackgroundOf(im.src).catch(() => im.src);
      out.push(cut !== im.src ? { ...im, src: cut, source: im.src, shadow: undefined } : im);
    }
    setBusy(false);
    return out;
  };
  // Remove background is the whole GIF's: on, every image (and every one added) is cut out; off, back as shot.
  const removeBackground = async (on: boolean) => {
    const images = on ? await cutOut(gif.images) : gif.images.map(i => ({ ...i, src: i.source ?? i.src, source: undefined }));
    set(withLook({ ...gif, cutOut: on, images }, motionId, framingId));
  };
  // New images go on the end of the recipe as it is once they're in (an upload or a key takes a while).
  // A Video's clip is replaced, not added to.
  const add = async (...fresh: GifImage[]) => {
    const images = gif.cutOut ? await cutOut(fresh) : fresh;
    const { gif: g, set: save } = latest.current, [m, f] = lookOf(g);
    if (asVideo) return images[0] && save({ ...g, images: [{ ...images[0], fit: 'cover' }] });
    save(withLook({ ...g, images: [...g.images, ...images] }, m, f));
  };
  const upload = async (all: File[]) => {
    // Video is for socials; a Video takes one clip and nothing else.
    const files = asVideo ? all.filter(isClip).slice(0, 1) : video ? all : all.filter(f => !isClip(f));
    if (!files.length) return setSaid(asVideo ? 'Drop or pick a video (MP4, MOV or WebM).'
      : all.some(isClip) ? 'Video is for socials only.' : 'None of those are pictures.');
    setSaid(all.length > files.length && !asVideo ? 'Video is for socials only: those were left out.' : ''); setBusy(true);
    const stored = await Promise.allSettled(files.map(f => storable(f).then(store).then(src => isClip(f) ? clipOf(src) : { src })
      .catch(e => { throw new Error(String(e?.message ?? e).startsWith(f.name) ? e.message : `${f.name}: ${e?.message ?? e}`); })));
    setBusy(false);
    const failed = stored.flatMap(r => r.status === 'rejected' ? [String(r.reason?.message ?? r.reason)] : []);
    if (failed.length) setSaid(`${failed.length} of ${files.length} could not be added. ${failed.join('; ')}`);
    await add(...stored.flatMap(r => r.status === 'fulfilled' ? [r.value] : []));
  };
  // With Remove background on, an image that isn't a cut-out had no flat background to key.
  const unkeyed = gif.cutOut ? gif.images.filter(i => !i.source && !i.kind).length : 0;
  const clips = gif.images.some(i => i.kind), stills = gif.images.some(i => !i.kind);
  // Its place in the slot, as a % typed in: kept inside the slot, never smaller than a tenth of it.
  const box = gif.box ?? WHOLE;
  const placeAt = (k: keyof GifBox, v: number) => {
    const b = { ...box, [k]: v };
    b.w = Math.min(1, Math.max(0.1, b.w)); b.h = Math.min(1, Math.max(0.1, b.h));
    b.x = Math.min(1 - b.w, Math.max(0, b.x)); b.y = Math.min(1 - b.h, Math.max(0, b.y));
    set({ ...gif, box: b });
  };
  const library = useEdits().library;
  // The brief's videos (intake keeps them), for a Video slot.
  const videos = library.filter(m => m.kind === 'video');
  const photos = galleryPhotos(library);
  const firstPhoto = photos[0]?.file ?? '';
  const motion = gif.motion ?? {};
  const timing = (k: 'hold' | 'move', lo: number, hi: number, name: string) => <label>
    <span>{name}<b>{(motion[k] ?? 0).toFixed(2)} s</b></span>
    <input type="range" min={lo} max={hi} step={0.05} value={motion[k] ?? 0}
      onChange={e => set({ ...gif, motion: { ...motion, [k]: Number(e.target.value) } })} />
  </label>;

  const behindName = gif.behind ? { image: 'A picture', gif: 'A GIF' }[gif.behind.kind] : 'Nothing';
  const layers = !inner && <div className="st-row gif-mode">
    {(['gif', 'behind'] as const).map(l => <button key={l} className={layer === l ? 'on' : ''}
      onClick={() => { pauseOn(null); setLayer(l); }}>{l === 'gif' ? asVideo ? 'The video' : 'The GIF' : `Behind: ${behindName}`}</button>)}
  </div>;
  if (layers && layer === 'behind') return <div className="gif-panel">
    {layers}
    <select value={gif.behind?.kind ?? 'none'} aria-label="Behind it" onChange={e => set({ ...gif,
      behind: e.target.value === 'image' ? { kind: 'image', src: firstPhoto }
        : e.target.value === 'gif' ? { kind: 'gif', gif: startGif([{ src: firstPhoto }]) } : undefined })}>
      <option value="none">Nothing: the design shows through</option>
      <option value="image">A picture</option>
      <option value="gif">Another GIF (loops on its own)</option>
    </select>
    {gif.behind?.kind === 'image' && <>
      <ul className="lib photos">
        {photos.map(i => <li key={i.id} className={gif.behind?.kind === 'image' && gif.behind.src === i.file ? 'on' : ''}>
          <button title={i.name} onClick={() => set({ ...gif, behind: { kind: 'image', src: i.file } })}>
            <Thumb file={i.file} kind={'kind' in i ? i.kind : undefined} /><span>{i.name}</span></button></li>)}
      </ul>
      <button onClick={() => behindFile.current?.click()}>Upload a picture…</button>
      <input ref={behindFile} type="file" accept="image/png,image/jpeg" hidden onChange={e => {
        const f = e.target.files?.[0]; e.target.value = '';
        if (f) void store(f).then(src => set({ ...gif, behind: { kind: 'image', src } }),
          err => setSaid(err instanceof Error ? err.message : String(err)));
      }} />
    </>}
    {gif.behind?.kind === 'gif' && <GifPanel inner video={video} slot={`${slot}#behind`} gif={gif.behind.gif}
      onChange={g => set({ ...gif, behind: { kind: 'gif', gif: g } })} />}
    {said && <p className="muted">{said}</p>}
  </div>;

  return <div className={'gif-panel' + (over ? ' gif-drop' : '')}
    onDragOver={e => { e.preventDefault(); setOver(true); }}
    onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false); }}
    onDrop={e => {
      e.preventDefault(); setOver(false);
      // A picture dragged out of a web page comes as its link, which the page's site won't hand over.
      if (!e.dataTransfer.files.length) return setSaid('That came as a link, not a file. Save the picture first, then drop the file from Finder.');
      void upload(media(e.dataTransfer.files));
    }}>
    {layers}
    {asVideo && !gif.images.length && <p className="muted">Upload a video (MP4, MOV or WebM), or drop one on this panel.
      It plays muted, from its in point, for as long as you set.</p>}
    {asVideo && videos.length > 0 && <><h4>From the brief</h4>
      {/* Each a tile with its own frame, as the pictures are. */}
      <ul className="lib photos">
        {videos.map(v => <li key={v.id}><button title={v.name} disabled={busy}
          onClick={() => { setBusy(true); void clipOf(v.file).then(c => add(c)).catch(e => setSaid(String(e?.message ?? e))).finally(() => setBusy(false)); }}>
          <Thumb file={v.file} kind="video" /><span>{v.name}</span></button></li>)}
      </ul></>}
    {!asVideo && <>
    <div className="st-row gif-look">
      <b>{lookName(gif.look) || 'Custom'}</b>
      <button className="gif-shuffle" onClick={() => set(shuffle(gif))}>Shuffle</button>
    </div>
    {/* Pause on a picture to frame it by hand: drag on the asset to move it, scroll to zoom. */}
    <div className="st-row gif-play">
      <button aria-label="Previous picture" disabled={framing === undefined}
        onClick={() => pauseOn({ slot, image: (framing! + gif.images.length - 1) % gif.images.length })}>◀</button>
      <button className="gif-pause" onClick={() => pauseOn(framing === undefined ? { slot, image: 0 } : null)}>
        {framing === undefined ? '❚❚ Pause' : '▶ Play'}</button>
      <button aria-label="Next picture" disabled={framing === undefined}
        onClick={() => pauseOn({ slot, image: (framing! + 1) % gif.images.length })}>▶</button>
      <span className="muted">{framing === undefined ? 'Playing' : `Picture ${framing + 1} of ${gif.images.length}`}</span>
    </div>
    <div className="st-row">
      <select value={motionId} aria-label="Motion" onChange={e => set(withLook(gif, e.target.value, framingId))}>
        {MOTIONS.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
      </select>
      <select value={framingId} aria-label="Framing" onChange={e => set(withLook(gif, motionId, e.target.value))}>
        {FRAMINGS.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}
      </select>
    </div>
    <label className="gif-switch">
      <input type="checkbox" checked={!!gif.cutOut} disabled={busy} onChange={e => void removeBackground(e.target.checked)} />
      {busy ? 'Removing backgrounds…' : 'Remove background'}
    </label>
    {unkeyed > 0 && !busy && <p className="muted">{unkeyed === 1 ? 'One image has' : `${unkeyed} images have`} no flat
      background to remove (only a plain one, like a product shot on white, can be): kept as shot.</p>}
    <div className="st-row">
      <select value={motion.transition ?? 'slide'} aria-label="Transition"
        onChange={e => set({ ...gif, motion: { ...motion, transition: e.target.value as typeof TRANSITIONS[number],
          ...(e.target.value === 'cut' ? { move: 0 } : motion.move ? {} : { move: 0.3 }) } })}>
        {TRANSITIONS.map(t => <option key={t} value={t}>{t}</option>)}
      </select>
      {(motion.transition === 'push' || motion.transition === 'slide') &&
        <select value={motion.direction ?? 'left'} aria-label="Direction"
          onChange={e => set({ ...gif, motion: { ...motion, direction: e.target.value as 'left' } })}>
          {['left', 'right', 'up', 'down'].map(d => <option key={d} value={d}>{d}</option>)}
        </select>}
    </div>
    {/* Hold is the stills'; a clip holds for its own length. */}
    {stills && timing('hold', 0.3, 4, clips ? 'Hold (stills)' : 'Hold')}
    {motion.transition !== 'cut' && timing('move', 0.1, 1.5, 'Move')}
    </>}

    {!inner && <>
      <h4>Place in the slot</h4>
      <div className="st-row gif-place">
        {(['x', 'y', 'w', 'h'] as const).map(k => <label key={k}><span>{k.toUpperCase()} %</span>
          <input type="number" min={0} max={100} step={1} value={Math.round(box[k] * 100)}
            onChange={e => placeAt(k, Number(e.target.value) / 100)} /></label>)}
      </div>
      {/* The places a header GIF usually takes, one click each; the numbers above for anything else. */}
      <div className="st-row gif-presets">
        <button disabled={!gif.box} onClick={() => set({ ...gif, box: undefined })}>Fill the slot</button>
        {PLACES.map(([name, b]) => <button key={name} className={gif.box && (['x', 'y', 'w', 'h'] as const).every(k => Math.abs(gif.box![k] - b[k]) < 0.005) ? 'on' : ''}
          onClick={() => set({ ...gif, box: b })}>{name}</button>)}
      </div>
      <p className="muted">Or drag the {asVideo ? 'video' : 'GIF'} on the asset, and a corner to size it.</p>

    </>}

    {!asVideo && <h4>Images · {gif.images.length}</h4>}
    <ol className="gif-images">
      {gif.images.map((im, i) => <li key={i}>
        <div className="st-row">
          {im.kind ? <span className="gif-clip"><video src={`${im.src}#t=${im.start ?? 0}`} muted preload="metadata" /><b>▶</b></span>
            : <img src={im.src} alt="" className={im.source ? 'cut' : undefined} />}
          {/* Framed by hand: the GIF holds on it, a drag on the asset moves it, the wheel zooms. */}
          <button className={framing === i ? 'on' : ''}
            onClick={() => pauseOn(framing === i ? null : { slot, image: i })}>{framing === i ? 'Done' : 'Frame'}</button>
          {!asVideo && <>
          <button disabled={i === 0} onClick={() => move(i, -1)} aria-label="Earlier">▲</button>
          <button disabled={i === gif.images.length - 1} onClick={() => move(i, 1)} aria-label="Later">▼</button>
          <button disabled={gif.images.length < 2} aria-label="Remove"
            onClick={() => set({ ...gif, images: gif.images.filter((_, k) => k !== i) })}>✕</button>
          </>}
        </div>
        {/* A clip's own in point and length (its hold): on clips only. */}
        {im.kind && (() => {
          const whole = im.duration ?? 10, from = im.start ?? 0, most = Math.max(0.5, Math.min(10, whole - from));
          return <div className="gif-trim">
            <label><span>In<b>{from.toFixed(2)} s</b></span>
              <input type="range" min={0} max={Math.max(0, whole - 0.5)} step={0.05} value={from}
                onChange={e => { const start = Number(e.target.value);
                  setImage(i, { start, length: Math.min(im.length ?? 3, Math.max(0.5, Math.min(10, whole - start))) }); }} /></label>
            <label><span>Length<b>{(im.length ?? most).toFixed(2)} s</b></span>
              <input type="range" min={0.5} max={most} step={0.05} value={Math.min(im.length ?? most, most)}
                onChange={e => setImage(i, { length: Number(e.target.value) })} /></label>
          </div>;
        })()}
        {/* A cut-out's own shadow, and how strong it is. */}
        {im.source && <div className="st-row gif-shadow">
          <select value={im.shadow ?? 'contact'} aria-label="Shadow"
            onChange={e => setImage(i, { shadow: e.target.value as GifImage['shadow'] })}>
            {SHADOWS.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          {(im.shadow ?? 'contact') !== 'none' && <input type="range" min={0} max={1} step={0.05}
            value={im.shadowOpts?.opacity ?? 0.45} aria-label="Shadow strength" title="Shadow strength"
            onChange={e => setImage(i, { shadowOpts: { ...im.shadowOpts, opacity: Number(e.target.value) } })} />}
        </div>}
        {!im.source && gif.cutOut && !busy && <p className="muted">{im.kind ? 'A clip is' : 'No flat background:'} kept as shot.</p>}
        {framing === i && <div className="gif-frame-note">
          <p className="muted">Drag on the asset to move the picture{im.fit === 'cover' ? ' under its box' : ' in the GIF'};
            scroll to zoom.</p>
          <label><span>Zoom<b>{(im.zoom ?? 1).toFixed(2)}×</b></span>
            <input type="range" min={0.3} max={3} step={0.05} value={im.zoom ?? 1}
              onChange={e => setImage(i, { zoom: Number(e.target.value) })} /></label>
          {/* Back as it was: a cropped picture framed on its subject again, one shown whole centred. */}
          <button onClick={() => im.fit === 'cover'
            ? void subjectOf(im.src).then(f => setImage(i, { focus: f ?? { x: 0.5, y: 0.5 }, zoom: undefined, shift: undefined }))
            : setImage(i, { shift: undefined, zoom: undefined })}>Reset this picture</button>
        </div>}
      </li>)}
    </ol>

    {asVideo ? <>
      <button disabled={busy} onClick={() => file.current?.click()}>{busy ? 'Uploading…' : gif.images.length ? 'Replace the video…' : 'Upload a video…'}</button>
    </> : <>
      <h4>Add an image{video ? ' or clip' : ''}</h4>
      <ul className="lib photos">
        {photos.map(i => <li key={i.id}><button title={i.name} disabled={busy} onClick={() => void add({ src: i.file })}>
          <Thumb file={i.file} kind={'kind' in i ? i.kind : undefined} /><span>{i.name}</span></button></li>)}
      </ul>
      <button disabled={busy} onClick={() => file.current?.click()}>{video ? 'Upload images or clips…' : 'Upload images…'}</button>
      <p className="muted">Pick several at once, or drop them anywhere on this panel.{video ? ' Clips play muted.' : ''}</p>
    </>}
    <input ref={file} type="file" accept={asVideo ? 'video/*' : video ? 'image/*,video/*' : 'image/*'} multiple={!asVideo} hidden onChange={e => {
      const files = media(e.target.files); e.target.value = '';
      void upload(files);
    }} />
    {said && <p className="muted">{said}</p>}
  </div>;
}
