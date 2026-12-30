import { createSpout } from './spout.js';
import { createCometSurf } from './comet.js';
import { createDiscSail } from './discsail.js';
import { createStormFx } from './stormfx.js';
import { max } from '../core/math.js';

export function createRides(ctx) {
  const { scene, P, player, audio, toast, buzz, flash, storm, touchUI } = ctx;

  // ---- the waterspout under the storm cloud
  const spout = createSpout({ scene, P, home: storm.home });
  P.ride = spout.wrapRide(P.ride);
  spout.sound(audio);
  spout.on = {
    near(inBoat) { toast('A waterspout!', inBoat ? 'Sail the boat into it' : 'Come back in the boat: it lifts you up', 3000); },
    lift() { audio.boostKick(); audio.splash(1); buzz([20, 40, 20, 40, 20]); flash.v = max(flash.v, 0.3); toast('Waterspout!', 'Ride it to the top · steer to spin · push up to climb faster', 6500); }, // (how to be thrown: at the top, where it matters)
    top() { buzz([15, 30, 15]); toast('The top', 'Aim the bow, then ' + (touchUI() ? 'HOP' : 'Space') + ' · push up + ' + (touchUI() ? 'HOP' : 'Space') + ': into the storm cloud', 3400); },
    cloud() { audio.boostKick(); buzz([20, 30, 20, 30, 40]); flash.v = max(flash.v, 0.5); }, // (up through the storm cloud's middle, where the Current gem hangs: the game says the rest)
    fling() { audio.trail(); buzz([10, 30, 10]); },
    land(turns) { toast('Waterspout ride', turns ? turns * 360 + '!' : 'Splash!', 2400); },
    gust() { audio.boostKick(); toast('Updraft', 'The waterspout spins you up', 1500); },
  };
  const sfx = createStormFx({ scene, P, storm, spout, audio, flash, G: ctx.G });

  // ---- comet surfing: with the boat found, a comet's tail is a wave up to its head
  const surf = createCometSurf({ scene, P, space: ctx.space, player, boat: ctx.boat, duck: ctx.duck, hasBoat: () => !!ctx.save.got.boat,
    can(on) { if (on) P.can.boat = true; else ctx.applyParts(); } });
  P.ride = surf.wrapRide(P.ride);
  surf.on = {
    offer(c) { toast(c && c.name ? 'A comet to ' + c.name : 'A comet!', 'Fly into its tail: your boat surfs it', c && c.name ? 5000 : 3200); },
    noBoat() { toast('A comet\'s tail', 'With the boat you could surf it', 2600); },
    start() { const c = surf.comets[surf.st.which]; audio.boostKick(); audio.chirp(); buzz([15, 30, 15, 30]); flash.v = max(flash.v, 0.6); toast(c && c.name ? 'Comet to ' + c.name : 'Comet surfing!', 'Steer to carve and spin · ' + (touchUI() ? 'HOP' : 'Space') + ' jumps off', 2800); },
    // (after the game's own speed toasts: the throw crosses escape speed)
    end(turns, km) { audio.trail(); buzz([10, 30, 10, 30, 40]); flash.v = max(flash.v, 0.7); setTimeout(() => { if (ctx.space.hole && ctx.space.hole.state !== 'far') return; toast('Comet surfed · ' + km.toLocaleString('en-US') + ' km', turns ? turns * 360 + '! · speed surge' : 'Speed surge', 2800); }, 1700); },   // (no score card at the black hole: the disc's own words come there)
  };

  // ---- sailing the black hole's disc of fire with the boat (behind the Lab switch space.labs.holeEnd)
  const sail = createDiscSail({ scene, P, space: ctx.space, player, boat: ctx.boat, duck: ctx.duck, camera: ctx.camera, hasBoat: () => !!ctx.save.got.boat,
    can(on) { if (on) P.can.boat = true; else ctx.applyParts(); } });
  P.ride = sail.wrapRide(P.ride);
  sail.on = {
    offer() { toast('Sail the disc of fire', 'Dive onto it: your boat lands on it', 4200); },
    start(held) { audio.chirp(); buzz([15, 30, 15]); const j = touchUI() ? 'HOP' : 'Space', k = touchUI() ? 'The stick sails the boat' : 'Arrows sail the boat';
      if (held) toast('The edge of the black hole', k + ' · ' + j + ' jumps', 3600); else toast('The disc of fire', k + ' · ' + j + ' jumps · ' + j + ' again in the air to leave', 4200); },
    hop() { audio.step(0.8); buzz(10); },
    land(s) { audio.step(0.4 + 0.4 * s); buzz(8); },
    end(why) { if (why === 'jump' || why === 'rim') { audio.trail(); toast('Off the disc', 'Keep away from the hole', 2200); } },
  };

  let cometWait = 0;
  return {
    spout, surf, sfx, sail,
    frame(I) { P.jumpEdge = !!(I && I.jump); spout.frame(I); surf.frame(I); sail.frame(I); },
    update(dt, camera, away) {
      spout.update(dt, camera, away); sfx.update(dt, camera, away); surf.update(dt, camera, away); surf.lean(); sail.update(dt);
      // the game moored the boat where the surf ended (in space): put it away, unless the boat sails on in the sky
      if (surf.st.ended) { surf.st.ended = false; if (!P.skyBoat) ctx.moorBoat(); }
    },
    post(glfx) { sfx.post(glfx); }, // just before gl.frame: the storm's grey, after the game's own exposure
    trick(turns) { if (spout.st.mode === 'flung') { spout.landed(turns); return true; } return false; },
    // in the boat, 170 m from the waterspout, facing it (a little to one side: the sail hid it)
    toSpout() {
      const b = spout.baseAt(ctx.G.uTime.value), s = storm.home, a = Math.atan2(s.z - b.z, s.x - b.x) + Math.PI;
      player.place(b.x + Math.cos(a) * 170, b.z + Math.sin(a) * 170, 0.7); player.setMode('boat');
      P.yaw = Math.atan2(b.x - P.pos.x, -(b.z - P.pos.z)) + 0.1; P.cam.yaw = P.yaw; P.vel.set(0, 0, 0);
    },
    // in space, 9 km outside a comet's tail, flying at it with the jetpack
    toComet() {
      // (space draws its comets once the duck is up there: a few frames first)
      if (P.pos.y < 20000 || ++cometWait < 10) return false; cometWait = 0;
      const s = surf.spotNear(ctx.camera, 0); if (!s) return false;
      const x = s.len * 0.3, w = (s.hw * 2 + (s.len * 0.15 - s.hw * 2) * 0.3) * 0.55;
      const ax = s.head.clone().addScaledVector(s.dir, x), p = ax.clone().addScaledVector(s.side, w + 9000);
      player.place(p.x, p.z, p.y); player.setMode('jet');
      const d = ax.sub(p).normalize(); P.yaw = Math.atan2(d.x, -d.z); P.pitch = Math.asin(d.y); P.cam.yaw = P.yaw; P.vel.copy(d).multiplyScalar(3000); P.hover = false;
      return true;
    },
  };
}
