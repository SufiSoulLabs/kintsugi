// The second break: the gold in the seams melts, runs off the hanging shards in
// droplets and gathers into a slow river of molten gold that winds through them.
// Like the swallows, the gold moves in ordinary time while the shards stay frozen.
import * as THREE from 'three';

const ADD = { blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor };

function makeCurve() {
  const pts = [];
  // a meander, not a spring: uneven turns, drifting in and out among the shards
  const n = 13;
  let a = 0.4;
  for (let i = 0; i < n; i++) {
    a += 0.45 + 0.5 * Math.abs(Math.sin(i * 2.3 + 1.1));
    const r = 0.75 + 0.85 * Math.abs(Math.sin(i * 1.7 + 0.4)) + 0.2 * Math.cos(i * 3.1);
    pts.push(new THREE.Vector3(Math.cos(a) * r, -0.3 + i * 0.25 + 0.25 * Math.sin(i * 2.9), Math.sin(a) * r));
  }
  return new THREE.CatmullRomCurve3(pts, false, 'centripetal');
}

const vert = /* glsl */`
  attribute vec3 centre;
  uniform float uTime, uWidth;
  varying vec2 vUv;
  varying vec3 vN, vView;
  void main() {
    vUv = uv;
    float x = uv.x;
    // taper the two ends, and let the stream swell and thin as it flows
    float w = smoothstep(0., .06, x) * smoothstep(1., .94, x);
    w *= .55 + .45 * (.5 + .5 * sin(x * 9. + 1.3)) + .12 * sin(x * 60. - uTime * 1.6);
    vec3 p = centre + (position - centre) * w * uWidth;
    vec4 wp = modelMatrix * vec4(p, 1.);
    vN = normalize(mat3(modelMatrix) * normal);
    vView = normalize(cameraPosition - wp.xyz);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;
const coreFrag = /* glsl */`
  uniform float uTime, uReveal, uFade;
  varying vec2 vUv;
  varying vec3 vN, vView;
  void main() {
    if (vUv.x > uReveal) discard;
    float x = vUv.x;
    // molten bands drifting downstream, hotter in the middle of the stream
    float flow = .5 + .5 * sin(x * 140. - uTime * 2.4 + sin(x * 31. + uTime) * 2.);
    float edge = pow(abs(dot(vN, vView)), 1.4);
    vec3 deep = vec3(.42, .16, .02), hot = vec3(1.5, .86, .26), white = vec3(2.6, 2.1, 1.2);
    vec3 c = mix(deep, hot, edge);
    c = mix(c, white, pow(flow, 6.) * edge);
    float head = smoothstep(uReveal, uReveal - .025, x);
    gl_FragColor = vec4(c * (0.6 + 0.4 * head) * uFade, 1.);
    if (uFade < .999) gl_FragColor.a = uFade;
  }
`;
const glowFrag = /* glsl */`
  uniform float uReveal, uFade, uTime;
  varying vec2 vUv;
  varying vec3 vN, vView;
  void main() {
    if (vUv.x > uReveal) discard;
    float f = pow(abs(dot(vN, vView)), 3.);
    float pulse = .8 + .2 * sin(vUv.x * 40. - uTime * 1.2);
    gl_FragColor = vec4(vec3(1., .55, .15) * f * .9 * pulse * uFade, 0.);
  }
`;

export class River {
  constructor(scene) {
    this.curve = makeCurve();
    const make = (radius, frag, extra) => {
      const g = new THREE.TubeGeometry(this.curve, 700, radius, 12, false);
      const uv = g.attributes.uv.array, c = new Float32Array(g.attributes.position.count * 3), tmp = new THREE.Vector3();
      for (let i = 0; i < g.attributes.position.count; i++) {
        this.curve.getPointAt(Math.min(uv[2 * i], 1), tmp);
        c[3 * i] = tmp.x; c[3 * i + 1] = tmp.y; c[3 * i + 2] = tmp.z;
      }
      g.setAttribute('centre', new THREE.BufferAttribute(c, 3));
      const m = new THREE.ShaderMaterial({ vertexShader: vert, fragmentShader: frag, uniforms: this.uniforms, ...extra });
      return new THREE.Mesh(g, m);
    };
    this.uniforms = { uTime: { value: 0 }, uReveal: { value: 0 }, uFade: { value: 1 }, uWidth: { value: 1 } };
    this.core = make(0.065, coreFrag, { transparent: true });
    this.glow = make(0.2, glowFrag, { transparent: true, depthWrite: false, ...ADD });
    this.group = new THREE.Group();
    this.group.add(this.core, this.glow);
    this.group.visible = false;
    scene.add(this.group);

    // droplets of melted gold running from the shards into the stream
    this.N = 420;
    const pg = new THREE.BufferGeometry();
    this.dpos = new Float32Array(this.N * 3);
    pg.setAttribute('position', new THREE.BufferAttribute(this.dpos, 3));
    this.drops = new THREE.Points(pg, new THREE.PointsMaterial({
      color: 0xffc35a, size: 0.035, sizeAttenuation: true, transparent: true, opacity: 1,
      depthWrite: false, ...ADD
    }));
    this.drops.visible = false;
    this.drops.frustumCulled = false;
    scene.add(this.drops);
    this.d = [];
    this.reveal = 0; this.active = false; this.age = 0;
  }

  // shards: the hanging pieces, whose gold is about to melt
  melt(shards) {
    this.active = true; this.age = 0; this.reveal = 0; this.uniforms.uFade.value = 1;
    this.group.visible = true; this.drops.visible = true;
    this.d = [];
    for (let i = 0; i < this.N; i++) {
      const s = shards[Math.floor(Math.random() * shards.length)];
      const u = Math.random();
      this.d.push({
        s, off: new THREE.Vector3((Math.random() - .5) * .2, (Math.random() - .5) * .2, (Math.random() - .5) * .2),
        to: this.curve.getPointAt(u), start: 0.7 + u * 3.0 * Math.random() + Math.random() * 0.6, dur: 0.9 + Math.random() * 1.1
      });
    }
  }

  update(dt, time, holding) {
    this.uniforms.uTime.value = time;
    if (!this.active) return;
    this.age += dt;
    if (holding) this.reveal = Math.max(0, this.reveal - dt * 0.5);
    else if (this.age > 0.8) this.reveal = Math.min(1, this.reveal + dt * 0.28);
    this.uniforms.uReveal.value = this.reveal;

    const from = new THREE.Vector3();
    let live = 0;
    for (let i = 0; i < this.d.length; i++) {
      const d = this.d[i];
      let k = holding ? 1 : (this.age - d.start) / d.dur;
      if (k < 0 || k >= 1) { this.dpos[3 * i + 1] = -999; continue; }
      live++;
      from.copy(d.s.mesh.position).add(d.off);
      const e = k * k * (3 - 2 * k);
      this.dpos[3 * i] = from.x + (d.to.x - from.x) * e;
      this.dpos[3 * i + 1] = from.y + (d.to.y - from.y) * e - Math.sin(k * Math.PI) * 0.25;
      this.dpos[3 * i + 2] = from.z + (d.to.z - from.z) * e;
    }
    this.drops.geometry.attributes.position.needsUpdate = true;
    this.drops.visible = live > 0;
  }

  // the gold has gone back into the vase
  end() {
    this.active = false; this.reveal = 0;
    this.group.visible = false; this.drops.visible = false;
  }
}
