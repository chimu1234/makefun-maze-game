// audio.js — procedural WebAudio: lamp, water, footsteps, pickups, the fog beast. No audio files.
let ctx = null, master = null, muted = false, ambientStarted = false;

export function ensureAudio() {
  if (ctx) { if (ctx.state === "suspended") ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain(); master.gain.value = 0.5; master.connect(ctx.destination);
  startAmbient();
}
export function toggleMute() {
  muted = !muted;
  if (master) master.gain.value = muted ? 0 : 0.5;
  return muted;
}
function tone(freq, dur, type = "sine", vol = 0.18, slideTo = null, delay = 0) {
  if (!ctx || muted) return;
  const t = ctx.currentTime + delay, osc = ctx.createOscillator(), g = ctx.createGain();
  osc.type = type; osc.frequency.setValueAtTime(freq, t);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vol, t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g); g.connect(master); osc.start(t); osc.stop(t + dur + 0.05);
}
function noiseBurst(dur, vol, filterFreq, delay = 0) {
  if (!ctx || muted) return;
  const t = ctx.currentTime + delay, len = Math.floor(ctx.sampleRate * dur);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate), data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource(); src.buffer = buf;
  const filter = ctx.createBiquadFilter(); filter.type = "lowpass"; filter.frequency.value = filterFreq;
  const g = ctx.createGain(); g.gain.value = vol;
  src.connect(filter); filter.connect(g); g.connect(master); src.start(t);
}
// Slow harbor wash: filtered noise swelling like waves against the pier, plus a distant bell.
function startAmbient() {
  if (!ctx || ambientStarted) return; ambientStarted = true;
  const len = ctx.sampleRate * 4, buf = ctx.createBuffer(1, len, ctx.sampleRate), data = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) { const white = Math.random() * 2 - 1; last = (last + 0.02 * white) / 1.02; data[i] = last * 3.2; }
  const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
  const filter = ctx.createBiquadFilter(); filter.type = "lowpass"; filter.frequency.value = 420;
  const g = ctx.createGain(); g.gain.value = 0.05;
  const lfo = ctx.createOscillator(), lfoGain = ctx.createGain();
  lfo.frequency.value = 0.09; lfoGain.gain.value = 0.028;
  lfo.connect(lfoGain); lfoGain.connect(g.gain);
  src.connect(filter); filter.connect(g); g.connect(master); src.start(); lfo.start();
}
export const sfx = {
  step() { noiseBurst(0.07, 0.05, 900); },
  bump() { tone(92, 0.12, "triangle", 0.16, 60); noiseBurst(0.06, 0.06, 500); },
  flask() { tone(660, 0.16, "sine", 0.16); tone(990, 0.24, "sine", 0.14, null, 0.07); noiseBurst(0.18, 0.04, 2400); },
  key() { tone(1175, 0.14, "triangle", 0.16); tone(1568, 0.3, "triangle", 0.15, null, 0.09); },
  door() { tone(196, 0.4, "sawtooth", 0.05, 147); noiseBurst(0.35, 0.07, 700); tone(523, 0.3, "sine", 0.12, null, 0.22); },
  ping() { tone(880, 0.7, "sine", 0.13, 1760); tone(1320, 0.9, "sine", 0.06, 1980, 0.05); },
  current() { noiseBurst(0.3, 0.1, 1400); tone(392, 0.28, "sine", 0.08, 587); },
  beast() { tone(220, 0.5, "sawtooth", 0.1, 110); tone(233, 0.5, "sawtooth", 0.08, 116, 0.03); noiseBurst(0.4, 0.08, 600); },
  tideGate() { tone(147, 0.5, "triangle", 0.1, 98); noiseBurst(0.45, 0.06, 500); },
  lowOil() { tone(740, 0.18, "square", 0.045); tone(740, 0.18, "square", 0.045, null, 0.22); },
  win() { [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, 0.55, "triangle", 0.16, null, i * 0.13)); },
  lose() { [392, 330, 262, 196].forEach((f, i) => tone(f, 0.6, "triangle", 0.14, null, i * 0.18)); },
};
