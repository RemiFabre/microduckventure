# MicroDuckventure

**A calm adventure you play right in your browser: pilot a small robot duck from the sea floor to the moons.**

Swim with the duck through kelp and coral, sail the sea, fly over the islands, drive on the moons and cross space to a
black hole. Everything you see and hear is made by code: no images, no 3D models, no sound files except the duck
itself. The whole game fits in **one HTML file under 2 MB**.

## ▶ [Play it](https://remifabre-microduckventure.static.hf.space/)

On a phone or a computer, in Chrome, Firefox, Safari or Edge. Nothing to install, no account, no ads; your progress
stays in your browser. The game sends anonymous play data, which you can switch off ([Privacy](#privacy)). If it feels slow, check that your browser uses the graphics card
(hardware acceleration, on by default in Chrome and Firefox).

![The sea floor, the boat, the sky over the home island, and the black hole](docs/media/tour.jpg)

## What's out there

- **The sea**: kelp forests, light rays, caustics, creatures, and a sea floor you can walk on
- **The islands**: a volcano, snow, ramps for the boat, and a waterspout that throws you into the sky
- **Space**: moons you can drive on, a lava planet, and a black hole at the end
- **Vehicles that go anywhere**: webbed feet, a boat (it sails in space too), wings, a jetpack, rovers, and a train
  on the Cheese Moon
- **Gems** named after the units of physics, each one giving the duck a new power
- **Creatures**, some rarer than others, and a **Journal** of what you found, with postcards you take
- **A side room** where you pet the duck and paint it
- **Music** played live by code: a few notes and voices, in the spirit of old consoles

| | |
|---|---|
| ![The start, under the sea](docs/media/start.jpg) | ![A ramp for the boat](docs/media/ramp.jpg) |
| ![The volcano](docs/media/volcano.jpg) | ![The black hole](docs/media/black-hole.jpg) |

## Controls

| | Computer | Phone |
|---|---|---|
| Steer | Arrows or `W` `A` `S` `D` | The stick, bottom left |
| Go faster | `Shift` (press again for a faster gear) | Tap the stick (up to speed 4 of 4) |
| Jump, take off, stop | `Space` | The jump button |
| Change vehicle | `1` to `5` | The arrows beside the vehicle's name |
| Take a postcard | `C` | The camera button |
| Pause and menu | `Esc` | The pause button |

Other buttons appear only when they apply, such as getting into a vehicle.

## Make your own version

Give your coding agent the link to this repository and your idea, for example *"a prehistoric world with new
creatures and one you can ride"*. It makes a whole copy of the game with your change, for you to play and improve.
When you like it, it opens a pull request; we review it and put your version on the **Player versions** shelf in the
game, with your name on it. Players vote for the changes that should reach the official game. How it works:
[VERSIONS.md](VERSIONS.md).

No agent, or no tokens to spare? [Write your idea in an issue](../../issues/new/choose), in any language. You get an
answer within minutes; once a maintainer adds the label **build**, our builder makes it into a playable version, usually
within an hour, and the issue gives you the link.

## Make it your own

The game is plain JavaScript on [three.js](https://threejs.org). To change something and rebuild it you need
[Node.js](https://nodejs.org) 20 or newer:

```bash
npm ci
npm run build    # dist/index.html: the whole game in one file
npm run dev      # dist/dev.html: readable, with test hooks in window.DV
npm run check    # the quick check (first: npx playwright install chromium firefox webkit); AGENTS.md section 6
```

| Where | What's inside |
|---|---|
| `src/main.js` | The game loop, the menu, the gears and the guide of the first minute. **A good place to start.** |
| `src/world/` | The places: terrain, sea, sky, islands, space and its worlds |
| `src/game/` | The player, the vehicles, the gems, the quest, the creatures, the rings, the storm |
| `src/duck/` | The duck, drawn from the real robot's meshes |
| `src/core/` | Rendering helpers, input, sound and music, saves |
| `src/lab/` | The Lab: shortcuts to every place, and ideas that are not in the game yet |
| `src/petting/` | The side room, “Customize & pet your duck”: pet, coat, paint, dress (the colours are in `look.js`) |
| `src/template.html` | The page, its first screen and its menu |
| `tools/` | The build and the tests |

Read [AGENTS.md](AGENTS.md) before a bigger change: the game's rules and limits, for people and for their coding
agents. Then share it as a player version (above).

<details>
<summary>About the history</summary>

The history starts with the game's first file, on 27 December 2026; the game was called Duckventure until
29 December. It was rebuilt from the recorded edits and from the copies of the source kept at each build, so some
commits gather several changes. Since 29 December each change is committed as it is made.

</details>

## Privacy

So we know how many people play and which places they enjoy, the official game sends anonymous play data about once a
minute: which places of the game you visit and for how long, the vehicles you use, your gems and Journal counts, phone,
tablet or computer, the language's two letters, the frame rate (with the graphics level, the screen's refresh rate rounded to a common value, the share of late frames, whether the browser draws without the graphics card, a coarse class for the graphics chip and its time per frame), and a random number made for each visit. No name, no
account, no IP address kept, no tracking across sites, nothing kept in your browser to recognise you later. It goes to
our [collector](https://huggingface.co/spaces/RemiFabre/microduckventure-ingest), which says exactly what it keeps, and
is deleted after 13 months. Switch it off in Options. Votes on the player versions' shelf go to the same collector.

## Credits and licence

- The duck is the Microduck robot by Pollen Robotics, made from its real meshes in
  [pollen-robotics/microduck_rl](https://github.com/pollen-robotics/microduck_rl) (Apache License 2.0). The licence
  gives no right to the names "Microduck" or "Pollen Robotics".
- The underwater world is inspired by, and partly adapted from, [Abyssal Garden](https://github.com/Noniv/abyssal-garden)
  by Noniv (MIT License).
- [three.js](https://threejs.org) (MIT License).
- Everything else: MIT ([LICENSE](LICENSE)). Full notices: [NOTICE.md](NOTICE.md).
