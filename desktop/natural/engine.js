// The Natural voice: Chatterbox (MIT, by Resemble AI), run on this computer by ONNX Runtime. Text and a few seconds of
// a voice go in, that voice saying the text comes out. Follows generate() in github.com/resemble-ai/chatterbox.
const ort = require('onnxruntime-node');
const fs = require('fs'), path = require('path');

const RATE = 24000, WIDTH = 1024, LAYERS = 30, HEADS = 16, HEAD = 64;
const START = 6561, STOP = 6562, FEELING = 6563; // START and up are not sounds
// Where the table of text positions sits in embed_tokens.onnx_data (the files are pinned, see files.json).
const POSITIONS = 36450304;
const GUIDE = .5, HEAT = .8, MIN_P = .05, AGAIN = 1.2, LONGEST = 1000; // the settings Chatterbox comes with

// The same random numbers for the same take, so a line can be made again exactly.
function dice(seed) { let a = (seed + 1) * 0x9E3779B9 >>> 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

function tidy(text) {
  let t = text.replace(/\s+/g, ' ').trim();
  t = t[0].toUpperCase() + t.slice(1);
  for (const [a, b] of [['...', ', '], ['…', ', '], [':', ','], [' - ', ', '], [';', ', '], ['—', '-'], ['–', '-'], [' ,', ','], ['“', '"'], ['”', '"'], ['‘', "'"], ['’', "'"]]) t = t.replaceAll(a, b);
  t = t.trim();
  return /[.!?,-]$/.test(t) ? t : t + '.';
}

// Splits text into the pieces Chatterbox knows (byte-pair merging, from its tokenizer.json).
function pieces(file) {
  const { model } = JSON.parse(fs.readFileSync(file, 'utf8')), { vocab } = model;
  const rank = new Map(model.merges.map((m, i) => [Array.isArray(m) ? m.join(' ') : m, i]));
  return text => {
    const ids = [];
    for (const part of text.replace(/\s+/g, ' ').split(/( )/)) { // no merge goes across a space
      const w = [...part];
      for (;;) {
        let best = Infinity, at = -1;
        for (let i = 0; i + 1 < w.length; i++) { const r = rank.get(w[i] + ' ' + w[i + 1]); if (r < best) { best = r; at = i; } }
        if (at < 0) break;
        w.splice(at, 2, w[at] + w[at + 1]);
      }
      for (const s of w) ids.push(vocab[s] ?? vocab['[UNK]']);
    }
    return ids;
  };
}

const longs = (a, dims) => new ort.Tensor('int64', BigInt64Array.from(a, BigInt), dims || [1, a.length]);

function load(dir, threads) {
  // disable_prepacking: the parts of the decoder share their numbers on the disk instead of each keeping a copy in memory.
  const at = f => path.join(dir, f), opt = { intraOpNumThreads: threads, graphOptimizationLevel: 'all' };
  const open = (f, more) => ort.InferenceSession.create(at(f), { ...opt, ...more });
  const split = pieces(at('tokenizer.json'));
  let listen, embed, think, speak, ready; // the ear opens on its own, which is quick; the rest when something is to be said
  const ear = () => listen ||= open('speech_encoder.onnx');
  const openAll = async () => {
    await ear(); embed = await open('embed_tokens.onnx'); think = await open('language_model_q4.onnx'); speak = [];
    for (const f of fs.readdirSync(dir).filter(f => /^decoder-\d+\.onnx$/.test(f)).sort()) speak.push(await open(f, { extra: { session: { disable_prepacking: '1' } } })); // see split.py
  };
  const voices = new Map(); // what was heard in each voice sample

  async function hear(key, sample) {
    if (!voices.has(key)) {
      const r = await (await ear()).run({ audio_values: new ort.Tensor('float32', sample, [1, sample.length]) });
      if (voices.size > 20) voices.delete(voices.keys().next().value);
      voices.set(key, r);
    }
    return voices.get(key);
  }

  // progress(part): 0 to 1, a guess. stopped(): true to give up.
  async function say({ text, key, sample, feeling = .5, take = 0 }, progress = () => {}, stopped = () => false) {
    await (ready ||= openAll());
    const heard = await hear(key, sample);
    const words = split(tidy(text)), n = words.length;
    const ids = [FEELING, 255, ...words, 0, START, START];
    const line = await embed.run({ input_ids: longs(ids), position_ids: longs(ids.map((id, i) => id >= START ? 0 : i - 1)), exaggeration: new ort.Tensor('float32', [feeling], [1]) });
    // Two runs side by side: one with the words, one with only their places. The difference is what the words ask for.
    const lead = heard.audio_features.data, own = line.inputs_embeds.data, len = (lead.length + own.length) / WIDTH;
    const both = new Float32Array(2 * len * WIDTH);
    both.set(lead); both.set(own, lead.length); both.copyWithin(len * WIDTH, 0, len * WIDTH);
    const fd = fs.openSync(at('embed_tokens.onnx_data')), places = new Float32Array((n + 2) * WIDTH);
    try { fs.readSync(fd, places, 0, places.byteLength, POSITIONS); } finally { fs.closeSync(fd); }
    both.set(places, len * WIDTH + lead.length + WIDTH);

    let feed = { inputs_embeds: new ort.Tensor('float32', both, [2, len, WIDTH]) }, long = len;
    for (let i = 0; i < LAYERS; i++) for (const k of ['key', 'value']) feed[`past_key_values.${i}.${k}`] = new ort.Tensor('float32', new Float32Array(0), [2, HEADS, 0, HEAD]);
    const roll = dice(take), said = [], used = new Set([START]), guess = Math.max(25, n * 2.2);
    for (let step = 0; step < LONGEST; step++) {
      if (stopped()) return null;
      feed.attention_mask = new ort.Tensor('int64', new BigInt64Array(2 * long).fill(1n), [2, long]);
      const out = await think.run(feed), size = out.logits.dims[2], all = out.logits.data, rows = out.logits.dims[1];
      const a = (rows - 1) * size, b = (2 * rows - 1) * size, score = new Float32Array(size);
      let top = -Infinity;
      for (let i = 0; i < size; i++) {
        let s = all[a + i] + GUIDE * (all[a + i] - all[b + i]);
        if (used.has(i)) s = s < 0 ? s * AGAIN : s / AGAIN;
        score[i] = s / HEAT; if (score[i] > top) top = score[i];
      }
      let sum = 0; // the likely ones only, each with its own chance
      for (let i = 0; i < size; i++) { const p = Math.exp(score[i] - top); score[i] = p < MIN_P ? 0 : p; sum += score[i]; }
      let r = roll() * sum, id = -1;
      for (let i = 0; i < size; i++) if (score[i]) { id = i; r -= score[i]; if (r <= 0) break; }
      if (id === STOP) break;
      said.push(id); used.add(id);
      progress(Math.min(.8, .8 * said.length / guess));
      const one = (await embed.run({ input_ids: longs([id]), position_ids: longs([step + 1]), exaggeration: new ort.Tensor('float32', [feeling], [1]) })).inputs_embeds.data;
      const next = new Float32Array(2 * WIDTH); next.set(one); next.set(one, WIDTH);
      feed = { inputs_embeds: new ort.Tensor('float32', next, [2, 1, WIDTH]) }; long++;
      for (let i = 0; i < LAYERS; i++) for (const k of ['key', 'value']) feed[`past_key_values.${i}.${k}`] = out[`present.${i}.${k}`];
    }
    if (stopped()) return null;
    const sounds = said.filter(id => id < START);
    if (!sounds.length) throw new Error('No sound came out. Try another take.');
    const start = Array.from(heard.audio_tokens.data, Number);
    const have = { speech_tokens: longs([...start, ...sounds]), speaker_embeddings: heard.speaker_embeddings, speaker_features: heard.speaker_features };
    for (const [i, part] of speak.entries()) {
      if (stopped()) return null;
      Object.assign(have, await part.run(Object.fromEntries(part.inputNames.map(n => [n, have[n]]))));
      progress(.8 + .2 * (i + 1) / speak.length);
    }
    return Float32Array.from(have.waveform.data);
  }
  // What the ear makes of a voice: 192 numbers, close together for voices that sound alike.
  const who = async sample => Float32Array.from((await (await ear()).run({ audio_values: new ort.Tensor('float32', sample, [1, sample.length]) })).speaker_embeddings.data);
  // The Quick voice, for finding a blend: here it is several times faster than in the page.
  let kokoro;
  async function sing({ ids, style, speed }) {
    kokoro ||= ort.InferenceSession.create(fs.readFileSync(path.join(__dirname, '../app/engine/model/onnx/model_quantized.onnx')), opt); // read here, because ONNX Runtime can't look inside the program's archive
    const r = await (await kokoro).run({ input_ids: longs(ids), style: new ort.Tensor('float32', style, [1, 256]), speed: new ort.Tensor('float32', [speed], [1]) });
    return Float32Array.from(r.waveform.data);
  }
  return { say, who, sing };
}
module.exports = { load, tidy, pieces, RATE };
