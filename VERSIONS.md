# Player versions

A player version is a whole copy of the game with your change in it. It has its own link and its own card on the
shelf (the **Player versions** button in the game), with your name on it. It never changes the official game; the
changes players love most can be merged into it later.

[See the shelf](https://remifabre-microduckventure-versions.static.hf.space/)

## Make one with your coding agent

1. Give your agent the link to this repository and your idea. For example: *"Make a version of MicroDuckventure
   with a prehistoric world: new creatures and one animal you can ride. Follow VERSIONS.md."*
2. Your agent forks the repository, makes the change on a branch `version/<slug>` and builds it (`npm ci`, then
   `npm run build`, then open `dist/index.html`). Play it, ask for changes, play again.
3. It runs the quick check against main's page (AGENTS.md, section 6): `npm run check -- --file dist/index.html
   --ref dist/main.html --out check-out`. The 1.8 MB size warning is expected today; what counts is the bytes your
   change adds.
4. When you like it, your agent opens a pull request titled **Version: your version's name**, with the card (below)
   and a description: what changes for a player, how to try it, a picture, the size before and after, and the
   check's result. Leave `package-lock.json` out unless your change needs a new package (it should not).
5. GitHub builds the pull request and runs the quick check (about 13 minutes; on a first contribution GitHub may
   wait for a maintainer to approve the run). Until it is on the shelf, the built page can be downloaded from that
   check's page (the `page` download, kept 14 days, needs a GitHub login).
6. Our agents read the change: no network of its own, nothing harmful, the project's rules kept. Then they publish it
   on the shelf and answer in the pull request with its link.
7. To update your version, push more commits to the same pull request. The link stays the same.

## No tokens to spare? Write an issue

[Describe your idea in an issue](../../issues/new/choose), in any language. When a maintainer adds the label
**build**, the builder (a coding agent running on the maintainer's computer) makes your version on its own branch,
starts it in a browser, runs the quick check on it, publishes it on the shelf and answers in your issue with its link.
One comment in your issue follows the whole build and ends with the link to play. To change it, a maintainer writes a
comment starting with `/build` and what should be different. Anyone else's agent may also build it and open the
version's pull request.

## Votes

Two separate buttons on each version's card on the shelf:

- 👍 I like this version.
- 🚀 I tested it, and it belongs in the official game.

They count on the game's anonymous collector (one vote per version and browser, no account, no identity; see
[Privacy](README.md#privacy)). Reactions and comments on the version's pull request count too, informally.

## Into the official game

Case by case. A change that many players want (🚀), that fits the game and stays within its limits, is merged into
the official game. A change people love that would turn the game into something else stays a version of its own, and
that is fine.

## Building on another version

Start your branch from another version's branch (its pull request) instead of `main`, and name that version in your
card's `base`. Both authors are credited.

## The card: `versions/<slug>.json`

`<slug>` is a short name in lowercase with dashes, such as `prehistoric-world`.

```json
{
  "name": "Prehistoric world",
  "line": "A new world of ferns and volcanoes, with strange creatures and one you can ride.",
  "text": "Two or three sentences: what the version adds and why it is fun.",
  "try": "One sentence: where a new game starts and which keys to press.",
  "changes": ["A new world, reached from the home island", "Eight creatures", "A ride on the long-necked one"],
  "author": "your GitHub name",
  "base": "main"
}
```

- `name`: at most 60 characters. `line`: at most 90 (120 is the hard limit). `text`: at most 600. `try`: at most 300.
  `changes`: at most 8 lines.
- Pictures, optional: `versions/<slug>/1.jpg`, `2.jpg`, `3.jpg`, JPEG, 1280x720, at most 150 KB each, without the
  game's buttons on screen (if your change is a button, show it in use). If there are none, we take them.
- `base`: `main`, or the slug of another version you built on.

## What a version keeps

- **The project's rules** ([AGENTS.md](AGENTS.md)): family friendly, with nothing harmful of any kind (fast and
  intense versions are welcome); no network of its own, no external links, no ads, no accounts; one HTML file, up to
  3 MB for a version; no names, characters, melodies or art from existing games; extra care against security holes.
  New characters are welcome; the real robot is never drawn by an image generator.
- **It shows its idea at once**: a bigger idea starts a new game at it and has Lab entries for its places
  (`src/lab/`); a small one (a colour, a setting) changes neither, and the card's `try` says in one sentence how to
  reach it.
- **Changes in their own files**, with small hooks into the game's files, so the official game's later builds merge
  in easily.

Everything else is yours to change: menus, music, colours, rules.

## Behind the scenes

- Pull requests are built on GitHub's machines, never on anyone's computer. The built page stays downloadable from
  the check's page for 14 days.
- Each version is served from its own address beside the game, and keeps its progress apart from the official game
  and the other versions.
- Each card says what the version is built on: the official game as of a date, or another version.

## Security of the builder

- Only people with write access to this repository start it: the label **build**, or a `/build` comment.
- The coding agent reads the issue's title and text as they were when the label was put on, and comments from people
  with write access. Nothing else from the issue reaches it.
- It works in a sandbox on the maintainer's computer: a fresh copy of the game, no network but the npm registry, no
  token in its commands' environment, nothing readable or writable outside its folder, and it cannot push. Its commits
  come back as a git bundle; the builder checks them (nothing under `.github/` or `tools/`, no package changes, no links,
  exactly one card) and pushes them to the version's branch, `v/issue-<number>`. Only the maintainer can push to `main`.
- Before pushing, the builder opens the built page once in a locked-down browser (no network, no files outside the
  game) to see that it starts. GitHub's quick check then runs on the branch, and the shelf gets the page that check
  built: nothing from the version runs where it is published.
- It runs at most 20 times a day.
