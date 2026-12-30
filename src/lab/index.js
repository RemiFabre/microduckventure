// ============================================================================
// The MicroDuckventure lab's glue (the Lab menu: experiments and jumps). The game keeps its own main.js; the lab
// adds its experiments through this one module so that each can move into the main game by itself:
//   const lab = createLab(ctx)    after the boat and the ramps exist (ctx: see below)
//   lab.frame(I)                  in the frame, before player.update (reads the input edges the experiments need)
//   lab.update(dt, camera, away)  in the frame, after player.update
//   lab.trick(turns)              from events.onTrick: true when an experiment took the trick (its own toast)
// The jump menu (straight to places, to test faster) is here too:
// a "Lab" panel on the first screen, the L key or the LAB pill while playing, and ?goto=<id> in the address.
// ============================================================================
import { createSpout } from './spout.js';
import { createCometSurf } from './comet.js';
import { createMantaRide } from './manta.js';
import { createStunts } from './stunts.js';
import { createSkySea, SKY_Y, SKY_R } from './skysea.js';
import { FLOAT } from '../game/player.js';
import { createGhost } from './ghost.js';
import { createLavaBoat } from './lava.js';
import { createBigSplash } from './splash.js';
import { createReentry } from './reentry.js';
import { createSkywrite } from './skywrite.js';
import { createSlingshot } from './slingshot.js';
import { createHoleLap } from './holelap.js';
import { createRoute } from './route.js';
import { createVersionsPill } from './versions.js';
import { createStormFx } from './stormfx.js';
import { setGround } from '../world/terrain.js';
import { createStorm } from '../game/storm.js';
import * as THREE from 'three';
import { atan2, hypot, max, PI } from '../core/math.js';
import { GIANTS, setGiants } from '../game/giants.js';


export function createLab(ctx) {
  const { scene, P, player, quest, audio, toast, buzz, flash, terrain, start, touchUI, $ } = ctx;
  const storm = ctx.storm || (() => {
    const b = quest.spots.boat, j = quest.spots.jet, L = hypot(j.x - b.x, j.z - b.z) || 1, ux = (j.x - b.x) / L, uz = (j.z - b.z) / L;
    return createStorm({ scene, x: j.x + ux * 900 - uz * 1500, z: j.z + uz * 900 + ux * 1500, y: 430, on: { inside() { flash.v = max(flash.v, 0.5); buzz(25); } } });
  })();
  const ownStorm = !ctx.storm;

  // Ideas 4 and 5 and the storm's mood went into the main game. Built on a
  // game that has them (ctx.rides = its labRides), the lab uses the game's own and adds only the rest.
  const rides = ctx.rides || null;
  let spout, sfx, surf;
  if (rides) { ({ spout, sfx, surf } = rides); }
  else {
    // ---- idea 4: the waterspout
    spout = createSpout({ scene, P, home: storm.home });
    P.ride = spout.wrapRide(P.ride);
    spout.sound(audio);
    spout.on = {
      near(inBoat) { toast('A waterspout!', inBoat ? 'Sail the boat into it' : 'Come back in the boat: it lifts you up', 3000); },
      lift() { audio.boostKick(); audio.splash(1); buzz([20, 40, 20, 40, 20]); flash.v = max(flash.v, 0.3); toast('Waterspout!', 'Steer to spin · push up to climb faster · ' + (touchUI() ? 'HOP' : 'Space') + ' throws you where the bow points', 3000); },
      top() { buzz([15, 30, 15]); toast('The top', 'Aim the bow, then ' + (touchUI() ? 'HOP' : 'Space') + ' · push up + ' + (touchUI() ? 'HOP' : 'Space') + ': into the storm cloud', 3400); },
      cloud() { audio.boostKick(); buzz([20, 30, 20, 30, 40]); flash.v = max(flash.v, 0.5); }, // (up through the storm cloud's middle, where the Current gem hangs: the game says the rest)
      fling() { audio.trail(); buzz([10, 30, 10]); },
      land(turns) { toast('Waterspout ride', turns ? turns * 360 + '!' : 'Splash!', 2400); },
      gust() { audio.boostKick(); toast('Updraft', 'The waterspout spins you up', 1500); },
    };
    // the storm's mood round the cloud: grey, rain, gusts on the sea, lightning that lights the scene, thunder
    sfx = createStormFx({ scene, P, storm, spout, audio, flash, G: ctx.G });

    // ---- idea 5: comet surfing (the boat rides a comet's tail up to its head)
    surf = createCometSurf({ scene, P, space: ctx.space, player, boat: ctx.boat, duck: ctx.duck, hasBoat: () => !!ctx.save.got.boat,
      can(on) { if (on) P.can.boat = true; else ctx.applyParts(); } });
    P.ride = surf.wrapRide(P.ride);
    surf.on = {
      offer() { toast('A comet!', 'Fly into its tail: your boat surfs it', 3200); },
      noBoat() { toast('A comet\'s tail', 'With the boat you could surf it', 2600); },
      start() { audio.boostKick(); audio.chirp(); buzz([15, 30, 15, 30]); flash.v = max(flash.v, 0.6); toast('Comet surfing!', 'Steer to carve and spin · ' + (touchUI() ? 'HOP' : 'Space') + ' jumps off', 2800); },
      end(turns, km) { audio.trail(); buzz([10, 30, 10, 30, 40]); flash.v = max(flash.v, 0.7); setTimeout(() => toast('Comet surfed · ' + km.toLocaleString('en-US') + ' km', turns ? turns * 360 + '! · speed surge' : 'Speed surge', 2800), 1700); }, // (after the game's own speed toasts: the throw crosses escape speed)
    };
  }

  // ---- idea 10: ride a manta
  const manta = createMantaRide({ scene, P, life: ctx.life, can(on) { if (on) { P.can.fly = false; P.can.boat = false; } else ctx.applyParts(); } });
  // the ride's card must be read (another card, a duckling's, could take its place: then Space, pressed to get on,
  // let go): shown again once the other card is gone, until it has stood 2 s
  let mantaCard = null;
  const sayManta = () => toast('A manta carries you', 'Steer it · ' + (touchUI() ? 'BOOST' : 'Shift') + ' beats faster · at the surface it leaps · ' + (touchUI() ? 'STOP' : 'Space') + ' lets go', 4200);
  function mantaCardStep(dt) {
    if (!mantaCard) return;
    if (manta.st.mode !== 'ride') { mantaCard = null; return; }
    const t = $('toast'), on = !!t && t.classList.contains('on'), first = on && t.firstChild && t.firstChild.nodeType === 3 ? t.firstChild.textContent : '';
    if (first === 'A manta carries you') { mantaCard.seen += dt; if (mantaCard.seen > 2) mantaCard = null; }
    else if (!on) sayManta();
  }
  manta.on = {
    offer() { toast('A manta ray', 'Swim onto its back', 2600); },
    mount() { audio.pickup(0); audio.splash(0.4); buzz([15, 40, 15]); flash.v = max(flash.v, 0.25); mantaCard = { seen: 0 }; sayManta(); },
    leap(n) { audio.splash(1); audio.quack(1.3, 1); buzz(20); if (n === 1 || n % 5 === 0) toast(n === 1 ? 'Manta leap!' : n + ' leaps', '', 1300); },
    splash() { audio.splash(0.8); },
    off() { audio.chirp(); toast('Bye, manta', 'Find another one to ride', 1800); },
  };

  // ---- idea 9: a stunt park on the moons
  const stunts = createStunts({ scene, P, space: ctx.space, setGround });
  stunts.on = {
    near(w) { toast('Stunt park', 'Ramps on ' + (w.id === 'moon' ? 'the Ring Moon' : w.name) + ' · drive over them · in the air the stick flips', 3600); },
    trick(name, air) { audio.trail(); buzz([10, 30, 10, 30, 30]); flash.v = max(flash.v, 0.45); toast(name, air.toFixed(1) + ' s in the air · speed surge', 2200); },
    wobble() { audio.step(1); buzz(30); toast('Wobbly!', 'Land it level for a trick', 1400); },
    air(t) { audio.chirp(); toast('Big air', t.toFixed(1) + ' s', 1200); },
  };
  const toWorld = (worldId) => { // stand beside that world's vehicle (the game re-bases itself on the world next frame)
    const car = stunts.vehicleOf(worldId); if (!car) return;
    // the star is taken already (the rover's road leads to it: driving over it made the duck a giant mid-jump), small
    ctx.save.got.giant = 1; ctx.save.small = 1; ctx.applyParts(); quest.load(ctx.save.got);
    const wd = ctx.space.worlds.find((x) => x.id === worldId), up = car.uPos.clone().sub(wd.c).normalize(), side = new THREE.Vector3(1, 0, 0).applyQuaternion(car.uQuat);
    const p = car.uPos.clone().addScaledVector(up, 1.5).addScaledVector(side, -3.2); ctx.space.toLocal(p);
    player.place(p.x, p.z, p.y); player.setMode('walk'); P.grounded = false; P.vel.set(0, 0, 0);
  };

  // ---- idea 17 (batch 2): a boat on the lava, in Ember's volcano
  const lava = createLavaBoat({ scene, P, player, space: ctx.space, setGround, save: ctx.save, applyParts: () => ctx.applyParts(), boat: ctx.boat, duck: ctx.duck, rings: ctx.rings, ramps: ctx.ramps });
  P.ride = lava.wrapRide(P.ride);
  const setRivers = (on) => { if (ctx.space) (ctx.space.labs || (ctx.space.labs = {})).rivers = !!on; try { localStorage.setItem('dvLabRivers2', on ? '1' : '0'); } catch {} };
  const rivers = () => !!(ctx.space && ctx.space.labs && ctx.space.labs.rivers);
  { const q = new URLSearchParams(location.search).get('rivers'); let v = null; try { v = localStorage.getItem('dvLabRivers2'); } catch {}
    if (ctx.space) (ctx.space.labs || (ctx.space.labs = {})).rivers = q !== null ? q !== '0' : v !== '0'; }
  lava.on = {
    near(boat) { toast('The lake of lava', boat ? 'Come down on it in the boat: it floats' : 'With the boat, you could sail it', 3200); },
    start() { audio.splash(1); buzz([20, 40, 20]); flash.v = max(flash.v, 0.3); toast('Lava boat!', lava.st.axis > lava.lakeR ? 'Follow the river up: it leads to the volcano' : 'It floats on the lava · sail into the fire in the middle: it throws you out', 3400); },
    leap(v) { if (v > 20) { audio.boostKick(); buzz([10, 30, 10]); } },
    throw() { audio.boostKick(); audio.trail(); buzz([30, 30, 30, 30, 60]); flash.v = max(flash.v, 0.7); toast('Thrown by the volcano!', 'Fly back down to the lava to sail again', 2800); },
    leave() {},
  };

  // ---- ideas 14 and 22 (batch 2): come home like a falling star (a heat-shield glow and a fire trail, no number), the biggest splash, and
  // the giant's cannonball (its splash, about 50 m high, lifts the moored boat)
  const heatEl = document.createElement('div'); heatEl.id = 'labHeat'; heatEl.style.display = 'none'; document.body.appendChild(heatEl);
  const splash = createBigSplash({ scene, boat: ctx.boat, P });
  const fall = createReentry({ scene, P, splash, el: heatEl, space: ctx.space });
  splash.on.hit = (s) => { audio.splash(1); if (s > 2) audio.boostKick(); buzz(s > 2 ? [40, 30, 60, 30, 80] : [30, 30, 40]); P.cam.shake = max(P.cam.shake || 0, Math.min(1.5, 0.4 * s)); };
  fall.on.splash = (sp) => { toast('Splashdown!', Math.round(sp * 3.6).toLocaleString('en-US') + ' km/h into the sea', 3000); fall.st.Tmax = 0; }; // (no temperature on screen: a heat-shield glow only)
  fall.on.cannonball = () => { toast('Cannonball!', 'A 50 m splash · the wave lifts the boat', 2800); };

  // ---- idea 21 (batch 2): leave your mark: X held (or the Smoke button) writes in the sky; tracks in the dust
  const writer = createSkywrite({ scene, P, player, terrain });
  let smokeKey = false, smokeBtn = false, skyOn = false;
  addEventListener('keydown', (e) => { if (e.code === 'KeyX' && !e.repeat && skyOn) { smokeKey = true; if (!writer.st.said) { writer.st.said = 1; toast('Skywriting', 'Hold X: smoke behind you · write in the sky', 2400); } } });
  addEventListener('keyup', (e) => { if (e.code === 'KeyX') smokeKey = false; });
  addEventListener('blur', () => { smokeKey = false; smokeBtn = false; });
  const smokeEl = document.createElement('button'); smokeEl.id = 'labSmoke'; smokeEl.textContent = 'Smoke'; smokeEl.style.display = 'none'; document.body.appendChild(smokeEl);
  smokeEl.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); smokeBtn = true; smokeEl.classList.add('on'); });
  for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) smokeEl.addEventListener(ev, () => { smokeBtn = false; smokeEl.classList.remove('on'); });

  // ---- idea 16 (batch 2): the gravity slingshot: skim low round a world, turn, come out faster; the path glows
  const sling = createSlingshot({ scene, P, player, space: ctx.space });
  sling.on = {
    start(w) { if (!sling.st.saidStart && !ctx.save.toldSling) { sling.st.saidStart = 1; ctx.save.toldSling = 1; toast('Gravity assist?', 'Skim low round ' + (w.name || 'it') + ' and turn with it: you come out faster', 3000); } },
    assist(w, kms, turn) { audio.boostKick(); audio.chirp(); buzz([15, 30, 15, 30, 60]); flash.v = max(flash.v, 0.5); toast('Gravity assist · +' + kms + ' km/s', 'Round ' + (w.name || 'the world') + ', turned ' + turn + ' degrees', 3200); },
    miss(w, why) { if (why === 'high') toast('No assist', 'Too high: skim under a fifth of its radius', 2200); else if (why === 'straight') toast('No assist', 'Turn round it: at least 25 degrees', 2200); },
  };

  // ---- idea 19 (batch 2): the last lap round the black hole, in the boat on its disc of fire
  const lapEl = document.createElement('div'); lapEl.id = 'labLap'; lapEl.style.display = 'none'; document.body.appendChild(lapEl);
  const holeLap = createHoleLap({ P, player, space: ctx.space, boat: ctx.boat, duck: ctx.duck, el: lapEl, camera: ctx.camera, can(on) { if (on) P.can.boat = true; else ctx.applyParts(); } });
  holeLap.hasBoat = () => !!ctx.save.got.boat;
  P.ride = holeLap.wrapRide(P.ride);
  holeLap.on = {
    start() { audio.boostKick(); buzz([20, 40, 20, 40]); flash.v = max(flash.v, 0.6); toast('The disc of fire!', 'Round the black hole, faster each lap · left and right: in and out · ' + (touchUI() ? 'HOP' : 'Space') + ' jumps off', 3600); },
    lap(n, v) { audio.chirp(); buzz([10, 20, 10]); toast('Lap ' + (n + 1), Math.round(v / 1000).toLocaleString('en-US') + ' km/s', 1600); }, // (the lap that starts, as the corner says: n laps are done)
    end(why, laps) { if (why === 'slip') { flash.v = max(flash.v, 0.8); toast('The last lap', laps + ' laps round the black hole · into the tunnel', 3000); } else { audio.boostKick(); toast('Jumped off the disc', laps + ' laps · keep away from the hole!', 2600); } },
  };

  // ---- the duck's route among the stars (a design for the space guide): a Lab switch, on
  const route = createRoute({ space: ctx.space, camera: ctx.camera });
  { let v = null; try { v = localStorage.getItem('dvLabRoute'); } catch {} if (ctx.space.dbg) ctx.space.dbg.route = v !== '0'; }
  const setRoute = (on) => { if (ctx.space.dbg) ctx.space.dbg.route = !!on; try { localStorage.setItem('dvLabRoute', on ? '1' : '0'); } catch {} };

  // ---- idea 11: a sea above the clouds, with waterfalls (seen from where the wings are found)
  const chooseBoat = () => { ctx.save.ride = 2; ctx.save.sky = 0; ctx.applyParts(); }; // (sky = 0: the game's boat that sails in the air takes the water)
  const sky = createSkySea({ scene, P, player, home: quest.spots.wings, chooseBoat, hasBoat: () => !!ctx.save.got.boat });
  P.ride = sky.wrapRide(P.ride);
  sky.on = {
    see() { toast('A sea above the clouds', ctx.save.got.boat ? 'Fly down onto it: your boat takes the water' : 'Water floating on the clouds', 3600); },
    land() { audio.splash(1); buzz([20, 40, 20]); flash.v = max(flash.v, 0.3); toast('The sky sea', 'Sail over its edge to ride a waterfall down', 3200); },
    noBoat() { toast('The sky sea', 'With the boat you could sail it', 2400); },
    fall() { audio.boostKick(); audio.splash(1); buzz([20, 40, 20, 40, 60]); toast('Waterfall!', 'Steer to spin · ' + SKY_Y.toLocaleString('en-US') + ' m down', 2400); },
    splash(turns) { audio.splash(1); flash.v = max(flash.v, 0.4); toast('Waterfall ride · ' + SKY_Y.toLocaleString('en-US') + ' m', turns ? turns * 360 + '! · speed surge' : 'Splash!', 2600); },
  };

  // ---- idea 12: race a friend's ghost from a link
  // what the player had found, kept while a friend's race lends the friend's items, and given back when it ends
  let mine = null;
  const giveBack = () => {
    if (!mine) return; ctx.save.got = mine.got; ctx.save.small = mine.small; ctx.save.sky = mine.sky;
    if (mine.ride === undefined) delete ctx.save.ride; else ctx.save.ride = mine.ride;
    mine = null; ctx.applyParts(true); quest.load(ctx.save.got);
  };
  const parts3 = (got) => ({ palms: +got.includes('palms'), wings: +got.includes('wings'), jet: +got.includes('jet') });
  const ghost = createGhost({ scene, P, player, createDuck: ctx.createDuck,
    hueOf() { try { const c = new THREE.Color(((ctx.lookShop && ctx.lookShop.get()) || {}).coat?.color || '#f2c230'), h = {}; c.getHSL(h); return +h.h.toFixed(3); } catch { return 0.13; } },
    setup: {
      rideNow: () => (Number.isInteger(ctx.save.ride) ? ctx.save.ride : null),
      gotList: () => Object.keys(ctx.save.got).filter((k) => ctx.save.got[k]),
      small: () => !!ctx.save.small,
      apply(run) { if (!mine) mine = { got: { ...ctx.save.got }, small: ctx.save.small, ride: ctx.save.ride, sky: ctx.save.sky }; ctx.save.got = {}; for (const k of run.got) ctx.save.got[k] = 1; ctx.save.small = run.small ? 1 : 0; if (Number.isInteger(run.ride)) ctx.save.ride = run.ride; else delete ctx.save.ride; ctx.applyParts(true); quest.load(ctx.save.got); ctx.moorBoat(); },
      parts(g, got) { g.setParts(parts3(got)); },
    } });
  const chip = $('raceChip'), raceUrl = (code) => location.href.split('#')[0].split('?')[0] + '#race=' + code;
  let lastCode = '';
  const showRace = (title, text, code) => {
    lastCode = code || ''; $('raceTitle').textContent = title; $('raceText').innerHTML = text;
    $('raceLink').style.display = $('raceCopy').style.display = code ? '' : 'none'; $('raceLink').value = code ? raceUrl(code) : '';
    $('raceShare').style.display = code && navigator.share ? '' : 'none';
    ctx.ui(true); $('racePanel').classList.add('on');
  };
  ghost.on = {
    count(n) { audio.chirp(); buzz(15); toast(String(n), ghost.st.mode === 'countRec' ? 'Recording starts…' : 'Race the ghost to the gold ring', 900); },
    go(mode) { audio.boostKick(); buzz([20, 30, 20]); flash.v = max(flash.v, 0.4); toast('GO!', mode === 'rec' ? 'Recording · tap the pink chip to finish (40 s at most)' : 'Race the ghost to the gold ring', 1600); },
    tick(mode, t, dur) { chip.style.display = ''; chip.textContent = mode === 'rec' ? 'REC ' + t.toFixed(1) + ' s · tap to finish' : 'Race ' + t.toFixed(1) + ' s · ghost ' + dur.toFixed(1) + ' s'; },
    tooShort() { chip.style.display = 'none'; toast('Too short', 'Record at least 3 seconds', 2000); },
    recorded(run, code) { chip.style.display = 'none'; audio.trail(); showRace('Your race: ' + run.dur.toFixed(1) + ' s', 'Send this link to a friend: they start where you started, with the same vehicle, and race your see-through duck to the gold ring. The race is inside the link (nothing is sent anywhere).', code); },
    finish(t, dur, code) { chip.style.display = 'none'; giveBack(); const win = t < dur; win ? audio.trail() : audio.chirp(); buzz(win ? [20, 40, 20, 40, 60] : 40);
      showRace(win ? 'You beat the ghost!' : 'The ghost wins', `You: <b>${t.toFixed(1)} s</b> · ghost: <b>${dur.toFixed(1)} s</b> · ${win ? 'ahead by ' : 'behind by '}${Math.abs(dur - t).toFixed(1)} s. Send your run back: the link below holds it.`, code); },
    giveUp(dur) { chip.style.display = 'none'; giveBack(); showRace('The ghost wins', 'It took ' + dur.toFixed(1) + ' s. Try again?', ''); },
  };
  chip.onclick = () => { if (ghost.st.mode === 'rec') ghost.stopRec(); };
  $('raceCopy').onclick = async () => { const el = $('raceLink'); try { await navigator.clipboard.writeText(el.value); $('raceCopy').textContent = 'Copied'; } catch { el.select(); try { document.execCommand('copy'); $('raceCopy').textContent = 'Copied'; } catch {} } setTimeout(() => { $('raceCopy').textContent = 'Copy the link'; }, 1800); };
  $('raceShare').onclick = () => { try { navigator.share({ title: 'Race my duck', text: 'Race my duck in MicroDuckventure', url: $('raceLink').value }).catch(() => {}); } catch {} };
  $('raceGo').onclick = () => { $('racePanel').classList.remove('on'); const r = lastCode ? ghost.load(lastCode) : ghost.st.run; ctx.play(); if (r) setTimeout(() => ghost.race(r), 50); };
  $('raceClose').onclick = () => $('racePanel').classList.remove('on');
  // a link with a race in it: say so on the first screen, and race when the game starts
  let pendingRace = null;
  { const m = /#race=([\w\-.]+)/.exec(location.hash); if (m) { pendingRace = ghost.load(m[1]); if (pendingRace) { const s = $('labNote'); if (s) s.innerHTML = '<b>A friend challenges you to a race!</b> Tap Dive in: race their see-through duck to the gold ring (' + pendingRace.dur.toFixed(1) + ' s to beat)'; } } }

  const setLoops = (on) => { P.loops = !!on; try { localStorage.setItem('dvLabLoops2', on ? '1' : '0'); } catch {} };
  { const q = new URLSearchParams(location.search).get('loops'); let v = null; try { v = localStorage.getItem('dvLabLoops2'); } catch {}
    P.loops = q !== null ? q !== '0' : v === '1'; }

  const setOneFly = (on) => { P.oneFly = !!on; try { localStorage.setItem('dvLabOneFly2', on ? '1' : '0'); } catch {} ctx.applyParts(); };
  { const q = new URLSearchParams(location.search).get('onefly'); let v = null; try { v = localStorage.getItem('dvLabOneFly2'); } catch {}
    P.oneFly = q !== null ? q !== '0' : v !== '0'; }
  // (the bar and the card both say Rocket wings: a phone pass found "Jetpack" in the bar
  // after a test shortcut, whose save has no ride number (the game then shows the last vehicle), and the game's "Wings"
  // card after the swap. Stepping back from Rocket wings (the chip's left arrow or Q) goes past the wings to the boat;
  // anything else that lands on the wings, key 4 included, takes Rocket wings. The boat chosen in the air is shown as
  // the boat, so the right arrow from it goes up to Rocket wings again.)
  let shownWas = null, downTap = false;
  if ($('rideL')) $('rideL').addEventListener('click', () => { downTap = true; }, true);
  addEventListener('keydown', (e) => { if (e.code === 'KeyQ' && !ctx.isMenu()) downTap = true; }, true);
  const rideOf = (sv) => (Number.isInteger(sv.ride) ? Math.min(sv.ride, 4) : 4); // (with the jetpack found, as the game counts it)
  function oneFly() {
    const sv = ctx.save, merged = () => P.oneFly && sv.got.jet && !sv.sky && !P.veh;
    if (merged() && rideOf(sv) === 3) {
      if (downTap && shownWas === 4 && $('rideL')) $('rideL').click();
      else { sv.ride = 4; ctx.applyParts(); }
    }
    downTap = false;
    const r = rideOf(sv); shownWas = P.veh ? -1 : sv.sky && r >= 3 ? 2 : r;
    if (!merged() || r < 3) { zoneWas = null; return; }
    // wings in the air, the jetpack beyond it: low over the Earth (under 600 m) Shift is the wings' own boost, and the
    // rockets light only when climbing steeply, so a gem or the sea just ahead is not overshot at 900 km/h; already a
    // jetpack (coming down from space, diving for the sea) it stays one. (Runs just before the player's own step.)
    if (sv.got.jet) { const earth = !(ctx.space && ctx.space.world), h = P.pos.y - Math.max(terrain(P.pos.x, P.pos.z), 0); P.can.jet = !earth || P.mode === 'jet' || h > 600 || P.pitch > 0.45; }
    if (!P.labForm) { // (the released way: one name, Rocket wings, and its card for the game's Wings and Jetpack cards)
      const nm0 = $('rideName'); if (nm0 && nm0.textContent !== 'Rocket wings') nm0.textContent = 'Rocket wings';
      const t = $('toast'), w = t && t.classList.contains('on') && t.firstChild && t.firstChild.nodeType === 3 ? t.firstChild.textContent : '';
      if (w === 'Wings' || w === 'Jetpack') ctx.toast('Rocket wings', 'Flies and rockets to space · from the ground: one jump takes off' + (ctx.touchUI() ? '' : ' · keys 1 to 5 change vehicle'), 2000);
      return;
    }
    // (a Lab switch, on by default) one flying thing that changes by itself (the game's own rule: the wings rocket on Shift and come back when slow or
    // low; past the air, 12 km up, or by a world of space, the jetpack): the bar names the form it has now, and a short
    // card says when it leaves the air or comes back into it (near a planet it is slower: the wings say why)
    const form = P.mode === 'jet' ? 'Jetpack' : 'Wings';
    const nm = $('rideName'); if (nm && nm.textContent !== form) nm.textContent = form;
    const flying = P.mode === 'fly' || P.mode === 'jet', zone = (ctx.space && ctx.space.world) || P.pos.y > 12000 ? 'space' : 'air', now = performance.now() / 1000;
    // (each card once a game: they came again at every world, Lake Wampo's arrival too)
    if (flying && zoneWas && zone !== zoneWas && now - zoneT > 4 && !ctx.save[zone === 'space' ? 'toldJetCard' : 'toldAirCard']) {
      zoneT = now; ctx.save[zone === 'space' ? 'toldJetCard' : 'toldAirCard'] = 1;
      zoneCard = zone === 'space' ? ['Jetpack', 'Out of the air: space speed · more gears: ' + (ctx.touchUI() ? 'press the stick' : 'Shift'), 2400]
        : ['Back in the air', 'Slower near a planet · the wings take over as you slow · ' + (ctx.touchUI() ? 'press the stick' : 'Shift') + ' rockets', 2600];
    }
    if (flying) zoneWas = zone;
    // (the game's own cards come at the same moments, Mach 1 and escape speed on the way up: this one waits for the
    // slot to be free, up to 8 s, rather than be wiped at once)
    if (zoneCard) { const t = $('toast'); if (now - zoneT > 8 || zone !== (zoneCard[0] === 'Jetpack' ? 'space' : 'air')) zoneCard = null; else if (!t || !t.classList.contains('on')) { ctx.toast(...zoneCard); zoneCard = null; } }
  }
  let zoneCard = null;
  let zoneWas = null, zoneT = -1e9;
  const setFlipInv = (on) => { P.labFlipInv = !!on; try { localStorage.setItem('dvLabFlipInv', on ? '1' : '0'); } catch {} };
  { let v = null; try { v = localStorage.getItem('dvLabFlipInv'); } catch {} P.labFlipInv = v !== '0'; }
  const setHoleEnd = (on) => { if (ctx.space) (ctx.space.labs || (ctx.space.labs = {})).holeEnd = !!on; try { localStorage.setItem('dvLabHoleEnd2', on ? '1' : '0'); } catch {} };
  const holeEnd = () => !!(ctx.space && ctx.space.labs && ctx.space.labs.holeEnd);
  { const q = new URLSearchParams(location.search).get('holeend'); let v = null; try { v = localStorage.getItem('dvLabHoleEnd2'); } catch {}
    if (ctx.space) (ctx.space.labs || (ctx.space.labs = {})).holeEnd = q !== null ? q !== '0' : v !== '0'; }
  const COMETS_IN = true;
  const setComets = (on) => { if (ctx.space) (ctx.space.labs || (ctx.space.labs = {})).comets = !!on; try { localStorage.setItem('dvLabComets2', on ? '1' : '0'); } catch {} };
  const comets = () => !!(ctx.space && ctx.space.labs && ctx.space.labs.comets);
  { const q = new URLSearchParams(location.search).get('comets'); let v = null; try { v = localStorage.getItem('dvLabComets2'); } catch {}
    if (ctx.space) (ctx.space.labs || (ctx.space.labs = {})).comets = q !== null ? q !== '0' : v !== '0'; }
  const setForm = (on) => { P.labForm = !!on; try { localStorage.setItem('dvLabForm', on ? '1' : '0'); } catch {} };
  { const q = new URLSearchParams(location.search).get('form'); let v = null; try { v = localStorage.getItem('dvLabForm'); } catch {} P.labForm = q !== null ? q !== '0' : v !== '0'; }

  // ---- the jump menu
  // the game's start() places the duck for a stage but resets what was found to that stage: a jump of the lab only
  // adds (what the player had found stays found; a giant comes back small, the ideas are made for the small duck)
  const stage = (st) => {
    const had = { ...ctx.save.got }; start(st);
    for (const k in had) if (had[k]) ctx.save.got[k] = 1;
    if (ctx.save.got.giant) ctx.save.small = 1;
    ctx.applyParts(); quest.load(ctx.save.got);
  };
  const W = () => quest.spots.wings, B = () => quest.spots.boat;
  const face = (x, z) => { P.yaw = atan2(x - P.pos.x, -(z - P.pos.z)); P.cam.yaw = P.yaw; };
  const GOTO = [
    // the game's content: every trick, every creature and every place there is (the game's own lists, done ones ticked);
    // their buttons left the first screen (a save's own progress goes to the journal)
    { id: 'alltricks', group: 'The game\'s content', name: 'Every trick', note: 'The whole list, the ones you did ticked', stay: true, list: true, go() { const t = $('tricks'); if (t) { t.classList.add('on'); t.scrollTop = 0; } } },
    { id: 'allcreatures', group: 'The game\'s content', name: 'Every creature', note: 'On the Earth and the other worlds, the ones you met ticked', stay: true, list: true, go() { const c = $('creatures'); if (c) { c.classList.add('on'); c.scrollTop = 0; } } },
    ...(ctx.goto ? [{ id: 'allplaces', group: 'The game\'s content', name: 'Every place', note: 'The worlds and the places, to jump to (also the T key)', stay: true, go() { const t = $('tests'); if (t) t.classList.add('on'); } }] : []),
    // the end of the game without playing all of it (main.js lastGem: a test game of its own, the game in play waits under Games)
    { id: 'lastgem', group: 'The game\'s content', name: 'Before the last gem', note: `A test game of its own (yours waits under Games): everything found, ${GIANTS ? '9 of 10' : '7 of 8'} gems, facing the black hole: its gem is the last`, go() { ctx.start('lastgem'); } },
    { id: 'spout', group: 'Experiments', name: 'Waterspout', note: 'in the boat, 170 m from it', go() {
      stage('boat'); chooseBoat(); const t = ctx.G.uTime.value, b = spout.baseAt(t), a = Math.atan2(B().z - b.z, B().x - b.x);
      player.place(b.x + Math.cos(a) * 170, b.z + Math.sin(a) * 170, 0.7); player.setMode('boat'); face(b.x, b.z); P.yaw += 0.1; P.cam.yaw = P.yaw; } }, // (a little to one side: the sail hid it)
    { id: 'comet', group: 'Experiments', name: 'Comet surfing', note: 'in space, beside a comet\'s tail', go() {
      stage('space');
      // space draws its comets once the duck is up there: the second step waits a few frames
      setTimeout(() => {
        const s = surf.spotNear(ctx.camera, 0); if (!s) return;
        const x = s.len * 0.3, w = (s.hw * 2 + (s.len * 0.15 - s.hw * 2) * 0.3) * 0.55;
        const ax = s.head.clone().addScaledVector(s.dir, x), p = ax.clone().addScaledVector(s.side, w + 9000);
        player.place(p.x, p.z, p.y); player.setMode('jet');
        const d = ax.sub(p).normalize(); P.yaw = Math.atan2(d.x, -d.z); P.pitch = Math.asin(d.y); P.cam.yaw = P.yaw; P.vel.copy(d).multiplyScalar(3000);
      }, 400);
    } },
    { id: 'manta', group: 'Experiments', name: 'Ride a manta', note: 'under the sea, behind a manta', go() {
      stage('swim');
      // the sea lays its mantas round the camera: the second step waits a few frames
      setTimeout(() => {
        const m = manta.nearest(P.pos); if (!m) return;
        const R = m.R, ta = m.ta, tx = -R * Math.sin(ta) * m.dir, tz = R * 0.75 * Math.cos(ta) * m.dir, l = Math.hypot(tx, tz) || 1;
        player.place(m.pos.x - tx / l * 14, m.pos.z - tz / l * 14, m.pos.y + 0.8); player.setMode('swim'); face(m.pos.x, m.pos.z); P.pitch = 0;
      }, 400);
    } },
    { id: 'stunts', group: 'Experiments', name: 'Stunt park: Ring Moon', note: 'beside the Moon Rover · Space gets in', go() { stage('space'); setTimeout(() => toWorld('moon'), 300); } },
    { id: 'pebble', group: 'Experiments', name: 'Stunt park: Pebble', note: 'beside the Scooter, ramps all round the little world', go() { stage('space'); setTimeout(() => toWorld('pebble'), 300); } },
    { id: 'skysea', group: 'Experiments', name: 'Sea above the clouds', note: 'in the boat on it, facing a waterfall', go() {
      stage('sky'); const C = sky.center, a = Math.atan2(quest.spots.wings.z - C.z, quest.spots.wings.x - C.x);
      player.place(C.x + Math.cos(a) * SKY_R * 0.55, C.z + Math.sin(a) * SKY_R * 0.55, SKY_Y + FLOAT); chooseBoat(); player.setMode('boat'); P.vel.set(0, 0, 0); P.pitch = 0;
      P.yaw = Math.atan2(Math.cos(a), -Math.sin(a)); P.cam.yaw = P.yaw; } },
    { id: 'lava', group: 'More experiments', name: 'Lava boat', note: 'on the lake of lava in Ember\'s volcano, near the column of fire', go() {
      stage('space'); ctx.save.sky = 1; ctx.save.ride = 4; ctx.applyParts(); setTimeout(() => lava.jump(), 300); } },
    { id: 'lavariver', group: 'More experiments', name: 'Lava river', note: 'in the boat on a river of lava on Ember: follow it up to the volcano', go() {
      stage('space'); ctx.save.sky = 1; ctx.save.ride = 4; ctx.applyParts(); ctx.space.labs.rivers = true; setTimeout(() => lava.jumpRiver(), 300); } },
    { id: 'rivers', group: 'Switches', toggle: true, get name() { return 'Ember: rivers of lava: ' + (rivers() ? 'on' : 'off'); },
      note: 'Rivers of lava run down from Ember\'s volcano: sail up them in the boat, with rings and ramps on the way. On by default.',
      go() { setRivers(!rivers()); } },
    { id: 'reentry', group: 'More experiments', name: 'Falling star', note: '90 km over the sea on the jetpack, nose down: dive (Shift dives faster): the heat shield glows', go() {
      stage('space'); ctx.save.sky = 0; ctx.save.ride = 4; ctx.applyParts(); player.place(quest.spots.boat.x, quest.spots.boat.z, 90000); player.setMode('jet'); /* (on the jetpack, whatever the last ride was: it came in the boat after the lava page) */ P.pitch = -1.2; P.vel.set(0, -2000, 0); P.cam.yaw = P.yaw; } },
    { id: 'starboat', group: 'More experiments', name: 'Falling star: the boat', note: 'the boat that sails in space, 6 km over the sea: it falls, and hits the sea', go() {
      stage('space'); ctx.save.sky = 1; ctx.save.ride = 4; ctx.applyParts(); player.place(quest.spots.boat.x + 400, quest.spots.boat.z, 6000); player.setMode('jet'); P.pitch = -0.6; P.vel.set(0, -200, 0); P.cam.yaw = P.yaw; } },
    { id: 'cannonball', group: 'More experiments', name: 'Giant\'s cannonball', note: 'the giant in the sea beside the moored boat: Space jumps', go() {
      stage('giant'); ctx.save.small = 0; ctx.applyParts(); const b = quest.spots.boat; player.place(b.x + 70, b.z, 0); player.setMode('walk'); P.grounded = false;
      ctx.boat.moor(b.x, b.z); face(b.x, b.z); } },
    { id: 'skywrite', group: 'More experiments', name: 'Skywriting', note: 'with wings over the sea: hold X (or Smoke) to leave a trail', go() {
      skyOn = true; smokeEl.style.display = '';
      stage('sky'); player.place(quest.spots.wings.x, quest.spots.wings.z, 220); player.setMode('fly'); P.vel.set(0, 0, -45); P.pitch = 0; P.yaw = 0; P.cam.yaw = 0; } },
    { id: 'slingshot', group: 'More experiments', name: 'Gravity slingshot', note: 'on the jetpack, diving at Ember fast: skim low and turn round it', go() {
      stage('space'); setTimeout(() => {
        const w = ctx.space.worlds.find((x) => x.id === 'ember'); if (!w) return;
        const u = w.c.clone().multiplyScalar(-1).normalize(), s = new THREE.Vector3().crossVectors(u, new THREE.Vector3(0, 1, 0)).normalize();
        const p = w.c.clone().addScaledVector(u, 1.3 * w.r).addScaledVector(s, -0.5 * w.r), q = p.clone().addScaledVector(s, 1000).addScaledVector(u, -250);
        ctx.space.toLocal(p); ctx.space.toLocal(q); const d = q.sub(p).normalize();
        player.place(p.x, p.z, p.y); player.setMode('jet'); P.vel.copy(d).multiplyScalar(3000); P.yaw = Math.atan2(d.x, -d.z); P.pitch = Math.asin(d.y); P.cam.yaw = P.yaw;
      }, 300); } },
    { id: 'holelap', group: 'More experiments', name: 'Last lap round the black hole', note: 'in the boat on the disc of fire, near its rim', go() {
      stage('space'); setTimeout(() => holeLap.place(), 300); } },
    // the new gems (giants.js): a new small world where everything is too big, and the Amount gem that makes you a
    // giant there, in place of the star; and the Light gem in a deep hole on the Cheese Moon (light.js). Laid out at
    // load: the switch reloads the page
    { id: 'giants', group: 'Switches', toggle: true, get name() { return 'The giants\' world and the Light gem (10 gems): ' + (GIANTS ? 'on' : 'off'); },
      note: 'On: Bramble, a little world where everything is too big for the duck, and the Amount gem that waits there and makes you a giant, in place of the star; and the Light gem, at the bottom of a deep hole on the Cheese Moon, that unlocks a lantern and a candle colour (10 gems). On by default; off, the game has 8 gems and the star. The page reloads.',
      go() { setGiants(!GIANTS); } },
    { id: 'bramble', group: 'More experiments', name: 'Go to the giants\' world', note: 'Bramble, from 300 m up: everything there is too big (turns the giants\' world on)', go() {
      if (!GIANTS) { setGiants(true, 'bramble'); return; } ctx.goto && ctx.goto('bramble'); } },
    { id: 'amountgem', group: 'More experiments', name: 'Next to the Amount gem', note: 'In its clearing on Bramble: take it and become a giant; then G (or the size button) (turns the giants\' world on)', go() {
      if (!GIANTS) { setGiants(true, 'amountgem'); return; } ctx.goto && ctx.goto('star'); } },
    // Fernwood, the prehistoric world (src/game/fernwood.js)
    { id: 'fernwood', group: 'Fernwood', name: 'Go to the prehistoric world', note: 'The clearing of Fernwood, where a new game starts', stay: true, go() { ctx.goto('fernwood'); } },
    { id: 'longneck', group: 'Fernwood', name: 'Ride the long-neck', note: 'On its back, in the clearing · Space or LOOK: it lifts its head', stay: true, go() { ctx.goto('longneck'); } },
    { id: 'fernvolcano', group: 'Fernwood', name: 'The rim of the smoking volcano', note: 'On foot, above its lake of lava', stay: true, go() { ctx.goto('fernvolcano'); } },
    { id: 'fernlookout', group: 'Fernwood', name: 'The lookout over the falls', note: 'Stand still on the flat stone: the view opens, and the great herd sings', stay: true, go() { ctx.goto('fernlookout'); } },
    { id: 'ferntrex', group: 'Fernwood', name: 'Meet the T-rex', note: 'In the middle of its round · come close and it runs after you', stay: true, go() { ctx.goto('ferntrex'); } },
    { id: 'fernherd', group: 'Fernwood', name: 'Among the great herd', note: 'Seven great long-necks walk round this meadow', stay: true, go() { ctx.goto('fernherd'); } },
    { id: 'fernfalls', group: 'Fernwood', name: 'The singing falls', note: 'Something is hidden behind the water', stay: true, go() { ctx.goto('fernfalls'); } },
    { id: 'ferngrove', group: 'Fernwood', name: 'The mushroom grove', note: 'Jump on a small cap, then on taller and taller ones', stay: true, go() { ctx.goto('ferngrove'); } },
    { id: 'ferncanyon', group: 'Fernwood', name: 'The red canyon', note: 'A path of ferns between red walls', stay: true, go() { ctx.goto('ferncanyon'); } },
    { id: 'ferntar', group: 'Fernwood', name: 'The tar pools', note: 'Slow, sticky steps', stay: true, go() { ctx.goto('ferntar'); } },
    { id: 'fernbones', group: 'Fernwood', name: 'The old bones', note: 'Walk through the ribs of a giant', stay: true, go() { ctx.goto('fernbones'); } },
    { id: 'ferngreattree', group: 'Fernwood', name: 'The great tree', note: '70 metres high, on its own hill', stay: true, go() { ctx.goto('ferngreattree'); } },
    { id: 'onefly', group: 'Switches', toggle: true, get name() { return 'One flying vehicle: ' + (P.oneFly ? 'on' : 'off'); },
      note: 'On (the game\'s way): once the jetpack is found, one flying vehicle: wings in a planet\'s air, the jetpack when it rockets or leaves the air (keys 4 and 5 both take it). Off: wings and jetpack apart.',
      go() { setOneFly(!P.oneFly); } },
    { id: 'route', group: 'Switches', toggle: true, get name() { return 'Route among the stars: ' + (ctx.space.dbg && ctx.space.dbg.route === false ? 'off' : 'on'); },
      note: 'Lines of light join the worlds in the order to visit them; the next leg pulses (a design for the space guide). Off: as in the game.',
      go() { setRoute(ctx.space.dbg && ctx.space.dbg.route === false); } },
    { id: 'routeview', group: 'More experiments', name: 'The route among the stars', note: 'In space above home, looking out at the worlds joined by lines of light', go() {
      stage('space'); player.place(0, 0, 160000); player.setMode('jet'); P.pitch = 0.25; P.vel.set(0, 0, 0); } },
    // full loops in flight (fly and turn the vehicle any way you like): the nose free past the vertical, the camera over the top with it
    { id: 'loops', group: 'Switches', toggle: true, get name() { return 'Loops in flight: ' + (P.loops ? 'on' : 'off'); },
      note: 'On: the nose goes past straight up or down, for full loops (wings, jetpack, space). Off: it stops at 89 degrees, as in the game.',
      go() { setLoops(!P.loops); } },
    { id: 'record', group: 'Ghost race', name: 'Record a race', note: 'from where you are, up to 40 s · then a link for a friend', go() { setTimeout(() => ghost.record(), 50); } },
    { id: 'form', group: 'Switches', toggle: true, get name() { return 'The flyer names its form: ' + (P.labForm ? 'on' : 'off'); },
      note: 'With one flying vehicle: the bar says Wings in a planet\'s air and Jetpack when it rockets or leaves the air, and a short card when it leaves the air (12 km up) or comes back.',
      go() { setForm(!P.labForm); } },
    { id: 'holeend', group: 'Switches', toggle: true, get name() { return 'Black hole: a longer end, and 42: ' + (holeEnd() ? 'on' : 'off'); },
      note: 'Within 3 of its radii nothing gets out: a slow spiral, the camera turns to the hole, a 42 before the tunnel; with the boat, dive onto its disc of fire and sail it. On by default.',
      go() { setHoleEnd(!holeEnd()); } },
    ...(COMETS_IN ? [{ id: 'comets', group: 'Switches', toggle: true, get name() { return 'Comets: the view looks ahead, and a comet to the Black Hole: ' + (comets() ? 'on' : 'off'); },
      note: 'Riding a comet, the view looks where it goes, and one comet heads for the Black Hole. On by default.',
      go() { setComets(!comets()); } }] : []),
    { id: 'flipinv', group: 'Switches', toggle: true, get name() { return 'Stunt flips follow reversed up and down: ' + (P.labFlipInv ? 'on' : 'off'); },
      note: 'With up and down reversed in the options, a vehicle\'s flip in the air turns the other way, as the arrows do in flight.',
      go() { setFlipInv(!P.labFlipInv); } },
    // (the game's own places, with its test shortcuts: "Every place", in the game's content above)
    ...(ctx.goto ? [] : [
    { id: 'sea', group: 'The story', name: 'Sea floor', note: 'The start', go() { start('sea'); } },
    { id: 'boat', group: 'The story', name: 'The boat', note: 'Webbed feet and boat', go() { start('boat'); } },
    { id: 'sky', group: 'The story', name: 'The sky', note: 'Wings, over the sea', go() { start('sky'); } },
    { id: 'jet', group: 'The story', name: 'Jetpack island', note: 'Wings, near the jetpack', go() { start('jet'); } },
    { id: 'space', group: 'The story', name: 'Space', note: 'Jetpack, 40 km up', go() { start('space'); } },
    { id: 'giant', group: 'The story', name: 'Giant', note: 'Everything found, on the island', go() { start('giant'); } },
    ]),
  ];
  function go(id) {
    const g = GOTO.find((x) => x.id === id); if (!g) return false;
    if (!g.toggle && !g.list && ctx.skipGuide) ctx.skipGuide(); // (a jump: the newcomer's guide steps aside for good, its steps would not fit; a list is no jump)
    // on another world, or far out in space, the game's coordinates are not the Earth's (a wrap round the Earth is
    // fine: the Earth repeats): start again straight there
    // (a page load with ?goto: the jumps below place the duck in the Earth's coordinates)
    const F = ctx.space && ctx.space.frame;
    if (!g.toggle && !g.stay && ctx.space && (ctx.space.world || (F && (F.turned || Math.abs(F.t.y) > 1)))) {
      const q = new URLSearchParams(location.search); q.set('goto', id); q.set('play', ''); location.href = location.pathname + '?' + q.toString().replace(/=(&|$)/g, '$1') + location.hash; return true;
    }
    try { g.go(); if (!g.stay && !g.toggle) toast(g.name, g.note, 2600); } catch (e) { console.warn('lab goto', id, e); }
    return true;
  }
  // the panel: built once, inside the menu (it pauses the game like the options do)
  {
    const list = $('labList');
    if (list) {
      let grp = '';
      for (const g of GOTO) {
        if (g.group !== grp) { grp = g.group; const h = document.createElement('h3'); h.textContent = grp; list.appendChild(h); }
        const b = document.createElement('button'); b.className = 'lgo'; b.innerHTML = `<b>${g.name}</b><small>${g.note}</small>`;
        b.onclick = () => { if (g.toggle) { go(g.id); b.querySelector('b').textContent = g.name; return; } $('labPanel').classList.remove('on'); go(g.id); if (!g.stay) ctx.play(); };
        list.appendChild(b);
      }
    }
  }
  const open = () => { ctx.ui(true); $('labPanel').classList.add('on'); };
  // Escape closes it, as it closes the game's other panels; L opens it and closes it again
  const close = () => $('labPanel').classList.remove('on');
  addEventListener('keydown', (e) => {
    if (e.repeat || e.metaKey || e.ctrlKey) return;
    const on = $('labPanel').classList.contains('on');
    if (e.code === 'Escape' && on) close(); else if (e.code === 'KeyL') { if (on) close(); else open(); }
  });
  if ($('labPill')) $('labPill').onclick = open; // (no LAB pill in play any more: a new player should not meet it; the Lab is in the pause menu)
  if ($('labBtn')) $('labBtn').onclick = () => $('labPanel').classList.add('on');
  if ($('labClose')) $('labClose').onclick = close;
  if ($('labX')) $('labX').onclick = close;
  const versions = createVersionsPill($); // the Player versions shelf (prototype)

  const api = {
    spout, surf, manta, stunts, sky, ghost, storm, sfx, lava, fall, splash, writer, sling, holeLap, route, versions, go, GOTO, spaceToLocal: (p) => ctx.space.toLocal(p), holeHole: () => (ctx.space.hole ? ctx.space.hole.state : null), // (tests)
    frame(I) { if (ctx.isMenu()) return; /* (the menu's input is the game's shared idle one: never write in it) */ P.jumpEdge = !!(I && I.jump); oneFly(); if (!rides) { spout.frame(I); surf.frame(I); } lava.frame(I); holeLap.frame(I); writer.frame(smokeKey || smokeBtn); manta.frame(I); stunts.frame(I); },
    update(dt, camera, away) {
      if (pendingRace && !ctx.isMenu()) { const r = pendingRace; pendingRace = null; ghost.race(r); }
      ghost.update(dt, ctx.isMenu());
      if (ownStorm) storm.update(dt, camera, P, away); if (!rides) { spout.update(dt, camera, away); sfx.update(dt, camera, away); surf.update(dt, camera, away); } lava.update(dt, camera, away); fall.update(dt, camera, away); splash.update(dt); writer.update(dt, camera, away, ctx.isMenu()); sling.update(dt, camera, away); holeLap.update(dt); route.update(dt); if (ctx.isMenu()) lapEl.style.display = 'none'; if (ctx.isMenu()) heatEl.style.display = 'none'; manta.update(dt, away); mantaCardStep(dt); stunts.update(dt, away, ctx.duck); sky.update(dt, camera, away);
      if (!rides) surf.lean();
      if (!rides && surf.st.ended) { surf.st.ended = false; if (!P.skyBoat) ctx.moorBoat(); } // (the game moored the boat where the surf ended: put it away; unless the boat sails on in the sky, the game's own)
    },
    post(glfx) { if (!rides) sfx.post(glfx); },
    trick(turns) { if (!rides && spout.st.mode === 'flung') { spout.landed(turns); return true; } if (sky.st.mode === 'drop' || sky.st.mode === 'fall') { sky.landed(turns); return true; } return false; },
  };
  return api;
}
