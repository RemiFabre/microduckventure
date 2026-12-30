// ============================================================================
// Lake Wampo's secret, the game's side: the big dog keeps a small golden bone at the root of an ear, 320 m up
// its head (src/world/space/wampo_secret.js draws it, and a glint over it seen from the shore). A curious duck who
// climbs or flies up there and touches it: the bone rises in a burst of light, the ear flicks, a little tune, and the
// duck wears golden dog ears at once (kept in Customize: a look won like a gem's, hidden there until then).
// Kept in the save as save.wampoEars. Nothing is done before the duck is on Lake Wampo.
// ============================================================================
import { ACCESSORIES } from '../petting/accessories.js';

export function createSecret({ P, space, save, store, toast, toastLater, audio, buzz, flash, lookShop, gemPow }) {
  let said = false;
  function found() {
    save.wampoEars = 1; store(save);
    space.wampo.found = true; space.wampo.find();
    audio.pickup(0); setTimeout(() => audio.pickup(4), 260); setTimeout(() => audio.pickup(7), 520); setTimeout(() => audio.pickup(12), 820);
    flash.v = Math.max(flash.v, 0.25); buzz([20, 40, 20, 40, 80]);
    toast("The big dog's secret", 'A golden bone, hidden by its ear', 4200);
    gemPow();   // (the golden ears are a look won like a gem's: the room shows them from now on)
    if (lookShop && lookShop.get && lookShop.set) {
      const l = lookShop.get();
      setTimeout(() => lookShop.set({ ...l, accessories: [...(l.accessories || []).filter((id) => !ACCESSORIES[id] || ACCESSORIES[id].slot !== 'hat'), 'dogears'] }), 1400);
    }
    toastLater('Golden ears for your duck', 'Swap them in Pet & customize', 4200);
  }
  return {
    frame() {
      space.wampo.found = !!save.wampoEars;
      if (save.wampoEars || !space.world || space.world.id !== 'wampo') return;
      const s = space.spots.wampoSecret; if (!s || s.x > 1e11) return;
      const d = P.pos.distanceTo(s), k = Math.max(1, P.size || 1);
      if (!said && d < 40 * k) { said = true; toast('Something glints by its ear', 'Go and look', 3000); }
      if (d < 2.8 * k) found();
    },
    reset() { said = false; },
  };
}
