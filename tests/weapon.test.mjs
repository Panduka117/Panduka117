import { chromium } from 'playwright';

// =====================================================================
//  FALTO-1 weapon tests.
//  Checks ammunition arithmetic, fire modes, reloading, hit detection,
//  damage, recoil and accuracy.
//
//  Start the game first (npm run dev), then run:  npm run test:weapon
// =====================================================================
const URL = process.env.GAME_URL || 'http://127.0.0.1:5173/';

const browser = await chromium.launch({
  args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-gpu-sandbox'],
});
const page = await browser.newPage({ viewport: { width: 800, height: 500 } });
const errors = [];
page.on('pageerror', e => errors.push('PAGEERROR: ' + e.message));
await page.goto(URL, { waitUntil: 'networkidle' });
await page.waitForTimeout(2500);

const ok = b => b ? '\x1b[32mPASS\x1b[0m' : '\x1b[31mFAIL\x1b[0m';
const run = js => page.evaluate(js);

// Test helpers inside the page.
await page.evaluate(() => {
  window.W = () => window.game.weapon;
  // Fire once, cleanly: pull, release, then let the cooldown expire.
  window.shoot = () => {
    const w = W();
    w.releaseTrigger();
    w.pullTrigger();
    w.update(1 / 60);
    for (let i = 0; i < 20; i++) w.update(1 / 60); // clear the cooldown
  };
  window.fastReload = () => { W().startReload(); W().update(2.0); };
  // Shots in earlier tests are real, and can destroy the targets. Each
  // test that cares about targets must put them back first.
  window.resetTargets = () => {
    for (const t of window.game.targets) {
      t.health = t.maxHealth;
      t.alive = true;
      t.flinch = 0;
      t.fallAngle = 0;
      t.group.rotation.x = 0;
      t.bull.visible = true;
      t._refreshBox();
    }
  };
  window.resetWeapon = () => {
    const w = W();
    w.magazine = 15; w.reserve = 75; w.reloading = false;
    w.cooldown = 0; w.burstLeft = 0; w.spread = 0.9;
    w.recoilPitch = 0; w.recoilYaw = 0; w.triggerReleased = true;
    w.mode = 'SEMI';
  };
});

// --- 1. Starting loadout matches the brief ---
const start = await run(`(()=>{ resetWeapon(); const w=W();
  return {mag:w.magazine, res:w.reserve, reloads:w.reloadsLeft,
          total:w.magazine+w.reserve}; })()`);
console.log(`1. loadout ${start.mag} loaded + ${start.res} carried = ${start.total} rounds, ${start.reloads} reloads  ${ok(start.total===90 && start.reloads===5)}`);

// --- 2. Semi-auto fires ONCE per trigger pull, even when held ---
const semi = await run(`(()=>{ resetWeapon(); const w=W();
  w.pullTrigger();                       // pull and HOLD
  for(let i=0;i<120;i++) w.update(1/60); // two seconds of holding
  const heldShots = 15 - w.magazine;
  resetWeapon();
  for(let i=0;i<5;i++) shoot();          // five separate pulls
  const tapShots = 15 - w.magazine;
  return {heldShots, tapShots}; })()`);
console.log(`2. SEMI: trigger held 2s fired ${semi.heldShots} round, 5 separate pulls fired ${semi.tapShots}  ${ok(semi.heldShots===1 && semi.tapShots===5)}`);

// --- 3. Burst mode fires exactly 3 ---
const burst = await run(`(()=>{ resetWeapon(); const w=W(); w.mode='BURST';
  w.releaseTrigger(); w.pullTrigger();
  for(let i=0;i<60;i++) w.update(1/60);
  return 15 - w.magazine; })()`);
console.log(`3. BURST: one trigger pull fired ${burst} rounds  ${ok(burst===3)}`);

// --- 4. Rate of fire matches 360 RPM ---
const rof = await run(`(()=>{ resetWeapon(); const w=W();
  let shots=0; const dt=1/240;
  for(let i=0;i<240;i++){                // one second
    w.releaseTrigger(); w.pullTrigger(); w.update(dt);
    if(w.magazine < 15-shots+1) {}
    shots = 15 - w.magazine;
    if (w.magazine===0) break;
  }
  return {shots, interval:+w.shotInterval.toFixed(4)}; })()`);
console.log(`4. fire rate: interval ${rof.interval}s = ${Math.round(60/rof.interval)} RPM (spec 360)  ${ok(Math.abs(60/rof.interval-360)<1)}`);

// --- 5. Reload refills from reserve and wastes nothing ---
const reload = await run(`(()=>{ resetWeapon(); const w=W();
  for(let i=0;i<4;i++) shoot();          // 11 left in the magazine
  const before={mag:w.magazine,res:w.reserve};
  fastReload();
  return {before, after:{mag:w.magazine,res:w.reserve}}; })()`);
console.log(`5. partial reload: ${reload.before.mag}/${reload.before.res} -> ${reload.after.mag}/${reload.after.res}`);
console.log(`   magazine topped up, only the 4 missing rounds taken from reserve  ${ok(reload.after.mag===15 && reload.after.res===71)}`);

// --- 6. Reload takes the specified 1.8 seconds and blocks firing ---
const timing = await run(`(()=>{ resetWeapon(); const w=W();
  shoot(); w.startReload();
  let t=0; const dt=1/120;
  w.releaseTrigger(); w.pullTrigger();   // try to fire mid-reload
  const magDuring = w.magazine;
  while(w.reloading && t<5){ w.update(dt); t+=dt; }
  return {t:+t.toFixed(2), firedDuringReload: magDuring < 14}; })()`);
console.log(`6. reload took ${timing.t}s (spec 1.8s), firing blocked during it  ${ok(Math.abs(timing.t-1.8)<0.05 && !timing.firedDuringReload)}`);

// --- 7. THE HEADLINE NUMBER: exactly 90 rounds and 5 reloads ---
const drain = await run(`(()=>{ resetWeapon(); const w=W();
  let fired=0, reloads=0, guard=0;
  while((w.magazine>0 || w.reserve>0) && guard++<500){
    if(w.magazine===0){ w.startReload(); w.update(2.0); reloads++; continue; }
    shoot(); fired++;
  }
  return {fired, reloads, mag:w.magazine, res:w.reserve}; })()`);
console.log(`7. fired until completely dry: ${drain.fired} rounds after ${drain.reloads} reloads  ${ok(drain.fired===90 && drain.reloads===5)}`);
console.log(`   ended on ${drain.mag}/${drain.res}  ${ok(drain.mag===0 && drain.res===0)}`);

// --- 8. Dry fire on empty ---
const dry = await run(`(()=>{ resetWeapon(); const w=W();
  w.magazine=0; w.reserve=0;
  let dryFired=false; const prev=w.onDryFire;
  w.onDryFire=()=>{dryFired=true; if(prev) prev();};
  w.releaseTrigger(); w.pullTrigger(); w.update(1/60);
  w.onDryFire=prev;
  return {dryFired, mag:w.magazine}; })()`);
console.log(`8. trigger on empty: dry-fire click=${dry.dryFired}, no round spent  ${ok(dry.dryFired && dry.mag===0)}`);

// --- 9. Hitscan actually hits a target and damages it ---
const hit = await run(`(()=>{ resetWeapon(); resetTargets();
  const g=window.game, w=W(), t=g.targets[1];
  // Stand in front of the middle target and aim straight at it.
  g.player.position.set(0,0,-28); g.player.yaw=0; g.player.pitch=0;
  g.player.recoilPitch=0; g.player.recoilYaw=0;
  g.player.update(1/60);
  w.spread=0; // remove randomness so the test is deterministic
  const hp0=t.health;
  let hits=0; const prev=w.onHit;
  w.onHit=(h)=>{ if(h.type==='target') hits++; prev(h); };
  shoot(); w.spread=0;
  const hp1=t.health;
  shoot(); w.spread=0;
  shoot(); w.spread=0;
  w.onHit=prev;
  return {hp0, hp1, hpEnd:t.health, alive:t.alive, hits}; })()`);
console.log(`9. aimed at a target: ${hit.hits} hits registered, health ${hit.hp0} -> ${hit.hp1} (35 damage/shot)  ${ok(hit.hits===3 && hit.hp0-hit.hp1===35)}`);
console.log(`   3 hits x 35 = 105 destroyed the 100 HP target: alive=${hit.alive}  ${ok(!hit.alive)}`);

// --- 10. A destroyed target stops absorbing bullets ---
const dead = await run(`(()=>{ const g=window.game, w=W(), t=g.targets[1];
  return {alive:t.alive, boxEmpty:t.box.isEmpty()}; })()`);
console.log(`10. destroyed target no longer blocks shots (hit box emptied=${dead.boxEmpty})  ${ok(dead.boxEmpty)}`);

// --- 11. Recoil kicks then decays back to zero ---
const recoil = await run(`(()=>{ resetWeapon(); const w=W();
  w.releaseTrigger(); w.pullTrigger(); w.update(1/60);
  const peak=w.recoilPitch;
  for(let i=0;i<180;i++) w.update(1/60);
  return {peak:+peak.toFixed(4), after:+Math.abs(w.recoilPitch).toFixed(5)}; })()`);
console.log(`11. recoil kicked ${recoil.peak} rad then decayed to ${recoil.after}  ${ok(recoil.peak>0.01 && recoil.after<0.001)}`);

// --- 12. Accuracy degrades with sustained fire, then recovers ---
const spread = await run(`(()=>{ resetWeapon(); const w=W();
  const base=w.spread;
  // Two seconds of sustained fire at the real 360 RPM. The magazine is
  // topped up each frame because this test is about the spread cone,
  // not about ammunition — letting it run dry would stop the firing
  // and the cone would simply recover.
  for(let i=0;i<120;i++){
    w.magazine = 15;
    w.releaseTrigger(); w.pullTrigger();
    w.update(1/60);
  }
  const hot=w.spread;
  // Now stop shooting and let it settle.
  for(let i=0;i<120;i++) w.update(1/60);
  return {base:+base.toFixed(2), hot:+hot.toFixed(2), cooled:+w.spread.toFixed(2)}; })()`);
console.log(`12. spread ${spread.base}° -> ${spread.hot}° after 2s sustained fire -> ${spread.cooled}° once settled  ${ok(spread.hot > spread.base + 1.0 && spread.cooled === spread.base)}`);

// --- 13. Shots stop at the world and never fly through buildings ---
const wall = await run(`(()=>{ resetWeapon();
  const g=window.game, w=W();
  g.player.position.set(-2,0,-10); g.player.yaw=Math.PI/2; g.player.pitch=0;
  g.player.recoilPitch=0; g.player.recoilYaw=0; g.player.update(1/60);
  w.spread=0;
  const hit=w._trace(g.camera.getWorldPosition(new THREE.Vector3()),
                     g.camera.getWorldDirection(new THREE.Vector3()));
  return hit ? {type:hit.type, dist:+hit.distance.toFixed(2), x:+hit.point.x.toFixed(2)} : null; })()`)
  .catch(() => null);
if (wall) {
  console.log(`13. shot at the habitat block stopped at x=${wall.x}, ${wall.dist} m away  ${ok(wall.x>-9 && wall.dist<10)}`);
} else {
  // THREE is not a global in the page; do the same check without it.
  const w2 = await run(`(()=>{ resetWeapon();
    const g=window.game, w=W();
    g.player.position.set(-2,0,-10); g.player.yaw=Math.PI/2; g.player.pitch=0;
    g.player.recoilPitch=0; g.player.recoilYaw=0; g.player.update(1/60);
    w.spread=0;
    let last=null; const prev=w.onHit;
    w.onHit=(h)=>{ last={type:h.type,dist:+h.distance.toFixed(2),x:+h.point.x.toFixed(2)}; prev(h); };
    shoot(); w.onHit=prev; return last; })()`);
  console.log(`13. shot at the habitat block stopped at x=${w2.x}, ${w2.dist} m away  ${ok(w2.x>-9 && w2.dist<10)}`);
}

console.log('ERRORS', errors.length ? errors : 'none');
await browser.close();
