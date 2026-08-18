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

### Controls

| Key | Action |
|---|---|
| `W` `A` `S` `D` | Move |
| Mouse | Look around |
| `Shift` | Sprint |
| `Space` | Jump |
| `R` | Teleport back to the spawn point |
| `Esc` | Release the mouse |

---

## Project structure

```
index.html            The web page: overlay, crosshair, debug readout
src/
  main.js             Entry point. Starts the game, wires up the UI.
  config.js           >> ALL TUNING VALUES LIVE HERE <<
  core/
    Game.js           Sets up the renderer and runs the main loop
    Input.js          Keyboard and mouse handling
    Collision.js      Stops the player walking through walls
  player/
    Player.js         The first-person controller
  world/
    Colony.js         Builds the level
    Materials.js      The colour palette
    Sky.js            Gradient sky and fog
tests/
  physics.test.mjs    Automated checks for movement and collision
```

### Want to change how the game feels?

Edit **`src/config.js`** and save. The browser updates instantly — you do not
need to restart anything. Everything in that file is commented.

Some things worth trying:

- `walkSpeed` / `runSpeed` — how fast you move
- `jumpHeight` — how high you jump (in metres)
- `mouseSensitivity` — raise it if looking around feels sluggish
- `sunPosition` — move the sun and watch every shadow in the colony swing round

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
- [ ] **Stage 1b** — Weapon: firing, ammo, reload, muzzle flash
- [ ] **Stage 1c** — The creature: model, health, damage reactions
- [ ] **Stage 1d** — Creature AI: wander, detect, chase, attack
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

**Art direction.** Early-2000s sci-fi: a limited palette, flat untextured
surfaces, a low sun for long shadows and strong silhouettes, heavy distance
haze for a sense of scale, and bright emissive strips so the buildings read as
powered and inhabited. No photorealism is attempted.
