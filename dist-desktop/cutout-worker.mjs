// server/cutoutWorker.ts
import { createRequire } from "node:module";
import { join } from "node:path";
var [native, model] = process.argv.slice(2);
console.log = console.error;
var ort = createRequire(join(native, "noop.js"))("onnxruntime-node");
var S = 1024;
var session = await ort.InferenceSession.create(model);
var reply = (id, ok, body) => {
  const head = Buffer.alloc(12);
  head.writeUInt32LE(id, 0);
  head.writeUInt32LE(ok ? 1 : 0, 4);
  head.writeUInt32LE(body.byteLength, 8);
  process.stdout.write(head);
  process.stdout.write(body);
};
reply(4294967295, true, new Uint8Array(0));
var queue = Promise.resolve();
var held = Buffer.alloc(0);
process.stdin.on("data", (chunk) => {
  held = Buffer.concat([held, chunk]);
  while (held.length >= 8 && held.length >= 8 + held.readUInt32LE(4)) {
    const id = held.readUInt32LE(0), n = held.readUInt32LE(4);
    const input = new Float32Array(held.buffer.slice(held.byteOffset + 8, held.byteOffset + 8 + n));
    held = held.subarray(8 + n);
    queue = queue.then(async () => {
      try {
        const out = await session.run({ [session.inputNames[0]]: new ort.Tensor("float32", input, [1, 3, S, S]) });
        const data = out[session.outputNames[0]].data;
        reply(id, true, new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
      } catch (e) {
        reply(id, false, Buffer.from(e instanceof Error ? e.message : String(e)));
      }
    });
  }
});
process.stdin.on("end", () => process.exit(0));
