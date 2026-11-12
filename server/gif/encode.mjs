/** PNG frames in, a looping GIF out, by way of ffmpeg.
 *
 *  ffmpeg builds one palette from every frame (palettegen) and maps each frame
 *  onto it (paletteuse), which keeps dark tones and gradients far better than
 *  a hand-rolled quantiser did. One shared palette means colours do not
 *  flicker between frames, and diff_mode=rectangle writes only the part of a
 *  frame that changed, so a still background costs almost nothing. Frame 0 is
 *  written whole, which is also the frame Outlook desktop shows when it
 *  refuses to animate.
 *
 *  Dithering is optional and ordered (bayer), never error-diffusion: the same
 *  input pixel always lands on the same palette entry, so an unchanged area
 *  still diffs away. Flat colour does not need it; photographs band without. */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const sizeOf = png => ({ w: png.readUInt32BE(16), h: png.readUInt32BE(20) });   // the PNG header's IHDR

/** `ffmpeg` is the binary to run: a path, or the bare name to find it on PATH. */
export function encodeGif(frames, { loop = true, dither = false, transparent = false, ffmpeg = 'ffmpeg' } = {}) {
  if (!frames.length) throw new Error('encodeGif: no frames');
  const { w, h } = sizeOf(frames[0].png);
  frames.forEach((f, i) => {
    const s = sizeOf(f.png);
    if (s.w !== w || s.h !== h) throw new Error(`encodeGif: frame ${i} is ${s.w}x${s.h}, expected ${w}x${h}`);
  });

  const dir = mkdtempSync(join(tmpdir(), 'gif-lab-'));
  try {
    frames.forEach((f, i) => writeFileSync(join(dir, `f${String(i).padStart(4, '0')}.png`), f.png));
    // A GIF pixel is clear or it is not: with transparency, a palette slot is kept for
    // clear and anything at least half see-through becomes it.
    const gen = `palettegen=max_colors=256:stats_mode=full${transparent ? ':reserve_transparent=1' : ''}`;
    const use = `paletteuse=dither=${dither ? 'bayer:bayer_scale=3' : 'none'}:diff_mode=rectangle${transparent ? ':alpha_threshold=128' : ''}`;
    // ffmpeg is given a steady rate and nothing else; each frame's real delay is
    // written into the GIF afterwards (ffmpeg's own variable timing drifts).
    const r = spawnSync(ffmpeg, ['-v', 'error', '-y', '-framerate', '10', '-i', join(dir, 'f%04d.png'),
      '-filter_complex', `[0:v]split[a][b];[a]${gen}[p];[b][p]${use}`,
      '-fps_mode', 'passthrough', '-loop', loop ? '0' : '-1', join(dir, 'out.gif')], { encoding: 'utf8' });
    if (r.error) throw new Error(`cannot run ffmpeg (${ffmpeg}): ${r.error.message}`);
    if (r.status !== 0) throw new Error(`ffmpeg failed: ${r.stderr.trim().split('\n').slice(-1)[0]}`);
    const gif = readFileSync(join(dir, 'out.gif'));
    setDelays(gif, frames.map(f => f.delayCs));
    return gif;
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

/** The bits of a GIF the tests and the report care about, read back from the
 *  bytes rather than trusted from the encoder. */
export function inspectGif(buf) {
  const header = buf.subarray(0, 6).toString('latin1');
  const text = buf.toString('latin1');
  return { header, width: buf.readUInt16LE(6), height: buf.readUInt16LE(8),
    loops: text.includes('NETSCAPE2.0'), frames: countFrames(buf), bytes: buf.length };
}

/** Frames, counted by walking the GIF's blocks. Searching the bytes for a
 *  marker instead would find it by chance inside compressed pixel data. */
function countFrames(buf) {
  const skipSubBlocks = at => { while (buf[at]) at += buf[at] + 1; return at + 1; };
  let at = 13 + (buf[10] & 0x80 ? 3 << ((buf[10] & 7) + 1) : 0), frames = 0;
  while (at < buf.length && buf[at] !== 0x3b) {
    if (buf[at] === 0x21) at = skipSubBlocks(at + 2);
    else if (buf[at] === 0x2c) {
      const flags = buf[at + 9];
      at += 10 + (flags & 0x80 ? 3 << ((flags & 7) + 1) : 0) + 1;   // descriptor, local palette, LZW code size
      at = skipSubBlocks(at); frames++;
    } else break;
  }
  return frames;
}

/** Writes each frame's delay (centiseconds) into its graphic control block, in place. */
function setDelays(buf, delays) {
  const skipSubBlocks = at => { while (buf[at]) at += buf[at] + 1; return at + 1; };
  let at = 13 + (buf[10] & 0x80 ? 3 << ((buf[10] & 7) + 1) : 0), frame = 0;
  while (at < buf.length && buf[at] !== 0x3b) {
    if (buf[at] === 0x21) {
      if (buf[at + 1] === 0xf9 && frame < delays.length) buf.writeUInt16LE(delays[frame], at + 4);
      at = skipSubBlocks(at + 2);
    } else if (buf[at] === 0x2c) {
      const flags = buf[at + 9];
      at = skipSubBlocks(at + 10 + (flags & 0x80 ? 3 << ((flags & 7) + 1) : 0) + 1); frame++;
    } else break;
  }
}

/** PNG frames in, an MP4 out: H.264, yuv420p, CRF 18, no audio, `+faststart` (it plays while it
 *  downloads). Every frame lasts 1/fps. yuv420p needs even dimensions, so an odd width or height is
 *  padded by one pixel on the right or bottom (a copy of the edge, never a scale): a 333 x 77 slot
 *  comes out 334 x 78. */
export function encodeMp4(frames, { fps = 30, ffmpeg = 'ffmpeg' } = {}) {
  if (!frames.length) throw new Error('encodeMp4: no frames');
  const { w, h } = sizeOf(frames[0].png);
  frames.forEach((f, i) => {
    const s = sizeOf(f.png);
    if (s.w !== w || s.h !== h) throw new Error(`encodeMp4: frame ${i} is ${s.w}x${s.h}, expected ${w}x${h}`);
  });
  const dir = mkdtempSync(join(tmpdir(), 'mp4-'));
  try {
    frames.forEach((f, i) => writeFileSync(join(dir, `f${String(i).padStart(5, '0')}.png`), f.png));
    // Odd sides: one pixel more, at the right or bottom, filled with a copy of the edge beside it.
    const vf = w % 2 || h % 2 ? `pad=${w + (w % 2)}:${h + (h % 2)}:0:0,fillborders=right=${w % 2}:bottom=${h % 2}:mode=smear` : 'null';
    const r = spawnSync(ffmpeg, ['-v', 'error', '-y', '-framerate', String(fps), '-i', join(dir, 'f%05d.png'), '-vf', vf,
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '18', '-preset', 'medium', '-r', String(fps),
      '-movflags', '+faststart', '-an', join(dir, 'out.mp4')], { encoding: 'utf8' });
    if (r.error) throw new Error(`cannot run ffmpeg (${ffmpeg}): ${r.error.message}`);
    if (r.status !== 0) throw new Error(`ffmpeg failed: ${r.stderr.trim().split('\n').slice(-1)[0]}`);
    return readFileSync(join(dir, 'out.mp4'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

/** An MP4 read back through ffprobe (for tests and the report): its size, rate, frames and length. */
export function inspectMp4(buf, { ffprobe = 'ffprobe' } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'mp4-'));
  try {
    writeFileSync(join(dir, 'in.mp4'), buf);
    const r = spawnSync(ffprobe, ['-v', 'error', '-select_streams', 'v:0', '-count_frames', '-show_entries',
      'stream=width,height,r_frame_rate,nb_read_frames,codec_name,pix_fmt:format=duration', '-of', 'json', join(dir, 'in.mp4')], { encoding: 'utf8' });
    if (r.status !== 0) throw new Error(`ffprobe failed: ${r.stderr.trim()}`);
    const j = JSON.parse(r.stdout), s = j.streams[0], [n, d] = s.r_frame_rate.split('/').map(Number);
    return { width: s.width, height: s.height, fps: n / d, frames: Number(s.nb_read_frames), duration: Number(j.format.duration),
      codec: s.codec_name, pixFmt: s.pix_fmt, bytes: buf.length };
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
