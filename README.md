# Clauding at the Earth

A piece of generated ground to walk on and dig into. All of it comes from one number, 42: the layered cliff, the overhang, the pit that is there when you arrive.

**Play:** https://devlux76.github.io/clauding-at-the-earth/ (add it to your home screen; after the first visit it works offline)

> Time will always take away the proof of what you accomplished, but never the memories.

It needs a browser with WebGPU: an up-to-date Chrome or Edge, or Safari from iOS 26 and macOS 26.

## Controls

| | Phone | Keyboard and mouse |
|---|---|---|
| Walk | Drag on the left | W A S D, Shift to run |
| Look | Drag on the right | Click the ground, then move the mouse. Esc gives the mouse back |
| Dig | The Dig button | Click, or E |
| Jump | The Jump button | Space |

What you dig stays on your device until you choose **Start with fresh ground** in the menu. The menu also has the detail level and a speed test, which runs on fresh ground and leaves your digging alone.

## Release a new version

```sh
python3 tools/release.py   # raises the version number and rewrites sw.js
git add -A && git commit -m "What changed" && git push
```

That's all. GitHub Pages serves the main branch. Each installed copy fetches the new version in the background, only the files that changed, and moves over when nobody is in the middle of digging: before the first touch, or when the player leaves the game or comes back to it. If you forget the first line, installed copies stay on the old version.

## Run it

There is no build step. Serve the folder with any static server, for example `python3 -m http.server`.

## How it's put together

| | |
|---|---|
| `js/ground.js` | The ground itself: what is rock and what is air at any point, and the surface through it. Plain JavaScript, whole-number hashes, so the same number gives the same ground in every browser |
| `js/shaders.js` | The graphics programs |
| `js/main.js` | Walking, digging, drawing, the menu, the speed test |
| `js/save.js` | Keeps your scoops, in the order you dug them, and where you stood |
| `js/update.js`, `sw.template.js` | Installing, working offline, moving to a new version |
| `tools/release.py` | See above |

The ground is stored as truncated octahedrons, half a metre across near you and larger further out. A smooth surface is drawn through them, and the graphics chip adds the fine detail. Nothing outside this folder is used: no game engine, no libraries.

## Tests

`node --test test/update.test.mjs` needs only Node and Python. `node test/browser.mjs play` (also `phone`, `again`, `walk`, `small`, `late`, `freeze`, `speed`, `nogpu`) plays the real page without a browser, and needs `npm i webgpu jsdom sharp` and a Vulkan driver.

## Credits

The rock and grass textures are cut from an AI-generated sheet and made seamless for this demo.
