# Critical Infrastructure Atlas

A satellite intelligence workspace for 228 strategically significant sites — the
dams, ports, fabs, cable landings, spaceports, silo fields and maritime
chokepoints that the world economy actually runs on. Each carries a short note
about *why* it matters, not just where it is.

Open `index.html`. That's the whole thing — one self-contained file.

---

## What it does

**Six layers.** Energy & resources (46), transport & logistics (38), digital &
industrial (23), spaceports (21), military & nuclear (85), maritime chokepoints
(15). Toggle any of them from the chips along the bottom.

**Fly to anything.** Pick a site from the index or tap its marker, and the
camera makes a parabolic descent to an oblique view, then orbits it slowly. The
standoff distance is tuned per category: a cable landing station is framed at
building scale, a strait from 150 km up, because a chokepoint is geography and
you need to see both shores.

**Revise.** The quiz shows you a site's description and asks you to name it,
drawing distractors from the same category so it stays hard.

**Search** covers names, countries, tags and the notes themselves — so "cable",
"chokepoint", "triad" or "fragile" all return useful sets.

---

## Getting photorealistic 3D

Out of the box the atlas runs on free Esri satellite imagery: a real satellite
globe with every marker on it, no account required. Photorealistic 3D terrain
and buildings come from Google, and need a credential. **Either one works — you
only need one.** Click ⚙ and paste it in; it's kept in your browser's local
storage and never travels anywhere but to Cesium and Google.

### Cesium ion token — free, recommended

1. Sign up at [ion.cesium.com](https://ion.cesium.com/tokens).
2. Copy the default access token.
3. Paste it into the first field.

Ion relays Google's tiles for you, so there's no billing account to set up. The
Community tier is free for personal and non-commercial use.

### Google Maps Platform key — needs billing

1. Create a Google Cloud project and enable the **Map Tiles API**.
2. Create an API key.
3. **Restrict it by HTTP referrer and set a quota cap before using it.**

Cesium is an aggressive tile fetcher and Google bills per tile request, so an
unrestricted key on a page you leave open is a way to spend real money. The Ion
path avoids this entirely.

You can also pass credentials by URL — `index.html?ion=YOUR_TOKEN` — which the
page saves and then strips from the address bar so a shared link doesn't carry
your token.

---

## What the imagery can and cannot show

Google's photogrammetry covers cities and built-up areas. A deliberate share of
this atlas is remote: Yumen Silo Field, Novaya Zemlya, Bovanenkovo, Diego
Garcia. At those you'll get high-resolution imagery draped over terrain and **no
3D buildings, because there are none to photograph**. Ports, airports,
semiconductor fabs, dams and the digital sites look extraordinary. Desert silo
fields look like desert. The site panel tells you which case you're in rather
than leaving you hunting for a feature that was never there.

---

## Controls

| | |
|---|---|
| Drag | Rotate the globe · pan in Flat |
| Scroll / pinch | Zoom |
| Right-drag | Tilt and orbit |
| Click a marker | Open its dossier |
| `+` `−` | Zoom |
| `⌂` | Return to the full globe |
| `↻` | Auto-rotate (idles below 2 000 km, where it's just nauseating) |
| `☀` | Real solar position — the day/night terminator where you are now |
| `⚙` | Credentials |
| `Esc` | Close whatever is open |
| Orbital / Flat | 3D globe, or a 2D map |

Any deliberate gesture cancels the cinematic orbit and hands control straight
back.

Photorealistic tiles are a 3D-only primitive, so **Flat** always shows the Esri
imagery globe, with or without a token.

`☀` has little visible effect over photorealistic tiles — their lighting is
baked into the imagery. It's for the imagery globe.

---

## How it's built

One HTML file, no build step, no dependencies to install. CesiumJS 1.144.0 is
pulled from unpkg at runtime and everything else — the site data, the UI, the
camera logic — is in the file.

The site list lives in `RAW` near the top of the `<script>` block, as
`[name, category, lat, lon, country, note, tags]`. Adding a site is one line;
markers, the index, search, layer counts and the quiz all pick it up
automatically.

Some notes on choices that aren't obvious from reading it:

- Every marker sets `disableDepthTestDistance: Infinity`. Without it markers get
  swallowed by Google's building mesh when you're down among the towers.
- `requestRenderMode` is on, which matters a lot for battery on a phone. Custom
  animations that drive the camera from `preRender` hold it down through a
  counted `setContinuous()` so two overlapping animations can't leave it stuck.
- Stopping the orbit resets `camera.lookAtTransform` to identity. Skipping that
  leaves the camera welded to the site's reference frame and every later
  navigation behaves strangely.
- The Cesium and imagery attribution at bottom-left is a licensing requirement.
  It's been restyled to fit, but don't remove it.

### Prior art in this repo

`git log` on this file reaches an earlier version that rendered Earth by
procedurally painting a 2048×1024 equirectangular texture from hand-coded
coastline polygons and ray-casting an orthographic globe per pixel in Canvas 2D,
with a computed subsolar terminator. It needed no network at all. If you ever
want an atlas that works on a plane, it's one `git show` away.
