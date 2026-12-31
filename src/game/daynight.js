import * as THREE from 'three';
import { G, SUN0 } from '../core/shaderlib.js';
import { WORLD } from '../world/terrain.js';

// Real seconds for one 24-hour day on the Earth. 720 s = 12 minutes: an hour of the game is 30 seconds, a night at
// the start (about 8 hours) about 4 minutes, a sunset about a minute. Exploration games mostly take 20 to 30
// minutes for a day (a night of 4.5 to 9); ours is played in shorter visits, and the first evening should come
// within the first visit.
export const DAY_S = 720;
// How much travel changes the hour and the latitude: the clock's Earth is SPREAD periods of the world round (20: about
// 1,311 km). An hour of local time is 55 km east or west, a degree of latitude 3.6 km north or south. A long flight
// shifts the hour by an hour or two; travel never runs the clock backwards at the game's speeds (flying west would
// need about 6,500 km/h).
export const SPREAD = 20;
// The latitude swings between LAT_N and LAT_S, both south (the phase turning once per SPREAD periods): the night lasts
// 9 hours at 42 south, 8 at the start's 50, 7 at 55 (its sun still 12 degrees under the horizon at midnight: a full
// night). From the start the far south is about 280 km away, the far north about 375 km.
const LAT_N = -42, LAT_S = -55;
const START_H = 18.5;
const LAT0 = -50;                // degrees: the start's latitude (z = 0)
const DECL = -23 * Math.PI / 180;  // the sun's declination in early January
const D2R = Math.PI / 180, TAU = Math.PI * 2;
const sat = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const ss = (a, b, x) => { const t = sat((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const SUNC0 = [1.7, 1.6, 1.45];
// metres above the Earth: the duck stops turning with the Earth between these heights (the light's hand-over, below)
const SPIN_LO = 30000, SPIN_HI = 60000;

// laps: [x, z], the whole periods the duck went round in x and in z (the game keeps it in the save and counts the
// world's wraps into it, modulo SPREAD: the clock's Earth repeats every SPREAD periods); its place on the clock's
// Earth is x + laps[0] * WORLD, z + laps[1] * WORLD
export function createDayNight(laps = [0, 0]) {
  const sunT = new THREE.Vector3(), lightE = new THREE.Vector3(), v = new THREE.Vector3(), qS = new THREE.Quaternion(), qI = new THREE.Quaternion(), tS = new THREE.Vector3(); let sNew = true;
  const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), e3 = new THREE.Vector3();
  const U = {
    uSunT: G.uSunT.value, uLc: G.uLc.value, uAmbK: G.uAmbK.value, uNk: G.uNk.value, uSunC: G.uSunC.value, uMoonC: G.uMoonC.value,
  };
  const st = { hour: START_H, lat: LAT0, sunY: 1, night: 0, lamps: 0, offset: 0, hold: null, day: 1, exp: 1, light: [1, 1, 1], amb: [1, 1, 1] };
  // a test or a clip may ask for a time: ?time=21.5 (local time at the start of play)
  try { const t = new URLSearchParams(location.search).get('time'); if (t !== null && isFinite(+t)) st.offset = ((+t - START_H) % 24 + 24) % 24; } catch (e) { /* no page */ }

  let uw = 0;   // under water, eased
  const R = WORLD * SPREAD;
  const LC = (LAT_N + LAT_S) / 2 * D2R, LA = (LAT_N - LAT_S) / 2 * D2R, PH0 = Math.asin((LAT0 * D2R - LC) / LA);
  const latAt = (z) => LC + LA * Math.sin(PH0 - TAU * z / R);
  const lonAt = (x) => TAU * x / R;
  const ux = (x) => x + (laps[0] || 0) * WORLD, uz = (z) => z + (laps[1] || 0) * WORLD;   // (the place on the clock's Earth)
  // how fast the Earth's ground slides under a duck at `alt` metres (m per second of the clock, towards the east):
  // the speed at which the hour's line goes round (R / DAY_S), so that the hour under the duck holds
  const spin = (alt) => ss(SPIN_LO, SPIN_HI, alt) * R / DAY_S;
  // the local time (hours) at x, for a clock of `secs`
  const hourAt = (secs, x) => { const h = START_H + st.offset + secs * 24 / DAY_S + lonAt(x) / TAU * 24; return ((h % 24) + 24) % 24; };
  // the sun's direction at (x, z) for a clock of `secs`, in the game's axes (x east, y up, -z north)
  function sunAt(secs, x, z, out) {
    const H = (hourAt(secs, x) - 12) / 24 * TAU, f = latAt(z);
    const up = Math.sin(f) * Math.sin(DECL) + Math.cos(f) * Math.cos(DECL) * Math.cos(H);
    const east = -Math.cos(DECL) * Math.sin(H);
    const north = Math.cos(f) * Math.sin(DECL) - Math.sin(f) * Math.cos(DECL) * Math.cos(H);
    return out.set(east, up, -north).normalize();
  }
  // how long the night lasts at a latitude (hours: the sun under the horizon), for the notes and the tests
  const nightHours = (latDeg) => { const c = -Math.tan(latDeg * D2R) * Math.tan(DECL); return c <= -1 ? 0 : c >= 1 ? 24 : 24 - 2 * Math.acos(c) / D2R / 15; };

  // once a frame. secs: the game's clock; x, z: where the duck is on the Earth; away: on another world; alt: metres
  // above the Earth (the light hands over to space's sun from 30 to 60 km); under: how deep the camera is under water
  // (metres; 0 out of it)
  function update(secs, x, z, away, alt, under) {
    x = ux(x); z = uz(z);
    if (st.hold !== null) st.offset += ((st.hold - hourAt(secs, x)) % 24 + 36) % 24 - 12;   // (a held time: the clock stands still there)
    st.hour = hourAt(secs, x); st.lat = latAt(z) / D2R;
    sunAt(secs, x, z, sunT);
    const y = sunT.y; st.sunY = y;
    // the sun's light: full from 6 degrees up, gold low down, gone 1 degree under the horizon
    const sk = ss(-0.02, 0.11, y), warm = 1 - ss(0.02, 0.34, y);
    // the moon's: it comes up as the sun goes down (full, opposite the sun), up to about a fifteenth of the sun's
    const mk = ss(-0.02, -0.16, y);
    // the light's direction: the sun or the moon, never under 3 degrees (the water's formulas divide by its height)
    if (y > -0.02) lightE.copy(sunT); else lightE.copy(sunT).multiplyScalar(-1);
    if (lightE.y < 0.05) { const h = Math.hypot(lightE.x, lightE.z) || 1, k = Math.sqrt(1 - 0.05 * 0.05) / h; lightE.set(lightE.x * k, 0.05, lightE.z * k); }
    // (deep under water the night is lifted: a new game starts on the sea floor, about 55 m down, and its first minutes
    // must stay readable; the moonlit sea is blue and dim, the glowing plankton and plants still stand out. Near the
    // surface the night stays as dark as above it)
    uw += (ss(8, 45, under || 0) - uw) * 0.08; const m2 = 1 + 1.6 * uw;
    const lr = sk * (1 - 0.06 * warm) + mk * 0.085 * m2, lg = sk * (1 - 0.42 * warm) + mk * 0.105 * m2, lb = sk * (1 - 0.72 * warm) + mk * 0.16 * m2;   // (a blue-silver moon: the ground and the paths read on a phone at night)
    // the sky's light: blue all day, rosy at dusk, deep blue at night
    const day = ss(-0.17, 0.2, y), dusk = Math.exp(-(((y + 0.03) / 0.13) ** 2)), night = ss(-0.03, -0.22, y);
    const n0 = 1 + 1.3 * uw, ar = 0.075 * n0 + (1 - 0.075 * n0) * day + 0.10 * dusk, ag = 0.10 * n0 + (1 - 0.10 * n0) * day + 0.03 * dusk, ab = 0.165 * n0 + (1 - 0.165 * n0) * day + 0.02 * dusk;
    const lamps = ss(0.07, -0.04, y);
    const S = G.uSun0.value;
    if (away) tS.copy(SUN0);
    else { const f = ss(2500000, 25000000, alt); qS.setFromUnitVectors(sunT, SUN0); qI.identity().slerp(qS, f); tS.copy(sunT).applyQuaternion(qI).normalize(); }
    if (sNew) { S.copy(tS); sNew = false; } else { qS.setFromUnitVectors(S, tS); qI.identity().slerp(qS, 0.06); S.applyQuaternion(qI).normalize(); }
    // the handover to space's sun, high up (and on the worlds: always day)
    const e = away ? 0 : 1 - ss(30000, 60000, alt);
    const mixv = (a, b) => b + (a - b) * e;   // e = 1: the Earth's
    st.day = mixv(ss(-0.12, 0.32, y), 1);   // (the day's blue leaves the sky sooner than its light: the dusk's colours show)
    st.night = mixv(night, 0); st.lamps = mixv(lamps, 0); st.exp = 1 + 0.55 * st.night;
    if (e >= 1) G.uSun.value.copy(lightE);
    else if (e <= 0) G.uSun.value.copy(S);
    else { const c = lightE.dot(S); if (c > 0.95) G.uSun.value.copy(S).lerp(lightE, e).normalize(); else G.uSun.value.copy(e > 0.5 ? lightE : S); }
    // (directions far apart: the light dips to nothing at the switch, so that the duck's light never jumps)
    const c0 = lightE.dot(S), dip = ss(0.95, 0.7, c0), ke = mixv(1, 0) * (1 - dip) + ss(0.5, 1, e) * dip, ks = (1 - e) * (1 - dip) + ss(0.5, 0, e) * dip;
    st.light[0] = lr * ke + ks; st.light[1] = lg * ke + ks; st.light[2] = lb * ke + ks;
    U.uLc.set(SUNC0[0] * st.light[0], SUNC0[1] * st.light[1], SUNC0[2] * st.light[2]);
    st.amb[0] = mixv(ar, 1); st.amb[1] = mixv(ag, 1); st.amb[2] = mixv(ab, 1);
    U.uAmbK.set(st.amb[0], st.amb[1], st.amb[2]);
    U.uNk.set(st.day, mixv(dusk, 0) * (1 - 0.0), st.night, st.lamps);
    if (away) U.uSunT.copy(SUN0); else U.uSunT.copy(sunT);
    // the discs: the sun reddens as it sets; the moon shows once the sky has darkened
    const sv = away ? 1 : mixv(ss(-0.06, 0.0, y), 1);
    U.uSunC.set(sv, sv * (1 - 0.35 * warm * e), sv * (1 - 0.62 * warm * e));
    const mv = mixv(ss(0.02, -0.12, y), 0); U.uMoonC.set(2.6 * mv, 2.75 * mv, 3.1 * mv);
    // the stars' frame: the celestial pole (north, under the horizon in the south) and the sun's meridian
    const f = latAt(z);
    e3.set(0, Math.sin(f), -Math.cos(f));
    e1.copy(sunT).addScaledVector(e3, -sunT.dot(e3)).normalize(); e2.crossVectors(e3, e1);
    G.uStarM.value.set(e1.x, e2.x, e3.x, e1.y, e2.y, e3.y, e1.z, e2.z, e3.z);
  }
  return {
    update, sunAt, hourAt, nightHours, spin, st, DAY_S, SPREAD, laps,
    get hour() { return st.hour; },
    // set the local time where the duck is now (hours); hold(h) keeps it there, hold(null) lets the clock run again
    set(h, secs, x) { st.offset += ((h - hourAt(secs, ux(x))) % 24 + 36) % 24 - 12; },
    hold(h) { st.hold = h === undefined ? null : h; },
  };
}
