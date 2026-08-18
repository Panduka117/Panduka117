// =====================================================================
//  EXILE PROTOCOL - Tuning Values
// ---------------------------------------------------------------------
//  This is the "control panel" for the whole game.
//  If you want to change how something FEELS, change it here.
//  You do not need to understand the rest of the code to edit this file.
//
//  World scale: 1 unit = 1 metre. The player is 1.8 m tall.
// =====================================================================

export const PLAYER = {
  // --- Body size (used for walking into walls) ---
  height:        1.8,   // total height in metres
  radius:        0.35,  // how "wide" the player is
  eyeHeight:     1.62,  // how high the camera sits above the feet

  // --- Movement speeds, in metres per second ---
  walkSpeed:     4.5,
  runSpeed:      8.0,
  airControl:    0.35,  // 0 = no steering mid-jump, 1 = full control

  // --- Acceleration. Higher = snappier, less slippery. ---
  groundAccel:   60.0,
  groundFriction: 12.0,
  
  // --- Jumping & gravity ---
  jumpHeight:    1.5,   // how high a jump reaches, in metres.
                        // Deliberately higher than a real human: it must
                        // clear the 1.3 m supply crates and 1.2 m barriers,
                        // so the props double as cover you can climb.
  gravity:       22.0,  // higher = heavier, faster fall
  coyoteTime:    0.12,  // grace period to still jump just after leaving a ledge

  // --- Mouse look ---
  mouseSensitivity: 0.0022,

  // --- Touch look (tablets/phones) ---
  // Measured in radians per pixel dragged. Touch needs a much higher
  // value than a mouse because a finger travels far fewer pixels.
  touchLookSensitivity: 0.0042,

  // How far the thumbstick must be pushed before the player sprints.
  // 0.75 means "past three quarters of the way to the edge".
  touchRunThreshold: 0.75,
  maxPitch:      Math.PI / 2 - 0.02, // stops you looking past straight up/down

  // --- Camera feel ---
  headbobSpeed:  11.0,
  headbobAmount: 0.045,

  // --- Where the player appears when the game starts ---
  spawn: { x: 0, y: 2, z: 22 },
  spawnYaw: 0, // which way they face (0 = looking north, down the road)
};

export const WORLD = {
  // Alien sky + distance haze. This does most of the "atmosphere" work.
  skyColor:      0x5b83a8,   // cool blue overhead
  horizonColor:  0xd9a273,   // warm dusty orange at the horizon
  fogColor:      0x9aa8b4,
  fogNear:       30,
  fogFar:        200,

  groundColor:   0x6b6259,

  // The alien sun.
  //
  // It sits LOW (about 28 degrees above the horizon) so buildings throw
  // long shadows and read as strong silhouettes, and it is placed to the
  // SOUTH-WEST so that it lights the faces of the colony that the player
  // is looking at when they spawn. Putting the sun behind the buildings
  // instead leaves every visible surface in shadow and the whole scene
  // goes black.
  sunColor:      0xffe0b8,
  sunIntensity:  2.6,
  sunPosition:   { x: -48, y: 38, z: 55 },

  // Cool bounce light from the sky, so shadows are blue rather than black.
  // This is what stops the shadowed sides of buildings turning into
  // flat black shapes.
  ambientSkyColor:    0xa8cbe8,
  ambientGroundColor: 0x6b5c4a,
  ambientIntensity:   1.9,

  // Overall brightness of the final image.
  exposure:      1.15,
};

// =====================================================================
//  QUALITY - automatically reduced on phones and tablets.
// ---------------------------------------------------------------------
//  Mobile GPUs are far weaker than desktop ones, and tablet screens have
//  very high pixel densities. Rendering at full native resolution with
//  desktop-quality shadows would drop a tablet to single-figure frame
//  rates, so we scale both down when a touch device is detected.
// =====================================================================

export const QUALITY = {
  desktop: {
    maxPixelRatio: 2.0,
    shadowMapSize: 2048,
    shadows: true,
  },
  mobile: {
    maxPixelRatio: 1.3,
    shadowMapSize: 1024,
    shadows: true,
  },
};

// =====================================================================
//  WEAPON - FALTO-1 "Salvager" charged-particle rifle
// ---------------------------------------------------------------------
//  Manufacturer: Orbital Foundry.  Class R-1 standard issue.
//
//  AMMUNITION MATHS (this is where the numbers come from):
//      magazine   15 rounds loaded
//    + 5 reloads x 15 = 75 rounds carried
//    ------------------------------------
//      TOTAL      90 rounds
//
//  If you would rather have the 30-round cell from the spec sheet,
//  change magazineSize to 30 and reserveAmmo to 150. You will then get
//  five reloads out of 180 total rounds instead of 90.
// =====================================================================

export const WEAPON = {
  name: 'FALTO-1',

  // --- Ammunition ---
  magazineSize:  15,
  reserveAmmo:   75,   // spare rounds carried (5 full reloads)
  reloadTime:    1.8,  // seconds, from the spec sheet

  // --- Ballistics ---
  // "Hitscan" means the shot lands instantly along a straight line,
  // rather than a projectile travelling through the air. Nearly every
  // shooter does this for rifles: it feels responsive and is far
  // simpler to get right.
  damage:        35,
  maxRange:      120,  // metres
  fireRate:      360,  // rounds per minute
  burstCount:    3,    // rounds per trigger pull in BURST mode
  burstDelay:    0.06, // seconds between rounds inside a burst

  // --- Accuracy ---
  // Spread is a cone half-angle in degrees. Zero would be a laser;
  // a little spread makes sustained fire feel less robotic.
  spreadHip:     0.9,
  spreadPerShot: 0.5,  // added per shot fired, so accuracy degrades
  spreadMax:     3.0,
  spreadRecover: 2.0,  // degrees recovered per second
  //
  // These two must be balanced against the fire rate or the mechanic
  // does nothing at all. At 360 RPM the gun fires 6 rounds a second:
  //     gained   6 x 0.5 = 3.0 deg/sec while firing
  //     lost               2.0 deg/sec always
  //     net              + 1.0 deg/sec while holding the trigger
  // So the cone widens from 0.9 to the 3.0 cap after about two
  // seconds of sustained fire, and takes about one second to settle
  // once you stop. If recovery were faster than the gain, spread would
  // never grow and the whole system would be invisible.

  // --- Recoil (how far the view kicks) ---
  recoilPitch:   0.016, // radians upward per shot
  recoilYaw:     0.006, // radians sideways, randomised left/right
  recoilRecover: 9.0,   // how fast the view settles back

  // --- Where the weapon sits on screen ---
  // The weapon is drawn by its own camera at a NARROWER field of view
  // than the world (55 vs 75 degrees). A wide FOV distorts anything
  // held near the eye, making the rifle look bloated and splayed.
  viewFov:       55,
  viewPosition:  { x: 0.16, y: -0.15, z: -0.43 },
  viewScale:     0.55,
  swayAmount:    0.020, // how much it lags behind when you turn
  bobAmount:     0.014,

  // --- Audio ---
  volume:        0.5,
};

// =====================================================================
//  CREATURE - "Gargantuan", Titan Class Kaiju
// ---------------------------------------------------------------------
//  An ancient armoured predator dug out of the rock beneath the colony.
//  Frost-pale stone scales, crystalline dorsal spines, a spiked tail.
//
//  ABOUT THE SIZE
//  The design sheet specifies a 15 m Titan - a city-destroying boss.
//  This first encounter uses 5 m, which is roughly three times the
//  player's height: big enough to be frightening inside a colony whose
//  walls are 7 m tall, small enough to fight in a plaza.
//
//  Set `height: 15` below to see the full Titan. Everything scales with
//  it - reach, stride, footstep shake and hit box - so it will work,
//  it will simply tower over every building in the level.
// =====================================================================

export const CREATURE = {
  height:        5.0,   // metres, tip of the head to the ground
  health:        100,

  // --- Movement (metres per second) ---
  wanderSpeed:   1.6,
  chaseSpeed:    5.6,
  turnSpeed:     2.2,   // radians per second

  // --- Senses ---
  detectRange:   30,    // how far it can notice the player
  detectFov:     200,   // degrees; wide, because it hunts by scent too
  loseRange:     45,    // beyond this it gives up and goes back to wandering
  alertTime:     0.9,   // pause and roar before it charges

  // --- Melee ---
  // Reach is measured from the creature's centre, so it scales with
  // the body. A claw swipe from a 5 m animal lands further away than
  // the model looks, which is correct - the arms are long.
  attackRange:   4.2,
  attackDamage:  18,
  attackWindup:  0.45,  // seconds of telegraph before the blow lands
  attackRecover: 0.85,  // seconds of vulnerability afterwards
  attackCooldown: 1.6,

  // --- Armour: where you hit it matters ---
  //
  //  The design sheet calls for layered stone chest plates and
  //  "extreme" durability, but the creature only has 100 health. Rather
  //  than inflate the health, incoming damage is scaled by WHERE the
  //  round lands. Total health stays exactly 100.
  //
  //  At the rifle's 35 damage per shot:
  //     plate   x0.4 = 14 damage  -> 8 shots to kill
  //     limb    x1.0 = 35 damage  -> 3 shots
  //     head    x1.6 = 56 damage  -> 2 shots
  //     gap     x2.0 = 70 damage  -> 2 shots
  //
  //  So a body-shot fight is a slog and precision is rewarded. The
  //  glowing gaps between the dorsal plates are deliberately visible,
  //  so the weak point can be found by looking rather than by guessing.
  armour: {
    head:  1.6,
    gap:   2.0,   // exposed flesh between the dorsal plates
    limb:  1.0,   // arms, legs, tail
    plate: 0.4,   // the armoured chest and back
  },

  // --- Reactions ---
  flinchTime:    0.22,
  deathTime:     2.4,

  // --- Wandering ---
  wanderRadius:  16,    // how far from its den it will roam
  wanderPause:   [1.5, 4.0], // seconds spent standing still between moves

  // --- Where it starts, in the plaza at the north end ---
  spawn: { x: 2, z: -30 },
};

// =====================================================================
//  PLAYER HEALTH - the creature can now hurt you.
// =====================================================================

export const HEALTH = {
  max:            100,
  regenDelay:     6.0,  // seconds after being hit before healing starts
  regenRate:      7.0,  // health per second once it starts
  invulnerable:   0.55, // brief mercy window after a hit, so a single
                        // attack cannot chain into instant death
};
