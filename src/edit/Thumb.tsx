/** A library item's tile picture: a video shows its own frame (a moment in, so not a black first frame), anything
 *  else its image. */
const VIDEO = /\.(mp4|mov|webm|m4v)(\?|#|$)/i;

export function Thumb({ file, kind }: { file: string; kind?: string }) {
  return kind === 'video' || VIDEO.test(file)
    ? <video src={`${file}#t=0.5`} muted playsInline preload="metadata" />
    : <img src={file} alt="" loading="lazy" />;
}
