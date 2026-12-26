/* A voice from a recording. The Natural voice copies the recording itself; for the Quick voice, `match` looks for the
   blend of Kokoro voices that comes nearest. Nothing here touches the page, so test/clone.mjs can run it on its own. */
export const RATE = 24000, LONGEST = 10, SHORTEST = 2; // seconds. Chatterbox listens to 10 at most

/* The part of a recording to copy: long silences out, at an even loudness, at most 10 seconds, begun and ended in a pause. */
export function best(sound) {
  const step = 240, loud = [];
  for (let i = 0; i + step <= sound.length; i += step) { let s = 0; for (let j = i; j < i + step; j++) s += sound[j] * sound[j]; loud.push(Math.sqrt(s / step)); }
  const top = [...loud].sort((a, b) => a - b)[Math.floor(loud.length * .95)] || 0;
  if (top < 1e-4) return { sound: new Float32Array(0), speech: 0 };
  const talks = loud.map(x => x > top * .06), keep = [];
  for (let i = 0; i < talks.length; i++) { // up to 0.12 s of quiet stays on each side of the words
    let near = false; for (let d = -12; d <= 12 && !near; d++) near = !!talks[i + d];
    if (near) keep.push(i);
  }
  let from = 0, to = keep.length; const most = LONGEST * RATE / step;
  if (to > most) { // the stretch with the most talking in it that starts in a pause
    const sum = [0]; for (const k of keep) sum.push(sum.at(-1) + talks[k]);
    let high = -1;
    for (let s = 0; s + most <= keep.length; s++) if (!s || !talks[keep[s]] && !talks[keep[s - 1]]) { const n = sum[s + most] - sum[s]; if (n > high + 25) { high = n; from = s; } }
    to = from + most;
    for (let e = to; e > to - 300; e--) if (!talks[keep[e - 1]]) { to = e; break; } // not in the middle of a word
  }
  const out = new Float32Array((to - from) * step); let speech = 0, s = 0, peak = 0;
  for (let k = from; k < to; k++) { out.set(sound.subarray(keep[k] * step, keep[k] * step + step), (k - from) * step); speech += talks[keep[k]] ? step / RATE : 0; }
  for (const x of out) { s += x * x; peak = Math.max(peak, Math.abs(x)); }
  const gain = Math.min(.09 / Math.sqrt(s / out.length), .95 / peak);
  for (let i = 0; i < out.length; i++) out[i] *= gain;
  for (let i = 0; i < 120; i++) { out[i] *= i / 120; out[out.length - 1 - i] *= i / 120; }
  return { sound: out, speech };
}

/* Sound as a 16-bit WAV, and back */
export function pack(sound) {
  const b = new ArrayBuffer(44 + sound.length * 2), v = new DataView(b), t = (at, s) => [...s].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
  t(0, 'RIFF'); v.setUint32(4, 36 + sound.length * 2, true); t(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, RATE, true); v.setUint32(28, RATE * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); t(36, 'data'); v.setUint32(40, sound.length * 2, true);
  for (let i = 0; i < sound.length; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, sound[i])) * 32767, true);
  return new Uint8Array(b);
}
export function unpack(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), out = new Float32Array(Math.max(0, bytes.length - 44) >> 1);
  for (let i = 0; i < out.length; i++) out[i] = v.getInt16(44 + i * 2, true) / 32767;
  return out;
}
export const toText = bytes => { let s = ''; for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192)); return btoa(s); };
export const toBytes = text => Uint8Array.from(atob(text), c => c.charCodeAt(0));

const unit = a => { const n = Math.hypot(...a) || 1; return Array.from(a, x => x / n); };
const alike = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };

/* known: what each Kokoro voice sounds like at a few pitches, as Chatterbox's ear hears it (voices/known.json, made by desktop/natural/known.mjs).
   want: what the ear hears in the recording. hear(blend, pitch): makes that blend say something and tells what the ear hears.
   First guesses from the table, then makes the likely blends and keeps the nearest one. Gives {blend, pitch, near}, near 0 to 1. */
export async function match(known, want, hear, progress = () => {}, tries = 20) {
  want = unit(want);
  const { voices, pitches } = known, size = known.size, raw = toBytes(known.heard), ears = new Int8Array(raw.buffer);
  const ear = (v, p) => ears.subarray((v * pitches.length + p) * size, (v * pitches.length + p + 1) * size);
  const table = voices.map((_, v) => pitches.map((_, p) => unit(ear(v, p))));
  const key = (b, p) => JSON.stringify([b, p]), done = new Set(), n = voices.length;
  let top = { near: -1 }, count = 0;
  async function attempt(blend, pitch) {
    blend = blend.filter(b => b.w > 0).sort((a, b) => b.w - a.w); pitch = Math.max(.6, Math.min(1.5, Math.round(pitch * 100) / 100));
    const k = key(blend, pitch); if (done.has(k) || count >= tries) return false; done.add(k);
    const near = alike(unit(await hear(blend, pitch)), want); progress(++count / tries);
    if (near > top.near) { top = { blend, pitch, near }; return true; }
    return false;
  }
  // Two voices together sound roughly like the point between them, which is good enough to choose what to try
  const guess = [];
  for (let p = 0; p < pitches.length; p++) for (let a = 0; a < n; a++) {
    guess.push({ near: alike(table[a][p], want), p, blend: [{ v: voices[a], w: 100 }] });
    for (let b = 0; b < n; b++) if (a !== b) for (const w of [.65, .5]) if (w > .5 || a < b) {
      const m = unit(table[a][p].map((x, i) => x * w + table[b][p][i] * (1 - w)));
      guess.push({ near: alike(m, want), p, blend: [{ v: voices[a], w: w * 100 }, { v: voices[b], w: 100 - w * 100 }] });
    }
  }
  guess.sort((a, b) => b.near - a.near);
  const pairs = new Map(); let picked = 0;
  for (const g of guess) { // not six times the same two voices
    const who = g.blend.map(b => b.v).sort().join(), seen = pairs.get(who) || 0; if (seen >= 1) continue; pairs.set(who, seen + 1);
    await attempt(g.blend, pitches[g.p]); if (++picked === 8) break;
  }
  for (let step = .07; count < tries && step > .02; step /= 2) {
    for (const d of [step, -step]) if (await attempt(top.blend, top.pitch + d)) break;
    // a third voice, the one that fills in best what is still missing
    if (top.blend.length < 4) {
      const p = pitches.reduce((b, x, i) => Math.abs(x - top.pitch) < Math.abs(pitches[b] - top.pitch) ? i : b, 0), at = v => table[voices.indexOf(v)][p];
      const now = unit(top.blend.reduce((s, b) => s.map((x, i) => x + at(b.v)[i] * b.w), new Array(size).fill(0)));
      const more = voices.filter(v => !top.blend.some(b => b.v === v)).map(v => [v, alike(unit(now.map((x, i) => x * .75 + at(v)[i] * .25)), want)]).sort((a, b) => b[1] - a[1]).slice(0, 2);
      for (const [v] of more) { const b = top.blend.map(x => ({ v: x.v, w: Math.round(x.w * .75) })); if (await attempt([...b, { v, w: 100 - b.reduce((s, x) => s + x.w, 0) }], top.pitch)) break; }
    }
    if (top.blend.length > 1) for (const d of [15, -15]) { const b = top.blend.map(x => ({ ...x })), last = b.at(-1); if (last.w - d <= 0 || b[0].w + d >= 100) continue; b[0].w += d; last.w -= d; if (await attempt(b, top.pitch)) break; }
  }
  progress(1);
  return top;
}
