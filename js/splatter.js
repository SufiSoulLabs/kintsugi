// The second break: the gold in the seams bursts out with the shards. A spray of
// fine gold flies outward past the viewer and lands as speckles across the edges
// of the screen, as if it had hit the glass you are looking through. Turning time
// back pulls every speck home again.
import * as THREE from 'three';

function gauss(r) { return Math.sqrt(-2 * Math.log(r() + 1e-9)) * Math.cos(2 * Math.PI * r()); }

export class Splatter {
  constructor(scene, camera) {
    this.camera = camera;

    // the spray in the room: gold leaving the broken edges at speed
    this.N = 3000;
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(this.N * 3);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.spray = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xe0a640, size: 0.009, sizeAttenuation: true, transparent: true, opacity: 0.7, depthWrite: false }));
    this.spray.visible = false;
    this.spray.frustumCulled = false;
    scene.add(this.spray);
    this.p = [];

    // the glass: specks that have landed on the screen
    this.cv = document.createElement('canvas');
    this.cv.className = 'splatter';
    document.body.appendChild(this.cv);
    this.g = this.cv.getContext('2d');
    this.specks = [];
    this.k = 0;          // how much of the splatter has landed, 0..1
    this.drawn = -1;
    this.active = false;
    this.age = 0;
    addEventListener('resize', () => { this.layout(); this.drawn = -1; });
    this.layout();
  }

  layout() {
    const dpr = Math.min(devicePixelRatio, 2);
    this.cv.width = Math.round(innerWidth * dpr); this.cv.height = Math.round(innerHeight * dpr);
    this.dpr = dpr;
    if (this.specks.length) this.makeSpecks();
  }

  // a fine mist of gold: thousands of tiny, soft specks, gathered toward the
  // edges and corners of the screen and fading out toward the middle
  makeSpecks() {
    const r = Math.random, W = innerWidth, H = innerHeight, cx = W / 2, cy = H / 2;
    const R = Math.hypot(cx, cy);
    const scale = Math.max(0.8, Math.min(W, H) / 800);
    const s = [];
    const target = Math.round(16000 * Math.min(1.6, (W * H) / (900 * 700)));
    while (s.length < target) {
      const x = r() * W, y = r() * H;
      const d = Math.hypot(x - cx, y - cy) / R;
      const edge = Math.max(Math.abs(x - cx) / cx, Math.abs(y - cy) / cy);
      const want = Math.pow(Math.max(0, (edge - 0.4) / 0.6), 1.7) + Math.pow(d, 4) * 0.3;
      if (r() > want) continue;
      s.push({
        x, y, rad: (0.45 + Math.pow(r(), 3) * 1.3) * scale,
        alpha: (0.5 + r() * 0.5) * Math.min(1, want * 1.4 + 0.3),
        glint: r() < 0.04,
        delay: Math.pow(d, 1.5) * 0.55 + r() * 0.12, tone: r()
      });
    }
    this.specks = s;
  }

  burst(shards) {
    this.active = true; this.age = 0; this.k = 0; this.drawn = -1;
    this.makeSpecks();
    const r = Math.random, cam = this.camera.position;
    this.p = [];
    for (let i = 0; i < this.N; i++) {
      const sh = shards[Math.floor(r() * shards.length)];
      const from = sh.p0.clone().add(new THREE.Vector3(gauss(r), gauss(r), gauss(r)).multiplyScalar(sh.radius * 0.6));
      // fly out in every direction, with a share flung toward the viewer
      const dir = new THREE.Vector3(gauss(r), gauss(r) * 0.8 + 0.2, gauss(r)).normalize();
      if (r() < 0.45) dir.lerp(cam.clone().sub(from).normalize(), 0.7).normalize();
      this.p.push({ from, vel: dir.multiplyScalar(3 + r() * 7), delay: r() * 0.12 });
    }
    this.spray.visible = true;
  }

  update(dt, holding) {
    if (!this.active) return;
    this.age += dt;
    // the specks land in a fraction of a second; holding time back lifts them off again
    if (holding) this.k = Math.max(0, this.k - dt * 0.8);
    else if (this.age > 0.08) this.k = Math.min(1, this.k + dt * 1.6);

    // the spray only exists for the instant of the burst
    const t = holding ? 9 : this.age;
    let live = 0;
    for (let i = 0; i < this.p.length; i++) {
      const p = this.p[i], tt = t - p.delay;
      if (tt < 0 || tt > 0.9) { this.pos[3 * i + 1] = -999; continue; }
      live++;
      this.pos[3 * i] = p.from.x + p.vel.x * tt;
      this.pos[3 * i + 1] = p.from.y + p.vel.y * tt - 0.6 * tt * tt;
      this.pos[3 * i + 2] = p.from.z + p.vel.z * tt;
    }
    this.spray.geometry.attributes.position.needsUpdate = true;
    this.spray.visible = live > 0;

    if (Math.abs(this.k - this.drawn) > 0.004) this.draw();
  }

  draw() {
    const g = this.g, k = this.k, dpr = this.dpr;
    this.drawn = k;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, this.cv.width, this.cv.height);
    if (k <= 0) return;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    // a faint gold haze where the mist is thickest
    const W = innerWidth, H = innerHeight;
    const hz = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.32, W / 2, H / 2, Math.hypot(W, H) * 0.55);
    hz.addColorStop(0, 'rgba(232, 184, 90, 0)'); hz.addColorStop(1, `rgba(232, 184, 90, ${0.22 * Math.min(1, k * 1.5)})`);
    g.fillStyle = hz; g.fillRect(0, 0, W, H);
    for (const s of this.specks) {
      const a = (k * 0.75 - s.delay) / 0.15;
      if (a <= 0) continue;
      const e = Math.min(1, a);
      g.globalAlpha = s.alpha * e;
      g.fillStyle = s.tone < 0.5 ? '#d9a948' : (s.tone < 0.85 ? '#ecc56c' : '#fff0c4');
      g.beginPath(); g.arc(s.x, s.y, s.rad, 0, Math.PI * 2); g.fill();
      if (s.glint) {
        // the odd speck catches the light
        g.globalAlpha = 0.18 * e;
        g.beginPath(); g.arc(s.x, s.y, s.rad * 3.2, 0, Math.PI * 2); g.fill();
      }
    }
    g.globalAlpha = 1;
  }

  // show the mist at a given amount, for the ending
  showAt(k) {
    if (!this.specks.length) this.makeSpecks();
    this.active = false;
    this.k = k;
    if (Math.abs(k - this.drawn) > 0.004) this.draw();
  }

  // the gold has gone back into the vase
  end() {
    this.active = false; this.k = 0; this.draw();
    this.spray.visible = false;
  }
}
