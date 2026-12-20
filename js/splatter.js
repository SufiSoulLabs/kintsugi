// The second break: the gold in the seams bursts out with the shards. A spray of
// fine gold flies outward past the viewer and lands as speckles across the edges
// of the screen, as if it had hit the glass you are looking through. Turning time
// back pulls every speck home again.
import * as THREE from 'three';

// gold stars per steradian of sky; phones get fewer, so the sky opens without a stall
export const STAR_DENSITY = matchMedia('(pointer: coarse)').matches ? 4500 : 9000;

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
    addEventListener('resize', () => { this.layout(); this.drawn = -1; this.draw(); });
    this.layout();
  }

  layout() {
    const dpr = Math.min(devicePixelRatio, 2);
    this.cv.width = Math.round(innerWidth * dpr); this.cv.height = Math.round(innerHeight * dpr);
    // the mist stays where it landed: on a resize it is stretched to fit, never re-thrown
    if (this.specks.length && this.lastW) {
      const sx = innerWidth / this.lastW, sy = innerHeight / this.lastH;
      for (const p of this.specks) { p.x *= sx; p.y *= sy; }
    }
    this.lastW = innerWidth; this.lastH = innerHeight;
    this.dpr = dpr;
  }

  // a fine mist of gold: thousands of tiny, soft specks, gathered toward the
  // edges and corners of the screen and fading out toward the middle
  // The mist is the stars, though nobody can tell yet. The specks are spread
  // evenly, at exactly the density of the gold stars that will fill the sky,
  // and only their brightness gathers toward the edges of the screen. So when
  // the universe opens they can simply stay where they are and shine.
  makeSpecks() {
    const r = Math.random, W = innerWidth, H = innerHeight, cx = W / 2, cy = H / 2;
    const R = Math.hypot(cx, cy);
    const cam = this.camera;
    const tv = Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2), th = tv * (W / H);
    const fv = 2 * Math.atan(tv), fh = 2 * Math.atan(th);
    const solid = 4 * Math.asin(Math.sin(fh / 2) * Math.sin(fv / 2));
    const n = Math.round(STAR_DENSITY * solid);
    const s = [];
    while (s.length < n) {
      // even per solid angle: on the flat image plane, thinner toward the corners
      const tx = (2 * r() - 1) * th, ty = (2 * r() - 1) * tv;
      if (r() > Math.pow(1 + tx * tx + ty * ty, -1.5)) continue;
      const x = (tx / th + 1) / 2 * W, y = (1 - ty / tv) / 2 * H;
      const d = Math.hypot(x - cx, y - cy) / R;
      const edge = Math.max(Math.abs(x - cx) / cx, Math.abs(y - cy) / cy);
      const w = Math.min(1, Math.pow(Math.max(0, (edge - 0.35) / 0.65), 1.5) + Math.pow(d, 4) * 0.3);
      s.push({
        x, y, rad: 0.55 + Math.pow(r(), 6) * 0.8,
        alpha: (0.6 + r() * 0.4) * (0.05 + 0.95 * w),
        glint: r() < 0.015,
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
    // once landed the mist stays on the glass, even when time is turned back
    if (this.age > 0.08) this.k = Math.min(1, this.k + dt * 1.6);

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
    for (const s of this.specks) {
      const a = (k * 0.75 - s.delay) / 0.15;
      if (a <= 0) continue;
      const e = Math.min(1, a);
      g.globalAlpha = s.alpha * e;
      g.fillStyle = s.tone < 0.55 ? '#b9832a' : (s.tone < 0.9 ? '#d9a440' : '#f3cf78');
      g.beginPath(); g.arc(s.x, s.y, s.rad, 0, Math.PI * 2); g.fill();
      if (s.glint) {
        // the odd speck catches the light
        g.globalAlpha = 0.12 * e * s.alpha;
        g.beginPath(); g.arc(s.x, s.y, s.rad * 2.6, 0, Math.PI * 2); g.fill();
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
