export const THEMES = {
  water: {
    name: 'Kelp Lullaby', key: 'D major', scale: 'D E F# G A B C#', bpm: 86, bar: 12, beat: 3, vol: 1,
    chords: 'D Bm G A  D F#m G A/D  G D Em A  D Bm G/A D',
    lead: ['A4:2 B4:1 F#5:3 E5:2 D5:1 -:3', 'B4:2 D5:1 F#5:2 E5:1 B4:3 -:3', 'B4:2 D5:1 G5:3 F#5:2 D5:1 B4:3', 'C#5:2 E5:1 A5:5 -:4',
      'A5:2 F#5:1 E5:3 F#5:2 D5:1 -:3', 'C#5:2 E5:1 F#5:2 E5:1 C#5:3 -:3', 'B4:2 D5:1 G5:3 F#5:2 E5:1 D5:3', 'E5:2 C#5:1 D5:6 -:3',
      'B5:5 A5:1 G5:3 D5:3', 'A5:5 G5:1 F#5:3 -:3', 'G5:5 F#5:1 E5:3 B4:3', 'C#5:2 E5:1 G5:3 F#5:2 E5:1 -:3',
      'A4:2 B4:1 F#5:3 E5:2 D5:1 -:3', 'B4:2 D5:1 F#5:2 A5:1 B5:3 -:3', 'B4:2 D5:1 G5:3 F#5:2 C#5:1 E5:3', 'D5:6 -:6'],
    bass: '0:3 -:2 2:1 3:3 2:3', arp: '-:2 1:1 -:2 2:1 -:2 4:1 -:2 2:1', tick: '.....x.....x',
    L: { wave: 'soft', vol: 0.085, att: 0.012, sus: 0.45, tau: 0.22, rel: 0.05, gate: 0.96, lp: 2400 }, B: { vol: 0.085, gate: 0.85, lp: 900 }, A: { wave: 'soft', vol: 0.026, gate: 1.6, lp: 2000 }, T: 0.010, echo: 0.3, echoSteps: 2, wet: 0.5,
  },
  boat: {
    name: 'Barnacle Skip', key: 'C major', scale: 'C D E F G A B', bpm: 126, bar: 16, beat: 4, vol: 1.8,
    chords: 'C F C/G G  C F Dm/G C  Am F C/G G  C F Dm/G C',
    lead: ['G4:3 E5:1 C5:3 G4:1 C5:3 D5:1 E5:4', 'F5:3 E5:1 D5:3 C5:1 A4:4 -:4', 'G4:3 C5:1 E5:3 G5:1 D5:3 B4:1 D5:4', 'B4:3 D5:1 F5:3 D5:1 G5:4 -:4',
      'G4:3 E5:1 C5:3 G4:1 C5:3 D5:1 E5:4', 'A5:3 G5:1 F5:3 D5:1 C5:4 -:4', 'D5:3 F5:1 A5:3 F5:1 G5:3 D5:1 B4:4', 'C5:3 G4:1 C5:4 -:8',
      'A5:4 E5:2 A5:2 G5:3 E5:1 C5:4', 'F5:4 C5:2 F5:2 E5:3 D5:1 C5:4', 'G5:4 E5:2 G5:2 F5:3 D5:1 B4:4', 'D5:3 E5:1 F5:3 G5:1 A5:3 B5:1 G5:4',
      'G4:3 E5:1 C5:3 G4:1 C5:3 D5:1 E5:4', 'A5:3 G5:1 F5:3 D5:1 C5:4 -:4', 'D5:3 F5:1 A5:3 F5:1 G5:3 D5:1 B4:4', 'C5:3 E5:1 G5:3 E5:1 C5:4 -:4'],
    bass: '0:3 -:5 2:3 -:5', arp: '-:4 4:2 -:6 4:2 -:2', tick: '....x..x....x..x',
    L: { wave: 'pulse', vol: 0.066, att: 0.006, sus: 0.4, tau: 0.09, rel: 0.03, gate: 0.8, lp: 2600 }, B: { vol: 0.095, gate: 0.9, lp: 900 }, A: { wave: 'pulse', vol: 0.028, gate: 0.8, lp: 1800 }, T: 0.016, echo: 0.12, echoSteps: 3, wet: 0.25,
  },
  sky: {
    name: 'Open Wings', key: 'C Lydian', scale: 'C D E F# G A B', bpm: 132, bar: 8, beat: 2, vol: 1.3,
    chords: 'C D Em D  C D G G  Am Em C D  Am Em D D',
    lead: ['E5:2 G5:1 B5:5', 'F#5:2 A5:1 D6:5', 'B5:3 A5:1 G5:4', 'A5:2 F#5:2 D5:4', 'E5:2 G5:1 B5:5', 'A5:2 B5:1 D6:5', 'B5:3 A5:1 G5:2 D5:2', 'E5:2 G5:4 -:2',
      'C6:4 B5:2 A5:2', 'B5:4 G5:2 E5:2', 'G5:2 A5:2 G5:2 E5:2', 'F#5:4 A5:2 -:2', 'C6:4 B5:2 A5:2', 'B5:4 G5:2 B5:2', 'A5:2 B5:2 A5:2 F#5:2', 'D5:4 E5:2 D5:2'],
    bass: '0:5 2:1 3:2', arp: '0:1 2:1 3:1 4:1 3:1 4:1 2:1 3:1', tick: '..x...x.',
    L: { wave: 'pulse', vol: 0.06, att: 0.014, sus: 0.6, tau: 0.25, rel: 0.05, gate: 0.97, lp: 2300 }, B: { vol: 0.085, gate: 0.95, lp: 800 }, A: { wave: 'pulse', vol: 0.02, gate: 0.7, lp: 1700 }, T: 0.012, echo: 0.25, echoSteps: 3, wet: 0.45,
  },
  land: {
    name: 'Pebble Walk', key: 'G Mixolydian', scale: 'G A B C D E F', bpm: 104, bar: 8, beat: 2, swing: 0.24, vol: 1.65,
    chords: 'G F G C  G F C/F G  C G F G',
    lead: ['D5:1 -:1 G4:1 B4:1 D5:1 -:1 E5:1 D5:1', 'C5:1 -:1 A4:1 C5:1 F5:2 -:2', 'D5:1 -:1 G4:1 B4:1 D5:1 -:1 G5:1 F5:1', 'E5:1 D5:1 C5:1 E5:1 G4:2 -:2',
      'D5:1 -:1 G4:1 B4:1 D5:1 -:1 E5:1 D5:1', 'C5:1 -:1 A4:1 C5:1 A5:2 -:1 G5:1', 'E5:1 G5:1 E5:1 C5:1 F5:1 C5:1 A4:1 C5:1', 'B4:1 A4:1 G4:2 -:4',
      'E5:2 G5:1 E5:1 C5:2 -:2', 'D5:2 F5:1 D5:1 B4:2 -:2', 'A4:1 C5:1 F5:1 A5:1 G5:1 F5:1 C5:2', 'D5:1 -:1 B4:1 -:1 G4:1 A4:1 B4:1 C5:1'],
    bass: '0:2 2:2 3:2 2:2', arp: '-:3 1:1 -:3 2:1', tick: '..x...x.',
    L: { wave: 'square', vol: 0.056, att: 0.006, sus: 0.35, tau: 0.1, rel: 0.035, gate: 0.78, lp: 2200 }, B: { vol: 0.095, gate: 0.6, lp: 900 }, A: { wave: 'pulse', vol: 0.03, gate: 0.6, lp: 1800 }, T: 0.018, echo: 0.1, echoSteps: 2, wet: 0.2,
  },
  space: {
    name: 'Far Lanterns', key: 'D major', scale: 'D E F# G A B C#', bpm: 66, bar: 8, beat: 2, vol: 0.8,
    chords: 'D G Bm A  D G Em A',
    lead: ['D5:3 A5:5', 'B5:3 D5:5', 'F#5:3 B4:3 -:2', 'E5:6 -:2', 'D5:3 A5:3 F#5:2', 'B5:3 D6:5', 'B5:3 E5:5', 'E5:3 A4:3 -:2'],
    bass: '0:7 -:1', arp: '-:2 2:1 -:2 4:1 -:2',
    L: { wave: 'soft', vol: 0.075, att: 0.04, sus: 0.5, tau: 0.6, rel: 0.2, gate: 0.98, lp: 2000 }, B: { vol: 0.07, gate: 1, lp: 600 }, A: { wave: 'soft', vol: 0.024, gate: 2, lp: 2200 }, T: 0, echo: 0.4, echoSteps: 1.5, wet: 0.9,
  },
  drive: {
    name: 'Crater Dash', key: 'D Mixolydian', scale: 'D E F# G A B C', bpm: 144, bar: 8, beat: 2, vol: 1.4,
    chords: 'D C G D  D C G/C D',
    lead: ['D5:1 -:1 F#5:1 D5:1 A5:2 G5:1 F#5:1', 'E5:1 -:1 G5:1 E5:1 C5:2 -:2', 'D5:1 -:1 G5:1 D5:1 B5:2 A5:1 G5:1', 'A5:3 F#5:1 D5:2 -:2',
      'D5:1 -:1 F#5:1 D5:1 A5:2 G5:1 F#5:1', 'E5:1 -:1 G5:1 E5:1 C6:2 B5:1 G5:1', 'B5:1 A5:1 G5:1 D5:1 E5:1 G5:1 E5:1 C5:1', 'D5:3 A4:1 D5:2 -:2'],
    bass: '0:1 0:1 3:1 0:1 2:1 0:1 3:1 2:1', arp: '-:2 4:1 -:3 4:1 -:1', tick: '..x...xx',
    L: { wave: 'square', vol: 0.054, att: 0.006, sus: 0.45, tau: 0.1, rel: 0.03, gate: 0.85, lp: 2300 }, B: { vol: 0.09, gate: 0.75, lp: 1000 }, A: { wave: 'pulse', vol: 0.026, gate: 0.8, lp: 1800 }, T: 0.016, echo: 0.12, echoSteps: 3, wet: 0.2,
  },
  wampo: {
    name: 'Moonwater', key: 'Eb major, Eb minor in its middle', scale: 'C C# D D# F F# G G# A# B', bpm: 83.33, bar: 16, beat: 4, vol: 1,
    chords: 'D# G# Cm A# D# G#/Fm A# D# D#m B C# A# D#m G#m F# A# D# G# Cm/G# Fm/A# D# G#/A#',
    lead: [
      'D#5:4 G5:4 A#5:8', 'C6:12 G#5:4', 'G5:8 A#5:4 G5:4', 'F5:16',
      'D#5:4 G5:4 C6:8', 'D#6:12 C6:4', 'A#5:8 G#5:4 F5:4', 'G5:16',
      'A#5:8 F#5:4 G#5:4', 'D#5:12 C#5:4', 'G#5:8 F5:4 D#5:4', 'D5:12 -:4',
      'F#5:4 A#5:4 C#6:8', 'B5:12 G#5:4', 'A#5:8 G#5:4 F#5:4', 'F5:16',
      'D#5:4 G5:4 A#5:8', 'C6:12 G#5:4', 'G5:8 F5:4 D#5:4', 'G#5:8 F5:4 D5:4',
      'D#5:16', '-:16',
    ],
    bass: '0:8 0:8', arp: '0:2 2:2 3:2 4:2 5:2 4:2 3:2 2:2',
    L: { wave: 'soft', vol: 0.085, att: 0.02, sus: 0.5, tau: 0.5, rel: 0.12, gate: 0.97, lp: 2200 }, B: { vol: 0.055, gate: 1, lp: 600 }, A: { wave: 'soft', vol: 0.03, gate: 2, lp: 2000 }, T: 0, echo: 0.35, echoSteps: 3, wet: 0.7,
  },
};

const SEMI = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
export const midi = (n) => { const m = /^([A-G])(#?)(\d)$/.exec(n); if (!m) throw new Error('music: bad note ' + n); return SEMI[m[1]] + (m[2] ? 1 : 0) + 12 * (+m[3] + 1); };
const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);
const LOW = 41, MID = 57; // lowest root of the bass (F2) and of the second voice (A3)
// chord tones: degree 0, 1, 2 = root, third, fifth; 3, 4, 5 the same an octave up
const degree = (chord, d, low) => { const m = /^([A-G]#?)(m?)$/.exec(chord); let r = midi(m[1] + '2'); while (r < low) r += 12; while (r >= low + 12) r -= 12; return r + [0, m[2] ? 3 : 4, 7][d % 3] + 12 * Math.floor(d / 3); };

// the score as a list of notes in time order: { at, end (steps), v: 'L' | 'B' | 'A' | 'T', m: midi note }; `end` never passes the voice's next note
export function score(th) {
  const chords = th.chords.trim().split(/\s+/), bars = th.lead.length, len = bars * th.bar, out = [];
  if (chords.length !== bars) throw new Error('music: ' + th.name + ' has ' + chords.length + ' chords for ' + bars + ' bars');
  const chordAt = (s) => { const c = chords[Math.floor(s / th.bar)].split('/'); return c[Math.floor((s % th.bar) / th.bar * c.length)]; };
  const lane = (v, bar, text, pitch) => {
    let s = bar * th.bar;
    for (const w of text.split(' ')) { const [n, d] = w.split(':'); if (n !== '-') out.push({ at: s, end: s + +d, v, m: pitch(n, s) }); s += +d; }
    if (s !== (bar + 1) * th.bar) throw new Error(`music: ${th.name}, bar ${bar + 1}, voice ${v}: ${s - bar * th.bar} steps for ${th.bar}`);
  };
  for (let b = 0; b < bars; b++) {
    lane('L', b, th.lead[b], midi); lane('B', b, th.bass, (n, s) => degree(chordAt(s), +n, LOW)); lane('A', b, th.arp, (n, s) => degree(chordAt(s), +n, MID));
    if (th.tick) for (let i = 0; i < th.bar; i++) if (th.tick[i] === 'x') out.push({ at: b * th.bar + i, end: b * th.bar + i + 1, v: 'T', m: 0 });
  }
  out.sort((a, b) => a.at - b.at);
  // gates (a gate over 1 rings on into the rest that follows), cut at the voice's next note, which may be the first of the next loop
  for (const v of 'LBA') { const l = out.filter((n) => n.v === v); l.forEach((n, i) => { n.end = Math.min(n.at + (n.end - n.at) * th[v].gate, i + 1 < l.length ? l[i + 1].at : len + l[0].at); }); }
  return { notes: out, len, chordAt };
}

// which theme belongs to a state: a name, null for silence, undefined for "keep what is playing"
export function themeFor(s) {
  const m = s.mode;
  if (m === 'room') return null;
  if (s.place === 'wampo') return 'wampo';              // the lake's own lullaby, whatever the duck rides there
  if (m === 'drive' || m === 'boat') return m;
  if (m === 'climb') return undefined;                    // the ladder, a second or two
  if (s.medium === 'space') return 'space';
  if (s.medium === 'air') return m === 'walk' ? 'land' : m === 'swim' ? undefined : 'sky'; // (swim in the air: a leap out of the water)
  return 'water';
}

const AHEAD = 0.35;  // notes are placed this far ahead, so a hitch of the page is not heard
const IN = 1, OUT = 1.5, STOP = 0.5; // fades in s: a theme coming in, going out for another, going out for silence
const LEVEL = 0.8;   // the music as a whole
const HOLD = 0.8;    // a new place must last this long: skimming the waves does not flip the music
const HUSH = 0.3;    // the theme under a jingle (-10.5 dB)

// createMusic(ac, { out, wet, noise }): out = dry destination, wet = reverb input, noise = a looping white noise buffer
export function createMusic(ac, { out, wet, noise }) {
  const N = (C, o, ...to) => { const n = new C(ac, o); for (const d of to) n.connect(d); if (n.start) n.start(); return n; };
  const G = (gain, ...to) => N(GainNode, { gain }, ...to);
  // band-limited waves: 24 harmonics of a pulse, and a soft flute-like one
  const pulse = (duty) => { const imag = new Float32Array(25), real = new Float32Array(25); for (let i = 1; i < 25; i++) real[i] = 2 / (i * Math.PI) * Math.sin(i * Math.PI * duty); return new PeriodicWave(ac, { real, imag }); };
  const WAVES = { pulse: pulse(0.25), square: pulse(0.5), soft: new PeriodicWave(ac, { real: [0, 0, 0, 0, 0, 0], imag: [0, 1, 0.18, 0.16, 0.03, 0.05] }) };
  const bus = G(LEVEL, out), send = G(LEVEL, wet); // dry and reverb: `duck` turns them down together

  const makeDeck = () => {
    const fade = G(0, bus), room = G(0, send); fade.connect(room);
    const echoOut = G(0, N(StereoPannerNode, { pan: 0.45 }, fade)), echo = N(DelayNode, { maxDelayTime: 1, delayTime: 0.3 }, echoOut);
    const voice = (pan, ...more) => { const p = N(StereoPannerNode, { pan }, fade, ...more), f = N(BiquadFilterNode, { type: 'lowpass', frequency: 1000, Q: 0.5 }, p), g = G(0, f); return { f, g, o: N(OscillatorNode, { type: 'triangle' }, g) }; };
    const L = voice(-0.12, echo), B = voice(0), A = voice(0.3, echo);
    N(OscillatorNode, { frequency: 5.2 }, G(4, L.o.detune)); // a slight vibrato, 4 cents
    const t = G(0, N(StereoPannerNode, { pan: -0.3 }, fade)); N(AudioBufferSourceNode, { buffer: noise, loop: true }, N(BiquadFilterNode, { type: 'bandpass', frequency: 5200, Q: 0.7 }, t));
    return { fade: fade.gain, room: room.gain, echo, echoOut, V: { L, B, A, T: { g: t } }, id: null, going: false, freeAt: 0, quietAt: 0, ramp: [0, 0, 0, 0] };
  };
  const decks = [makeDeck(), makeDeck()], cache = {}, place = {};
  let cur = null, want = null, since = 0;

  const level = (d, t) => { const [v0, v1, t0, t1] = d.ramp; return t >= t1 ? v1 : t <= t0 ? v0 : v0 + (v1 - v0) * (t - t0) / (t1 - t0); };
  // (from the level it has right now: cancelling a ramp under way would otherwise throw it back to where it began)
  const fadeTo = (d, v, secs) => { const t = ac.currentTime, from = level(d, t); d.fade.cancelScheduledValues(0); d.fade.setValueAtTime(from, t); d.fade.linearRampToValueAtTime(v, t + secs); d.ramp = [from, v, t, t + secs]; };
  // a note: up in `att`, down towards `sus` of its level, and to zero in `rel` before `end`, so nothing ever starts or stops at once
  const env = (p, t, end, vol, att, sus, tau, rel) => {
    end = Math.max(end, t + att + rel + 0.01); const off = end - rel;
    p.setValueAtTime(0, t); p.linearRampToValueAtTime(vol, t + att); p.setTargetAtTime(vol * sus, t + att, tau);
    p.setValueAtTime(vol * (sus + (1 - sus) * Math.exp(-(off - t - att) / tau)), off); p.linearRampToValueAtTime(0, end);
  };

  const begin = (d, id, now) => {
    const th = THEMES[id], c = cache[id] || (cache[id] = { ...score(th), step: 60 / th.bpm / th.beat }), t = now + 0.06;
    d.id = id; d.th = th; d.c = c; d.going = false;
    for (const v of ['L', 'B', 'A']) { const V = d.V[v]; V.g.gain.cancelScheduledValues(0); V.g.gain.setValueAtTime(0, now); V.f.frequency.setValueAtTime(th[v].lp, now); if (th[v].wave) V.o.setPeriodicWave(WAVES[th[v].wave]); }
    d.V.T.g.gain.cancelScheduledValues(0); d.V.T.g.gain.setValueAtTime(0, now);
    d.echo.delayTime.setValueAtTime(Math.min(0.99, th.echoSteps * c.step), now); d.echoOut.gain.setValueAtTime(th.echo, now); d.room.setValueAtTime(th.wet, now);
    // back in a place: go on from the start of the four bars where it was left
    const from = place[id] || 0; d.t0 = t + 0.4 - from * c.step; d.i = c.notes.findIndex((n) => n.at >= from); d.loop = 0;
    fadeTo(d, 1, IN);
  };
  const end = (d, now, secs) => {
    d.going = true; fadeTo(d, 0, secs); d.quietAt = now + secs; d.freeAt = d.quietAt + 0.3;
    const four = 4 * d.th.bar; place[d.id] = Math.floor((((now - d.t0) / d.c.step % d.c.len) + d.c.len) % d.c.len / four) * four;
  };
  const run = (d, now) => {
    const { th, c } = d, until = d.going ? Math.min(now + AHEAD, d.quietAt) : now + AHEAD, sw = th.swing || 0;
    const when = (s, loop) => d.t0 + (loop * c.len + s + (sw && Math.floor(s) % 2 ? sw : 0)) * c.step; // swing: the second half of the beat comes late
    for (;;) {
      const n = c.notes[d.i], t = when(n.at, d.loop); if (t > until) return;
      if (t > now) { // (a note that is already late is left out, the beat goes on)
        const V = d.V[n.v], p = V.g.gain;
        if (n.v === 'T') { env(p, t, t + 0.07, th.T * th.vol, 0.003, 0.05, 0.016, 0.02); }
        else {
          const x = th[n.v], end = when(n.end, d.loop) - 0.004;
          V.o.frequency.setValueAtTime(hz(n.m), t);
          env(p, t, end, x.vol * th.vol, x.att || 0.01, x.sus || 0.5, x.tau || 0.16, x.rel || 0.03);
        }
      }
      if (++d.i >= c.notes.length) { d.i = 0; d.loop++; }
    }
  };

  // Leaving the Earth (the sky giving way to space): the theme fades out, a breath of silence, the jingle of leaving
  // the Earth (LEAVE), another breath once its echo is over, and only then the theme of space. Laid over the music,
  // the melody blurred into the tunes on either side of it; with silence around it, it is heard as the moment it marks.
  // Once a climb: not again for 90 s (skimming the edge of space does not sing it twice).
  // (?leave=<id> picks another variant, ?leave=none plays none: to hear them in the game, side by side)
  const asked = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('leave') : null;
  // by default nothing plays on the way out: the sky's tune hands over to space's as between any two places; a
  // leaving tune only with ?leave=<letter> (or none: a pause) in the address, for trying them
  const LEAVE = asked || '', BEFORE = 0.9, LET_GO = 0.6;
  // When: on the way out, not only at the edge of space. Climbing hard (EARLY m up, rising faster than CLIMB m/s,
  // the edge SOON s away) it starts then; otherwise when the sky gives way to space (2500 m). Once an ascent: it is
  // armed again only after the duck has been back down under ARM m (and 90 s have passed), so a hop, a dive back or
  // skimming the edge never sings it twice.
  const EARLY = 1500, CLIMB = 40, SOON = 6, ARM = 1000; // (SOON: early only if the edge is that many seconds away)
  let med = null, quietTill = 0, leftAt = -1e9, armed = true, pureFrom = 0, pureTo = 0;
  const leaving = (now) => {
    leftAt = now; armed = false; if (cur) end(cur, now, LET_GO); cur = null; want = null; since = now;
    if (!LEAVE_EARTH[LEAVE]) { quietTill = now + 3.2; return; } // (none: only a pause, about 2.5 s of quiet)
    // the theme of space comes in as the last note ends, under its echo: a long wait after it felt like a gap
    const j = playJingle(ac, { out, wet }, LEAVE, now + LET_GO + BEFORE); jingleEnd = j.sung; quietTill = j.sung;
    pureFrom = j.at - 0.8; pureTo = j.sung + 0.6; // the melody alone: the wind and the roar step out under it (audio.js)
  };

  // called ten times a second; `on` false = fade out and stay silent
  const update = (state, on) => {
    const now = ac.currentTime;
    const alt = -(state.depth || 0), vy = state.vy || 0;
    if (state.medium !== 'space' && alt < ARM) armed = true;
    const outbound = (state.medium === 'air' && alt > EARLY && vy > CLIMB && (2500 - alt) / vy < SOON) || (state.medium === 'space' && med === 'air');
    if (on && armed && outbound && now - leftAt > 90 && (LEAVE === 'none' || LEAVE_EARTH[LEAVE])) leaving(now);
    med = state.medium;
    if (now < quietTill) { for (const d of decks) if (d.id) { run(d, now); if (d.going && now >= d.quietAt) { d.id = null; for (const v of 'LBAT') { d.V[v].g.gain.cancelScheduledValues(0); d.V[v].g.gain.setValueAtTime(0, now); } } } return; }
    let id = on ? themeFor(state) : null;
    if (id === undefined) id = cur ? cur.id : want || (state.medium === 'air' ? 'sky' : 'water');
    if (id !== want) { want = id; since = now; }
    const playing = cur ? cur.id : null;
    if (want !== playing) {
      if (want === null) { end(cur, now, STOP); cur = null; }
      else if (!cur || now - since >= HOLD) {
        const free = decks.find((d) => d !== cur && now >= d.freeAt);
        if (free) { if (cur) end(cur, now, OUT); begin(free, want, now); cur = free; }
      }
    }
    for (const d of decks) if (d.id) { run(d, now); if (d.going && now >= d.quietAt) { d.id = null; for (const v of 'LBAT') { d.V[v].g.gain.cancelScheduledValues(0); d.V[v].g.gain.setValueAtTime(0, now); } } }
  };
  // an effect that matters (a ring, a pickup): the music steps back 4.4 dB at once and returns after `secs`
  // (while a jingle sings the music is already further down: a ring then leaves it there)
  const duck = (secs) => { const t = ac.currentTime; if (t < jingleEnd) return; for (const { gain } of [bus, send]) { gain.cancelScheduledValues(t); gain.setTargetAtTime(0.6 * LEVEL, t, 0.02); gain.setTargetAtTime(LEVEL, t + secs, 0.2); } };
  // the jingle of leaving the Earth (LEAVE_EARTH, below): one at a time, a call while one sings is ignored and returns 0;
  // otherwise it returns the seconds until its melody ends. The theme steps back HUSH while it sings, then comes back.
  let jingleEnd = 0;
  const jingle = (id = 'a') => {
    const now = ac.currentTime; if (now < jingleEnd || !LEAVE_EARTH[id]) return 0;
    const j = playJingle(ac, { out, wet }, id, now + 0.03); jingleEnd = j.sung;
    for (const { gain } of [bus, send]) { gain.cancelScheduledValues(now); gain.setTargetAtTime(HUSH * LEVEL, now, 0.08); gain.setTargetAtTime(LEVEL, j.sung, 0.5); }
    return j.sung - now;
  };
  return { update, duck, jingle, get jingling() { return ac.currentTime < jingleEnd; }, get pure() { const t = ac.currentTime; return t > pureFrom && t < pureTo; }, get id() { return cur ? cur.id : null; }, get name() { return cur ? cur.th.name : null; } };
}

export const LEAVE_EARTH = {
  a: {
    name: 'Music box, the second line an octave up', bpm: 126, hold: 0.5, echo: 0.16, echoBeats: 0.75, wet: 0.55, vol: 0.59,
    parts: [
      { sound: 'box', vol: 0.16, pan: -0.1, notes: 'C5:4 C5:4 C5:4 C5:2 D5:2 E5:4 C5:4 F6:2 E6:2 F6:4 E6:4 D6:4 C6:8' },
      { sound: 'box', vol: 0.065, pan: 0.25, roll: 0.012, notes: 'C4:4 E4+G4:4 E4+G4:4 C4:4 E4+G4:4 E4+G4:4 F4:4 A4+C5:4 A4+C5:4 G4+B4:4 C5:1 E5:1 G5:1 C6:1 E6:4' },
    ],
  },
  b: {
    name: 'Soft flute, the second line a step higher, a long swelling last note', bpm: 120, hold: 1.3, echo: 0.22, echoBeats: 0.75, wet: 0.6, vol: 0.55,
    parts: [
      { sound: 'soft', vol: 0.1, pan: -0.1, swell: 1.8, notes: 'C5:4 C5:4 C5:4 C5:2 D5:2 E5:4 C5:4 G5:2 F#5:2 G5:4 F#5:4 E5:4 D5:8' },
      { sound: 'tri', vol: 0.1, pan: 0, swell: 1.3, notes: 'C3:12 E3:12 G3:12 A3:4 D4:8' },
      { sound: 'pad', vol: 0.028, pan: 0.2, swell: 2, notes: 'E4+G4:12 E4+G4:12 G4+B4:12 A4+C#5:4 F#4+A4:8' },
    ],
  },
  c: {
    name: '8-bit, a climbing arpeggio under it and a sparkling run up at the end', bpm: 132, hold: 0.3, echo: 0.14, echoBeats: 0.75, wet: 0.4, vol: 1.07,
    parts: [
      { sound: 'pulse', vol: 0.07, pan: -0.1, notes: 'C5:4 C5:4 C5:4 C5:2 D5:2 E5:4 C5:4 F5:2 E5:2 F5:4 E5:4 D5:4 C5:8' },
      { sound: 'pluck', vol: 0.035, pan: 0.3, notes: 'C4:2 E4:2 G4:2 C5:2 E5:2 G5:2 E4:2 G4:2 C5:2 E5:2 G5:2 C6:2 F4:2 A4:2 C5:2 F5:2 A5:2 C6:2 G4:2 B4:2 -:8' },
      { sound: 'box', vol: 0.06, pan: 0.2, notes: '-:40 C5:1 E5:1 G5:1 C6:1 E6:1 G6:1 C7:2' },
      { sound: 'tri', vol: 0.1, pan: 0, notes: 'C3:4 G3:4 C4:4 C3:4 G3:4 C4:4 F3:4 C4:4 F4:4 G3:4 C4:8' },
    ],
  },
  d: {
    name: 'Slow and dreamy, a swelling choir, the last note leaps up an octave', bpm: 112, hold: 0.9, echo: 0.28, echoBeats: 1, wet: 0.8, vol: 0.48,
    parts: [
      { sound: 'soft', vol: 0.1, pan: -0.1, swell: 1.6, notes: 'C5:4 C5:4 C5:4 C5:2 D5:2 E5:4 C5:4 F5:2 E5:2 F5:4 E5:4 G5:4 C6:8' },
      { sound: 'pad', vol: 0.026, pan: 0.15, grow: 2.2, open: 2.5, swell: 1.4, notes: 'C4+E4+G4:12 C4+E4+G4:12 C4+F4+A4:12 B3+D4+G4:4 C4+E4+G4+C5:8' },
      { sound: 'tri', vol: 0.085, pan: 0, notes: 'C3:12 C3:12 F3:12 G3:4 C3:8' },
    ],
  },
  e: {
    name: 'Speeding up like a take-off, the second line a fourth higher, a soft whoosh up', bpm: 92, bpm2: 176, hold: 0.7, echo: 0.12, echoBeats: 0.5, wet: 0.5, vol: 1.08,
    parts: [
      { sound: 'pulse', vol: 0.065, pan: -0.1, notes: 'C5:4 C5:4 C5:4 C5:2 D5:2 E5:4 C5:4 A#5:2 A5:2 A#5:4 A5:4 G5:4 F5:8' },
      { sound: 'box', vol: 0.035, pan: 0.2, roll: 0.05, notes: 'C6:4 C6:4 C6:4 C6:2 D6:2 E6:4 C6:4 A#6:2 A6:2 A#6:4 A6:4 G6:4 F5+A5+C6+F6:8' },
      { sound: 'tri', vol: 0.1, pan: 0, notes: 'C3:2 C3:2 C3:2 C3:2 C3:2 C3:2 C3:2 C3:2 C3:2 C3:2 C3:2 C3:2 A#2:2 A#2:2 A#2:2 A#2:2 A#2:2 A#2:2 C3:2 C3:2 F3:8' },
      { sound: 'air', vol: 0.02, pan: 0, swell: 3, notes: '-:24 x:24' },
    ],
  },
  f: {
    name: "The book's tune with e's take-off sound: speeding up, a pulsing bass, a soft whoosh up", bpm: 80, bpm2: 152, hold: 0.7, echo: 0.12, echoBeats: 0.5, wet: 0.5, vol: 1.21,
    parts: [
      { sound: 'pulse', vol: 0.065, pan: -0.1, notes: 'C#5:2 D5:2 C#5:2 B4:2 C#5:2 D5:2 E5:2 F#5:4 E5:2 D5:2 C#5:4 E5:2 F#5:2 B4:4' },
      { sound: 'box', vol: 0.035, pan: 0.2, roll: 0.05, notes: 'C#6:2 D6:2 C#6:2 B5:2 C#6:2 D6:2 E6:2 F#6:4 E6:2 D6:2 C#6:4 E6:2 F#6:2 B4+D5+F#5+B5:4' },
      { sound: 'tri', vol: 0.1, pan: 0, notes: 'F#2:2 B2:2 B2:2 B2:2 B2:2 D3:2 D3:2 D3:2 D3:2 E3:2 E3:2 F#2:2 F#2:2 G2:2 F#2:2 B2:4' },
      { sound: 'air', vol: 0.02, pan: 0, swell: 3, notes: '-:18 x:16' },
    ],
  },
  g: {
    name: 'Music box taking off: a climbing music-box arpeggio under it, speeding up, a sparkling run up at the end', bpm: 78, bpm2: 150, hold: 0.6, echo: 0.16, echoBeats: 0.75, wet: 0.55, vol: 0.59,
    parts: [
      { sound: 'box', vol: 0.16, pan: -0.1, notes: 'C#5:2 D5:2 C#5:2 B4:2 C#5:2 D5:2 E5:2 F#5:4 E5:2 D5:2 C#5:4 E5:2 F#5:2 B4:4' },
      { sound: 'box', vol: 0.06, pan: 0.25, roll: 0.03, notes: 'F#4:2 B3:2 D4:2 F#4:2 B4:2 D4:2 F#4:2 A4:2 D5:2 E4:2 G4:2 F#4:2 A#4:2 G4:2 F#4:2 B3+F#4:4' },
      { sound: 'box', vol: 0.06, pan: 0.3, notes: '-:30 B5:1 D6:1 F#6:1 B6:1' },
      { sound: 'tri', vol: 0.08, pan: 0, notes: '-:2 B2:8 D3:8 E3:4 F#2:4 G2:2 F#2:2 B2:4' },
      { sound: 'air', vol: 0.018, pan: 0, swell: 3, notes: '-:14 x:20' },
    ],
  },
  h: {
    name: 'Soft and dreamy: the water flute, slower, a long echo, a choir that grows and opens, a slow whoosh up', bpm: 66, bpm2: 98, hold: 1.4, echo: 0.3, echoBeats: 1, wet: 0.85, vol: 0.5,
    parts: [
      { sound: 'soft', vol: 0.1, pan: -0.1, swell: 1.6, notes: 'C#5:2 D5:2 C#5:2 B4:2 C#5:2 D5:2 E5:2 F#5:4 E5:2 D5:2 C#5:4 E5:2 F#5:2 B4:4' },
      { sound: 'pad', vol: 0.026, pan: 0.15, grow: 2.2, open: 2.5, swell: 1.4, notes: 'F#4+A#4:2 B3+D4+F#4:8 A3+D4+F#4:8 G3+B3+E4:4 F#3+A#3+C#4:4 G3+B3+D4:2 F#3+A#3+C#4:2 B3+F#4+C#5:4' },
      { sound: 'tri', vol: 0.085, pan: 0, notes: 'F#2:2 B2:8 D3:8 E3:4 F#2:4 G2:2 F#2:2 B2:4' },
      { sound: 'air', vol: 0.016, pan: 0, swell: 2.5, notes: '-:10 x:24' },
    ],
  },
  i: {
    name: 'The second line jumps an octave higher, speeding up, and ends in a shimmer that opens on a bright chord', bpm: 84, bpm2: 168, hold: 0.9, echo: 0.14, echoBeats: 0.5, wet: 0.55, vol: 0.68,
    parts: [
      { sound: 'soft', vol: 0.1, pan: -0.1, notes: 'C#5:2 D5:2 C#5:2 B4:2 C#5:2 D5:2 E5:2 F#5:4 E6:2 D6:2 C#6:4 E6:2 F#6:2 B5:4' },
      { sound: 'box', vol: 0.04, pan: 0.2, notes: '-:18 E6:2 D6:2 C#6:4 E6:2 F#6:2 B5:1 D#6:1 F#6:1 B6:1' },
      { sound: 'box', vol: 0.03, pan: 0.3, roll: 0.04, notes: '-:30 B4+D#5+F#5+B5:4' },
      { sound: 'tri', vol: 0.1, pan: 0, notes: 'F#2:2 B2:2 B2:2 B2:2 B2:2 D3:2 D3:2 D3:2 D3:2 E3:2 E3:2 F#2:2 F#2:2 G2:2 F#2:2 B2:4' },
      { sound: 'air', vol: 0.02, pan: 0, swell: 3.5, notes: '-:14 x:20' },
    ],
  },
  j: {
    name: 'A gentle bell: long ringing notes over a soft choir, speeding up a little, a slow whoosh up', bpm: 76, bpm2: 132, hold: 1, echo: 0.2, echoBeats: 0.75, wet: 0.7, vol: 0.5,
    parts: [
      { sound: 'bell', vol: 0.14, pan: -0.05, notes: 'C#5:2 D5:2 C#5:2 B4:2 C#5:2 D5:2 E5:2 F#5:4 E5:2 D5:2 C#5:4 E5:2 F#5:2 B4:4' },
      { sound: 'pad', vol: 0.02, pan: 0.15, grow: 1.8, open: 2, notes: '-:2 B3+D4+F#4:8 A3+D4+F#4:8 G3+B3+E4:4 F#3+A#3+C#4:4 G3+B3+D4:2 F#3+A#3+C#4:2 B3+D4+F#4:4' },
      { sound: 'tri', vol: 0.07, pan: 0, notes: '-:2 B2:8 D3:8 E3:4 F#2:4 G2:2 F#2:2 B2:4' },
      { sound: 'bell', vol: 0.05, pan: 0.3, roll: 0.08, notes: '-:30 B4+F#5+B5:4' },
      { sound: 'air', vol: 0.016, pan: 0, swell: 2.5, notes: '-:16 x:18' },
    ],
  },
  k: {
    name: "The whole tune at the book's own steady tempo, on the soft flute, a light echo", bpm: 87, hold: 0.6, echo: 0.1, echoBeats: 1, wet: 0.4, vol: 0.89,
    parts: [
      { sound: 'soft', vol: 0.1, pan: -0.05, notes: 'C#5:2 D5:2 C#5:2 B4:2 C#5:2 D5:2 E5:2 F#5:4 E5:2 D5:2 C#5:4 E5:2 F#5:2 B4:2 C#5:2 D5:2 C#5:2 B4:2 C#5:2 D5:2 E5:2 F#5:2 E5:2 D5:2 C#5:2 B4:4' },
      { sound: 'tri', vol: 0.075, pan: 0, notes: 'F#2:2 B2:8 D3:8 E3:4 F#2:4 G2:2 F#2:2 B2:4 B2:8 D3:8 G2:2 F#2:2 B2:4' },
      { sound: 'pad', vol: 0.012, pan: 0.2, notes: '-:2 B3+D4+F#4:8 A3+D4+F#4:8 G3+B3+E4:4 F#3+A#3+C#4:4 G3+B3+D4:2 F#3+A#3+C#4:2 B3+D4+F#4:4 B3+D4+F#4:8 A3+D4+F#4:8 G3+B3+D4:2 F#3+A#3+C#4:2 B3+D4+F#4:4' },
    ],
  },
  l: {
    name: "The whole tune in f's take-off sound: the first phrase at the book's tempo, the speed-up only in the second", bpm: 87, bpm2: 160, accelFrom: 32, hold: 0.7, echo: 0.12, echoBeats: 0.5, wet: 0.5, vol: 1.08,
    parts: [
      { sound: 'pulse', vol: 0.065, pan: -0.1, notes: 'C#5:2 D5:2 C#5:2 B4:2 C#5:2 D5:2 E5:2 F#5:4 E5:2 D5:2 C#5:4 E5:2 F#5:2 B4:2 C#5:2 D5:2 C#5:2 B4:2 C#5:2 D5:2 E5:2 F#5:2 E5:2 D5:2 C#5:2 B4:4' },
      { sound: 'box', vol: 0.035, pan: 0.2, roll: 0.05, notes: 'C#6:2 D6:2 C#6:2 B5:2 C#6:2 D6:2 E6:2 F#6:4 E6:2 D6:2 C#6:4 E6:2 F#6:2 B5:2 C#6:2 D6:2 C#6:2 B5:2 C#6:2 D6:2 E6:2 F#6:2 E6:2 D6:2 C#6:2 B4+D5+F#5+B5:4' },
      { sound: 'tri', vol: 0.1, pan: 0, notes: 'F#2:2 B2:2 B2:2 B2:2 B2:2 D3:2 D3:2 D3:2 D3:2 E3:2 E3:2 F#2:2 F#2:2 G2:2 F#2:2 B2:2 B2:2 B2:2 B2:2 B2:2 B2:2 D3:2 D3:2 D3:2 D3:2 G2:2 F#2:2 B2:4' },
      { sound: 'air', vol: 0.02, pan: 0, swell: 3, notes: '-:32 x:26' },
    ],
  },
  m: {
    name: 'The whole tune on the gentle bell over a soft choir, a low bass, the steady tempo of the book', bpm: 87, hold: 1, echo: 0.15, echoBeats: 1, wet: 0.7, vol: 0.49,
    parts: [
      { sound: 'bell', vol: 0.14, pan: -0.05, notes: 'C#5:2 D5:2 C#5:2 B4:2 C#5:2 D5:2 E5:2 F#5:4 E5:2 D5:2 C#5:4 E5:2 F#5:2 B4:2 C#5:2 D5:2 C#5:2 B4:2 C#5:2 D5:2 E5:2 F#5:2 E5:2 D5:2 C#5:2 B4:4' },
      { sound: 'pad', vol: 0.02, pan: 0.15, grow: 1.6, open: 1.8, notes: '-:2 B3+D4+F#4:8 A3+D4+F#4:8 G3+B3+E4:4 F#3+A#3+C#4:4 G3+B3+D4:2 F#3+A#3+C#4:2 B3+D4+F#4:4 B3+D4+F#4:8 A3+D4+F#4:8 G3+B3+D4:2 F#3+A#3+C#4:2 B3+D4+F#4:4' },
      { sound: 'tri', vol: 0.07, pan: 0, notes: '-:2 B2:8 D3:8 E3:4 F#2:4 G2:2 F#2:2 B2:4 B2:8 D3:8 G2:2 F#2:2 B2:4' },
      { sound: 'bell', vol: 0.05, pan: 0.3, roll: 0.08, notes: '-:54 B4+F#5+B5:4' },
    ],
  },
};
const JINGLE = 1;    // all the jingles; each variant's vol puts it at -24 LUFS in tools/jingle_render.mjs, 2.7 dB over the sky theme there
// decay: struck, then dies away with this time constant and is cut after `ring` s. Otherwise held: up in att, down
// towards sus with tau, gone in rel at the end of the note (gate: share of the note it lasts).
const SOUNDS = {
  box: { wave: 'box', att: 0.003, decay: 0.4, ring: 1.6, lp: 6000, ting: 0.16 },              // a music box tine
  pluck: { wave: 'pulse', att: 0.004, decay: 0.1, ring: 0.45, lp: 1800 },                      // a short chip note
  soft: { wave: 'soft', att: 0.03, sus: 0.7, tau: 0.35, rel: 0.12, lp: 2600, vib: 5, gate: 0.94 }, // the water theme's flute
  pulse: { wave: 'pulse', att: 0.008, sus: 0.5, tau: 0.14, rel: 0.05, lp: 2400, vib: 4, gate: 0.88 }, // the sky theme's chip lead
  tri: { wave: 'triangle', att: 0.012, sus: 0.75, tau: 0.3, rel: 0.1, lp: 900, gate: 0.94 },    // the bass
  pad: { wave: 'soft', att: 0.45, sus: 1, tau: 1, rel: 0.7, lp: 1200, det: 7, gate: 1 },        // two soft voices a little apart
  air: { att: 0.4, sus: 1, tau: 1, rel: 0.9, lp: 8000, from: 450, to: 5000, gate: 1 },           // noise through a band that climbs
  bell: { wave: 'box', att: 0.002, decay: 0.8, ring: 2.6, lp: 5000, ting: 0.28 },               // (round 2, j) a gentle bell: the tine, ringing longer
};
const jwaves = new WeakMap(); // per context: the waves and a second of noise
const jgear = (ac) => {
  let w = jwaves.get(ac); if (w) return w;
  const pulse = (duty) => { const imag = new Float32Array(25), real = new Float32Array(25); for (let i = 1; i < 25; i++) real[i] = 2 / (i * Math.PI) * Math.sin(i * Math.PI * duty); return new PeriodicWave(ac, { real, imag }); };
  const noise = new AudioBuffer({ length: ac.sampleRate, sampleRate: ac.sampleRate }), d = noise.getChannelData(0);
  for (let i = 0, s = 0x2F6E2B1; i < d.length; i++) { s = (Math.imul(s, 1664525) + 1013904223) | 0; d[i] = (s >>> 0) / 2147483648 - 1; }
  w = { pulse: pulse(0.25), soft: new PeriodicWave(ac, { real: [0, 0, 0, 0, 0, 0], imag: [0, 1, 0.18, 0.16, 0.03, 0.05] }), box: new PeriodicWave(ac, { real: [0, 0, 0, 0], imag: [0, 1, 0.1, 0.05] }), noise };
  jwaves.set(ac, w); return w;
};
const jparse = (text) => { const ev = []; let s = 0; for (const w of text.trim().split(/\s+/)) { const [n, d] = w.split(':'); if (n !== '-') ev.push({ s, len: +d, ms: n === 'x' ? [null] : n.split('+').map(midi) }); s += +d; } return { ev, len: s }; };

// playJingle(ac, { out, wet }, id, at): plays variant `id` of LEAVE_EARTH once from `at`, on nodes of its own that let
// go of themselves when it is over. Returns { at, sung, end }: its start, the end of its last note, the end of its echo.
export function playJingle(ac, { out, wet }, id = 'a', at = ac.currentTime + 0.03) {
  const v = LEAVE_EARTH[id]; if (!v) throw new Error('music: no jingle ' + id);
  const W = jgear(ac), N = (C, o, ...to) => { const n = new C(ac, o); for (const d of to) n.connect(d); return n; }, G = (gain, ...to) => N(GainNode, { gain }, ...to);
  const parts = v.parts.map((p) => ({ p, ...jparse(p.notes) })), S = parts[0].len;
  for (const x of parts) if (x.len !== S) throw new Error(`music: jingle ${id}, a part has ${x.len} steps for ${S}`);
  // a step's length goes from d0 to d1, from step s0 (accelFrom, 0 if not given) to the end
  const d0 = 15 / v.bpm, d1 = 15 / (v.bpm2 || v.bpm), s0 = v.accelFrom || 0, time = (s) => { const u = Math.max(0, s - s0); return at + d0 * s + (d1 - d0) * u * u / (2 * (S - s0)); };
  const master = G(JINGLE * v.vol, out), mix = G(1, master), tap = N(DelayNode, { maxDelayTime: 1, delayTime: Math.min(0.99, v.echoBeats * 4 * d0) }, G(v.echo, N(StereoPannerNode, { pan: 0.4 }, master)));
  mix.connect(tap); const send = wet ? G(v.wet, wet) : null; if (send) master.connect(send);
  const live = []; let sung = at, stop = at;
  for (const { p, ev } of parts) {
    const k = SOUNDS[p.sound], f = N(BiquadFilterNode, { type: 'lowpass', frequency: k.lp, Q: 0.5 }, N(StereoPannerNode, { pan: p.pan || 0 }, mix));
    const lfo = k.vib ? N(OscillatorNode, { frequency: 5.2 }) : null, depth = lfo ? G(k.vib) : null; if (lfo) { lfo.connect(depth); live.push(lfo); }
    if (p.open) { f.frequency.setValueAtTime(k.lp, at); f.frequency.exponentialRampToValueAtTime(k.lp * p.open, time(S)); }
    ev.forEach((e, i) => {
      const last = i === ev.length - 1, t0 = time(e.s), t1 = time(e.s + e.len) + (e.s + e.len >= S ? v.hold : 0);
      const vol = p.vol * (p.grow ? 1 + (p.grow - 1) * e.s / S : 1) / Math.sqrt(e.ms.length), sw = last && p.swell ? p.swell : 1;
      e.ms.forEach((m, j) => {
        const t = t0 + j * (p.roll || 0), g = G(0, f), q = g.gain, src = [];
        if (m === null) { // a breath of noise through a band that climbs
          const b = N(BiquadFilterNode, { type: 'bandpass', frequency: k.from, Q: 1.1 }, g); src.push(N(AudioBufferSourceNode, { buffer: W.noise, loop: true }, b));
          b.frequency.setValueAtTime(k.from, t); b.frequency.exponentialRampToValueAtTime(k.to, t1);
        } else {
          const hz0 = 440 * Math.pow(2, (m - 69) / 12), osc = (det) => { const o = N(OscillatorNode, { frequency: hz0, detune: det }, g); if (k.wave === 'triangle') o.type = 'triangle'; else o.setPeriodicWave(W[k.wave]); if (depth) depth.connect(o.detune); src.push(o); };
          if (k.det) { osc(-k.det); osc(k.det); } else osc(0);
          if (k.ting) { const h = G(0, f), o = N(OscillatorNode, { frequency: hz0 * 4 }, h); h.gain.setValueAtTime(0, t); h.gain.linearRampToValueAtTime(vol * k.ting, t + 0.002); h.gain.setTargetAtTime(0, t + 0.002, 0.05); o.start(t); o.stop(t + 0.4); o.onended = () => h.disconnect(); }
        }
        let end;
        if (k.decay) { // struck: the notes that end the jingle ring twice as long
          const tail = t1 >= time(S) ? 2 : 1; end = t + k.ring * tail;
          q.setValueAtTime(0, t); q.linearRampToValueAtTime(vol, t + k.att); q.setTargetAtTime(0, t + k.att, k.decay * tail); q.setValueAtTime(vol * Math.exp(-(end - 0.02 - t - k.att) / (k.decay * tail)), end - 0.02); q.linearRampToValueAtTime(0, end);
        } else { // held, as the themes' notes; a swell grows to the end of the note
          end = Math.max(t0 + (t1 - t0) * k.gate, t + k.att + k.rel + 0.02); const off = end - k.rel, top = vol * sw;
          q.setValueAtTime(0, t); q.linearRampToValueAtTime(vol, t + k.att);
          if (sw > 1) q.linearRampToValueAtTime(top, off); else { q.setTargetAtTime(vol * k.sus, t + k.att, k.tau); q.setValueAtTime(vol * (k.sus + (1 - k.sus) * Math.exp(-(off - t - k.att) / k.tau)), off); }
          q.linearRampToValueAtTime(0, end);
          if (sw > 1 && j === 0) { if (!p.open) f.frequency.setValueAtTime(k.lp, t); f.frequency.exponentialRampToValueAtTime(k.lp * (p.open || 1) * 2.5, off); if (depth) { depth.gain.setValueAtTime(k.vib, t); depth.gain.linearRampToValueAtTime(k.vib * 2.5, off); } }
        }
        for (const o of src) { o.start(t); o.stop(end + 0.01); }
        src[0].onended = () => g.disconnect();
        sung = Math.max(sung, Math.min(end, t1)); stop = Math.max(stop, end);
      });
    });
  }
  const done = stop + 1.2, keep = N(ConstantSourceNode, { offset: 0 }, mix); // lets go of the whole jingle once its echo is over
  keep.onended = () => { for (const n of [master, mix, tap, send]) if (n) n.disconnect(); };
  keep.start(at); keep.stop(done); for (const o of live) { o.start(at); o.stop(stop + 0.05); }
  return { at, sung, end: done };
}
