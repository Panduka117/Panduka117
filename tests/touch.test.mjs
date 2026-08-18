import { chromium } from 'playwright';

// =====================================================================
//  Tablet control tests.
//  Emulates an iPad in landscape and fires real multi-touch events at
//  the game, then checks the player actually responded.
//
//  Start the game first (npm run dev), then run:  npm run test:touch
// =====================================================================
const URL = process.env.GAME_URL || 'http://127.0.0.1:5173/';

const browser = await chromium.launch({
  args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-gpu-sandbox'],
});
// Emulate an iPad-class tablet in landscape.
const ctx = await browser.newContext({
  viewport: { width: 1180, height: 820 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
  userAgent: 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
});
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', e => errors.push('PAGEERROR: '+e.message));
page.on('console', m => { if (m.type()==='error') errors.push('CONSOLE: '+m.text()); });

await page.goto(URL, { waitUntil: 'networkidle' });
await page.waitForTimeout(2500);

const ok = b => b ? '\x1b[32mPASS\x1b[0m' : '\x1b[31mFAIL\x1b[0m';

// Install a touch-event dispatcher inside the page.
await page.evaluate(() => {
  window.T = (type, changed, all) => {
    const mk = ({id,x,y}) => new Touch({
      identifier: id,
      target: document.elementFromPoint(x, y) || document.body,
      clientX: x, clientY: y, pageX: x, pageY: y,
      screenX: x, screenY: y, radiusX: 12, radiusY: 12, force: 1,
    });
    const list = (all ?? changed).map(mk);
    const ev = new TouchEvent(type, {
      cancelable: true, bubbles: true,
      touches: type === 'touchend' ? [] : list,
      targetTouches: type === 'touchend' ? [] : list,
      changedTouches: changed.map(mk),
    });
    (document.elementFromPoint(changed[0].x, changed[0].y) || document.body)
      .dispatchEvent(ev);
  };
  // Step the simulation deterministically, as in the physics suite.
  window.step = (seconds) => {
    const g = window.game;
    for (let i = 0; i < Math.round(seconds*60); i++) {
      g.player.update(1/60); g.input.endFrame();
    }
  };
  window.reset = () => {
    const p = window.game.player;
    p.position.set(0,0,22); p.velocity.set(0,0,0); p.yaw=0; p.pitch=0;
    p.grounded = true;
  };
});

// --- 1. Device detection ---
const det = await page.evaluate(() => ({
  coarse: matchMedia('(pointer: coarse)').matches,
  maxTouch: navigator.maxTouchPoints,
  isTouch: window.game.isTouch,
  pixelRatio: window.game.renderer.getPixelRatio(),
  shadowMap: window.game.colony.sun.shadow.mapSize.width,
  bodyClass: document.body.className,
}));
console.log(`1. detected as touch device: ${det.isTouch}  ${ok(det.isTouch)}`);
console.log(`   body class "${det.bodyClass}", pixelRatio ${det.pixelRatio} (capped from 2), shadowMap ${det.shadowMap}  ${ok(det.pixelRatio<=1.3 && det.shadowMap===1024)}`);

// --- 2. Tap to start reveals the touch UI ---
await page.tap('#overlay');
await page.waitForTimeout(400);
const ui = await page.evaluate(() => {
  const vis = s => { const e=document.querySelector(s);
    return !!e && getComputedStyle(e).display !== 'none'; };
  return { overlayHidden: document.getElementById('overlay').classList.contains('hidden'),
           root: vis('.tc-root'), jump: vis('.tc-jump'), fs: vis('.tc-fs'),
           crosshair: vis('#crosshair') };
});
console.log(`2. after tap -> overlay hidden ${ui.overlayHidden}, jump btn ${ui.jump}, fullscreen btn ${ui.fs}  ${ok(ui.overlayHidden&&ui.jump&&ui.fs)}`);

// --- 3. Left thumb drag walks forward ---
const walk = await page.evaluate(() => {
  reset();
  T('touchstart', [{id:1,x:250,y:600}]);
  T('touchmove',  [{id:1,x:250,y:560}]);      // ~40px up = gentle forward
  const half = { mag: game.touch.magnitude, y: game.touch.moveY };
  step(2);
  const halfSpeed = Math.hypot(game.player.velocity.x, game.player.velocity.z);
  T('touchmove',  [{id:1,x:250,y:520}]);      // 80px up = full tilt
  const full = { mag: game.touch.magnitude, running: game.touch.running };
  step(2);
  const fullSpeed = Math.hypot(game.player.velocity.x, game.player.velocity.z);
  const z = game.player.position.z;
  T('touchend', [{id:1,x:250,y:520}]);
  step(1.5);
  const stopped = Math.hypot(game.player.velocity.x, game.player.velocity.z);
  return { half, halfSpeed, full, fullSpeed, z, stopped };
});
console.log(`3. thumbstick at ${(walk.half.mag*100).toFixed(0)}% -> ${walk.halfSpeed.toFixed(2)} m/s (analog, below walk speed)  ${ok(walk.halfSpeed>0.5 && walk.halfSpeed<4.4)}`);
console.log(`   thumbstick at ${(walk.full.mag*100).toFixed(0)}% -> ${walk.fullSpeed.toFixed(2)} m/s, sprinting=${walk.full.running}  ${ok(walk.full.running && walk.fullSpeed>7.5)}`);
console.log(`   moved north to z=${walk.z.toFixed(1)} (spawn 22), and stopped on release (${walk.stopped.toFixed(2)} m/s)  ${ok(walk.z<20 && walk.stopped<0.2)}`);

// --- 4. Right thumb drag looks around ---
const look = await page.evaluate(() => {
  reset();
  const before = game.player.yaw;
  T('touchstart', [{id:2,x:900,y:400}]);
  T('touchmove',  [{id:2,x:800,y:400}]);   // drag left
  game.player.update(1/60); game.input.endFrame();
  const afterYaw = game.player.yaw;
  T('touchmove',  [{id:2,x:800,y:330}]);   // drag up
  game.player.update(1/60); game.input.endFrame();
  const afterPitch = game.player.pitch;
  T('touchend', [{id:2,x:800,y:330}]);
  return { turned: afterYaw-before, pitch: afterPitch };
});
console.log(`4. drag right thumb 100px left -> yaw turned ${look.turned.toFixed(3)} rad (${(look.turned*57.3).toFixed(0)}°)  ${ok(look.turned>0.2)}`);
console.log(`   drag up 70px -> pitch ${look.pitch.toFixed(3)} rad (looking up)  ${ok(look.pitch>0.1)}`);

// --- 5. Pitch cannot flip over, even on a huge drag ---
const clamp = await page.evaluate(() => {
  reset();
  T('touchstart', [{id:3,x:900,y:700}]);
  for (let y=700; y>=40; y-=30) { T('touchmove',[{id:3,x:900,y}]);
    game.player.update(1/60); game.input.endFrame(); }
  const p = game.player.pitch;
  T('touchend', [{id:3,x:900,y:40}]);
  return p;
});
console.log(`5. huge upward drag -> pitch clamped to ${clamp.toFixed(3)} rad (limit ${(Math.PI/2-0.02).toFixed(3)})  ${ok(clamp <= Math.PI/2-0.019)}`);

// --- 6. Two thumbs at once: walk AND look simultaneously ---
const both = await page.evaluate(() => {
  reset();
  T('touchstart', [{id:10,x:250,y:600}], [{id:10,x:250,y:600}]);
  T('touchstart', [{id:11,x:900,y:400}], [{id:10,x:250,y:600},{id:11,x:900,y:400}]);
  T('touchmove',  [{id:10,x:250,y:520}], [{id:10,x:250,y:520},{id:11,x:900,y:400}]);
  const yaw0 = game.player.yaw;
  T('touchmove',  [{id:11,x:820,y:400}], [{id:10,x:250,y:520},{id:11,x:820,y:400}]);
  step(1.5);
  const moved = Math.hypot(game.player.velocity.x, game.player.velocity.z);
  const turned = game.player.yaw - yaw0;
  T('touchend', [{id:10,x:250,y:520}]);
  T('touchend', [{id:11,x:820,y:400}]);
  return { moved, turned, stickWasActive: true };
});
console.log(`6. two thumbs: moving at ${both.moved.toFixed(2)} m/s WHILE turning ${(both.turned*57.3).toFixed(0)}°  ${ok(both.moved>7 && Math.abs(both.turned)>0.2)}`);

// --- 7. Jump button ---
const jump = await page.evaluate(() => {
  reset();
  const r = document.querySelector('.tc-jump').getBoundingClientRect();
  const x = r.left + r.width/2, y = r.top + r.height/2;
  T('touchstart', [{id:20,x,y}]);
  const held = game.touch.jumpHeld;
  let peak = 0;
  for (let i=0;i<140;i++){ game.player.update(1/60); game.input.endFrame();
    if (i===3) T('touchend', [{id:20,x,y}]);
    peak = Math.max(peak, game.player.position.y); }
  return { held, peak, grounded: game.player.grounded, hitTarget: !!document.elementFromPoint(x,y)?.closest('[data-touch-btn]') };
});
console.log(`7. jump button pressed=${jump.held}, peak height ${jump.peak.toFixed(2)} m, landed=${jump.grounded}  ${ok(jump.held && jump.peak>1.3 && jump.grounded)}`);

// --- 8. The page must not scroll or zoom while playing ---
const scroll = await page.evaluate(() => {
  const before = window.scrollY;
  T('touchstart', [{id:30,x:600,y:700}]);
  for (let y=700; y>=100; y-=50) T('touchmove', [{id:30,x:600,y}]);
  T('touchend', [{id:30,x:600,y:100}]);
  return { before, after: window.scrollY,
           bodyTouchAction: getComputedStyle(document.body).touchAction };
});
console.log(`8. long drag did not scroll page (scrollY ${scroll.before} -> ${scroll.after}), touch-action=${scroll.bodyTouchAction}  ${ok(scroll.after===0 && scroll.bodyTouchAction==='none')}`);

// --- 9. Losing focus stops the player walking ---
const blur = await page.evaluate(() => {
  reset();
  T('touchstart', [{id:40,x:250,y:600}]);
  T('touchmove',  [{id:40,x:250,y:520}]);
  window.dispatchEvent(new Event('blur'));
  step(1.5);
  return { active: game.touch.stickActive,
           speed: Math.hypot(game.player.velocity.x, game.player.velocity.z) };
});
console.log(`9. window lost focus mid-walk -> stick released=${!blur.active}, speed ${blur.speed.toFixed(2)}  ${ok(!blur.active && blur.speed<0.2)}`);


// --- 10. FIRE button shoots, RELOAD button reloads ---
const gun = await page.evaluate(() => {
  const w = game.weapon;
  w.magazine = 15; w.reserve = 75; w.reloading = false;
  w.cooldown = 0; w.triggerReleased = true; w.mode = 'SEMI';

  const press = (sel) => {
    const r = document.querySelector(sel).getBoundingClientRect();
    const x = r.left + r.width / 2, y = r.top + r.height / 2;
    T('touchstart', [{ id: 60, x, y }]);
    return { x, y };
  };

  // FIRE
  const f = press('.tc-fire');
  const held = game.touch.fireHeld;
  for (let i = 0; i < 8; i++) {
    if (game.input.wantsFire()) w.pullTrigger(); else w.releaseTrigger();
    w.update(1 / 60);
  }
  const afterHold = w.magazine;      // SEMI: holding must fire only once
  T('touchend', [{ id: 60, x: f.x, y: f.y }]);

  // RELOAD
  const r = press('.tc-reload');
  const reloadHeld = game.touch.reloadHeld;
  if (game.input.wantsReload()) w.startReload();
  const started = w.reloading;
  w.update(2.0);
  T('touchend', [{ id: 60, x: r.x, y: r.y }]);

  return { held, afterHold, reloadHeld, started,
           mag: w.magazine, res: w.reserve,
           fireReleased: !game.touch.fireHeld };
});
console.log(`10. FIRE button held=${gun.held}, fired ${15 - gun.afterHold} round while held (SEMI)  ${ok(gun.held && 15 - gun.afterHold === 1)}`);
console.log(`    RELOAD button held=${gun.reloadHeld}, reload started=${gun.started}, magazine back to ${gun.mag}/${gun.res}  ${ok(gun.reloadHeld && gun.started && gun.mag === 15 && gun.res === 74)}`);
console.log(`    buttons released cleanly on lift  ${ok(gun.fireReleased)}`);

console.log('ERRORS', errors.length ? errors : 'none');
await browser.close();
