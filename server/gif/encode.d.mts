export type GifInfo = { header: string; width: number; height: number; loops: boolean; frames: number; bytes: number };
export function encodeGif(
  frames: { png: Buffer; delayCs: number }[],
  opts?: { loop?: boolean; dither?: boolean; transparent?: boolean; ffmpeg?: string },
): Buffer;
export function inspectGif(buf: Buffer): GifInfo;

export type Mp4Info = { width: number; height: number; fps: number; frames: number; duration: number; codec: string; pixFmt: string; bytes: number };
export function encodeMp4(frames: { png: Buffer }[], opts?: { fps?: number; ffmpeg?: string }): Buffer;
export function inspectMp4(buf: Buffer, opts?: { ffprobe?: string }): Mp4Info;
