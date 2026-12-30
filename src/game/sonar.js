// An optional discovery pulse: a single spherical wall and a fading echo on
// existing underwater surfaces. Its origin stays fixed as the player swims.
import * as THREE from 'three';
import { G, GLSL_COMMON, worldMaterial } from '../core/shaderlib.js';

export const SONAR_GLSL = /* glsl */`
uniform vec4 uSonar;
uniform float uSonarStrength;
vec3 sonarGlow(vec3 wp) {
  if (uSonarStrength <= 0. || wp.y >= 0. || uCam.y >= 0.) return vec3(0.);
  float trail = uSonar.w - length(wp - uSonar.xyz);
  float echo = smoothstep(-3., 1., trail) * (1. - smoothstep(5., 35., trail));
  float reach = 1. - smoothstep(75., 145., distance(uCam, wp));
  // Applied after water absorption: the illuminated shape reads even in murky water.
  return vec3(.24, .93, 1.15) * echo * reach * uSonarStrength;
}
`;

const DURATION = 3.6, COOLDOWN = 4, BASE_SPEED = 32, MAX_SPEED = 100, MAX_RANGE = 280;
const KEY_STORE = 'duckventure.sonarKey';
const KEYS = ['KeyP', 'KeyB', 'KeyO', 'KeyR', 'KeyU'];
// A fast swimmer can race the wall, but the radial speed adapts to close the gap.
export function advanceSonar(radius, distance, previousDistance, dt) {
  if (dt <= 0) return radius;
  const outwardSpeed = Math.max(0, (distance - previousDistance) / dt);
  const catchUp = outwardSpeed + 9 + Math.max(0, distance + 6 - radius) * 2.5;
  return Math.min(MAX_RANGE, radius + Math.min(MAX_SPEED, Math.max(BASE_SPEED, catchUp)) * dt);
}
const V_WALL = /* glsl */`
out vec3 vWp;
out vec3 vNormal;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.);
  vWp = w.xyz; vNormal = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const F_WALL = /* glsl */`
${GLSL_COMMON}
layout(location = 0) out highp vec4 fragColor;
uniform float uSonarStrength;
in vec3 vWp;
in vec3 vNormal;
void main() {
  if (vWp.y >= 0.) discard;
  float d = distance(vWp, uCam);
  float rim = pow(1. - abs(dot(normalize(vNormal), normalize(uCam - vWp))), 2.);
  float reach = smoothstep(.5, 3., d) * (1. - smoothstep(75., 145., d));
  float a = (.075 + .24 * rim) * uSonarStrength * reach * (1. - smoothstep(-1., 0., vWp.y));
  // A soft translucent wall, not an opaque screen or a line on a plane.
  vec3 c = vec3(.16, .86, 1.10);
  fragColor = vec4(c, a);
}`;

export function createSonar({ scene, renderer, camera, player, audio, button, keySelect, available, soundOn }) {
  const wall = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24),
    worldMaterial({ vert: V_WALL, frag: F_WALL, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true }));
  wall.name = 'sonar-wall';
  scene.add(wall);
  // Compile at startup instead of the first pulse (one new shader program).
  renderer.compile(wall, camera, scene);
  wall.visible = false;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let age = DURATION, cooldown = 0, radius = .7, previousDistance = 0;
  let ready = false, shortcut = 'KeyP';
  try { const saved = localStorage.getItem(KEY_STORE); if (KEYS.includes(saved)) shortcut = saved; } catch {}
  const keyLabel = button.querySelector('span');
  function showKey() {
    const letter = shortcut.slice(3);
    keySelect.value = shortcut;
    keyLabel.textContent = letter;
    button.title = 'Sonar pulse · ' + letter;
    button.setAttribute('aria-keyshortcuts', letter);
  }
  showKey();
  keySelect.addEventListener('change', () => {
    if (KEYS.includes(keySelect.value)) {
      shortcut = keySelect.value;
      try { localStorage.setItem(KEY_STORE, shortcut); } catch {}
    }
    showKey();
  });
  const strength = () => Math.min(1, age / .16, (DURATION - age) / .70) * (reduced ? .55 : 1);
  function hide() { wall.visible = false; G.uSonarStrength.value = 0; age = DURATION; }
  function syncButton(on) {
    button.hidden = !on;
    const can = on && cooldown === 0;
    if (can !== ready) { ready = can; button.disabled = !can; }
    button.classList.toggle('cooling', on && cooldown > 0);
  }
  function pulse() {
    if (!available() || cooldown > 0) return false;
    wall.position.copy(player.pos);
    age = 0; cooldown = COOLDOWN; radius = .7; previousDistance = 0;
    G.uSonar.value.set(wall.position.x, wall.position.y, wall.position.z, radius);
    wall.scale.setScalar(radius); wall.visible = true;
    if (soundOn()) { audio.start(); audio.sonar(); }
    syncButton(true);
    return true;
  }
  button.addEventListener('click', () => { pulse(); button.blur(); });
  addEventListener('keydown', (event) => {
    if (event.code !== shortcut || event.repeat || event.metaKey || event.ctrlKey || event.altKey ||
        event.target?.matches?.('input, textarea, select, [contenteditable=true]')) return;
    if (pulse()) event.preventDefault();
  });
  return {
    pulse,
    update(dt) {
      // Cooldown recovers during active gameplay even when the duck is out of the water.
      cooldown = Math.max(0, cooldown - dt);
      if (!available()) { hide(); syncButton(false); return; }
      age = Math.min(DURATION, age + dt);
      if (age === DURATION) hide();
      else {
        const distance = player.pos.distanceTo(wall.position);
        radius = advanceSonar(radius, distance, previousDistance, dt);
        previousDistance = distance;
        wall.scale.setScalar(radius);
        G.uSonar.value.w = radius;
        G.uSonarStrength.value = strength();
      }
      syncButton(true);
    },
    shift(dx, dz) {
      wall.position.x += dx; wall.position.z += dz;
      G.uSonar.value.x += dx; G.uSonar.value.z += dz;
    },
  };
}
