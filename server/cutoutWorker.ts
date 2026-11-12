/** The background remover's model run, in a plain Node process (nodeRuntime.ts): started by cutout.ts inside the
 *  desktop app, whose Electron V8 refuses onnxruntime's native buffers. Argv: the app's unpacked node_modules, the
 *  model. Frames over stdin/stdout -- raw bytes, since Electron's and this Node's V8 can't read each other's
 *  serialised messages: in [id u32][bytes u32][float32 input], out [id u32][ok u32][bytes u32][float32 logits or
 *  UTF-8 error]. Id 0xffffffff out says it's ready. */
import { createRequire } from 'node:module';
import { join } from 'node:path';

type Ort = typeof import('onnxruntime-node');
const [native, model] = process.argv.slice(2);
console.log = console.error; // stdout carries frames only
const ort = createRequire(join(native, 'noop.js'))('onnxruntime-node') as Ort;
const S = 1024;
const session = await ort.InferenceSession.create(model);

const reply = (id: number, ok: boolean, body: Uint8Array) => {
  const head = Buffer.alloc(12);
  head.writeUInt32LE(id, 0); head.writeUInt32LE(ok ? 1 : 0, 4); head.writeUInt32LE(body.byteLength, 8);
  process.stdout.write(head); process.stdout.write(body);
};
reply(0xffffffff, true, new Uint8Array(0));

let queue = Promise.resolve();
let held = Buffer.alloc(0);
process.stdin.on('data', (chunk: Buffer) => {
  held = Buffer.concat([held, chunk]);
  while (held.length >= 8 && held.length >= 8 + held.readUInt32LE(4)) {
    const id = held.readUInt32LE(0), n = held.readUInt32LE(4);
    const input = new Float32Array(held.buffer.slice(held.byteOffset + 8, held.byteOffset + 8 + n));
    held = held.subarray(8 + n);
    queue = queue.then(async () => {
      try {
        const out = await session.run({ [session.inputNames[0]]: new ort.Tensor('float32', input, [1, 3, S, S]) });
        const data = out[session.outputNames[0]].data as Float32Array;
        reply(id, true, new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
      } catch (e) { reply(id, false, Buffer.from(e instanceof Error ? e.message : String(e))); }
    });
  }
});
process.stdin.on('end', () => process.exit(0));
