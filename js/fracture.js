// Loads the Rust fracture engine and turns its flat cells into porcelain shards.
import * as THREE from 'three';

export const AX = 2.2;      // the unrolled sheet is this many times wider than tall
const H = 0.018;            // target step along cracks and between rings

let wasm = null;
export async function loadFracture(url) {
  const { instance } = await WebAssembly.instantiateStreaming(fetch(url), {});
  wasm = instance.exports;
}

function randn(r) { return Math.sqrt(-2 * Math.log(r() + 1e-9)) * Math.cos(2 * Math.PI * r()); }
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

// Run the engine. tap is (u, v) or null for the whole, unbroken vase.
function cells(tap, seed) {
  const r = rng(seed);
  const pts = [];
  if (!tap) pts.push([AX * 0.5, 0.5]);
  else {
    const tx = tap.u * AX, ty = tap.v;
    for (let i = 0; i < 20; i++) pts.push([r() * AX, 0.03 + r() * 0.95]);
    for (let i = 0; i < 4; i++) pts.push([r() * AX, r() * 0.12]);              // the base breaks too
    for (let i = 0; i < 30; i++) {                                             // small pieces where it was struck
      const s = 0.25 + r() * 0.9;
      pts.push([((tx + randn(r) * 0.22 * s) % AX + AX) % AX, Math.min(0.99, Math.max(0.01, ty + randn(r) * 0.13 * s))]);
    }
  }
  const ptr = wasm.seeds_ptr(pts.length);
  const seedsView = new Float32Array(wasm.memory.buffer, ptr, pts.length * 2);
  pts.forEach((p, i) => { seedsView[2 * i] = p[0]; seedsView[2 * i + 1] = p[1]; });
  const len = wasm.fracture(pts.length, AX, H, seed, tap ? 0.0045 : 0);
  // memory may have grown during the call, so view it only now
  const out = new Float32Array(wasm.memory.buffer, wasm.out_ptr(), len).slice();

  const list = [];
  let o = 1;
  for (let c = 0; c < out[0]; c++) {
    const nv = out[o], nt = out[o + 1], m = out[o + 2]; o += 3;
    const verts = out.subarray(o, o + nv * 2); o += nv * 2;
    const tris = out.subarray(o, o + nt * 3); o += nt * 3;
    const kinds = out.subarray(o, o + m); o += m;
    list.push({ nv, nt, m, verts, tris, kinds });
  }
  return list;
}

// Build shard meshes. Each geometry has three groups: 0 painted outside, 1 inside, 2 broken edges.
export function breakVase(profile, tap, seed) {
  const shards = [];
  const tmp = {};
  for (const c of cells(tap, seed)) {
    const { nv, nt, m, verts, tris, kinds } = c;
    const wallSegs = [];
    for (let i = 0; i < m; i++) if (kinds[i] !== 0) wallSegs.push(i);
    const total = nv * 2 + wallSegs.length * 4;
    const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), uv = new Float32Array(total * 2);
    const idx = [];

    let k = 0;
    const put = (u, v, inner) => {
      profile.point(u / AX, v, inner, tmp);
      pos[k * 3] = tmp.px; pos[k * 3 + 1] = tmp.py; pos[k * 3 + 2] = tmp.pz;
      nor[k * 3] = tmp.nx; nor[k * 3 + 1] = tmp.ny; nor[k * 3 + 2] = tmp.nz;
      uv[k * 2] = u / AX; uv[k * 2 + 1] = v;
      return k++;
    };
    for (let i = 0; i < nv; i++) put(verts[2 * i], verts[2 * i + 1], false);
    for (let i = 0; i < nv; i++) put(verts[2 * i], verts[2 * i + 1], true);

    const g = new THREE.BufferGeometry();
    for (let t = 0; t < nt; t++) idx.push(tris[3 * t], tris[3 * t + 2], tris[3 * t + 1]);
    const outerCount = idx.length;
    for (let t = 0; t < nt; t++) idx.push(nv + tris[3 * t], nv + tris[3 * t + 1], nv + tris[3 * t + 2]);
    const innerCount = idx.length - outerCount;

    // broken edges: a strip joining the two skins along every crack (and the lip)
    const loop0 = nv - m;
    const edges = [];
    for (const i of wallSegs) {
      const a = loop0 + i, b = loop0 + ((i + 1) % m);
      const au = verts[2 * a], av = verts[2 * a + 1], bu = verts[2 * b], bv = verts[2 * b + 1];
      const p0 = put(au, av, false), p1 = put(bu, bv, false), p2 = put(bu, bv, true), p3 = put(au, av, true);
      // flat normal for the strip
      const ax = pos[p1 * 3] - pos[p0 * 3], ay = pos[p1 * 3 + 1] - pos[p0 * 3 + 1], az = pos[p1 * 3 + 2] - pos[p0 * 3 + 2];
      const bx = pos[p3 * 3] - pos[p0 * 3], by = pos[p3 * 3 + 1] - pos[p0 * 3 + 1], bz = pos[p3 * 3 + 2] - pos[p0 * 3 + 2];
      let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
      const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      for (const p of [p0, p1, p2, p3]) { nor[p * 3] = nx; nor[p * 3 + 1] = ny; nor[p * 3 + 2] = nz; }
      idx.push(p0, p1, p2, p0, p2, p3);
      if (kinds[i] === 1) edges.push([au / AX, av, bu / AX, bv]);
    }
    const wallCount = idx.length - outerCount - innerCount;

    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.addGroup(0, outerCount, 0);
    g.addGroup(outerCount, innerCount, 1);
    g.addGroup(outerCount + innerCount, wallCount, 2);

    // centre each shard on itself so it can spin about its own middle
    g.computeBoundingBox();
    const centre = new THREE.Vector3();
    g.boundingBox.getCenter(centre);
    g.translate(-centre.x, -centre.y, -centre.z);
    g.computeBoundingSphere();

    shards.push({ geometry: g, centre, radius: g.boundingSphere.radius, edges, outer: nv });
  }
  return shards;
}
