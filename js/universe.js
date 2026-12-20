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

const goldVert = /* glsl */`
  uniform float uFade, uSettle, uDpr, uTime;
  attribute vec3 aCol;
  attribute float aSize;
  attribute vec2 aA;
  varying vec3 vCol;
  varying float vA;
  void main() {
    vCol = aCol;
    float twinkle = mix(1., .8 + .2 * sin(uTime * 2.2 + position.x * 9. + position.y * 5.), uSettle);
    vA = uFade * mix(aA.x, aA.y, uSettle) * twinkle;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
    // a speck's size on the glass is its size as a star: nothing jumps when it turns
    gl_PointSize = max(1., aSize * uDpr * 1.6);
  }
`;
const goldFrag = /* glsl */`
  varying vec3 vCol;
  varying float vA;
  void main() {
    float d = length(gl_PointCoord - .5);
    if (d > .5) discard;
    float a = smoothstep(.5, 0., d);
    gl_FragColor = vec4(vCol, min(1., a * vA * 1.5));
  }
`;

export class Universe {
  constructor(scene) {
    this.fade = 0;
    this.dpr = 1;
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

    // the gold stars' material is made now and kept, so nothing compiles as the sky opens
    this.goldU = { uFade: { value: 0 }, uSettle: { value: 0 }, uDpr: { value: 1 }, uTime: this.wayU.uTime };
    // plain alpha blending, so the gold shows over the room as well as over the dark
    this.goldMat = new THREE.ShaderMaterial({ vertexShader: goldVert, fragmentShader: goldFrag, uniforms: this.goldU, transparent: true, depthWrite: false });
  }

  // draw everything once, out of sight, so every shader is compiled before it is needed
  warm(renderer, scene, camera) {
    const dummy = new THREE.BufferGeometry();
    dummy.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3), 3));
    dummy.setAttribute('aCol', new THREE.BufferAttribute(new Float32Array(3), 3));
    dummy.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(1), 1));
    dummy.setAttribute('aA', new THREE.BufferAttribute(new Float32Array(2), 2));
    const g = new THREE.Points(dummy, this.goldMat), star = this.makeStar();
    scene.add(g, star);
    const was = [this.sky.visible, this.way.visible];
    this.sky.visible = this.way.visible = true; star.visible = true;
    renderer.compile(scene, camera);
    this.sky.visible = was[0]; this.way.visible = was[1];
    scene.remove(g, star); dummy.dispose(); star.material.dispose();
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

  // The gold mist on the glass turns out to be stars. Every speck stays exactly
  // where it was seen; the rest of the sky is filled at the same density, so
  // there is no edge anywhere to give the trick away. Each speck starts at the
  // brightness it had on the glass and settles to its own as a star.
  setGoldStars(specks, camera, density) {
    this.clearGold();
    const r = Math.random, W = innerWidth, H = innerHeight;
    const inv = camera.quaternion.clone().invert();
    const tv = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2), th = tv * camera.aspect;
    const n = Math.round(density * 4 * Math.PI);
    // room for every star; the ones that fall behind the glass are skipped
    const cap = n + specks.length;
    const pos = new Float32Array(cap * 3), col = new Float32Array(cap * 3), size = new Float32Array(cap), aA = new Float32Array(cap * 2);
    const R = 80;
    const qx = inv.x, qy = inv.y, qz = inv.z, qw = inv.w;
    let N = 0;
    const add = (x, y, z, sz, a0, a1) => {
      pos[N * 3] = x * R; pos[N * 3 + 1] = y * R; pos[N * 3 + 2] = z * R;
      const k = r();
      col[N * 3] = 1; col[N * 3 + 1] = 0.68 + k * 0.28; col[N * 3 + 2] = 0.32 + k * 0.42;
      size[N] = sz; aA[N * 2] = a0; aA[N * 2 + 1] = a1; N++;
    };
    for (let i = 0; i < n; i++) {
      // a uniform direction on the sphere
      const z = 2 * r() - 1, ph = 6.2831853 * r(), rr = Math.sqrt(1 - z * z);
      const x = rr * Math.cos(ph), y = rr * Math.sin(ph);
      // into the camera's frame (rotate by the inverse quaternion)
      const ix = qw * x + qy * z - qz * y, iy = qw * y + qz * x - qx * z, iz = qw * z + qx * y - qy * x, iw = -qx * x - qy * y - qz * z;
      const cx = ix * qw + iw * -qx + iy * -qz - iz * -qy;
      const cy = iy * qw + iw * -qy + iz * -qx - ix * -qz;
      const cz = iz * qw + iw * -qz + ix * -qy - iy * -qx;
      // the part of the sky that was behind the glass is already taken by the specks
      if (cz < 0 && Math.abs(cx / cz) <= th && Math.abs(cy / cz) <= tv) continue;
      const b = 0.25 + r() * r() * 0.75;
      add(x, y, z, 0.6 + Math.pow(r(), 6) * 1.6, b, b);
    }
    const v = new THREE.Vector3();
    for (const s of specks) {
      v.set((s.x / W) * 2 - 1, -((s.y / H) * 2 - 1), 0.5).unproject(camera).sub(camera.position).normalize();
      add(v.x, v.y, v.z, s.rad * 2, s.alpha, 0.25 + r() * r() * 0.75);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aCol', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    g.setAttribute('aA', new THREE.BufferAttribute(aA, 2));
    g.setDrawRange(0, N);
    this.goldU.uFade.value = 0; this.goldU.uSettle.value = 0;
    this.gold = new THREE.Points(g, this.goldMat);
    this.gold.visible = false;   // hidden until the mist lifts
    this.gold.renderOrder = -8;
    this.gold.frustumCulled = false;
    this.gold.position.copy(camera.position);
    this.scene.add(this.gold);
  }
  goldSettle(k) { if (this.gold) this.goldU.uSettle.value = k; }
  goldFade(k) { if (this.gold) { this.goldU.uFade.value = k; this.gold.visible = k > 0.001; } }
  clearGold() {
    if (!this.gold) return;
    this.scene.remove(this.gold); this.gold.geometry.dispose(); this.gold = null;
  }

  // k: how far into space we are, 0 the room, 1 the universe
  set(k, time) {
    this.fade = k;
    this.skyU.uFade.value = k;
    // the band rises only once the sky is fully dark behind it
    this.wayU.uFade.value = THREE.MathUtils.smoothstep(k, 0.92, 1);
    this.wayU.uTime.value = time;
    this.wayU.uPx.value = this.dpr * Math.max(1, innerHeight / 700);
    this.goldU.uDpr.value = this.dpr;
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
