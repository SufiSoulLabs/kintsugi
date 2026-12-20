// Loads the Rust fracture engine and turns its flat cells into porcelain shards.
// The fracture runs in a worker when the browser allows, and on the page if not.
import * as THREE from 'three';
import { loadWasm, fractureData, AX } from './fracture-core.js';

export { AX };

let worker = null, nextId = 0;
const waiting = new Map();

export async function loadFracture(url) {
  await loadWasm(url);   // the page keeps its own copy, for the whole vase and as a fallback
  try {
    worker = new Worker(new URL('./fracture-worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = (e) => {
      const w = waiting.get(e.data.id); if (!w) return;
      waiting.delete(e.data.id);
      if (e.data.error) w.fallback(); else w.resolve(e.data.shards.map(toShard));
    };
    worker.onerror = () => { worker = null; for (const w of waiting.values()) w.fallback(); waiting.clear(); };
  } catch (e) { worker = null; }
}

function toShard(d) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(d.pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(d.nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(d.uv, 2));
  g.setIndex(new THREE.BufferAttribute(d.idx, 1));
  const [o, i, w] = d.groups;
  g.addGroup(0, o, 0); g.addGroup(o, i, 1); g.addGroup(o + i, w, 2);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), d.radius);
  // the shard's reach on the painted sheet, so a bird can find its piece quickly
  let u0 = 1, u1 = 0, v0 = 1, v1 = 0;
  for (let k = 0; k < d.outer; k++) {
    const u = d.uv[2 * k], v = d.uv[2 * k + 1];
    if (u < u0) u0 = u; if (u > u1) u1 = u; if (v < v0) v0 = v; if (v > v1) v1 = v;
  }
  return { geometry: g, centre: new THREE.Vector3(...d.centre), radius: d.radius, edges: d.edges, outer: d.outer, uvBox: [u0, u1, v0, v1] };
}

// Right away, on the page. tap is (u, v) or null for the whole, unbroken vase.
export function breakVase(profile, tap, seed) { return fractureData(tap, seed).map(toShard); }

// In the background: a promise of the shards.
export function breakVaseLater(tap, seed) {
  return new Promise((resolve) => {
    const now = () => resolve(breakVase(null, tap, seed));
    if (!worker) { setTimeout(now, 0); return; }
    const id = nextId++;
    waiting.set(id, { resolve, fallback: now });
    worker.postMessage({ id, tap, seed });
  });
}
