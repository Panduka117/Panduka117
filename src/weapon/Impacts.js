import * as THREE from 'three';

// =====================================================================
//  Impacts - the sparks and scorch marks where rounds land.
// ---------------------------------------------------------------------
//  This is the "weapon feedback" that tells the player their shots are
//  actually connecting with the world. Without it, shooting a wall
//  feels like nothing happened.
//
//  Both effects use a POOL: a fixed number of objects are created once
//  at startup and then reused over and over. Creating and throwing away
//  meshes mid-fight makes the browser pause to collect the rubbish,
//  which shows up as a stutter exactly when you are shooting.
// =====================================================================

const MAX_DECALS = 48;
const MAX_SPARKS = 24;
const SPARK_LIFE = 0.26;   // seconds
const DECAL_LIFE = 9.0;    // seconds before a scorch mark fades away

export class Impacts {
  constructor(scene) {
    this.scene = scene;

    // --- Scorch marks ---
    const decalGeo = new THREE.CircleGeometry(0.07, 8);
    this.decals = [];
    for (let i = 0; i < MAX_DECALS; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0x11100f, transparent: true, opacity: 0, depthWrite: false,
      });
      const m = new THREE.Mesh(decalGeo, mat);
      m.visible = false;
      scene.add(m);
      this.decals.push({ mesh: m, life: 0 });
    }
    this.decalIndex = 0;

    // --- Spark flashes ---
    const sparkGeo = new THREE.PlaneGeometry(0.16, 0.16);
    this.sparks = [];
    for (let i = 0; i < MAX_SPARKS; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffcf8a, transparent: true, opacity: 0,
        blending: THREE.AdditiveBlending, depthWrite: false,
      });
      const m = new THREE.Mesh(sparkGeo, mat);
      m.visible = false;
      scene.add(m);
      this.sparks.push({ mesh: m, life: 0 });
    }
    this.sparkIndex = 0;

    this._up = new THREE.Vector3(0, 1, 0);
  }

  // Called whenever a round lands.
  spawn(point, normal, tint = 0xffcf8a) {
    // --- Scorch mark, laid flat against the surface ---
    const d = this.decals[this.decalIndex];
    this.decalIndex = (this.decalIndex + 1) % MAX_DECALS;
    // Lift it a millimetre off the wall, or it fights with the surface
    // for the same pixels and flickers.
    d.mesh.position.copy(point).addScaledVector(normal, 0.006);
    d.mesh.lookAt(point.clone().add(normal));
    d.mesh.rotation.z = Math.random() * Math.PI;
    d.mesh.scale.setScalar(0.7 + Math.random() * 0.6);
    d.mesh.material.opacity = 0.85;
    d.mesh.visible = true;
    d.life = DECAL_LIFE;

    // --- Spark flash ---
    const s = this.sparks[this.sparkIndex];
    this.sparkIndex = (this.sparkIndex + 1) % MAX_SPARKS;
    s.mesh.position.copy(point).addScaledVector(normal, 0.03);
    s.mesh.lookAt(point.clone().add(normal));
    s.mesh.rotation.z = Math.random() * Math.PI;
    s.mesh.scale.setScalar(0.8 + Math.random() * 0.8);
    s.mesh.material.color.setHex(tint);
    s.mesh.material.opacity = 1;
    s.mesh.visible = true;
    s.life = SPARK_LIFE;
  }

  update(dt) {
    for (const s of this.sparks) {
      if (s.life <= 0) continue;
      s.life -= dt;
      if (s.life <= 0) { s.mesh.visible = false; continue; }
      const t = s.life / SPARK_LIFE;
      s.mesh.material.opacity = t;
      s.mesh.scale.setScalar(0.4 + t * 1.2); // shrinks as it fades
    }

    for (const d of this.decals) {
      if (d.life <= 0) continue;
      d.life -= dt;
      if (d.life <= 0) { d.mesh.visible = false; continue; }
      // Hold full opacity, then fade over the last two seconds.
      d.mesh.material.opacity = 0.85 * Math.min(1, d.life / 2.0);
    }
  }
}
