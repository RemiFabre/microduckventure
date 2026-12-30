import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { advanceSonar, createSonar } from '../src/game/sonar.js';
import { G } from '../src/core/shaderlib.js';

test('stationary wave grows beyond the original 28 m range', () => {
  let r = .7;
  for (let i = 0; i < 120; i++) r = advanceSonar(r, 0, 0, 1 / 60);
  assert.ok(r >= 64 && r < 66, r);
});

for (const speed of [15, 46, 66, 85]) test(`wave catches swimmer moving at ${speed} m/s`, () => {
  let r = .7, d = 0, previous = 0;
  for (let i = 0; i < 180; i++) {
    previous = d; d += speed / 60; r = advanceSonar(r, d, previous, 1 / 60);
    assert.ok(r > d, `wave ${r} behind player ${d}`);
  }
});

test('out-run wall catches up without teleporting and has a range limit', () => {
  let r = 20, d = 35, previous = 34.8;
  const start = r;
  r = advanceSonar(r, d, previous, .1);
  assert.ok(r > start && r <= start + 10);
  for (let i = 0; i < 20; i++) { previous = d; d += .2; r = advanceSonar(r, d, previous, .1); }
  assert.ok(r > d);
  assert.equal(advanceSonar(279, 300, 290, 1), 280);
  assert.equal(advanceSonar(10, 5, 5, 0), 10);
});

function fixture(saved = null, reduced = false) {
  const events = {}, btnEvents = {}, selectEvents = {}, storage = new Map(saved ? [['duckventure.sonarKey', saved]] : []);
  globalThis.addEventListener = (name, f) => { events[name] = f; };
  globalThis.matchMedia = () => ({ matches: reduced });
  globalThis.localStorage = { getItem: k => storage.get(k), setItem: (k,v) => storage.set(k,v) };
  const label = {}, attrs = {}, button = {
    hidden: true, disabled: true, classList: { toggle() {} }, blur() {},
    querySelector: () => label, setAttribute: (k,v) => { attrs[k] = v; },
    addEventListener: (k,f) => { btnEvents[k] = f; },
  };
  const keySelect = { value: '', addEventListener: (k,f) => { selectEvents[k] = f; } };
  const scene = new THREE.Scene(), player = { pos: new THREE.Vector3(0,-10,0) };
  let available = true, pings = 0, compiled = 0;
  const sonar = createSonar({
    scene, player, button, keySelect, camera: new THREE.PerspectiveCamera(),
    renderer: { compile: () => ++compiled }, audio: { start() {}, sonar() { pings++; } },
    available: () => available, soundOn: () => true,
  });
  const key = (code, extra = {}) => { let fired = false; events.keydown({ code, preventDefault() { fired = true; }, ...extra }); return fired; };
  return { sonar, player, scene, button, keySelect, label, attrs, storage, key, select(v) { keySelect.value=v; selectEvents.change(); }, touch: () => btnEvents.click(), setAvailable: v => { available = v; }, pings: () => pings, compiled: () => compiled };
}

test('default key, wall precompile, cooldown, touch and cleanup', () => {
  const f = fixture();
  f.sonar.update(.01);
  assert.equal(f.compiled(), 1);
  assert.equal(f.label.textContent, 'P');
  assert.equal(f.attrs['aria-keyshortcuts'], 'P');
  assert.equal(f.button.disabled, false);
  assert.equal(f.key('KeyP'), true);
  assert.equal(f.key('KeyP'), false);
  assert.equal(f.pings(), 1);
  assert.equal(f.scene.children[0].visible, true);
  f.sonar.update(.5);
  assert.ok(G.uSonar.value.w > 16);
  f.sonar.update(3.2);
  assert.equal(G.uSonarStrength.value, 0);
  assert.equal(f.scene.children[0].visible, false);
  f.sonar.update(.4);
  f.touch();
  assert.equal(f.pings(), 2);
  f.setAvailable(false); f.sonar.update(.1);
  assert.equal(G.uSonarStrength.value, 0);
  assert.equal(f.button.hidden, true);
  assert.equal(f.key('KeyP'), false);
});

test('settings persistence, invalid binding fallback, no reserved or modified keys', () => {
  const f = fixture('KeyW');
  assert.equal(f.label.textContent, 'P');
  f.select('KeyR');
  assert.equal(f.label.textContent, 'R');
  assert.equal(f.storage.get('duckventure.sonarKey'), 'KeyR');
  assert.equal(f.key('KeyP'), false);
  assert.equal(f.key('KeyR', { repeat: true }), false);
  assert.equal(f.key('KeyR', { ctrlKey: true }), false);
  assert.equal(f.key('KeyR', { target: { matches: () => true } }), false);
  f.select('KeyW');
  assert.equal(f.keySelect.value, 'KeyR');
  assert.equal(f.key('KeyR'), true);
  const reopened = fixture('KeyR', true);
  assert.equal(reopened.label.textContent, 'R');
  assert.equal(reopened.key('KeyR'), true);
  reopened.sonar.update(.5);
  assert.equal(G.uSonarStrength.value, .55);
});

test('world wrap keeps the wave origin and player distance consistent', () => {
  const f = fixture(); f.sonar.pulse(); f.sonar.update(.2);
  f.player.pos.x += 1000; f.player.pos.z -= 1000;
  f.sonar.shift(1000, -1000); f.sonar.update(.2);
  assert.deepEqual(G.uSonar.value.toArray().slice(0, 3), [1000, -10, -1000]);
  assert.ok(G.uSonar.value.w > 13 && G.uSonar.value.w < 14);
});
