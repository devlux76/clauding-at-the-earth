# Handover

What someone who has never seen this needs to go on with it. The README says how to play, release and run it.

## What it is
One piece of generated ground, world 42, to walk on and dig into. Nothing else: no goals, no other worlds, no collapses. It installs like an app, works offline, and updates itself when something new turns out to be worth adding.

## The engine
It has its own small engine and uses no library. `js/ground.js`, `js/shaders.js` and `js/main.js` come from a test page for generated ground, its version 3.

- **Cells** are truncated octahedrons, stored as how full each is. They are always decided in JavaScript, in background workers, never on the graphics chip, so the number gives the same ground everywhere. The fingerprint for world 42 is `f264b994`. If it changes, the ground changed.
- **Pieces** are 15 m wide with half-metre cells near the player, and double in size further out, five levels. Where sizes meet, both sides tuck under each other.
- **The graphics chip** picks the visible triangles each frame, splits them by their size on screen and adds the fine relief.
- **Walking and aiming** ask `Ground.solid(x, y, z)`: above 0 is rock, below 0 is air. They don't use the drawn surface.
- **A dig** is a ball of 0.9 m radius. `scoop()` adds it to the list, `Piece.dig()` changes the cells it reaches, and all touched pieces are swapped in one frame.
- `ground.js` is one function so that the page can run it and also hand its text to the workers.

- **Room for the ground** on the graphics chip is fixed: 1.5 million corners and 2.8 million triangles. A piece counts as ready only once its surface is really there; until then the coarser piece stays up. Pieces behind the player go oldest first, six a frame at most, once the store is 72% full or holds 1,000 pieces. In version 1 nothing went until 1,500 pieces, the store was full after some 200 m of walking, and new pieces near the player were shown with nothing in them: holes in the cliff, with strips of grass hanging in the sky. Then hundreds of pieces were cleared in one frame.
- **The feet** stand on `FEET`, the same ground but with each scoop added only once its hole is on the screen.

## Saved digging
`js/save.js`, in localStorage on the device:

- `clauding-at-the-earth:42:dug:0`, `:1` and so on: a flat list of whole millimetres, `x, y, z, radius` for each scoop, in the order dug, 250 scoops to a part. Only the last part is written on each dig.
- `clauding-at-the-earth:42:place`: where the player stands and looks, and the detail level.
- Places are rounded to a millimetre before they are used, so the ground after a restart is the same to the last digit.
- All games on the same github.io address share one store. Keep the prefix.

Digs in the list only ever remove ground, so their order doesn't matter yet. It will once anything can fill ground. Then each entry needs a kind and a format version.

## Updating
`tools/release.py` lists every file with a fingerprint in `sw.js`. An installed copy fetches what changed, checks every fingerprint, and waits. `js/update.js` lets it take over before the first touch, or when the player leaves or comes back. In the speed test (`?test`) it does nothing.

## Checked, and not
- Checked in a stand-in for a browser with software drawing: playing with keys and touch, digging, every hole the same after a restart, broken saves, the speed test, no WebGPU, and the update rules. Since version 2 also: walks along the cliff to both ends of the map on every detail level, the same with half the room, late helpers during a dig, and frozen frames.
- Version 1 ran on a real iPhone at 60 frames a second, 7.9 ms on the graphics chip on Low, a dig in 36 ms. It had the holes described above.
- **Not checked:** version 2 on any real device.
- Known and left alone: the list for far shadows (22 to 110 m) is full at 400,000 triangles, so a few far shadows can be missing.

## Next: shared digging
Not started. Everyone would see the same ground and each other's holes, and it would start afresh each day at 10 AM in Denver, like a sandcastle.

- The ground comes from the number. Only changes are shared, as a numbered list for that day.
- One room server puts changes in order, checks them, passes them on and stores them. A device asks for everything after the last number it has.
- Each day has its own name. A device that holds another day drops those changes, never mixes them.
- At the reset, fade in the front page with its line while the ground is rebuilt, then lift anyone who would be inside rock. `main.js` already does that lift on start.
- One day's digging stays small, measured with clustered scoops: 20,000 are 235 KB and 50,000 are 586 KB. Rebuilding a near piece stays near 20 to 30 ms.
- Keep digging alone possible, with its own saved list, for when there is no signal.
