# Exile Protocol

A first-person sci-fi military shooter set on a human colony world, where
something very large has just woken up underneath it.

**Status: Stage 1a — player controller and colony environment.**
This is a vertical slice, not the game. See [Roadmap](#roadmap) below.

---

## Running the game

You need [Node.js](https://nodejs.org) installed (any version 18 or newer).

Open a terminal in this folder and run these two commands:

```bash
npm install     # first time only — downloads the 3D library
npm run dev     # starts the game
```

The terminal will print a web address like `http://localhost:5173/`.
Open that in your browser (Chrome, Edge or Firefox), then **click the screen**
to start playing.

To stop the game, press `Ctrl + C` in the terminal.

### Controls — keyboard and mouse

| Key | Action |
|---|---|
| `W` `A` `S` `D` | Move |
| Mouse | Look around |
| `Shift` | Sprint |
| `Space` | Jump |
| Left click | Fire |
| `R` | Reload |
| `B` | Switch fire mode (semi-auto / 3-round burst) |
| `P` | Teleport back to the spawn point |
| `Esc` | Release the mouse |

### Controls — tablet and phone

Touch controls appear automatically on any device with a touchscreen.
Hold the device in **landscape**.

| Gesture | Action |
|---|---|
| Drag on the **left** half | Walk. A thumbstick appears wherever your thumb lands. |
| Push the stick **to the edge** | Sprint. The ring turns amber. |
| Drag on the **right** half | Look around |
| **FIRE** button | Shoot |
| **RELOAD** button | Change magazine |
| **JUMP** button | Jump |
| **⛶** button (top right) | Fullscreen |

Both thumbs work at the same time, so you can walk and look at once.
The stick is analog — a half push walks at half speed.

---

## Playing on a tablet

Run `npm run build:standalone` and you get **one file**:

```
standalone/exile-protocol.html
```

That single file is the entire game — 3D engine, level, and fonts all
embedded. There is nothing else to copy and no internet connection needed.
Email it to yourself, put it in a cloud drive, or drop it on a USB stick,
then open it on the tablet and tap **TAP TO DEPLOY**.

---

## Project structure

```
index.html            The web page: overlay, crosshair, debug readout
src/
  main.js             Entry point. Starts the game, wires up the UI.
  config.js           >> ALL TUNING VALUES LIVE HERE <<
  fonts.inline.css    Typefaces embedded as text (generated)
  core/
    Game.js           Sets up the renderer and runs the main loop
    Input.js          Keyboard, mouse and analog movement
    TouchControls.js  Thumbstick, drag-to-look and buttons
    Collision.js      Stops the player walking through walls
  player/
    Player.js         The first-person controller
  creature/
    Creature.js       Gargantuan's state machine, health and hit zones
    Gargantuan.js     Its body and animation
  weapon/
    Weapon.js         Ammo, fire modes, reloading, hit detection
    ViewModel.js      The rifle you see, and its muzzle flash
    Impacts.js        Sparks and scorch marks where rounds land
  audio/
    Audio.js          Every sound, generated in code
  world/
    Colony.js         Builds the level
    Materials.js      The colour palette
    Sky.js            Gradient sky and fog
    Targets.js        Practice targets in the plaza
tools/
  build-standalone.mjs  Packs the game into one .html file
  build-artifact.mjs    Body-only build for hosting
  fetch-fonts.mjs       Embeds the fonts so it works offline
tests/
  physics.test.mjs    Automated checks for movement and collision
  touch.test.mjs      Automated checks for the tablet controls
  weapon.test.mjs     Automated checks for the FALTO-1
  creature.test.mjs   Automated checks for Gargantuan
```

### Commands

| Command | What it does |
|---|---|
| `npm run dev` | Play the game while developing |
| `npm run build:standalone` | Build the single-file tablet version |
| `npm run fonts` | Re-download and embed the typefaces (needs internet) |
| `npm test` | Run the movement and collision checks |
| `npm run test:touch` | Run the tablet control checks |
| `npm run test:weapon` | Run the weapon checks |
| `npm run test:creature` | Run the creature checks |

### Want to change how the game feels?

Edit **`src/config.js`** and save. The browser updates instantly — you do not
need to restart anything. Everything in that file is commented.

Some things worth trying:

- `walkSpeed` / `runSpeed` — how fast you move
- `jumpHeight` — how high you jump (in metres)
- `mouseSensitivity` — raise it if looking around feels sluggish
- `sunPosition` — move the sun and watch every shadow in the colony swing round
- `touchLookSensitivity` — how fast dragging turns the view on a tablet
- `touchRunThreshold` — how far the thumbstick must go before you sprint
- `magazineSize` / `reserveAmmo` — how much ammunition you carry
- `damage`, `fireRate`, `reloadTime` — how the rifle performs
- `CREATURE.height` — set it to `15` for the full Titan from the design sheet
- `CREATURE.armour` — how much damage each part of the creature soaks up

---

## Running the tests

The tests fly the player around the level automatically and check that
movement, jumping and collision all behave. Start the game in one terminal,
then in a **second** terminal run:

```bash
npx playwright install chromium   # first time only
npm test
```

You should see a list of `PASS` results.

---

## Roadmap

- [x] **Stage 1a** — Player controller + colony environment
- [x] **Stage 1a.1** — Touch controls and a single-file tablet build
- [x] **Stage 1b** — FALTO-1 rifle: firing, ammo, reload, muzzle flash
- [x] **Stage 1c/1d** — Gargantuan: model, armour, AI, attacks, death
- [ ] **Stage 1e** — Civilian NPCs
- [ ] **Stage 1f** — Mission system + HUD

---

## Design notes

**World scale.** 1 unit = 1 metre. The player is 1.8 m tall. The creature will
be 4–5 m tall, so it will loom over the player without being a boss yet.

**Level layout.** The colony runs north–south along a single road. The player
spawns at the south end, passes a military checkpoint, walks up through the
colony, and arrives at an open plaza at the north end. That plaza is
deliberately kept clear of obstacles — it is where the creature encounter will
happen in a later stage.

**The FALTO-1 rifle.** A charged-particle rifle by the fictional Orbital
Foundry. It carries **90 rounds total**: 15 in the magazine plus 75 spare,
which is exactly **5 reloads**. Reloading is not wasteful — a partial
magazine is topped up rather than thrown away, so a tactical reload costs
only the rounds you actually fired.

Shots are *hitscan*: they land instantly along a straight line rather than
travelling as a projectile. Almost every shooter does this for rifles
because it feels responsive and is far simpler to get right.

Two numbers have to stay balanced or the accuracy system does nothing.
At 360 RPM the rifle fires 6 rounds a second, so it gains
`6 x spreadPerShot` degrees of spread per second while gaining back
`spreadRecover` degrees per second always. If recovery is the larger of
the two, the cone can never widen and the mechanic is invisible.

**Sound.** There are no audio files. Every sound is built at runtime from
filtered noise and oscillators. The rifle report is four layers stacked —
a supersonic crack, the main blast, a low thump, and the tail slapping
back off the buildings — with the pitch varied per shot so automatic fire
does not sound like one clip stuttering.

**Gargantuan.** An armoured Titan Class kaiju with 100 health. Rather than
inflating that number to make it durable, incoming damage is scaled by *where*
the round lands, which is what the design sheet's layered stone plates imply:

| Zone | Multiplier | Damage/shot | Shots to kill |
|---|---|---|---|
| Head | 1.6x | 56 | 2 |
| Glowing gaps between the dorsal plates | 2.0x | 70 | 2 |
| Limbs and tail | 1.0x | 35 | 3 |
| Chest and back plates | 0.4x | 14 | 8 |

The gaps are lit deliberately, so the weak point can be found by looking rather
than by guessing, and plate hits *ring* while gap hits *thud* — you can hear
whether a shot was well placed.

It is built at 5 m for this first encounter. `CREATURE.height` scales the model,
its reach, its stride, its footstep weight and its hit boxes together, so setting
it to `15` gives the full Titan from the sheet with nothing else to change.

**The creature's states.** `IDLE -> WANDER -> ALERT -> CHASE -> ATTACK`, plus
`DEAD`. `ALERT` is a roar and a pause before it charges, which is what gives you
a beat to react. `ATTACK` is split into windup, strike and recovery, and damage
lands only on the strike frame and only if you are still in reach — so a swing
can be backed away from rather than being unavoidable chip damage.

**Art direction.** Early-2000s sci-fi: a limited palette, flat untextured
surfaces, a low sun for long shadows and strong silhouettes, heavy distance
haze for a sense of scale, and bright emissive strips so the buildings read as
powered and inhabited. No photorealism is attempted.
