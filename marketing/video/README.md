# Almighty Pumps video maker

Makes short 3D ad videos from a small text script. It uses the website's logo, colours (#0E1016 dark,
#FF5A1F orange, #F4F2EE off-white) and fonts (Geist, plus Space Grotesk for the wordmark).

Each video is drawn in real 3D with three.js: a chrome, gold or hologram AP logo, particle effects, a
phone playing real app recordings, holograms, infographic rings and 13 different backgrounds ("worlds").
Glow, film grain, glitch cuts and synthesised sound effects are added on top. Each script renders as:

| Format | Size | Where it goes |
| --- | --- | --- |
| `9x16` | 1080 × 1920 | TikTok, Reels, Shorts, WhatsApp Status, Stories |
| `1x1` | 1080 × 1080 | Instagram/Facebook feed, X |
| `16x9` | 1920 × 1080 | YouTube, website, Google ads |

This folder is separate from the website, and nothing here is deployed. `ads/` holds 30 ready ad scripts.

## Make videos

You need Node 18+ and ffmpeg (`brew install ffmpeg` on Mac, `winget install ffmpeg` on Windows). Run this once:

```
cd marketing/video
npm install
npx playwright install chromium
```

Then:

```
node render.mjs ads/01-brand.json                    # all three sizes → out/01-brand-9x16.mp4 etc.
node render.mjs ads/09-escrow-chrome.json --formats 9x16
node render.mjs --all --formats 9x16                 # every script in ads/
node render.mjs ads/01-brand.json --still 2,6.5      # PNGs of those seconds (quick look while editing)
node render.mjs ads/01-brand.json --music song.mp3   # your music under the sound effects
node render.mjs ads/01-brand.json --fps 60 --scale 2 # smoother / sharper (much slower)
```

Videos are saved to `out/`, which is not kept in git. On a laptop with a graphics card a 15-second video
takes a minute or two per size. On a computer without one (software rendering) it takes about 0.7 seconds
per frame, so roughly 5 to 6 minutes per size.

Sound is made by `audio.mjs` from scratch (pad, beat, whooshes, hits, risers), so no licences are needed.
If you add `--music`, only use music you have the rights to.

**App recordings.** Phone scenes play screen recordings of the app. Put the `.mp4` files in `footage/`, or
point at another folder with `--footage <folder>`. If a file is missing, the phone shows a blank screen.

## Write a new ad

Copy a file in `ads/`, change the words and render it. A script has a `world` (background), a `palette`
(two colours), a `transition` (`glitch`, `flash`, `fade` or `whip`) and a list of `scenes`. Any scene can
set its own `world`, `palette` and `transition`. Put `*stars*` around words to make them orange.

| type | what it shows | fields |
| --- | --- | --- |
| `hook` | big words slamming in (first 2 seconds) | `lines` |
| `logo` | particles that lock into the 3D logo, plus the wordmark | `tagline`, `finish` (chrome, gold, holo, dark) |
| `headline` | big lines with a mask reveal | `kicker`, `lines`, `sub`, `logo` (finish behind) |
| `phone` | 3D phone playing an app recording, with callouts | `clip`, `from`, `rate`, `title`, `kicker`, `callouts`, `holo` |
| `carousel` | 3D cards turning past | `title`, `kicker`, `items` (each `title` + `text`) |
| `stats` | rings that fill while numbers count up | `title`, `kicker`, `items` (`value`, `label`, `prefix`, `suffix`, `ring` 0–1, `static`) |
| `hologram` | hologram logo on a projector, scan lines | `lines`, `kicker`, `sub` |
| `steps` | numbered steps joined by a glowing line | `title`, `kicker`, `steps` (3) |
| `cta` | logo lands with a shockwave, button and web address | `title`, `button`, `url`, `finish` |

Worlds: `nebula`, `grid`, `chrome`, `city`, `aurora`, `warp`, `holoroom`, `waves`, `gold`, `tunnel`,
`cubes`, `silk`, `datarain`.

Keep lines short: about 20 characters per big line reads well on a phone. In 9:16 the top 13% and bottom 21%
are left empty because TikTok and Reels put buttons and captions there.

Keep the claims true (no invented prices, customer numbers or reviews), the same rule as the website.

## How it works

`player/` is a web page that draws one frame for any moment in time (`window.seek(seconds)`):
`core.js` (renderer and effects), `worlds.js` (backgrounds), `props.js` (logo, phone, cards, rings),
`scenes.js` (scene types), `main.js` (timeline, transitions) and `overlay.css` (text). `render.mjs` serves
the folder locally, opens the page in headless Chromium at each size, steps through the video frame by
frame, and pipes the pictures and the sound into ffmpeg (H.264 MP4, ready for every social app).

## GSAP player (ads 60–79)

Scripts with `"player": "gsap"` use `player-gsap/` instead of the 3D player. It animates real web components with
GSAP (`gsap` 3.15, free for commercial use under GSAP's standard "no charge" licence) on top of a moving
background. The components and several backgrounds are re-drawn from Kokonut UI (MIT, see
`player-gsap/KOKONUT-LICENSE.txt`). It renders fast: about 2 minutes per 16-second video in the cloud.

```
node render.mjs ads/63-gsap-phonecheck.json --formats 9x16
```

A script has a `background`, a `palette` (two colours), a `transition` (`rise`, `zoom`, `iris`, `wipe`, `flip`,
`slide`, `flash`, `glitch`) and `scenes`. Any scene can take `kicker`, `title` (with `*orange*` and `_marker_`
words), `sub`, `effect` (`split`, `flap`, `glitch`, `type`, `swoosh`, `blur`, `drop`, `wave`), `transition` and
`vo` ({en, pcm}: the voiceover lines that go into SCRIPTS.md).

| type | what it shows | fields |
| --- | --- | --- |
| `hook` | big words with a text effect | `title`, `effect`, `icons` |
| `island` | black pill that morphs between updates | `items` (icon, color, title, text, pill) |
| `stack` | notifications landing, then fanning into a list | `label`, `items` (+ `time`) |
| `transfer` | money moving between two ends, steps tick off | `from`, `to` (icon, color, label), `coin`, `lines` |
| `order` | tracker card, bar fills step by step | `left`, `code`, `heads`, `steps` |
| `confirm` | pick a chip, then slide to confirm | `chips`, `pick`, `label`, `done` |
| `ring` | arc around a big number | `value`, `label`, `progress` or `segments`, `legend` |
| `gauge` | liquid level, optional second phase | `level`, `value`, `label`, `then`, `legend` |
| `bento` | tiles flipping into a grid | `tiles` (icon, color, title, text, wide, light) |
| `cards` | glossy cards swiping away | `items` (name, text, tag, grad) |
| `chat` | chat bubbles with typing dots | `with`, `messages` (from me/them/sys, text, label) |
| `input` | field types itself, button, green result | `label`, `value`, `button`, `waiting`, `result` |
| `code` | SMS card, digits roll into boxes | `from`, `number`, `label`, `code`, `note` |
| `toggle` | ₦ / $ switch with rolling text | `left`, `right`, `labels` |
| `list` | rows with ticks | `items` (text, icon) |
| `hold` | hold-to-confirm button, then alerts | `button`, `icon`, `alerts` |
| `cta` | extruded 3D logo, button, web address, email and WhatsApp | `title`, `button` |

Backgrounds: `paths`, `dotfield`, `halftone`, `topo`, `flow`, `shapes`, `grid`, `beams`, `ripples`, `warp`,
`cubes`, `blueprint`, `bokeh`, `hexgrid`, `constellation`, `flapboard` (canvas) and `caustics`, `ink`, `mesh`,
`metaballs`, `swirl`, `silk` (WebGL). Icons are listed at the top of `player-gsap/scenes.js`.
