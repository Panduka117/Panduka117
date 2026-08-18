import { chromium } from 'playwright';

// =====================================================================
//  Gargantuan tests.
//  Covers the armour zones, the ammunition arithmetic of killing it,
//  its senses, the state machine, its attacks, and player health.
//
//  Start the game first (npm run dev), then run:  npm run test:creature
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

await page.evaluate(() => {
  window.C = () => window.game.creature;
  window.zone = (name) => window.game.creature.hitZones.find(z => z.name === name);

  window.resetAll = () => {
    const g = window.game, c = g.creature, p = g.player;
    c.health = c.maxHealth; c.alive = true;
    c.position.set(2, 0, -30); c.home.set(2, 0, -30);
    c.yaw = Math.PI; c.speed = 0; c.aware = false;
    c.state = 'IDLE'; c.stateTime = 0; c.pauseTimer = 99;
    c.attackCooldown = 0; c.flinch = 0; c.deathTimer = 0;
    c.wanderTarget = null;
    c.model.root.rotation.set(0, 0, 0);
    c._refreshZones(); c._refreshBodyCollider();

    p.position.set(0, 0, 22); p.velocity.set(0, 0, 0);
    p.yaw = 0; p.pitch = 0;
    p.health = p.maxHealth; p.invulnTimer = 0; p.timeSinceHit = 999;
  };
  // Advance the creature by whole seconds at a fixed 60 fps.
  window.tick = (seconds) => {
    const c = window.game.creature;
    for (let i = 0; i < Math.round(seconds * 60); i++) c.update(1 / 60);
  };
  window.putPlayer = (x, z) => window.game.player.position.set(x, 0, z);
});

// --- 1. Spawns with exactly 100 health ---
const spawn = await run(`(()=>{ resetAll(); const c=C();
  return {hp:c.health, max:c.maxHealth, alive:c.alive, state:c.state,
          zones:c.hitZones.length}; })()`);
console.log(`1. spawns with ${spawn.hp}/${spawn.max} health, ${spawn.zones} hit zones, state ${spawn.state}  ${ok(spawn.hp===100 && spawn.alive)}`);

// --- 2. Each zone applies its armour multiplier ---
const zones = await run(`(()=>{ const out={};
  for (const name of ['head','gap','plate','limb']) {
    resetAll();
    const before = C().health;
    zone(name).takeDamage(35);          // one rifle round
    out[name] = +(before - C().health).toFixed(1);
  }
  return out; })()`);
console.log(`2. one 35-damage round by zone:`);
console.log(`   head ${zones.head} | gap ${zones.gap} | limb ${zones.limb} | plate ${zones.plate}  ${ok(zones.head===56 && zones.gap===70 && zones.limb===35 && zones.plate===14)}`);

// --- 3. Shots needed to kill, per zone ---
const kills = await run(`(()=>{ const out={};
  for (const name of ['head','gap','limb','plate']) {
    resetAll();
    let shots=0;
    while (C().alive && shots < 50) { zone(name).takeDamage(35); shots++; }
    out[name] = shots;
  }
  return out; })()`);
console.log(`3. shots to kill: head ${kills.head} | gap ${kills.gap} | limb ${kills.limb} | plate ${kills.plate}  ${ok(kills.head===2 && kills.plate===8 && kills.limb===3)}`);
console.log(`   armour makes a body-only fight ${(kills.plate/kills.head).toFixed(0)}x longer than aiming for the head  ${ok(kills.plate > kills.head*3)}`);

// --- 4. Detection range ---
const senses = await run(`(()=>{
  resetAll(); putPlayer(2, -30 + 60); const far = C()._canSeePlayer();
  resetAll(); putPlayer(2, -30 + 20); const near = C()._canSeePlayer();
  resetAll(); putPlayer(2, -30 + 29); const edge = C()._canSeePlayer();
  return {far, near, edge}; })()`);
console.log(`4. sees player at 20 m=${senses.near}, at 29 m=${senses.edge}, at 60 m=${senses.far}  ${ok(senses.near && senses.edge && !senses.far)}`);

// --- 5. State machine: idle -> alert -> chase -> attack ---
const states = await run(`(()=>{ resetAll(); const c=C(); const seen=[];
  putPlayer(2, -30 + 18);              // inside detection range
  const record = () => { if (seen[seen.length-1] !== c.state) seen.push(c.state); };
  record();
  for (let i=0;i<60*14;i++){
    c.update(1/60);
    // Player stands still and lets it come.
    record();
    if (seen.includes('ATTACK')) break;
  }
  return {seen, dist:+c.distanceToPlayer.toFixed(1)}; })()`);
console.log(`5. state sequence: ${states.seen.join(' -> ')}  ${ok(states.seen.join(',').includes('ALERT') && states.seen.includes('CHASE') && states.seen.includes('ATTACK'))}`);
console.log(`   closed to ${states.dist} m before swinging (attackRange 4.2)  ${ok(states.dist <= 4.6)}`);

// --- 6. Loses interest when the player escapes ---
const lose = await run(`(()=>{ resetAll(); const c=C();
  putPlayer(2, -30 + 18); tick(2);       // gets its attention
  const chasing = c.state;
  putPlayer(2, -30 + 80);                // sprint far away
  tick(3);
  return {chasing, after:c.state, aware:c.aware}; })()`);
console.log(`6. was ${lose.chasing}, player fled beyond loseRange -> ${lose.after}, aware=${lose.aware}  ${ok(!lose.aware && (lose.after==='IDLE'||lose.after==='WANDER'))}`);

// --- 7. Being shot from behind alerts it ---
const ambush = await run(`(()=>{ resetAll(); const c=C();
  putPlayer(2, -30 - 200);              // far away, behind it
  const sawBefore = c._canSeePlayer();
  zone('plate').takeDamage(35);
  return {sawBefore, aware:c.aware, state:c.state}; })()`);
console.log(`7. shot while unseen (could see=${ambush.sawBefore}) -> aware=${ambush.aware}, state ${ambush.state}  ${ok(!ambush.sawBefore && ambush.aware)}`);

// --- 8. The attack damages the player, once per swing ---
const atk = await run(`(()=>{ resetAll(); const c=C(), p=window.game.player;
  putPlayer(2, -30 + 3);                // already inside reach
  c.aware=true; c.state='CHASE'; c.stateTime=0;
  const hp0=p.health;
  let hits=0; const prev=c.onAttackLands;
  c.onAttackLands=(d)=>{ hits++; prev(d); };
  for(let i=0;i<60*3;i++) c.update(1/60);
  c.onAttackLands=prev;
  return {hp0, hp:p.health, hits}; })()`);
console.log(`8. stood in reach for 3s: ${atk.hits} swings landed, player ${atk.hp0} -> ${Math.ceil(atk.hp)} health  ${ok(atk.hits>=1 && atk.hp < atk.hp0)}`);

// --- 9. Backing out of the windup avoids the blow ---
const dodge = await run(`(()=>{ resetAll(); const c=C(), p=window.game.player;
  putPlayer(2, -30 + 3);
  c.aware=true; c.state='ATTACK'; c.stateTime=0; c.hasStruckThisSwing=false;
  const hp0=p.health;
  // Retreat during the windup, before the strike frame.
  for(let i=0;i<60*2;i++){
    if(i===6) putPlayer(2, -30 + 25);
    c.update(1/60);
  }
  return {hp0, hp:p.health}; })()`);
console.log(`9. retreated during the windup: player health ${dodge.hp0} -> ${Math.ceil(dodge.hp)} (swing missed)  ${ok(dodge.hp === dodge.hp0)}`);

// --- 10. Player invulnerability window stops chain damage ---
const invuln = await run(`(()=>{ resetAll(); const p=window.game.player;
  const hp0=p.health;
  for(let i=0;i<10;i++) p.takeDamage(18);   // ten hits in one frame
  return {hp0, hp:p.health}; })()`);
console.log(`10. ten hits in a single frame: ${invuln.hp0} -> ${invuln.hp} (only one should count)  ${ok(invuln.hp0-invuln.hp === 18)}`);

// --- 11. Health regenerates after a quiet spell ---
const regen = await run(`(()=>{ resetAll(); const p=window.game.player;
  p.takeDamage(40);
  const hurt=p.health;
  for(let i=0;i<60*4;i++) p._updateHealth(1/60);   // still inside regenDelay
  const during=p.health;
  for(let i=0;i<60*8;i++) p._updateHealth(1/60);   // past it
  return {hurt, during, after:+p.health.toFixed(0)}; })()`);
console.log(`11. hurt to ${regen.hurt}, still ${regen.during} after 4s (delay 6s), ${regen.after} after 12s  ${ok(regen.during===regen.hurt && regen.after>regen.hurt)}`);

// --- 12. Death: stops fighting, stops blocking bullets and the player ---
const death = await run(`(()=>{ resetAll(); const c=C(), p=window.game.player;
  putPlayer(2, -30 + 3); c.aware=true; c.state='CHASE';
  while(c.alive) zone('head').takeDamage(35);
  const boxesEmpty = c.hitZones.every(z=>z.box.isEmpty());
  const bodyEmpty = c.bodyCollider.isEmpty();
  const hp0=p.health;
  for(let i=0;i<60*4;i++) c.update(1/60);        // four seconds as a corpse
  return {state:c.state, hp:c.health, boxesEmpty, bodyEmpty,
          playerUnharmed: p.health===hp0, speed:c.speed}; })()`);
console.log(`12. killed -> state ${death.state}, health ${death.hp}, hit boxes emptied=${death.boxesEmpty}  ${ok(death.state==='DEAD' && death.hp===0 && death.boxesEmpty)}`);
console.log(`    corpse stops blocking the player (${death.bodyEmpty}) and stops attacking (${death.playerUnharmed})  ${ok(death.bodyEmpty && death.playerUnharmed)}`);

// --- 13. It is solid while alive ---
const solid = await run(`(()=>{ resetAll(); const c=C(), p=window.game.player;
  c.position.set(0,0,-30); c._refreshBodyCollider();
  // Walk north straight into it from 6 m away.
  p.position.set(0,0,-24); p.velocity.set(0,0,0); p.yaw=0; p.grounded=true;
  window.game.input.releaseAllKeys(); window.game.input.actions.forward=true;
  for(let i=0;i<60*3;i++){ p.update(1/60); window.game.input.endFrame(); }
  window.game.input.releaseAllKeys();
  return +p.position.z.toFixed(2); })()`);
console.log(`13. walked into a live creature at z=-30, stopped at z=${solid}  ${ok(solid > -29.5)}`);

// --- 14. It cannot walk through buildings ---
const walls = await run(`(()=>{ resetAll(); const c=C();
  // Point it at the habitat block and let it charge for 10 seconds.
  c.position.set(-2,0,-10); c.home.set(-2,0,-10);
  c.aware=true; c.state='CHASE';
  putPlayer(-30, -10);                    // player on the far side of it
  for(let i=0;i<60*10;i++) c.update(1/60);
  return {x:+c.position.x.toFixed(2), z:+c.position.z.toFixed(2)}; })()`);
console.log(`14. charged west at the habitat block, stopped at x=${walls.x}  ${ok(walls.x > -9)}`);

// --- 15. Total damage absorbed is exactly its health ---
const total = await run(`(()=>{ resetAll(); const c=C();
  let dealt=0;
  while(c.alive){ const before=c.health; zone('limb').takeDamage(35);
    dealt += before - c.health; }
  return +dealt.toFixed(1); })()`);
console.log(`15. total damage absorbed before dying: ${total}  ${ok(total===100)}`);

console.log('ERRORS', errors.length ? errors : 'none');
await browser.close();
