// Makes voices/known.json: what each Kokoro voice sounds like to Chatterbox's ear at a few pitches. clone.js uses it to choose
// which blends to try. Only needed again when a voice is added or the ear changes. Takes about 10 minutes:
//   npm run prepare-files; node natural/known.mjs <folder with the natural voice files>
import { createRequire } from 'module';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { speakLine } from '../../vendor/speak.js';
const need = createRequire(import.meta.url), ort = need('onnxruntime-node'), { load } = need('./engine.js');
const root = fileURLToPath(new URL('../../', import.meta.url)), model = root + 'desktop/app/engine/model/';
const TRY = "It's so good to see you. Shall we go and find out what's waiting at the end of the path?"; // the same words as in index.html
const pitches = [.75, .85, .95, 1.05, 1.15, 1.25, 1.4], size = 192;

const ear = load(process.argv[2], 4), kokoro = await ort.InferenceSession.create(model + 'onnx/model_quantized.onnx');
const { vocab } = JSON.parse(fs.readFileSync(model + 'tokenizer.json')).model;
const voices = fs.readdirSync(root + 'voices').filter(f => f.endsWith('.bin')).map(f => f.slice(0, -4)).sort();
const heard = new Int8Array(voices.length * pitches.length * size);
for (const [i, v] of voices.entries()) {
  const style = new Float32Array(new Uint8Array(fs.readFileSync(`${root}voices/${v}.bin`)).buffer);
  for (const [j, pitch] of pitches.entries()) {
    const sound = await speakLine({ text: TRY, mix: [[v, 100]], speed: 1, pitch }, async (sounds, { speed }) => {
      const ids = [0, ...[...sounds].map(c => vocab[c]).filter(x => x != null), 0], n = Math.min(ids.length - 2, 509);
      const r = await kokoro.run({ input_ids: new ort.Tensor('int64', BigInt64Array.from(ids, BigInt), [1, ids.length]), style: new ort.Tensor('float32', style.slice(n * 256, n * 256 + 256), [1, 256]), speed: new ort.Tensor('float32', [speed], [1]) });
      return [Float32Array.from(r.waveform.data)];
    });
    const e = await ear.who(sound.slice(0, 240000)), most = Math.max(...Array.from(e, Math.abs));
    e.forEach((x, k) => { heard[(i * pitches.length + j) * size + k] = Math.round(x / most * 127); });
  }
  console.log(v);
}
fs.writeFileSync(root + 'voices/known.json', JSON.stringify({ voices, pitches, size, heard: Buffer.from(heard.buffer).toString('base64') }) + '\n');
