// The second break: the gold in the seams melts and sprays off the hanging shards
// as a fine mist, which drifts into a winding stream of gold dust: dense and bright
// along its middle, thinning to a haze at its edges. Like the swallows, the gold
// moves in ordinary time while the shards stay frozen.
import * as THREE from 'three';

const SAMPLES = 512;

function makeCurve() {
  // a meander, not a spring: uneven turns, drifting in and out among the shards
  const pts = [];
  const n = 13;
  let a = 0.4;
  for (let i = 0; i < n; i++) {
    a += 0.45 + 0.5 * Math.abs(Math.sin(i * 2.3 + 1.1));
    const r = 0.75 + 0.85 * Math.abs(Math.sin(i * 1.7 + 0.4)) + 0.2 * Math.cos(i * 3.1);
    pts.push(new THREE.Vector3(Math.cos(a) * r, -0.3 + i * 0.25 + 0.25 * Math.sin(i * 2.9), Math.sin(a) * r));
  }
  return new THREE.CatmullRomCurve3(pts, false, 'centripetal');
}

function gauss(r) { return Math.sqrt(-2 * Math.log(r() + 1e-9)) * Math.cos(2 * Math.PI * r()); }

const streamVert = /* glsl */`
  uniform sampler2D uPath;          // row 0: centre, row 1: normal, row 2: binormal
  uniform float uTime, uReveal, uPx;
  attribute vec4 aSeed;             // u, angle, radius, speed
  attribute float aMist;            // 0 core grain, 1 haze at the edge
  varying float vA, vMist, vGlint;
  vec3 at(float row, float u) { return texture2D(uPath, vec2(u, (row + .5) / 3.)).xyz; }
  void main() {
    float u = fract(aSeed.x + uTime * aSeed.w);
    // the edge haze breathes outward and back as it drifts
    float r = aSeed.z * (1. + aMist * (.35 * sin(uTime * .7 + aSeed.y * 3.) + .25));
    float ang = aSeed.y + uTime * (.25 + aMist * .4);
    vec3 p = at(0., u) + (at(1., u) * cos(ang) + at(2., u) * sin(ang)) * r;
    // the stream thins at both ends and only reaches as far as the gold has run
    float ends = smoothstep(0., .05, u) * smoothstep(1., .95, u);
    float shown = smoothstep(uReveal, uReveal - .04, u);
    vA = ends * shown;
    vMist = aMist;
    vGlint = pow(.5 + .5 * sin(uTime * 3. + aSeed.y * 17.), 12.);
    vec4 mv = modelViewMatrix * vec4(p, 1.);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = uPx * mix(1.1, 2.4, aMist) * (1. + vGlint * (1. - aMist)) / -mv.z;
  }
`;
const streamFrag = /* glsl */`
  varying float vA, vMist, vGlint;
  void main() {
    vec2 c = gl_PointCoord - .5;
    float d = length(c);
    if (d > .5) discard;
    float soft = smoothstep(.5, .0, d);
    vec3 gold = mix(vec3(.86, .6, .2), vec3(1., .9, .6), vGlint);
    vec3 haze = vec3(.95, .74, .38);
    vec3 col = mix(gold, haze, vMist);
    float a = vA * soft * mix(.85, .16, vMist);
    gl_FragColor = vec4(col, a);
  }
`;

export class River {
  constructor(scene) {
    this.curve = makeCurve();
    const frames = this.curve.computeFrenetFrames(SAMPLES - 1, false);
    const data = new Float32Array(SAMPLES * 3 * 4), tmp = new THREE.Vector3();
    for (let i = 0; i < SAMPLES; i++) {
      this.curve.getPointAt(i / (SAMPLES - 1), tmp);
      const rows = [tmp, frames.normals[i], frames.binormals[i]];
      rows.forEach((v, row) => { const o = (row * SAMPLES + i) * 4; data[o] = v.x; data[o + 1] = v.y; data[o + 2] = v.z; data[o + 3] = 1; });
    }
    const path = new THREE.DataTexture(data, SAMPLES, 3, THREE.RGBAFormat, THREE.FloatType);
    path.magFilter = THREE.LinearFilter; path.minFilter = THREE.LinearFilter; path.needsUpdate = true;

    // the stream: grains packed along its middle, a wide soft haze around them
    const N = 16000, r = Math.random;
    const seed = new Float32Array(N * 4), mist = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const m = i < N * 0.62 ? 0 : 1;
      const rad = m ? 0.06 + Math.abs(gauss(r)) * 0.11 : Math.abs(gauss(r)) * 0.03;
      seed.set([r(), r() * Math.PI * 2, rad, (0.012 + r() * 0.01) * (m ? 0.7 : 1)], i * 4);
      mist[i] = m;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
    g.setAttribute('aMist', new THREE.BufferAttribute(mist, 1));
    this.uniforms = { uPath: { value: path }, uTime: { value: 0 }, uReveal: { value: 0 }, uPx: { value: 30 } };
    this.stream = new THREE.Points(g, new THREE.ShaderMaterial({
      vertexShader: streamVert, fragmentShader: streamFrag, uniforms: this.uniforms,
      transparent: true, depthWrite: false
    }));
    this.stream.frustumCulled = false;
    this.stream.visible = false;
    scene.add(this.stream);

    // the spray: gold misting off the broken edges of the shards and drifting into the stream
    this.N = 2600;
    const pg = new THREE.BufferGeometry();
    this.dpos = new Float32Array(this.N * 3);
    pg.setAttribute('position', new THREE.BufferAttribute(this.dpos, 3));
    this.drops = new THREE.Points(pg, new THREE.PointsMaterial({
      color: 0xe2a94a, size: 0.012, sizeAttenuation: true, transparent: true, opacity: 0.75, depthWrite: false
    }));
    this.drops.visible = false;
    this.drops.frustumCulled = false;
    scene.add(this.drops);
    this.d = [];
    this.reveal = 0; this.active = false; this.age = 0;
  }

  // shards: the hanging pieces whose gold is about to melt
  melt(shards) {
    this.active = true; this.age = 0; this.reveal = 0;
    this.stream.visible = true; this.drops.visible = true;
    this.d = [];
    const r = Math.random;
    for (let i = 0; i < this.N; i++) {
      const s = shards[Math.floor(r() * shards.length)];
      const u = r();
      // leave from the rim of the piece, and puff outward a little before being drawn in
      const off = new THREE.Vector3(gauss(r), gauss(r), gauss(r)).normalize().multiplyScalar(s.radius * (0.7 + r() * 0.3));
      const to = this.curve.getPointAt(u).add(new THREE.Vector3(gauss(r), gauss(r), gauss(r)).multiplyScalar(0.06));
      this.d.push({ s, off, puff: off.clone().normalize().multiplyScalar(0.08 + r() * 0.18), to, start: 0.5 + u * 2.6 + r() * 0.8, dur: 1.2 + r() * 1.4 });
    }
  }

  update(dt, time, holding) {
    this.uniforms.uTime.value = time;
    this.uniforms.uPx.value = 30 * Math.min(devicePixelRatio, 2) * (innerHeight / 700);
    if (!this.active) return;
    this.age += dt;
    if (holding) this.reveal = Math.max(0, this.reveal - dt * 0.5);
    else if (this.age > 0.9) this.reveal = Math.min(1.05, this.reveal + dt * 0.3);
    this.uniforms.uReveal.value = this.reveal;

    const from = new THREE.Vector3();
    let live = 0;
    for (let i = 0; i < this.d.length; i++) {
      const d = this.d[i];
      const k = holding ? 1 : (this.age - d.start) / d.dur;
      if (k < 0 || k >= 1) { this.dpos[3 * i + 1] = -999; continue; }
      live++;
      from.copy(d.s.mesh.position).add(d.off);
      const e = k * k * (3 - 2 * k);
      const puff = Math.sin(Math.min(k * 2, 1) * Math.PI * 0.5) * (1 - e);
      this.dpos[3 * i] = from.x + (d.to.x - from.x) * e + d.puff.x * puff;
      this.dpos[3 * i + 1] = from.y + (d.to.y - from.y) * e + d.puff.y * puff;
      this.dpos[3 * i + 2] = from.z + (d.to.z - from.z) * e + d.puff.z * puff;
    }
    this.drops.geometry.attributes.position.needsUpdate = true;
    this.drops.visible = live > 0;
  }

  // the gold has gone back into the vase
  end() {
    this.active = false; this.reveal = 0;
    this.stream.visible = false; this.drops.visible = false;
  }
}
