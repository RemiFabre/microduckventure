// ============================================================================
// audio: all of the game's sound, synthesized live (no sample files)
// The water ambience, the pooled voices, the noise loops and the reverb are adapted from Abyssal Garden
// (source/src/audio.js), Copyright (c) 2026 Maksymilian Dendura, MIT licence
// (see ref/abyssal-garden/LICENSE and the notice in the game's About).
// ============================================================================
// A fixed Web Audio graph, built on the first click / key / touch and driven by a 10 Hz timer, not the frame loop.
//
//   layers of each medium -> bus of that medium (cross-fade) -> amb (ducked in the petting room) -+
//   speed sound: rush, boost whoosh, sub, rocket roar --------> amb                               +-> out -> limiter -> ceiling
//   one-shots ------------------------------------------------> sfx                             --+
//   the theme of the place (music.js) ----------------------------------------------------------+
// Every bus also has a send to one shared reverb.
import { min, max, pow, exp, abs, clamp, sat, mix } from './math.js';
import { createMusic } from './music.js';

const VOL = 0.78;        // master level, as in the original
const FADE = 0.2;        // time constant of the medium cross-fade (95 % done after 0.6 s)
const ROOM = 0.35;       // ambience level in the petting room
const BED = 0.7;         // ambience level under the music (-3 dB)
const DUCK = { ring: 0.35, trail: 0.8, pickup: 0.9, door: 0.5, chirp: 0.25 }; // these turn the music down for so many seconds
const LEAD = 0.02;       // one-shots start this far ahead: with 'balanced' the clock moves in steps of about 20 ms, and a
                         // note whose start is already past when it is made loses its fade-in (a click)
const MAX_VOICES = 64;   // throwaway sources alive at once; one-shots beyond that are dropped
const NOTES = [0, 2, 5, 7, 9, 12, 14, 17, 19]; // D major pentatonic, in semitones above A4
const TUNE = [293.66, 329.63, 392, 440, 523.25, 587.33, 659.26, 783.99, 880]; // C major pentatonic, D4 to A5: the key of the ring notes
const ARP = [587.33, 659.26, 739.99, 880, 987.77, 1174.66]; // D5 E5 F#5 A5 B5 D6

// own random stream: playing a sound must not shift the shared one that builds the world
let seed = 0x5EA5011D;
const rnd = () => {
  seed = (seed + 0x6D2B79F5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const rr = (a, b) => a + (b - a) * rnd();
// the tune draws from a stream of its own, so the water's random events stay exactly what they were
let seedT = 0x7D0C4;
const rt = (a, b) => { seedT = (Math.imul(seedT, 1664525) + 1013904223) | 0; return a + (b - a) * ((seedT >>> 0) / 4294967296); };
const num = (x, d) => (Number.isFinite(x) ? x : d);

function buildGraph(ac, ambience) {
  const sr = ac.sampleRate;
  // node of class C with options o, connected to every node / param in `to`; sources start at once
  const N = (C, o, ...to) => { const n = new C(ac, o); for (const d of to) n.connect(d); if (n.start) n.start(); return n; };
  const G = (gain, ...to) => N(GainNode, { gain }, ...to);
  const BQ = (type, frequency, Q, ...to) => N(BiquadFilterNode, { type, frequency, Q }, ...to);
  const lfo = (frequency, depth, to) => N(OscillatorNode, { frequency }, G(depth, to));
  const noise = (secs, f) => { const n = sr * secs | 0, b = new AudioBuffer({ length: n, numberOfChannels: 2, sampleRate: sr }); f(b.getChannelData(0), n); f(b.getChannelData(1), n); return b; };
  // seamless brown noise loop (the end cross-fades into the start)
  const brown = noise(11, (d, n) => { for (let i = 0, b = 0; i < n + 4096; i++) { b = (b + 0.02 * (rnd() * 2 - 1)) / 1.02; if (i < n) d[i] = b * 3.5; else { const k = (i - n) / 4096; d[i - n] = d[i - n] * k + b * 3.5 * (1 - k); } } });
  // white noise needs no cross-fade; used for wind, whoosh and splashes
  const white = noise(5, (d, n) => { for (let i = 0; i < n; i++) d[i] = rnd() * 2 - 1; });
  // reverb impulse: noise that fades out and gets darker, the same curve as before cut at 3 s (it was 5 s: its last 2 s
  // were under -45 dB, inaudible, and the convolution, about 60 % of the whole graph's work, took 8 % more for them)
  const ir = noise(3, (d, n) => { for (let i = 0, b = 0; i < n; i++) { const t = i / sr; b += (rnd() * 2 - 1 - b) * (0.04 + 0.5 * exp(-t * 2)); d[i] = b * (1 - exp(-t * 30)) * exp(-t * 1.5) * (1 - t / 5) * min(1, (n - i) / (0.2 * sr)); } });

  const curve = new Float32Array(4097);
  for (let i = 0; i < 4097; i++) { const x = i / 2048 - 1, a = abs(x); curve[i] = a < 0.7 ? x : Math.sign(x) * (0.7 + 0.19 * Math.tanh((a - 0.7) / 0.19)); }
  const sink = typeof navigator !== 'undefined' && navigator.webdriver ? G(0, ac.destination) : ac.destination;
  const master = N(WaveShaperNode, { curve, oversample: '4x' }, sink);
  const lim = N(DynamicsCompressorNode, { threshold: -6, knee: 6, ratio: 20, attack: 0.003, release: 0.3 }, master);
  const out = G(0, BQ('highpass', 25, 0.707, lim)), wet = N(ConvolverNode, { buffer: ir }, out);
  const amb = G(ambience, out), ambWet = G(ambience, wet);
  const sfx = G(1, out), sfxWet = G(1, wet);
  const bus = () => ({ d: G(0, amb), w: G(0, ambWet) });
  const W = bus(), A = bus(), S = bus();

  const loop = (buffer, playbackRate, ...to) => N(AudioBufferSourceNode, { buffer, loop: true, playbackRate }, ...to);
  // chord of slowly beating pairs of slightly detuned sines
  const chord = (freqs, level, slope, to) => freqs.forEach((f, i) => { const g = G(level - i * slope, to); N(OscillatorNode, { frequency: f }, g); N(OscillatorNode, { frequency: f + rr(0.03, 0.11) }, g); });

  // ---- water: the Abyssal Garden layers
  const rum = G(0.34, W.d); loop(brown, 1, BQ('lowpass', 150, 0.7, rum)); lfo(0.07, 0.11, rum.gain); lfo(0.113, 0.08, rum.gain);
  // surface wash, shared with the air (the sea heard from above); the same noise at another speed also feeds the rush
  const washW = G(0.25, W.d), washA = G(0, A.d), wave = G(1, washW, washA);
  const rush = G(0, amb), rushF = BQ('bandpass', 300, 0.9, rush);
  loop(brown, 0.63, BQ('bandpass', 420, 0.5, wave), rushF); lfo(0.09, 0.3, wave.gain); lfo(0.151, 0.25, wave.gain);
  chord([73.42, 110, 164.81, 246.94, 369.99], 0.022, 0.003, G(1, W.d, G(1.5, W.w)));

  const wind = G(0, A.d), gust = G(1, wind), windF = BQ('bandpass', 280, 0.6, BQ('lowpass', 900, 0.5, gust));
  loop(brown, 0.83, windF); lfo(0.07, 0.17, gust.gain); lfo(0.17, 0.12, gust.gain); lfo(0.11, 50, windF.frequency);
  const pad = G(0.7, A.d, G(1.2, A.w)); chord([65.41, 130.81, 196, 261.63, 329.63, 392], 0.013, 0.002, pad); lfo(0.043, 0.3, pad.gain);

  // ---- space: deep slow drone and a faint radio-like shimmer
  const deep = G(0.5, S.d, G(0.6, S.w)); chord([36.71, 55, 73.42, 110.0], 0.05, 0.009, deep); lfo(0.05, 0.15, deep.gain);
  const radio = G(0.03, S.d, G(0.8, S.w)); loop(white, 0.37, BQ('bandpass', 2300, 14, radio)); lfo(0.23, 0.02, radio.gain); lfo(3.7, 0.012, radio.gain);

  // ---- speed: whoosh and sub follow boost, the roar belongs to the jet
  const whoosh = G(0, amb), whooshF = BQ('bandpass', 300, 0.8, whoosh); loop(white, 0.91, whooshF);
  const sub = G(0, amb), subF = N(OscillatorNode, { frequency: 38 }, sub);
  const sub2 = N(OscillatorNode, { frequency: 76 }, G(0.3, sub)); // an octave up, so small speakers have something to play
  const roar = G(0, amb), flut = G(1, roar), roarF = BQ('lowpass', 300, 0.8, flut);
  loop(brown, 1.7, roarF); lfo(6.3, 0.06, flut.gain); lfo(0.83, 0.1, flut.gain); lfo(10.7, 0.03, flut.gain);

  // ---- pooled voices for the random events: oscillator -> envelope -> pan -> dry + reverb
  const pool = (n, b, dry, send, type) => Array.from({ length: n }, () => { const p = N(StereoPannerNode, {}, G(dry, b.d), G(send, b.w)), g = G(0, p); return { p, g, o: N(OscillatorNode, { type }, g) }; });
  const bub = pool(4, W, 1, 0.12), chime = pool(3, W, 1, 1.2), whale = pool(2, W, 1, 2, 'triangle');
  const gull = pool(4, A, 0.35, 1.6, 'triangle'), ping = pool(4, S, 0.5, 3);
  // the tune's voices: a sine with a little octave and twelfth, like a soft music box
  const tune = pool(8, A, 1, 0.7), soft = new PeriodicWave(ac, { real: [0, 0, 0, 0], imag: [0, 1, 0.14, 0.04] });
  for (const v of tune) v.o.setPeriodicWave(soft);
  // one note: pitch glides f0 -> f1 over dur, level rises to vol in att then dies away
  const play = (vs, t, f0, f1, dur, vol, att, pan = rr(-0.7, 0.7)) => {
    const v = vs.shift(), f = v.o.frequency, g = v.g.gain; vs.push(v);
    v.p.pan.setValueAtTime(pan, t);
    f.setValueAtTime(f0, t); f.exponentialRampToValueAtTime(f1, t + dur);
    g.setValueAtTime(0, t); g.linearRampToValueAtTime(vol, t + att); g.setTargetAtTime(0, t + att, (dur - att) / 5);
  };

  // ---- 10 Hz update
  const T0 = ac.currentTime;
  const next = { bub: T0 + 1.5, chime: T0 + 5, whale: T0 + 12, gull: T0 + 3, ping: T0 + 2, tune: T0 + 1.5 };
  let last = T0, heat = 0, held = 99, wasB = 0;
  const to = (param, value, tau) => param.setTargetAtTime(value, ac.currentTime, tau);
  // true when the event is due; while its medium is away the event is pushed back, so nothing piles up
  const due = (k, on, t) => { if (!on) { next[k] = max(next[k], t + rr(0.6, 2.5)); return false; } return t > next[k]; };

  // ---- the tune: phrases of 3 to 6 notes, in pairs. The first of a pair ends on E or G (open), the second takes its
  // rhythm again and comes home to C. A phrase is built backwards from its last note, mostly by neighbouring steps.
  let phrase = [], beats = [], answer = false, panT = 0;
  const compose = () => {
    if (!answer) { beats = []; for (let n = 3 + (rt(0, 4) | 0); n--;) beats.push([1, 1, 1, 1.5, 2][rt(0, 5) | 0]); }
    let i = answer ? 4 : [1, 2, 2, 6][rt(0, 4) | 0], dir = rt(0, 1) < 0.5 ? 1 : -1;
    phrase = beats.map((b, n) => {
      const note = { f: TUNE[i], b, end: n === 0 };
      if (rt(0, 1) < 0.35) dir = -dir;
      const d = rt(0, 1) < 0.85 ? 1 : 2; if (i + dir * d < 0 || i + dir * d > 8) dir = -dir; i += dir * d;
      return note;
    }).reverse();
    panT = rt(-0.35, 0.35);
  };
  // one note at a time, so it stops at once when the duck dives or enters the room; notes are placed up to 0.2 s ahead
  const sing = (on, now, k) => {
    if (!on) { phrase = []; answer = false; next.tune = max(next.tune, now + 1.5); return; }
    if (next.tune > now + 0.2) return;
    if (!phrase.length) compose();
    const n = phrase.shift(), at = max(next.tune, now + 0.05), beat = 0.52 - 0.14 * k;
    play(tune, at, n.f, n.f, n.end ? 3.4 : 2.6, rt(0.04, 0.05) * (n.end ? 0.85 : 1), 0.02, panT + rt(-0.1, 0.1));
    if (!n.end) next.tune = at + n.b * beat;
    else { next.tune = at + 0.8 + (answer ? rt(3.5, 6) : rt(2, 3.2)) * (1 - 0.2 * k); next.tune = max(next.tune, at + 2.8); answer = !answer; }
  };

  // ---- the music: built the first time it is wanted, so with the option off nothing here changes
  let mus = null, bedK = 1;
  const update = (s, music = false) => {
    if (music && !mus) mus = createMusic(ac, { out, wet, noise: white });
    if (mus) mus.update(s, music);
    const now = ac.currentTime, t = now + 0.05, dt = min(now - last, 0.5); last = now;
    const med = s.medium === 'air' || s.medium === 'space' ? s.medium : 'water';
    const water = med === 'water', air = med === 'air', space = med === 'space';
    const v = max(0, num(s.speed, 0)), boost = sat(num(s.boost, 0)), depth = num(s.depth, water ? 20 : -40);
    const under = mus && mus.id ? BED + (1 - BED) * boost : 1; // under the music, but a boost keeps its full roar
    const room = s.mode === 'room', jet = s.mode === 'jet', live = !room;
    for (const [b, on] of [[W, water], [A, air], [S, space]]) { to(b.d.gain, on ? bedK : 0, FADE); to(b.w.gain, on ? bedK : 0, FADE); }
    // (while the jingle of leaving the Earth sings, everything of the bed and of speed steps out: the melody alone)
    const pure = !!(mus && (mus.pure || mus.id === 'wampo')),   // (and the lake's lullaby)
    bedLv = pure ? 0 : ambience * (room ? ROOM : under), bedT = pure ? 0.6 : FADE;
    to(amb.gain, bedLv, bedT); to(ambWet.gain, bedLv, bedT);
    if (air) to(pad.gain, music ? 0.2 : 0.7, 0.8); // the theme brings its own chords

    // speed, 0..1 of the top speed of the medium: quiet at cruise, big at boost
    const k = sat(v / (water ? 45 : air ? 160 : 3000));
    const push = pow(k, water ? 1.7 : air ? 1.5 : 0.8);
    // out of the water a boost is an onset that settles: `fresh` is 1 when Shift goes down, 0.06 two seconds later
    held = boost > wasB + 0.1 ? 0 : held + dt; wasB = boost;
    const fresh = exp(-held / 0.7);
    to(rush.gain, live ? push * (water ? 1.1 : air ? 0.07 + 0.37 * fresh : 0.1 + 0.2 * fresh) : 0, 0.22);
    to(rushF.frequency, water ? 220 + v * 14 : air ? 170 + 50 * k + 280 * fresh : 110 + k * 380, 0.22);
    // wind: always a breeze, a little fuller and lower with speed, to leave the tune its room
    to(wind.gain, 0.2 + 0.12 * push, 0.4); to(windF.frequency, 250 - 60 * k, 0.4);
    // boost under water: the whoosh keeps climbing for about 3 s while the boost is held
    heat += (boost - heat) * (1 - exp(-dt / (boost > heat ? 1.1 : 0.35)));
    const b = live ? boost : 0, thin = space ? 0.45 : 1;
    to(whoosh.gain, water ? 0.16 * b * (0.6 + 0.4 * heat) : b * thin * (0.004 + 0.14 * fresh), b > 0 ? 0.12 : 0.25);
    to(whooshF.frequency, water ? 260 + 700 * boost + 900 * heat : 380 + 700 * fresh, 0.18);
    const low = water ? heat : fresh; // the sub's pitch: rises under water, sinks back elsewhere
    to(sub.gain, water ? 0.17 * b * (0.5 + 0.5 * heat) : b * (0.03 + 0.13 * fresh), b > 0 ? 0.18 : 0.3);
    to(subF.frequency, 38 + 14 * low, 0.25); to(sub2.frequency, 76 + 28 * low, 0.25);
    to(roar.gain, jet ? 0.04 + boost * (0.12 + 0.4 * fresh) : 0, 0.18); to(roarF.frequency, 160 + boost * (100 + 400 * fresh), 0.25);

    // the sea surface: heard from below (as the original) and, fading with altitude, from above
    const near = clamp(1 - depth / 30, 0, 1); to(washW.gain, 0.25 + 0.55 * near * near, 0.5);
    to(washA.gain, 0.05 + 0.27 * exp(-max(0, -depth) / 45), 0.5);

    if (due('bub', water && live, t)) { // a burst of 1-6 bubbles: short rising blips, smaller bubbles higher and shorter
      let tt = t;
      for (let n = 1 + rnd() * rnd() * 6 | 0; n--;) { const f = rr(380, 1300); play(bub, tt, f, f * rr(1.4, 2.2), 0.05 + 40 / f, rr(0.03, 0.08), 0.006); tt += rr(0.07, 0.2); }
      next.bub = tt + rr(0.5, 5);
    }
    if (due('chime', water && live, t)) { const f = 440 * pow(2, NOTES[rnd() * 9 | 0] / 12); play(chime, t, f, f, 5, rr(0.02, 0.04), 0.03); next.chime = t + rr(2.5, 9); }
    if (due('whale', water && live, t)) { // a phrase of 2-3 slow glides
      let tt = t;
      for (let n = 2 + rnd() * 2 | 0; n--;) { const f = rr(170, 380), d = rr(1.6, 3.2); play(whale, tt, f, f * rr(0.6, 1.7), d, 0.08, d * 0.4); tt += d * 0.8; }
      next.whale = tt + rr(20, 50);
    }
    sing(false, now, k); // (the older random tune of the air is retired: the themes replace it, and Music off means no tune at all)
    if (due('gull', air && live && depth > -400, t)) { // a far bird: 2-4 falling cries from one direction, each a little lower and softer
      let tt = t, f = rr(1250, 1750), a = rr(0.012, 0.022); const pan = rr(-0.8, 0.8);
      for (let n = 2 + rnd() * 3 | 0; n--;) { const d = rr(0.2, 0.34); play(gull, tt, f, f * rr(0.58, 0.72), d, a, 0.04, pan); tt += d + rr(0.03, 0.12); f *= 0.95; a *= 0.85; }
      next.gull = tt + rr(20, 50);
    }
    if (due('ping', space && live, t)) { const f = 880 * pow(2, NOTES[rnd() * 9 | 0] / 12); play(ping, t, f, f * 0.998, 4, rr(0.02, 0.04), 0.008); next.ping = t + rr(2.5, 8); }
  };

  // ---- one-shots: throwaway sources, stopped and released
  let voices = 0;
  const run = (n, t, dur, tail, offset) => {
    voices++; n.onended = () => { voices--; n.disconnect(); for (const x of tail) x.disconnect(); };
    offset === undefined ? n.start(t) : n.start(t, offset); n.stop(t + dur + 0.03);
  };
  const env = (g, t, dur, vol, att) => { g.setValueAtTime(0, t); g.linearRampToValueAtTime(vol, t + att); g.exponentialRampToValueAtTime(vol * 0.002, t + dur); g.linearRampToValueAtTime(0, t + dur + 0.02); };
  const send = (g, reverb, tail) => { g.connect(sfx); if (reverb) { const s = G(reverb, sfxWet); g.connect(s); tail.push(s); } };
  const tone = (t, type, f0, f1, dur, vol, att, reverb = 0) => {
    const g = G(0), tail = [g], o = new OscillatorNode(ac, { type, frequency: f0 }); o.connect(g); send(g, reverb, tail);
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    env(g.gain, t, dur, vol, att); run(o, t, dur, tail);
  };
  const burst = (t, type, f0, f1, Q, dur, vol, att, reverb = 0) => {
    const g = G(0), f = BQ(type, f0, Q, g), tail = [g, f], n = new AudioBufferSourceNode(ac, { buffer: white, loop: true }); n.connect(f); send(g, reverb, tail);
    f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    env(g.gain, t, dur, vol, att); run(n, t, dur, tail, rr(0, 4));
  };
  // one duck syllable: a saw with FM at half its pitch, through two "beak" formants. The pitch moves in
  // small steps instead of a smooth glide: that is what makes it a robot.
  const syllable = (t, f0, f1, dur, vol, open) => {
    const g = G(0), tail = [g], a = BQ('bandpass', 1050 * open, 4, g), h = G(0.7, g), b = BQ('bandpass', 2450 * open, 6, h), body = G(0.16, g);
    const o = new OscillatorNode(ac, { type: 'sawtooth', frequency: f0 }), m = new OscillatorNode(ac, { frequency: f0 / 2 }), d = G(0, o.frequency);
    o.connect(a); o.connect(b); o.connect(body); m.connect(d); send(g, 0.12, tail); tail.push(a, b, h, body);
    const steps = max(3, Math.round(dur / 0.02));
    for (let i = 0; i <= steps; i++) { const f = f0 * pow(f1 / f0, i / steps), at = t + dur * i / steps; o.frequency.setValueAtTime(f, at); m.frequency.setValueAtTime(f / 2, at); }
    d.gain.setValueAtTime(f0 * 0.55, t); d.gain.linearRampToValueAtTime(f0 * 0.12, t + dur);
    a.frequency.setValueAtTime(700 * open, t); a.frequency.linearRampToValueAtTime(1150 * open, t + dur * 0.3); a.frequency.linearRampToValueAtTime(850 * open, t + dur);
    env(g.gain, t, dur, vol, 0.008); run(o, t, dur, tail); run(m, t, dur, [d]);
  };

  const shots = {
    boostKick(t) {
      tone(t, 'sine', 165, 44, 0.32, 0.62, 0.004);
      burst(t, 'lowpass', 1400, 200, 0.7, 0.09, 0.3, 0.002);
      burst(t + 0.02, 'bandpass', 320, 4200, 1.1, 0.6, 0.34, 0.22, 0.1);
      tone(t + 0.02, 'triangle', 110, 440, 0.5, 0.1, 0.16);
    },
    // (shift, in semitones: under water the jingle is in D, as the chimes there; out of the water in C, the key of the
    // rings and of the air's tune: main.js passes -2)
    pickup(t, shift = 0) {
      const key = pow(2, (+shift || 0) / 12);
      ARP.forEach((f0, i) => {
        const f = f0 * key;
        const at = t + i * 0.085, end = i === ARP.length - 1, d = end ? 1.05 : 0.5;
        tone(at, 'sine', f, f, d, 0.19, 0.005, 0.7); tone(at, 'sine', f * 2, f * 2, d * 0.6, 0.07, 0.004, 0.5); tone(at, 'triangle', f * 3, f * 3, d * 0.25, 0.025, 0.003);
      });
      tone(t + 0.425, 'sine', 293.66 * key, 293.66 * key, 1, 0.1, 0.02, 0.4);
    },
    splash(t, strength = 1) {
      const s = sat(num(strength, 1)), a = 0.25 + 0.75 * s;
      burst(t, 'bandpass', 4200, 420, 0.7, 0.35 + 0.45 * s, 0.6 * a, 0.004, 0.25);
      burst(t, 'lowpass', 420, 90, 0.8, 0.3 + 0.2 * s, 0.8 * a, 0.006);
      burst(t + 0.12, 'highpass', 5200, 2600, 0.5, 0.5 + 0.5 * s, 0.09 * a, 0.12, 0.2); // spray falling back
      let at = t + 0.16;
      for (let n = 3 + Math.round(4 * s); n--;) { const f = rr(420, 1300); tone(at, 'sine', f, f * rr(1.5, 2.2), 0.05 + 40 / f, rr(0.06, 0.12) * a, 0.005, 0.15); at += rr(0.04, 0.11); }
    },
    step(t, strength = 1) {
      const a = 0.2 + 0.8 * sat(num(strength, 1)), p = rr(0.9, 1.12);
      tone(t, 'sine', 120 * p, 55 * p, 0.12, 0.3 * a, 0.004);
      burst(t, 'lowpass', 900 * p, 260, 0.6, 0.1, 0.28 * a, 0.006);
      burst(t + 0.025, 'bandpass', 1900 * p, 1200, 0.8, 0.09, 0.035 * a, 0.02); // grains of sand
    },
    quack(t, pitch = 1, mood = 0) {
      const p = clamp(num(pitch, 1), 0.4, 2.5), m = clamp(num(mood, 0), -1, 1), f = 430 * p * rr(0.98, 1.02), up = max(m, 0), low = max(-m, 0);
      const open = clamp(pow(p, 0.35), 0.75, 1.4), d1 = 0.1 + 0.05 * low, d2 = 0.15 - 0.02 * up + 0.16 * low;
      syllable(t, f * 1.18, f * mix(0.92, 0.8, low), d1, 0.9, open);
      syllable(t + d1 + 0.035 + 0.04 * low, f * (1.12 + 0.3 * up - 0.2 * low), f * (0.72 + 0.28 * up - 0.18 * low), d2, 1.05 - 0.2 * low, open * (1 + 0.1 * up - 0.12 * low));
      if (m > 0.4) syllable(t + d1 + d2 + 0.065, f * 1.35, f * 1.62, 0.07, 0.65 * m, open * 1.12); // happy: a little flick up at the end
    },
    chirp(t) { tone(t, 'sine', 980, 1500, 0.07, 0.28, 0.004, 0.12); tone(t + 0.075, 'sine', 1320, 2100, 0.09, 0.28, 0.004, 0.2); },
    // a ring threaded: one bell note of a rising scale (f in Hz), brighter in the air
    ring(t, f = 523.25, air = 0) {
      const p = clamp(num(f, 523.25), 200, 4200);
      tone(t, 'sine', p, p, 0.55, 0.2, 0.004, 0.6); tone(t, 'sine', p * 2.01, p * 2.01, 0.3, 0.07, 0.003, 0.4); tone(t, 'triangle', p * 3.02, p * 3.02, 0.12, 0.03, 0.002);
      burst(t, 'bandpass', air ? 5200 : 2600, air ? 9000 : 5200, 1.2, 0.14, 0.05, 0.004, 0.1);
    },
    // the sonar: one quiet round note in the reverb, and a softer one back when creatures are near
    sonar(t, echo = 0) {
      tone(t, 'sine', 880, 862, 1.3, 0.1, 0.012, 1.1); tone(t, 'sine', 1760, 1730, 0.5, 0.018, 0.008, 0.8);
      if (echo) { tone(t + 0.62, 'sine', 1174.66, 1160, 1, 0.045, 0.03, 1.2); tone(t + 0.86, 'sine', 1174.66, 1160, 0.8, 0.018, 0.03, 1.2); }
    },
    // a whole trail threaded: the scale runs up and rings out
    trail(t) {
      [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98].forEach((f, i) => { const at = t + i * 0.055; tone(at, 'sine', f, f, i === 5 ? 1.1 : 0.4, 0.15, 0.004, 0.7); tone(at, 'sine', f * 2, f * 2, 0.25, 0.04, 0.003, 0.4); });
      burst(t + 0.3, 'highpass', 6000, 9000, 0.6, 0.7, 0.04, 0.05, 0.3);
    },
    // a giant foot flattens something: a soft thump, a squeak of air, a clatter for a crowd of things
    squash(t, n = 1) {
      const k = clamp(num(n, 1), 1, 6);
      tone(t, 'sine', 95, 38, 0.3, 0.55, 0.004); burst(t, 'lowpass', 700, 160, 0.7, 0.16, 0.4, 0.004);
      tone(t + 0.03, 'triangle', 620, 190, 0.16, 0.16, 0.006, 0.1);
      for (let i = 1; i < k; i++) { const at = t + 0.05 + i * rr(0.03, 0.06), f = rr(240, 520); tone(at, 'triangle', f, f * 0.55, 0.09, 0.07, 0.004); }
    },
    // ...and it springs back: a rubbery boing that wobbles out
    boing(t, n = 1) {
      const k = clamp(num(n, 1), 1, 5);
      for (let i = 0; i < k; i++) {
        const at = t + i * rr(0.09, 0.22), f = rr(170, 260) * (1 + 0.12 * i);
        tone(at, 'sine', f, f * 2.1, 0.11, 0.2, 0.006, 0.15); tone(at + 0.1, 'sine', f * 2.1, f * 1.5, 0.3, 0.14, 0.01, 0.25);
        tone(at + 0.1, 'triangle', f * 4.2, f * 3, 0.12, 0.03, 0.005);
      }
    },
    door(t) { for (const [i, f] of [440, 587.33].entries()) { const at = t + i * 0.17; tone(at, 'sine', f, f, 0.9, 0.2, 0.012, 0.7); tone(at, 'sine', f * 2.01, f * 2.01, 0.45, 0.05, 0.008, 0.4); } },
  };
  return { out, master, update, shots, setBed: (on) => { bedK = on ? 1 : 0; }, theme: () => (mus ? mus.name : null), jingling: () => !!(mus && mus.jingling), pure: () => !!(mus && mus.pure), duck: (secs) => { if (mus) mus.duck(secs); }, full: () => voices > MAX_VOICES };
}

// createAudio(getState, { contextFactory, ambience })
//   contextFactory: returns the BaseAudioContext to build on (an OfflineAudioContext for the tests: then no timer
//   runs and the caller drives tick() itself). ambience: 0..1, level of everything but the one-shots.
export function createAudio(getState, { contextFactory, ambience = 1 } = {}) {
  let ac = null, g = null, muted = false, asked = -1e9, state = {}, music = true, bed = true;
  const offline = () => !ac.resume || !!ac.startRendering;
  const hidden = () => typeof document !== 'undefined' && document.hidden;
  const quiet = (p) => { if (p && p.catch) p.catch(() => {}); }; // the browser may refuse until a real gesture
  const resume = () => { try { if (ac && !offline() && ac.state !== 'running' && ac.state !== 'closed' && !hidden()) quiet(ac.resume()); } catch { /* next gesture */ } };
  const tick = () => {
    if (!g || (!offline() && ac.state !== 'running')) return;
    try { state = (getState && getState()) || state; } catch { /* keep the last state */ }
    g.update(state, music && ambience > 0);
  };
  const level = (tau) => { if (g) g.out.gain.setTargetAtTime(muted ? 0 : VOL, ac.currentTime, tau); };

  const api = {
    prepare() {
      if (g) return true;
      try {
        // ('balanced', not 'interactive': buffers of about 20 ms instead of the smallest the system allows, 3 to 10 ms.
        // A busy computer that is a little late on the sound then waits instead of crackling; effects come about 10 ms later.)
        ac = ac || (contextFactory ? contextFactory() : new AudioContext({ latencyHint: 'balanced' }));
        g = buildGraph(ac, ambience); g.setBed(bed); level(0.3);
        if (!offline()) setInterval(tick, 100);
        return true;
      } catch (e) { g = null; console.warn('audio: not started', e); return false; }
    },
    start() {
      asked = performance.now();
      if (!api.prepare()) return;
      resume();
    },
    context: () => ac,
    get out() { return g ? g.out : null; },       // connect other sounds here
    get master() { return g ? g.master : null; }, // last node before the speakers, for meters
    get muted() { return muted; },
    setMuted(m) { muted = !!m; level(0.08); },
    toggleMute() { api.setMuted(!muted); return muted; },
    setAmbience(on) { bed = !!on; if (g) g.setBed(bed); },   // the background sounds of each place (sea, wind, space), apart from the music
    get ambienceOn() { return bed; },
    setMusic(on) { music = !!on; },               // the themes of music.js; off = the ambience and the older soft tune
    get musicOn() { return music; },
    music: () => (g ? g.theme() : null),          // name of the theme playing, or null
    jingling: () => (g ? g.jingling() : false),    // the jingle of leaving the Earth is singing
    pure: () => (g ? g.pure() : false),            // ... and the bed has stepped out under it
    tick,
  };
  // one-shots: silent before start(), on a hidden page, or when the browser keeps the context suspended
  // (except in the second after a gesture, when it is about to run), so sounds never pile up
  for (const name of ['boostKick', 'pickup', 'splash', 'step', 'quack', 'chirp', 'door', 'squash', 'boing', 'ring', 'trail', 'sonar']) {
    api[name] = (...args) => {
      if (!g || g.full()) return;
      if (!offline() && (hidden() || (ac.state !== 'running' && performance.now() - asked > 1000))) return;
      try { g.shots[name](ac.currentTime + LEAD, ...args); if (DUCK[name]) g.duck(DUCK[name]); } catch (e) { console.warn('audio: ' + name, e); }
    };
  }
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if (!ac || offline()) return; if (hidden()) quiet(ac.suspend()); else resume(); });
  return api;
}
