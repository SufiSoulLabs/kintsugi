// The swallows, once they leave the glaze: ink-blue birds that live outside the
// slowed time. Each one lifts off its shard, finds its wings, and joins a flock
// that wheels around the whole scene for the rest of the piece.
import * as THREE from 'three';

// ---- the bird, seen from above: forward +Z, up +Y, wings span X ----
function shapeFrom(pts) {
  const s = new THREE.Shape();
  pts.forEach(([x, z], i) => (i ? s.lineTo(x, -z) : s.moveTo(x, -z)));
  s.closePath();
  const g = new THREE.ShapeGeometry(s);
  g.rotateX(-Math.PI / 2);      // shape (x, y) -> (x, 0, -y), so z comes out as written
  return g;
}
const half = [[0, 0.52], [0.035, 0.46], [0.065, 0.32], [0.075, 0.12], [0.055, -0.1], [0.155, -0.64], [0.03, -0.25], [0, -0.21]];
const bodyGeo = shapeFrom([...half, ...half.slice(1, -1).reverse().map(([x, z]) => [-x, z])]);
const wingPts = [[0, 0.17], [0.2, 0.17], [0.42, 0.09], [0.62, -0.06], [0.76, -0.3], [0.5, -0.1], [0.26, -0.05], [0, -0.04]];
const wingR = shapeFrom(wingPts);
const wingL = shapeFrom(wingPts.map(([x, z]) => [-x, z]).reverse());

const ink = new THREE.MeshStandardMaterial({ color: 0x1e3a8c, roughness: 0.55, metalness: 0, emissive: 0x0b1a4a, emissiveIntensity: 0.6, side: THREE.DoubleSide, transparent: true });
const inkWing = ink.clone(); inkWing.color.set(0x2a4ca6);

// in space the ink glows a little, so the flock still reads against the dark
export function setGlow(k) {
  for (const m of [ink, inkWing]) { m.emissive.setRGB(0.04 + 0.06 * k, 0.1 + 0.16 * k, 0.29 + 0.4 * k); m.emissiveIntensity = 0.6 + 0.5 * k; }
}

function makeBird() {
  const root = new THREE.Group();
  const body = new THREE.Mesh(bodyGeo, ink);
  const r = new THREE.Group(), l = new THREE.Group();
  r.position.x = 0.045; l.position.x = -0.045;
  r.add(new THREE.Mesh(wingR, inkWing)); l.add(new THREE.Mesh(wingL, inkWing));
  root.add(body, r, l);
  return { root, r, l };
}

const tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

function basisQuat(forward, up, out) {
  const z = v1.copy(forward).normalize();
  const x = v2.crossVectors(up, z);
  if (x.lengthSq() < 1e-8) x.set(1, 0, 0);
  x.normalize();
  const y = v3.crossVectors(z, x);
  tmpM.makeBasis(x, y, z);
  return out.setFromRotationMatrix(tmpM);
}

export class Flock {
  constructor(scene, count) {
    this.birds = [];
    for (let i = 0; i < count; i++) {
      const m = makeBird();
      m.root.visible = false;
      scene.add(m.root);
      const r = Math.random;
      this.birds.push({
        ...m, i, state: 'painted', k: 0,
        pos: new THREE.Vector3(), vel: new THREE.Vector3(), q: new THREE.Quaternion(),
        // each bird keeps its own lane in the circling flock
        R: 2.6 + r() * 2.4, H: 0.4 + r() * 2.4, speed: 1.5 + r() * 0.7, phase: r() * 10, flapRate: 10 + r() * 4,
        wob: r() * 100, scale: 1, attach: null
      });
    }
  }

  // b.attach = { shard, local, localQ, normal (local) } and the painted size
  peel(i, attach, size) {
    const b = this.birds[i];
    b.state = 'peeling'; b.k = 0; b.attach = attach; b.scale = size;
    b.root.visible = true;
    b.root.scale.setScalar(size);
    // remember where on the vase it was painted, so it can come home at the end
    const s = attach.shard;
    b.home = { pos: s.p0.clone().add(attach.local), q: attach.localQ.clone(), n: attach.normal.clone(), size };
  }

  // the ending: a flying bird turns for home and settles back into the glaze
  land(i, delay) {
    const b = this.birds[i];
    if (b.state === 'painted' || !b.home) return false;
    b.state = 'landing'; b.k = -delay;
    b.from = b.pos.clone(); b.fromQ = b.q.clone(); b.fromS = b.root.scale.x;
    b.ctrl = b.home.pos.clone().addScaledVector(b.home.n, 1.6).add(new THREE.Vector3(0, 0.6, 0));
    return true;
  }
  landed() { return this.birds.filter(b => b.state === 'landing').length === 0; }

  flying() { return this.birds.filter(b => b.state !== 'painted').length; }

  update(dt, time, cam) {
    const all = this.birds;
    for (const b of all) {
      if (b.state === 'painted') continue;

      if (b.state === 'landing') {
        b.k += dt / 2.4;
        if (b.k < 0) {
          // still circling for a moment before it turns home
        } else {
          const k = Math.min(1, b.k), e = k * k * (3 - 2 * k), m = 1 - e;
          const h = b.home;
          // along a curve that swings out over the vase and comes in flat against it
          b.pos.set(0, 0, 0).addScaledVector(b.from, m * m).addScaledVector(b.ctrl, 2 * m * e).addScaledVector(h.pos, e * e).addScaledVector(h.n, 0.004);
          b.q.slerpQuaternions(b.fromQ, h.q, Math.pow(e, 1.5));
          b.root.scale.setScalar(b.fromS + (h.size - b.fromS) * e);
          const flap = Math.sin(time * b.flapRate + b.phase) * 0.9 * (1 - e);
          b.r.rotation.z = flap; b.l.rotation.z = -flap;
          b.root.position.copy(b.pos); b.root.quaternion.copy(b.q);
          if (k >= 1) { b.state = 'painted'; b.root.visible = false; this.onLand && this.onLand(b.i); }
          continue;
        }
      }

      if (b.state === 'peeling') {
        // ride the shard, rising off its surface and opening the wings, then let go
        b.k = Math.min(1, b.k + dt / 1.1);
        const a = b.attach, m = a.shard.mesh;
        const base = v1.copy(a.local).applyQuaternion(m.quaternion).add(m.position);
        const n = v2.copy(a.normal).applyQuaternion(m.quaternion);
        const lift = b.k * b.k * (3 - 2 * b.k);
        b.pos.copy(base).addScaledVector(n, 0.004 + lift * 0.35);
        b.q.copy(m.quaternion).multiply(a.localQ);
        // grow toward flying size: painted birds are small, the flock reads from afar
        b.root.scale.setScalar(b.scale + (Math.max(b.scale, 0.55) - b.scale) * lift);
        const flap = Math.sin(time * b.flapRate * (0.4 + 0.6 * lift) + b.phase) * 0.9 * lift;
        b.r.rotation.z = flap; b.l.rotation.z = -flap;
        if (b.k >= 1) {
          b.state = 'free';
          const f = new THREE.Vector3(0, 0, 1).applyQuaternion(b.q);
          b.vel.copy(f).multiplyScalar(1.1).addScaledVector(n, 0.9).add(new THREE.Vector3(0, 0.5, 0));
        }
      } else if (b.state !== 'landing' || b.k < 0) {
        // circle the scene, each in its own lane, keeping a little apart from the others
        const p = b.pos;
        const rxz = Math.hypot(p.x, p.z) || 1e-3;
        const rx = p.x / rxz, rz = p.z / rxz;
        const R = b.R + Math.sin(time * 0.13 + b.wob) * 0.8;
        const H = b.H + Math.sin(time * 0.21 + b.wob * 1.7) * 0.5;
        const desired = v1.set(-rz * b.speed + rx * (R - rxz) * 0.7, (H - p.y) * 0.8, rx * b.speed + rz * (R - rxz) * 0.7);
        for (const o of all) {
          if (o === b || o.state !== 'free') continue;
          const d = v2.subVectors(p, o.pos), l = d.length();
          if (l < 0.7 && l > 1e-4) desired.addScaledVector(d, (0.7 - l) * 2.2 / l);
        }
        // never fly into the viewer's face
        if (cam) {
          const d = v2.subVectors(p, cam), l = d.length();
          if (l < 2.2) desired.addScaledVector(d, (2.2 - l) * 3 / Math.max(l, 1e-3));
        }
        const before = v3.copy(b.vel);
        b.vel.lerp(desired, Math.min(1, dt * 0.9));
        const sp = b.vel.length();
        if (sp > 2.6) b.vel.multiplyScalar(2.6 / sp);
        if (sp < 0.9) b.vel.multiplyScalar(0.9 / Math.max(sp, 1e-3));
        p.addScaledVector(b.vel, dt);

        // bank into the turn
        const turn = before.sub(b.vel).multiplyScalar(-1 / Math.max(dt, 1e-3));
        const up = v2.copy(UP).addScaledVector(turn, 0.25).normalize();
        basisQuat(b.vel, up, tmpQ);
        b.q.slerp(tmpQ, Math.min(1, dt * 4));
        b.root.scale.setScalar(THREE.MathUtils.lerp(b.root.scale.x, 0.55, dt));

        // beat, beat, glide
        const glide = Math.max(0, Math.sin(time * 0.6 + b.wob));
        const amp = 0.95 * (1 - glide * 0.85);
        const flap = Math.sin(time * b.flapRate + b.phase) * amp + glide * 0.12;
        b.r.rotation.z = flap; b.l.rotation.z = -flap;
      }
      b.root.position.copy(b.pos);
      b.root.quaternion.copy(b.q);
    }
  }
}

export { basisQuat };
