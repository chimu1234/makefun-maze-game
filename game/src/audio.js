"use strict";
// audio.js — procedural WebAudio soundtrack + SFX. No audio files, everything synthesized.
let actx = null, master = null, ambientStarted = false;
let muted = !!(typeof storeGet === "function" && storeGet("fogHarborPrefs")?.muted);

function ensureAudio() {
  if (actx) { if (actx.state === "suspended") actx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  try { actx = new AC(); } catch { actx = null; return; } // no audio device: play silent
  master = actx.createGain();
  master.gain.value = muted ? 0 : 0.5; // M pressed before the first note still mutes
  master.connect(actx.destination);
  startAmbient();
}
function toggleMute() {
  muted = !muted;
  if (master) master.gain.value = muted ? 0 : 0.5;
  if (typeof storeSet === "function")
    storeSet("fogHarborPrefs", { ...(storeGet("fogHarborPrefs") || {}), muted });
  return muted;
}
function tone(freq, dur, type = "sine", vol = 0.18, slideTo = null, delay = 0) {
  if (!actx || muted) return;
  const t = actx.currentTime + delay, osc = actx.createOscillator(), g = actx.createGain();
  osc.type = type; osc.frequency.setValueAtTime(freq, t);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vol, t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g); g.connect(master); osc.start(t); osc.stop(t + dur + 0.05);
}
function noiseBurst(dur, vol, filterFreq, delay = 0) {
  if (!actx || muted) return;
  const t = actx.currentTime + delay, len = Math.floor(actx.sampleRate * dur);
  const buf = actx.createBuffer(1, len, actx.sampleRate), data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = actx.createBufferSource(); src.buffer = buf;
  const filter = actx.createBiquadFilter(); filter.type = "lowpass"; filter.frequency.value = filterFreq;
  const g = actx.createGain(); g.gain.value = vol;
  src.connect(filter); filter.connect(g); g.connect(master); src.start(t);
}
// ===== Background music: procedural harbor ambience, no audio files =====
// Layered slow pads (Dm - Bb - F - A), a sparse music-box arpeggio, fog/water
// noise swells, and a distant lighthouse bell every other chord. As the lamp
// dies (musicUrgency 0..1) the arpeggio densifies and a low pulse joins in.
let musicGain = null, musicFilter = null, musicUrgency = 0, chordIdx = 0, arpStep = 0;
const CHORDS = [
  { root: 146.83, notes: [146.83, 220.0, 293.66, 349.23] },   // Dm
  { root: 116.54, notes: [116.54, 174.61, 233.08, 293.66] },  // Bb
  { root: 174.61, notes: [174.61, 261.63, 349.23, 440.0] },   // F
  { root: 110.0,  notes: [110.0, 164.81, 220.0, 277.18] },    // A
];
const ARP_SCALE = [587.33, 698.46, 783.99, 880.0, 1046.5, 880.0, 783.99, 698.46]; // D F G A C
const ARP_PATTERN = [0, -1, 2, -1, 4, -1, 3, 2, 0, -1, 5, -1, 4, 3, 2, -1];
let urgencySent = -1;
function setMusicUrgency(u) {
  musicUrgency = Math.max(0, Math.min(1, u));
  // update() calls this every frame while the lamp dies; only touch the audio
  // params when the value actually moves, not 60 times a second.
  if (Math.abs(musicUrgency - urgencySent) < 0.02 && urgencySent >= 0) return;
  urgencySent = musicUrgency;
  if (musicFilter) musicFilter.frequency.setTargetAtTime(750 + musicUrgency * 1400, actx.currentTime, 0.4);
  if (musicGain) musicGain.gain.setTargetAtTime(0.85 + musicUrgency * 0.45, actx.currentTime, 0.4);
}
function padTone(freq, dur, vol, delay = 0) {
  if (!actx) return;
  const t = actx.currentTime + delay;
  for (const detune of [-4, 3]) { // two detuned voices = a breathing pad
    const osc = actx.createOscillator(), g = actx.createGain();
    osc.type = "triangle"; osc.frequency.value = freq; osc.detune.value = detune;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + dur * 0.34);
    g.gain.setValueAtTime(vol, t + dur * 0.62);
    g.gain.linearRampToValueAtTime(0, t + dur);
    osc.connect(g); g.connect(musicFilter); osc.start(t); osc.stop(t + dur + 0.1);
  }
}
function bellTone(freq, vol, delay = 0) { // lighthouse bell: fundamental + inharmonic partials
  if (!actx) return;
  const t = actx.currentTime + delay;
  for (const [mult, gain, dur] of [[1, 1, 3.4], [2.02, 0.45, 2.2], [2.94, 0.22, 1.3], [4.2, 0.1, 0.7]]) {
    const osc = actx.createOscillator(), g = actx.createGain();
    osc.type = "sine"; osc.frequency.value = freq * mult;
    g.gain.setValueAtTime(vol * gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g); g.connect(musicFilter); osc.start(t); osc.stop(t + dur + 0.1);
  }
}
function pluckTone(freq, vol, delay = 0) { // music-box arpeggio note with a soft echo
  if (!actx) return;
  for (const [d, v] of [[delay, vol], [delay + 0.31, vol * 0.32]]) {
    const t = actx.currentTime + d, osc = actx.createOscillator(), g = actx.createGain();
    osc.type = "sine"; osc.frequency.value = freq;
    g.gain.setValueAtTime(v, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.15);
    osc.connect(g); g.connect(musicFilter); osc.start(t); osc.stop(t + 1.3);
  }
}
function scheduleChord() {
  if (!actx || muted || document.hidden) return; // silent tab: schedule nothing
  const chord = CHORDS[chordIdx % CHORDS.length];
  padTone(chord.root / 2, 5.6, 0.055);                       // deep root
  chord.notes.forEach((f, i) => padTone(f, 5.6, 0.026 - i * 0.003, i * 0.22));
  if (chordIdx % 2 === 0) bellTone(293.66, 0.045, 1.1);     // lighthouse bell
  if (musicUrgency > 0.05) {                                 // dying-lamp pulse
    const beats = 4 + Math.round(musicUrgency * 4);
    for (let i = 0; i < beats; i++)
      tone(73.42, 0.16, "sine", 0.05 + musicUrgency * 0.07, 55, i * (4.8 / beats));
  }
  chordIdx++;
}
function scheduleArp() {
  if (!actx || muted || document.hidden) return;
  const idx = ARP_PATTERN[arpStep % ARP_PATTERN.length];
  const sparse = musicUrgency < 0.05 && arpStep % 2 === 1;   // calm: half the notes
  if (idx >= 0 && !sparse) pluckTone(ARP_SCALE[idx], 0.028 + musicUrgency * 0.02);
  arpStep++;
}
function startAmbient() {
  if (!actx || ambientStarted) return; ambientStarted = true;
  musicFilter = actx.createBiquadFilter(); musicFilter.type = "lowpass"; musicFilter.frequency.value = 750;
  musicGain = actx.createGain(); musicGain.gain.value = 0.85;
  musicFilter.connect(musicGain); musicGain.connect(master);
  // Harbor water: brown noise swelling like waves against the pier.
  const len = actx.sampleRate * 4, buf = actx.createBuffer(1, len, actx.sampleRate), data = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) { const white = Math.random() * 2 - 1; last = (last + 0.02 * white) / 1.02; data[i] = last * 3.2; }
  const src = actx.createBufferSource(); src.buffer = buf; src.loop = true;
  const filter = actx.createBiquadFilter(); filter.type = "lowpass"; filter.frequency.value = 420;
  const g = actx.createGain(); g.gain.value = 0.05;
  const lfo = actx.createOscillator(), lfoGain = actx.createGain();
  lfo.frequency.value = 0.09; lfoGain.gain.value = 0.028;
  lfo.connect(lfoGain); lfoGain.connect(g.gain);
  src.connect(filter); filter.connect(g); g.connect(master); src.start(); lfo.start();
  // Fog hiss: faint high noise drifting in and out.
  const fog = actx.createBufferSource(); fog.buffer = buf; fog.loop = true; fog.playbackRate.value = 1.7;
  const fogFilter = actx.createBiquadFilter(); fogFilter.type = "bandpass"; fogFilter.frequency.value = 2400; fogFilter.Q.value = 0.6;
  const fogGain = actx.createGain(); fogGain.gain.value = 0.006;
  const fogLfo = actx.createOscillator(), fogLfoGain = actx.createGain();
  fogLfo.frequency.value = 0.05; fogLfoGain.gain.value = 0.005;
  fogLfo.connect(fogLfoGain); fogLfoGain.connect(fogGain.gain);
  fog.connect(fogFilter); fogFilter.connect(fogGain); fogGain.connect(master); fog.start(); fogLfo.start();
  scheduleChord(); setInterval(scheduleChord, 4800);
  setInterval(scheduleArp, 300);
}
let stepAlt = false;
const sfx = {
  step() { stepAlt = !stepAlt; noiseBurst(0.07, 0.045, stepAlt ? 820 : 980); tone(stepAlt ? 118 : 104, 0.05, "sine", 0.03, 72); },
  bump() { tone(92, 0.13, "triangle", 0.17, 56); noiseBurst(0.07, 0.07, 460); tone(64, 0.1, "sine", 0.1, 48, 0.01); },
  flask() { // glug-glug refill, then a warm chime
    tone(320, 0.13, "sine", 0.12, 190); tone(380, 0.13, "sine", 0.12, 230, 0.14); tone(460, 0.16, "sine", 0.12, 300, 0.28);
    tone(660, 0.2, "sine", 0.13, null, 0.42); tone(990, 0.34, "sine", 0.12, null, 0.5); noiseBurst(0.2, 0.035, 2400, 0.4);
  },
  key() { [1175, 1568, 2093].forEach((f, i) => tone(f, 0.32, "triangle", 0.13, null, i * 0.08)); noiseBurst(0.08, 0.05, 5200, 0.02); },
  door() { // key turns, bolt clunks, copper door creaks open
    noiseBurst(0.05, 0.09, 4200); tone(880, 0.08, "square", 0.04, 660, 0.05);
    tone(140, 0.16, "triangle", 0.18, 82, 0.14); noiseBurst(0.12, 0.09, 600, 0.14);
    tone(196, 0.55, "sawtooth", 0.045, 131, 0.3); tone(392, 0.5, "sawtooth", 0.02, 262, 0.34);
    noiseBurst(0.5, 0.05, 800, 0.3); tone(523, 0.4, "sine", 0.11, null, 0.72); tone(784, 0.45, "sine", 0.09, null, 0.82);
  },
  ping() { // sonar: bright strike, then two fading echoes off the fog
    tone(1047, 0.8, "sine", 0.13, 1568); tone(1568, 0.9, "sine", 0.05, 2093, 0.04);
    tone(1047, 0.6, "sine", 0.05, 1319, 0.34); tone(1047, 0.5, "sine", 0.025, 1175, 0.68);
  },
  current() { noiseBurst(0.38, 0.11, 1500); noiseBurst(0.3, 0.06, 2600, 0.08); tone(392, 0.32, "sine", 0.08, 659); },
  beast() { // full lunge growl
    tone(196, 0.6, "sawtooth", 0.12, 82); tone(208, 0.6, "sawtooth", 0.1, 87, 0.03);
    tone(98, 0.65, "sine", 0.16, 55); noiseBurst(0.5, 0.09, 550);
  },
  beastNear(vol = 0.05) { // distant warning growl as it closes in
    tone(147, 0.7, "sawtooth", vol, 98); tone(155, 0.7, "sawtooth", vol * 0.8, 104, 0.04);
    noiseBurst(0.55, vol * 0.7, 420);
  },
  relic() { // golden harbor relic: bright coin arpeggio over a warm bell
    [1319, 1568, 2093, 2637].forEach((f, i) => tone(f, 0.5, "triangle", 0.12, null, i * 0.07));
    if (actx) bellTone(659, 0.08, 0.1);
    noiseBurst(0.35, 0.03, 8000, 0.15);
  },
  shortcut() { // chains rattle, stone grinds, the gate swings wide
    for (let i = 0; i < 5; i++) noiseBurst(0.05, 0.06, 3600 + i * 500, i * 0.09);
    tone(110, 0.7, "sawtooth", 0.07, 73, 0.15); noiseBurst(0.65, 0.08, 420, 0.15);
    tone(523, 0.5, "sine", 0.1, null, 0.62); tone(784, 0.55, "sine", 0.09, null, 0.74);
  },
  flare() { // flare pistol: pop, rising whistle, bright crackle as it blooms
    noiseBurst(0.09, 0.14, 1800); tone(660, 0.55, "sine", 0.1, 1980, 0.05);
    noiseBurst(0.7, 0.07, 6500, 0.32); tone(1568, 0.8, "triangle", 0.07, 1175, 0.36);
  },
  chalk() { noiseBurst(0.06, 0.05, 3200); noiseBurst(0.05, 0.04, 2600, 0.07); }, // chalk squeak-scratch
  focus(on) { tone(on ? 523 : 784, 0.22, "triangle", 0.09, on ? 784 : 523); }, // beam widens / narrows
  reserve() { // reserve flask glug + warm refill chime
    tone(280, 0.14, "sine", 0.12, 170); tone(340, 0.14, "sine", 0.12, 210, 0.15);
    tone(880, 0.4, "sine", 0.11, null, 0.34);
  },
  ward() { // salt scattered in a ring: hiss, then a low protective hum
    noiseBurst(0.5, 0.08, 5200); tone(196, 0.9, "sine", 0.11, 196, 0.08);
    tone(294, 0.9, "sine", 0.06, 294, 0.08); tone(784, 0.5, "triangle", 0.07, null, 0.2);
  },
  portal() { // mirror portal: rising glassy sweep, then a soft landing chime
    tone(523, 0.5, "sine", 0.1, 1568); tone(784, 0.5, "triangle", 0.07, 2093, 0.06);
    noiseBurst(0.4, 0.05, 7000, 0.05); tone(1319, 0.45, "sine", 0.1, null, 0.42);
  },
  shrine() { // shrine blessing: low bell under a warm major arpeggio
    if (actx) bellTone(392, 0.1, 0.05);
    [523, 659, 784].forEach((f, i) => tone(f, 0.6, "triangle", 0.11, null, 0.08 + i * 0.11));
  },
  den() { // something hatches in the dark: wet crackle + warning growl
    noiseBurst(0.3, 0.1, 900); tone(147, 0.7, "sawtooth", 0.09, 82, 0.12); noiseBurst(0.45, 0.07, 500, 0.15);
  },
  tideGate() { tone(147, 0.5, "triangle", 0.1, 98); noiseBurst(0.45, 0.06, 500); tone(220, 0.4, "sine", 0.05, 165, 0.12); },
  lowOil() { tone(740, 0.18, "square", 0.045); tone(740, 0.18, "square", 0.045, null, 0.22); },
  heartbeat(intensity = 0.5, tickDelay = 0.45) { // lub-dub + a ticking clock between beats
    const v = 0.1 + intensity * 0.16;
    tone(58, 0.14, "sine", v, 40); tone(52, 0.12, "sine", v * 0.75, 38, 0.16);
    noiseBurst(0.03, 0.03 + intensity * 0.05, 3400, tickDelay);
  },
  win() { // level clear: warm chime climb
    [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.6, "triangle", 0.15, null, i * 0.12));
    tone(1319, 0.9, "sine", 0.11, null, 0.5); noiseBurst(0.4, 0.03, 6000, 0.45);
  },
  fanfare() { // final victory: lighthouse bell + full chime fanfare
    if (actx) { bellTone(293.66, 0.16); bellTone(293.66, 0.13, 0.85); bellTone(440, 0.11, 1.7); }
    [523, 659, 784, 1047, 1319, 1568].forEach((f, i) => tone(f, 0.85, "triangle", 0.15, null, 0.15 + i * 0.14));
    [262, 330, 392, 523].forEach(f => tone(f, 1.8, "triangle", 0.07, null, 1.05));
    noiseBurst(0.7, 0.035, 7000, 0.9);
  },
  lose() { // the lamp sputters out, a low boom rolls in, the fog bell tolls
    if (actx && musicGain) { // duck the soundtrack so the death lands hard
      musicGain.gain.setTargetAtTime(0.22, actx.currentTime, 0.15);
      musicGain.gain.setTargetAtTime(0.85, actx.currentTime + 3.2, 0.8);
    }
    for (let i = 0; i < 5; i++) noiseBurst(0.07, 0.17 - i * 0.026, 2800 - i * 420, i * 0.13);
    tone(660, 0.5, "sine", 0.22, 220, 0.1); tone(440, 0.7, "triangle", 0.26, 147, 0.5);
    tone(262, 1.2, "triangle", 0.3, 98, 0.95); noiseBurst(1.5, 0.13, 380, 0.8);
    tone(82, 1.7, "sine", 0.55, 34, 0.95);          // low boom under the fall
    tone(55, 1.9, "sine", 0.42, 30, 1.05);
    noiseBurst(0.5, 0.16, 240, 0.95);
    // Tolling bell straight to master (bellTone's music lowpass buried it).
    [[196, 0.34, 3.6], [396, 0.15, 2.4], [576, 0.07, 1.4]].forEach(([f, v, d]) =>
      tone(f, d, "sine", v, null, 1.45));
    [[147, 0.28, 3.2], [297, 0.12, 2.0]].forEach(([f, v, d]) =>
      tone(f, d, "sine", v, null, 2.35));
  },
};
