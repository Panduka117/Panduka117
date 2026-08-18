import { chromium } from 'playwright';

// URL of the running dev server. Start it first with:  npm run dev
const URL = process.env.GAME_URL || 'http://127.0.0.1:5173/';
const browser = await chromium.launch({
  args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-gpu-sandbox'],
});
const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
page.on('pageerror', e => console.log('PAGEERROR', e.message));
await page.goto(URL, { waitUntil: 'networkidle' });
await page.waitForTimeout(2000);

// Deterministic physics harness: step the player at a fixed 60fps,
// independent of how slowly the headless renderer draws.
await page.evaluate(() => {
  window.sim = (setup, actions, seconds) => {
    const g = window.game, p = g.player;
    setup(p);
    g.input.releaseAllKeys();
    Object.assign(g.input.actions, actions);
    const steps = Math.round(seconds * 60);
    for (let i = 0; i < steps; i++) {
      p.update(1/60);
      g.input.endFrame();
    }
    g.input.releaseAllKeys();
    return { x:p.position.x, y:p.position.y, z:p.position.z,
             grounded:p.grounded, speed:Math.hypot(p.velocity.x,p.velocity.z) };
  };
  window.at = (x,y,z,yaw) => (p) => {
    p.position.set(x,y,z); p.velocity.set(0,0,0); p.yaw=yaw; p.pitch=0;
    p.grounded=true; p.timeSinceGrounded=0;
  };
});

const run = (js) => page.evaluate(js);
const ok = (b) => b ? '\x1b[32mPASS\x1b[0m' : '\x1b[31mFAIL\x1b[0m';

// --- 1. Top speeds match the config ---
const walk = await run(`sim(at(0,0,22,0), {forward:true}, 3)`);
const sprint = await run(`sim(at(0,0,22,0), {forward:true, run:true}, 3)`);
console.log(`1. walk speed  ${walk.speed.toFixed(2)} m/s (config 4.5)  ${ok(Math.abs(walk.speed-4.5)<0.3)}`);
console.log(`   run speed   ${sprint.speed.toFixed(2)} m/s (config 8.0)  ${ok(Math.abs(sprint.speed-8.0)<0.4)}`);

// --- 2. Diagonal movement is not faster than straight ---
const diag = await run(`sim(at(0,0,22,0), {forward:true, right:true}, 3)`);
console.log(`2. diagonal    ${diag.speed.toFixed(2)} m/s (must not exceed walk)  ${ok(diag.speed <= 4.8)}`);

// --- 3. Jump reaches the configured height ---
const jumpTrace = await run(`(() => {
  const g=window.game,p=g.player; at(0,0,22,0)(p);
  g.input.releaseAllKeys(); g.input.actions.jump=true;
  let peak=0;
  for(let i=0;i<120;i++){ p.update(1/60); g.input.endFrame();
    if(i===2) g.input.actions.jump=false;
    peak=Math.max(peak,p.position.y); }
  return {peak, landedY:p.position.y, grounded:p.grounded};
})()`);
console.log(`3. jump peak   ${jumpTrace.peak.toFixed(2)} m (config 1.5)   ${ok(Math.abs(jumpTrace.peak-1.5)<0.12)}`);
console.log(`   landed back on ground at y=${jumpTrace.landedY.toFixed(2)}  ${ok(jumpTrace.grounded && jumpTrace.landedY<0.01)}`);

// --- 4. Perimeter containment from every direction, at sprint speed ---
const dirs = [
  ['south wall', 0,0,30,  Math.PI,      r => r.z < 39.2],
  ['north wall', 20,0,-30, 0,           r => r.z > -39.2],
  ['east wall',  0,0,0,   -Math.PI/2,   r => r.x < 39.2],
  ['west wall',  0,0,0,    Math.PI/2,   r => r.x > -39.2],
  ['SE corner',  30,0,30, -Math.PI/4,   r => r.x < 39.2 && r.z < 39.2],
];
for (const [name,x,y,z,yaw,check] of dirs) {
  const r = await run(`sim(at(${x},${y},${z},${yaw}), {forward:true, run:true}, 8)`);
  console.log(`4. ${name.padEnd(11)} ended (${r.x.toFixed(1)}, ${r.y.toFixed(1)}, ${r.z.toFixed(1)})  ${ok(check(r))}`);
}

// --- 5. The building-teleport bug specifically: hug a tall wall while falling ---
const hug = await run(`sim(at(0,3,36,${Math.PI}), {forward:true, run:true}, 6)`);
console.log(`5. fall against south wall -> y=${hug.y.toFixed(2)} z=${hug.z.toFixed(2)}  ${ok(hug.y < 0.1 && hug.z < 39.2)} (must NOT end up on top, y=7)`);

// --- 6. Buildings are solid ---
const hab = await run(`sim(at(-2,0,-10,${Math.PI/2}), {forward:true, run:true}, 5)`);
console.log(`6. habitat block stopped at x=${hab.x.toFixed(2)} y=${hab.y.toFixed(2)}  ${ok(hab.x > -9 && hab.y < 0.1)}`);

// --- 7. Can you jump onto a crate and stand on it? ---
// Single crate sits at (-7.3, -2.6), 1.3 m tall. Approach from the south.
const crate = await run(`(() => {
  const g=window.game,p=g.player;
  at(-7.3,0,0.5,0)(p);                 // yaw 0 = facing -Z, towards the crate
  g.input.releaseAllKeys();
  g.input.actions.forward=true;
  let jumped=false;
  for(let i=0;i<240;i++){
    // jump once we are close enough to land on top
    if(!jumped && p.position.z < -1.0){ g.input.actions.jump=true; jumped=true; }
    else if(jumped) g.input.actions.jump=false;
    p.update(1/60); g.input.endFrame();
  }
  g.input.releaseAllKeys();
  return {x:p.position.x,y:p.position.y,z:p.position.z,grounded:p.grounded};
})()`);
console.log(`7. jump onto crate -> y=${crate.y.toFixed(2)} grounded=${crate.grounded}  ${ok(crate.y > 1.25 && crate.grounded)} (crate top = 1.30)`);

const jumpH = await run(`(() => {
  const g=window.game,p=g.player; at(0,0,22,0)(p);
  g.input.releaseAllKeys(); g.input.actions.jump=true;
  let peak=0;
  for(let i=0;i<140;i++){ p.update(1/60); g.input.endFrame();
    if(i===2) g.input.actions.jump=false; peak=Math.max(peak,p.position.y); }
  return peak;
})()`);
console.log(`   new jump peak ${jumpH.toFixed(2)} m, clears a 1.30 m crate  ${ok(jumpH > 1.32)}`);

// --- 8. Nothing traps the player: sweep the colony for stuck spots ---
const sweep = await run(`(() => {
  const g=window.game,p=g.player; const stuck=[];
  for(let x=-34;x<=34;x+=4) for(let z=-34;z<=34;z+=4){
    at(x,12,z,0)(p);
    for(let i=0;i<180;i++){ p.update(1/60); g.input.endFrame(); }
    if(!p.grounded || p.position.y>12) stuck.push([x,z,+p.position.y.toFixed(1)]);
  }
  return stuck;
})()`);
console.log(`8. dropped the player from height at 289 points across the map`);
console.log(`   points where they never landed: ${sweep.length}  ${ok(sweep.length===0)}`);
if (sweep.length) console.log('   ', JSON.stringify(sweep.slice(0,10)));

await browser.close();
