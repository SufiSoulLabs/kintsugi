// The third break: the room gives way to space. A sky of stars and nebulae
// surrounds everything, the Milky Way arches across it in dust and gold, and
// every shard thrown outward becomes a star.
import * as THREE from 'three';
import { COSMOS_GLSL } from './cosmos.js';

// light that adds without touching the canvas alpha
const ADD = { blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor };

function gauss(r) { return Math.sqrt(-2 * Math.log(r() + 1e-9)) * Math.cos(2 * Math.PI * r()); }

function starTexture() {
  const S = 128, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d'), m = S / 2;
  const core = g.createRadialGradient(m, m, 0, m, m, m);
  core.addColorStop(0, 'rgba(255,255,255,1)'); core.addColorStop(0.08, 'rgba(255,250,235,.95)');
  core.addColorStop(0.25, 'rgba(200,215,255,.28)'); core.addColorStop(1, 'rgba(120,150,255,0)');
  g.fillStyle = core; g.fillRect(0, 0, S, S);
  // four soft diffraction spikes
  g.globalCompositeOperation = 'lighter';
  for (const [w, h] of [[S, 3], [3, S]]) {
    const sp = g.createLinearGradient(w > h ? 0 : m, w > h ? m : 0, w > h ? S : m, w > h ? m : S);
    sp.addColorStop(0, 'rgba(255,255,255,0)'); sp.addColorStop(0.5, 'rgba(255,255,255,.7)'); sp.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = sp; g.fillRect(m - w / 2, m - h / 2, w, h);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const skyVert = /* glsl */`
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
  }
`;
const skyFrag = /* glsl */`
  uniform float uFade;
  varying vec3 vDir;
  ${COSMOS_GLSL}
  void main() {
    gl_FragColor = vec4(cosmos(normalize(vDir)), uFade);
  }
`;

const wayVert = /* glsl */`
  uniform float uFade, uPx, uTime;
  attribute vec3 aCol;
  attribute float aSize;
  varying vec3 vCol;
  varying float vA;
  void main() {
    vCol = aCol;
    vA = uFade * (.75 + .25 * sin(uTime * 2. + position.x * 13. + position.z * 7.));
    vec4 mv = modelViewMatrix * vec4(position, 1.);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = max(1., aSize * uPx);
  }
`;
const wayFrag = /* glsl */`
  varying vec3 vCol;
  varying float vA;
  void main() {
    float d = length(gl_PointCoord - .5);
    if (d > .5) discard;
    gl_FragColor = vec4(vCol * smoothstep(.5, 0., d) * vA * 5.5, 1.);
  }
`;

const goldFrag = /* glsl */`
  varying vec3 vCol;
  varying float vA;
  void main() {
    float d = length(gl_PointCoord - .5);
    if (d > .5) discard;
    float a = smoothstep(.5, 0., d);
    gl_FragColor = vec4(min(vCol * 1.6, vec3(1.)), a * vA);
  }
`;

export class Universe {
  constructor(scene) {
    this.fade = 0;
    this.scene = scene;
    this.gold = null;
    // the sky: a great sphere, drawn first and behind everything
    this.skyU = { uFade: { value: 0 }, uCosmosScale: { value: 1 }, uNebula: { value: 1.1 }, uStars: { value: 0 } };
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(120, 64, 32), new THREE.ShaderMaterial({
      vertexShader: skyVert, fragmentShader: skyFrag, uniforms: this.skyU,
      side: THREE.BackSide, transparent: true, depthWrite: false
    }));
    this.sky.renderOrder = -10;
    this.sky.visible = false;
    scene.add(this.sky);

    // the Milky Way: a tilted band of stars and warm dust, brightest at its core,
    // split along its length by a dark lane, as it is in our own sky
    const N = 60000, r = Math.random;
    const pos = new Float32Array(N * 3), col = new Float32Array(N * 3), size = new Float32Array(N);
    const axis = new THREE.Vector3(0.35, 1, -0.25).normalize();
    const u = new THREE.Vector3(1, 0, 0).cross(axis).normalize(), w = axis.clone().cross(u).normalize();
    const p = new THREE.Vector3();
    const R = 100;
    for (let i = 0; i < N; i++) {
      const th = r() * Math.PI * 2;
      const core = Math.exp(-Math.pow(Math.atan2(Math.sin(th), Math.cos(th)) / 0.7, 2));
      let lat = gauss(r) * (0.07 + 0.09 * core);
      const lane = Math.abs(lat) < 0.022 * (1 + core) && r() < 0.75 * (0.4 + 0.6 * Math.abs(Math.sin(th * 3)));
      if (lane) lat += Math.sign(lat || 1) * 0.03;
      p.copy(u).multiplyScalar(Math.cos(th) * Math.cos(lat)).addScaledVector(w, Math.sin(th) * Math.cos(lat)).addScaledVector(axis, Math.sin(lat)).multiplyScalar(R);
      pos.set([p.x, p.y, p.z], i * 3);
      const k = r();
      // blue-white stars, with gold dust thickening toward the core
      // gold, all of it: deep amber dust to pale gold stars
      const c = [1, 0.62 + k * 0.32, 0.26 + k * 0.42];
      const b = 0.6 * (0.35 + 0.65 * core) * (0.4 + r() * 0.6);
      col.set([c[0] * b, c[1] * b, c[2] * b], i * 3);
      size[i] = r() < 0.02 ? 3 : 1 + r() * 1.4;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aCol', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    this.wayU = { uFade: { value: 0 }, uPx: { value: 1 }, uTime: { value: 0 } };
    this.way = new THREE.Points(g, new THREE.ShaderMaterial({
      vertexShader: wayVert, fragmentShader: wayFrag, uniforms: this.wayU, transparent: true, depthWrite: false,
      // the sky behind is opaque by now, so plain additive light is safe here
      blending: THREE.AdditiveBlending
    }));
    this.way.renderOrder = -9;
    this.way.frustumCulled = false;
    this.way.visible = false;
    scene.add(this.way);

    this.starTex = starTexture();
  }

  // a star for one shard, hidden until the shard turns
  makeStar() {
    const r = Math.random();
    const tint = r < 0.35 ? 0xffc46a : r < 0.7 ? 0xffdc9a : 0xfff0cc;
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.starTex, color: tint, transparent: true, depthWrite: false, opacity: 0, ...ADD, blendSrc: THREE.SrcAlphaFactor }));
    s.visible = false;
    s.userData.size = 0.9 + Math.random() * 1.8;
    return s;
  }

  // the gold mist on the glass lifts off into the sky: each speck becomes a star,
  // in the direction it was seen, plus more gold scattered across the rest of the sky
  setGoldStars(specks, camera) {
    this.clearGold();
    const r = Math.random, W = innerWidth, H = innerHeight;
    const dirs = [];
    const v = new THREE.Vector3();
    for (const s of specks) {
      v.set((s.x / W) * 2 - 1, -((s.y / H) * 2 - 1), 0.5).unproject(camera).sub(camera.position).normalize();
      dirs.push([v.x, v.y, v.z, s.rad, s.alpha]);
    }
    for (let i = 0; i < 9000; i++) {
      v.set(gauss(r), gauss(r), gauss(r)).normalize();
      dirs.push([v.x, v.y, v.z, 0.5 + Math.pow(r(), 4) * 1.4, 0.35 + r() * 0.65]);
    }
    const n = dirs.length, pos = new Float32Array(n * 3), col = new Float32Array(n * 3), size = new Float32Array(n);
    dirs.forEach(([x, y, z, rad, a], i) => {
      const R = 60 + r() * 50;
      pos.set([x * R, y * R, z * R], i * 3);
      const k = r();
      col.set([1, 0.66 + k * 0.3, 0.3 + k * 0.45].map(c => c * (0.55 + 0.45 * a)), i * 3);
      size[i] = 1 + rad * 1.3;
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aCol', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    this.goldU = { uFade: { value: 0 }, uPx: this.wayU.uPx, uTime: this.wayU.uTime };
    // plain alpha blending, so the gold shows over the room as well as over the dark
    this.gold = new THREE.Points(g, new THREE.ShaderMaterial({
      vertexShader: wayVert, fragmentShader: goldFrag, uniforms: this.goldU, transparent: true, depthWrite: false
    }));
    this.gold.renderOrder = -8;
    this.gold.frustumCulled = false;
    this.gold.position.copy(camera.position);
    this.scene.add(this.gold);
  }
  goldFade(k) { if (this.gold) { this.goldU.uFade.value = k; this.gold.visible = k > 0.001; } }
  clearGold() {
    if (!this.gold) return;
    this.scene.remove(this.gold); this.gold.geometry.dispose(); this.gold.material.dispose(); this.gold = null;
  }

  // k: how far into space we are, 0 the room, 1 the universe
  set(k, time) {
    this.fade = k;
    this.skyU.uFade.value = k;
    // the band rises only once the sky is fully dark behind it
    this.wayU.uFade.value = THREE.MathUtils.smoothstep(k, 0.92, 1);
    this.wayU.uTime.value = time;
    this.wayU.uPx.value = Math.min(devicePixelRatio, 2) * Math.max(1, innerHeight / 700);
    this.sky.visible = k > 0.001; this.way.visible = k > 0.92;
    document.documentElement.classList.toggle('space', k > 0.5);
  }

  follow(camera) {
    // the sky is infinitely far: it moves with the viewer, never closer
    this.sky.position.copy(camera.position);
    this.way.position.copy(camera.position);
    if (this.gold) this.gold.position.copy(camera.position);
  }
}
