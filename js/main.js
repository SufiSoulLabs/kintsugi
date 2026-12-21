import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { makeProfile } from './profile.js';
import { paintVase, TEX_W, TEX_H } from './paint.js';
import { loadFracture, breakVase, breakVaseLater } from './fracture.js';
import { Flock, basisQuat, setGlow } from './birds.js';
import { Universe } from './universe.js';
import { Splatter, STAR_DENSITY } from './splatter.js';
import { COSMOS_GLSL } from './cosmos.js';

const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const hint = document.getElementById('hint');
// A hint may hold phrases joined by " · ". Each phrase stays whole, so a narrow
// screen breaks the line at the dot, never inside a phrase.
function say(text) {
  hint.classList.remove('show'); void hint.offsetWidth;
  hint.replaceChildren(...text.split(' · ').flatMap((phrase, i) => {
    const span = document.createElement('span'); span.textContent = phrase;
    return i ? ['\u00a0· ', span] : [span];
  }));
  hint.classList.add('show');
}

// ---------- renderer, scene, camera ----------
const canvas = document.getElementById('stage');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
// phones draw at a little under their full resolution; slow devices drop further (see frame)
const phone = matchMedia('(pointer: coarse)').matches;
let dpr = Math.min(devicePixelRatio, phone ? 1.5 : 2);
renderer.setPixelRatio(dpr);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.88;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

const camera = new THREE.PerspectiveCamera(32, 1, 0.05, 200);
camera.position.set(4.6, 2.2, 6.2);
const controls = new OrbitControls(camera, canvas);
controls.target.set(0, 1.12, 0);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.enablePan = false;
controls.minDistance = 2.2;
controls.maxDistance = 14;
controls.autoRotate = !reduceMotion;
controls.autoRotateSpeed = 0.35;

scene.add(new THREE.HemisphereLight(0xf4f6ff, 0x6f7584, 0.35));
const key = new THREE.DirectionalLight(0xfff6ea, 1.7);
key.position.set(-3, 6, 4);
scene.add(key);
const rim = new THREE.DirectionalLight(0xdfe8ff, 0.9);
rim.position.set(4, 3, -5);
scene.add(rim);

// a soft contact shadow under the vase
const shadowTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d'), gr = g.createRadialGradient(128, 128, 10, 128, 128, 128);
  gr.addColorStop(0, 'rgba(30,38,58,.55)'); gr.addColorStop(0.5, 'rgba(30,38,58,.18)'); gr.addColorStop(1, 'rgba(30,38,58,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(c);
})();
const shadow = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.6), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }));
shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.002;
scene.add(shadow);

// ---------- the vase's surfaces ----------
const profile = makeProfile();
const painting = paintVase(profile);
const flock = new Flock(scene, painting.birds.length);
const splatter = new Splatter(scene, camera);
const universe = new Universe(scene);
universe.dpr = dpr;
const sealed = [];   // every crack line that has ever been mended

// what the glaze looks like now: the painting, plus every repair laid over it
const colourCv = document.createElement('canvas'); colourCv.width = TEX_W; colourCv.height = TEX_H;
const ormCv = document.createElement('canvas'); ormCv.width = TEX_W; ormCv.height = TEX_H;      // G roughness, B metalness
const heatCv = document.createElement('canvas'); heatCv.width = TEX_W; heatCv.height = TEX_H;    // glow of fresh gold
const seamCv = document.createElement('canvas'); seamCv.width = TEX_W; seamCv.height = TEX_H;    // all gold seams so far
const crackCv = document.createElement('canvas'); crackCv.width = TEX_W; crackCv.height = TEX_H;   // hairline cracks before it gives way
const kg = crackCv.getContext('2d');
const cosmicCv = document.createElement('canvas'); cosmicCv.width = TEX_W; cosmicCv.height = TEX_H;  // where the seams look into the universe
const xg = cosmicCv.getContext('2d');
xg.fillStyle = '#000'; xg.fillRect(0, 0, TEX_W, TEX_H);
const cg = colourCv.getContext('2d'), og = ormCv.getContext('2d'), hg = heatCv.getContext('2d'), sg = seamCv.getContext('2d');
og.fillStyle = 'rgb(0, 60, 0)'; og.fillRect(0, 0, TEX_W, TEX_H);
hg.fillStyle = '#000'; hg.fillRect(0, 0, TEX_W, TEX_H);

function tex(cv, srgb) {
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = THREE.RepeatWrapping; t.anisotropy = renderer.capabilities.getMaxAnisotropy();
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const colourTex = tex(colourCv, true), ormTex = tex(ormCv, false), heatTex = tex(heatCv, true), cosmicTex = tex(cosmicCv, false);
const layer = { seams: 1, cracks: 1 };   // how strongly each repair shows, for the ending
// The vase's textures are large. Sending several to the graphics chip in one
// frame is what makes a phone hitch, so they go up one a frame.
const uploads = new Set();
function dirty(tex) { uploads.add(tex); }
function upload() { for (const t of uploads) { t.needsUpdate = true; uploads.delete(t); return; } }

function composite() {
  cg.drawImage(painting.canvas, 0, 0);
  // birds still on the glaze, or the faint ghost of one that has flown
  flock.birds.forEach((b, i) => painting.drawBird(cg, i, b.state === 'painted' ? 1 : 0.09));
  cg.globalAlpha = layer.seams; cg.drawImage(seamCv, 0, 0);
  cg.globalAlpha = layer.cracks; cg.drawImage(crackCv, 0, 0);
  cg.globalAlpha = 1;
  dirty(colourTex);
}
composite();

const glaze = new THREE.MeshPhysicalMaterial({
  map: colourTex, roughnessMap: ormTex, metalnessMap: ormTex, roughness: 1, metalness: 1,
  clearcoat: 1, clearcoatRoughness: 0.07, emissive: 0xffffff, emissiveMap: heatTex, emissiveIntensity: 0,
  side: THREE.DoubleSide
});
// the black seams are windows: through them you see the universe, not a picture of it
const cosmicAmt = { value: 1 };
glaze.onBeforeCompile = sh => {
  sh.uniforms.cosmicMap = { value: cosmicTex };
  sh.uniforms.uCosmicAmt = cosmicAmt;
  sh.uniforms.uCosmosScale = { value: 7 };
  sh.uniforms.uNebula = { value: 1.7 };
  sh.uniforms.uStars = { value: 1 };
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vWorldK;')
    .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWorldK = (modelMatrix * vec4(transformed, 1.0)).xyz;');
  sh.fragmentShader = sh.fragmentShader
    .replace('#include <common>', '#include <common>\nuniform sampler2D cosmicMap;\nuniform float uCosmicAmt;\nvarying vec3 vWorldK;\n' + COSMOS_GLSL)
    .replace('#include <dithering_fragment>', `
      float kMask = texture2D(cosmicMap, vMapUv).r * uCosmicAmt;
      if (kMask > 0.002) {
        vec3 kDir = normalize(vWorldK - cameraPosition);
        vec3 kSky = cosmos(kDir);
        // a faint violet rim where the glaze meets the dark
        vec3 kRim = vec3(.42, .3, .95) * smoothstep(.0, .5, kMask) * smoothstep(1., .5, kMask) * .8;
        gl_FragColor.rgb = mix(gl_FragColor.rgb, kSky + kRim, smoothstep(.15, .7, kMask));
      }
      #include <dithering_fragment>`);
};
const inside = new THREE.MeshPhysicalMaterial({ color: 0xeef2f7, roughness: 0.32, clearcoat: 0.6, clearcoatRoughness: 0.15, side: THREE.DoubleSide });
const biscuit = new THREE.MeshStandardMaterial({ color: 0xf1ede6, roughness: 0.92, metalness: 0, side: THREE.DoubleSide });
const materials = [glaze, inside, biscuit];

// ---------- shards and their flight ----------
const group = new THREE.Group();
scene.add(group);
let shards = [];   // { mesh, p0, vel, axis, spin }
const G = -0.9;

function setShards(list) {
  for (const s of shards) { group.remove(s.mesh); s.mesh.geometry.dispose(); scene.remove(s.star); s.star.material.dispose(); }
  shards = list.map(sh => {
    const mesh = new THREE.Mesh(sh.geometry, materials);
    mesh.position.copy(sh.centre);
    group.add(mesh);
    const star = universe.makeStar();
    scene.add(star);
    return { mesh, star, p0: sh.centre.clone(), radius: sh.radius, vel: new THREE.Vector3(), axis: new THREE.Vector3(0, 1, 0), spin: 0, edges: sh.edges, outer: sh.outer, uvBox: sh.uvBox };
  });
}

function launch(tapPoint) {
  const rnd = Math.random;
  for (const s of shards) {
    const c = s.p0;
    const radial = new THREE.Vector3(c.x, 0, c.z);
    if (radial.lengthSq() < 1e-4) radial.set(rnd() - 0.5, 0, rnd() - 0.5);
    radial.normalize();
    const away = c.clone().sub(tapPoint);
    const d = away.length(); away.normalize();
    const push = 0.55 + 1.6 * Math.exp(-d * d / 0.45);
    s.vel.copy(radial.multiplyScalar(0.9)).add(away.multiplyScalar(1.3)).add(new THREE.Vector3((rnd() - 0.5) * 0.5, 0.35 + rnd() * 0.5, (rnd() - 0.5) * 0.5));
    s.vel.normalize().multiplyScalar(push * (0.7 + rnd() * 0.6) * (1.0 + 0.04 / Math.max(s.radius, 0.04)) * 3.6);
    s.axis.set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize();
    s.spin = (1.5 + rnd() * 5) * (0.12 / Math.max(s.radius, 0.06));
    // the third time, the pieces are thrown away: out into space, to where each will shine
    s.dir = s.vel.clone().normalize();
    // never straight at the viewer: a piece that would pass close by is turned aside
    const toCam = camera.position.clone().sub(c).normalize();
    const along = s.dir.dot(toCam);
    if (along > 0.1) s.dir.addScaledVector(toCam, -along * 1.5).normalize();
    s.R = 9 + Math.pow(rnd(), 0.7) * 34;
    s.spd = s.vel.length() * 2.2 + 2;
  }
}

const q = new THREE.Quaternion();
let cosmic = false;   // the third break: shards become stars
let goldArrived = 0;
function pose(t) {
  if (cosmic) return poseCosmic(t);
  for (const s of shards) {
    s.mesh.position.set(s.p0.x + s.vel.x * t, s.p0.y + s.vel.y * t + 0.5 * G * t * t, s.p0.z + s.vel.z * t);
    q.setFromAxisAngle(s.axis, s.spin * t);
    s.mesh.quaternion.copy(q);
  }
  shadow.material.opacity = Math.max(0, 1 - t * 2.2);
}

function poseCosmic(t) {
  const now = performance.now() / 1000;
  for (const s of shards) {
    const d = s.R * (1 - Math.exp(-t * s.spd / s.R));
    s.mesh.position.copy(s.p0).addScaledVector(s.dir, d);
    q.setFromAxisAngle(s.axis, s.spin * Math.min(t, 6));
    s.mesh.quaternion.copy(q);
    // far enough out, the piece of porcelain is gone, and in its place a star
    const k = THREE.MathUtils.smoothstep(Math.hypot(s.mesh.position.x, s.mesh.position.y - 1.1, s.mesh.position.z), 3.2, 8.5);
    s.mesh.scale.setScalar(Math.max(1e-3, 1 - k));
    s.mesh.visible = k < 0.999;
    s.star.visible = k > 0.001;
    s.star.position.copy(s.mesh.position);
    s.star.material.opacity = k * (0.82 + 0.18 * Math.sin(now * 2.3 + s.R));
    s.star.scale.setScalar(s.star.userData.size * 0.35 * (0.4 + 0.6 * k) * (1 + s.R / 25));
  }
  shadow.material.opacity = Math.max(0, 1 - t * 2.2);
  const u = THREE.MathUtils.smoothstep(t, 0.15, 2.4);
  universe.set(u, now);
  setGlow(u);
  // the gold mist from the second break lands on the glass again, then, as the
  // universe opens, lifts off into the sky and becomes its stars
  // once landed it stays, so turning time back brings it home to the glass, not away
  goldArrived = Math.max(goldArrived, THREE.MathUtils.smoothstep(t, 0.02, 0.45));
  const arrive = goldArrived;
  const lift = THREE.MathUtils.smoothstep(u, 0.5, 0.95);
  universe.goldSettle(THREE.MathUtils.smoothstep(t, 2.4, 4.5));
  universe.goldFade(lift);
  splatter.showAt(arrive * (1 - lift));
}

// ---------- gold ----------
function drawSeams(edgesList, ctx, style, width) {
  ctx.strokeStyle = style; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (const edges of edgesList) {
    for (const [u0, v0, u1, v1] of edges) {
      const r = Math.max(profile.sample((v0 + v1) / 2).r, 0.1);
      ctx.lineWidth = width * Math.min(Math.sqrt(profile.rMax / r), 2.4);
      for (const off of [-1, 0, 1]) {
        ctx.beginPath();
        ctx.moveTo((u0 + off) * TEX_W, (1 - v0) * TEX_H);
        ctx.lineTo((u1 + off) * TEX_W, (1 - v1) * TEX_H);
        ctx.stroke();
      }
    }
  }
}
let heat = 0;
function gild(edgesList) {
  drawSeams(edgesList, sg, '#c98f2a', 6.5);
  drawSeams(edgesList, sg, '#f2c862', 3.2);
  drawSeams(edgesList, og, 'rgb(0, 55, 255)', 6.5);
  hg.fillStyle = '#000'; hg.fillRect(0, 0, TEX_W, TEX_H);
  drawSeams(edgesList, hg, '#ff8a2a', 9);
  drawSeams(edgesList, hg, '#fff0c0', 2.2);
  composite(); dirty(ormTex); dirty(heatTex);
  heat = 1;
}

// ---------- the story ----------
// state: whole -> breaking (time runs, then nearly stops) -> held (rewinding) -> whole again
let state = 'loading';
let t = 0, scale = 0, sinceBreak = 0, breaks = 0, holding = false;

function intact() {
  setShards(breakVase(profile, null, 1));
  pose(0);
}

// Every tap cracks it further; the fourth gives way. The cracks are the real
// fracture lines, worked out on the first tap and revealed outward from each blow.
const TAPS_TO_BREAK = 4;
let pending = null, working = false, strikeAt = null, taps = [], shake = 0, shakeDir = new THREE.Vector3();

function wrapDist(u0, v0, u1, v1) {
  let du = Math.abs(u0 - u1) % 1; du = Math.min(du, 1 - du);
  return Math.hypot(du * 2.6, v0 - v1);   // u counts for more: the belly is wider than it is tall
}
function drawCracks() {
  kg.clearRect(0, 0, TEX_W, TEX_H);
  const reach = [0, 0.16, 0.34, 0.6][Math.min(taps.length, 3)];
  const near = [];
  for (const sh of pending) {
    near.push(sh.edges.filter(([u0, v0, u1, v1]) => {
      const mu = (u0 + u1) / 2, mv = (v0 + v1) / 2;
      return taps.some(tp => wrapDist(mu, mv, tp.u, tp.v) < reach * (0.75 + 0.5 * Math.abs(Math.sin(mu * 91 + mv * 57))));
    }));
  }
  drawSeams(near, kg, 'rgba(48, 54, 70, .95)', 2.6);
  drawSeams(near, kg, 'rgba(255, 255, 255, .5)', 0.6);
  composite();
}

function tapVase(point, uv) {
  const u = uv.x - Math.floor(uv.x), v = uv.y;
  // the fracture is worked out in the background; the tap answers at once with a shake
  if (!pending && !working) {
    working = true;
    breakVaseLater({ u, v }, 1000 + breaks * 7919 + Math.floor(Math.random() * 1e6)).then((s) => {
      working = false; pending = s;
      if (strikeAt) { const p = strikeAt; strikeAt = null; strike(p); } else drawCracks();
    });
  }
  taps.push({ u, v });
  controls.autoRotate = false;   // hold still so the cracks stay where they were struck
  shake = 1; shakeDir.set(-point.x, 0, -point.z).normalize();
  if (taps.length >= TAPS_TO_BREAK) { if (pending) strike(point); else strikeAt = point; return; }
  if (pending) drawCracks();
  say(['', 'Again', 'Again', 'Once more'][taps.length]);
}

// where each painted bird sits, and on which shard, so it can lift off that piece
let peelPlan = [];
function planPeels() {
  peelPlan = [];
  const tmp = {}, a = {}, b = {};
  let order = 0;
  painting.birds.forEach((pb, i) => {
    if (flock.birds[i].state !== 'painted') return;
    let best = null, bd = 1e9;
    for (const s of shards) {
      // skip pieces that cannot hold a nearer point than the best so far
      const [u0, u1, v0, v1] = s.uvBox;
      const dv = Math.max(0, v0 - pb.v, pb.v - v1);
      let du = 0;
      if (u1 - u0 < 0.5 && (pb.u < u0 || pb.u > u1)) {
        const a = Math.abs(pb.u - u0), b = Math.abs(pb.u - u1);
        du = Math.min(a, 1 - a, b, 1 - b);
      }
      if (du * du * 6 + dv * dv > bd) continue;
      const uv = s.mesh.geometry.attributes.uv.array;
      for (let k = 0; k < s.outer; k++) {
        let du = Math.abs(uv[2 * k] - pb.u) % 1; du = Math.min(du, 1 - du);
        const d = du * du * 6 + (uv[2 * k + 1] - pb.v) ** 2;
        if (d < bd) { bd = d; best = { s, k }; }
      }
    }
    if (!best) return;
    // the bird's frame on the surface: it faces back along u, tilted as painted
    const e = 1e-3;
    profile.point(pb.u + e, pb.v, false, a); profile.point(pb.u - e, pb.v, false, b);
    const U = new THREE.Vector3(a.px - b.px, a.py - b.py, a.pz - b.pz).normalize();
    profile.point(pb.u, pb.v + e, false, a); profile.point(pb.u, pb.v - e, false, b);
    const V = new THREE.Vector3(a.px - b.px, a.py - b.py, a.pz - b.pz).normalize();
    profile.point(pb.u, pb.v, false, tmp);
    const n = new THREE.Vector3(tmp.nx, tmp.ny, tmp.nz).normalize();
    const f = U.multiplyScalar(-Math.cos(pb.tilt)).addScaledVector(V, -Math.sin(pb.tilt));
    const local = new THREE.Vector3(tmp.px, tmp.py, tmp.pz).sub(best.s.p0);
    peelPlan.push({
      i, at: 0.45 + order++ * 0.3 + Math.random() * 0.35,
      attach: { shard: best.s, local, normal: n, localQ: basisQuat(f, n, new THREE.Quaternion()) },
      size: pb.size
    });
  });
}

function strike(point) {
  breaks++;
  setShards(pending);
  planPeels();
  pending = null; taps = [];
  kg.clearRect(0, 0, TEX_W, TEX_H); composite();
  launch(point);
  t = 0; sinceBreak = 0; scale = 1;
  meltAt = breaks === 2 ? 0 : -1;
  if (breaks === 2) splatter.burst(shards);
  cosmic = breaks >= 3;
  // the mist from the second break is still on the glass; if somehow it is not, it lands now
  // the gold sky is built now, in the instant of the blow, rather than as it opens
  if (cosmic) { universe.clearGold(); if (!splatter.specks.length) splatter.makeSpecks(); goldArrived = splatter.k > 0.99 ? 1 : 0; universe.setGoldStars(splatter.specks, camera, STAR_DENSITY); }
  state = 'breaking';
  controls.autoRotate = false;
  say(matchMedia('(hover: none)').matches ? 'Press and hold to turn time back' : 'Press and hold to turn time back · drag to walk around it');
}

// the second mending: the gold has burst away, so every seam, old and new,
// is sealed with night instead, and looks into the universe
function sealWithNight(edgesList) {
  sg.clearRect(0, 0, TEX_W, TEX_H);
  og.fillStyle = 'rgb(0, 60, 0)'; og.fillRect(0, 0, TEX_W, TEX_H);
  xg.fillStyle = '#000'; xg.fillRect(0, 0, TEX_W, TEX_H);
  drawSeams(edgesList, xg, 'rgb(128,128,128)', 17);
  drawSeams(edgesList, xg, '#fff', 12);
  hg.fillStyle = '#000'; hg.fillRect(0, 0, TEX_W, TEX_H);
  drawSeams(edgesList, hg, '#6d4cff', 20);
  drawSeams(edgesList, hg, '#d8ccff', 3);
  composite(); dirty(ormTex); dirty(heatTex); dirty(cosmicTex);
  heat = 1;
}

// the gold on the hanging shards glows, then runs off them
let meltAt = -1;
function meltGold() {
  hg.fillStyle = '#000'; hg.fillRect(0, 0, TEX_W, TEX_H);
  drawSeams(sealed, hg, '#ff9a30', 10);
  drawSeams(sealed, hg, '#fff2c8', 3);
  dirty(heatTex);
  heat = 0.85;
}
function goldGone() {
  sg.clearRect(0, 0, TEX_W, TEX_H);
  og.fillStyle = 'rgb(0, 60, 0)'; og.fillRect(0, 0, TEX_W, TEX_H);
  composite(); dirty(ormTex);
}

function healed() {
  state = 'whole';
  t = 0; pose(0);
  const fresh = shards.map(s => s.edges);
  sealed.push(...fresh);
  if (breaks === 1) gild(fresh);
  else sealWithNight(sealed);   // the gold mist stays on the glass
  controls.autoRotate = !reduceMotion;
  say('Tap it to crack it again');
}

// ---------- the ending: everything runs backwards to the very first vase ----------
let awe = 0, returning = false, endT = 0, endTick = 0;
function beginEnding() {
  state = 'ending'; endT = 0; holding = false;
  t = 0; pose(0); cosmic = false; universe.set(0, 0); setGlow(0);
  // the night seams are still there, and under them the whole history of repairs
  const all = [...sealed, ...shards.map(s => s.edges)];
  sg.clearRect(0, 0, TEX_W, TEX_H);
  drawSeams(all, sg, '#c98f2a', 6.5); drawSeams(all, sg, '#f2c862', 3.2);
  kg.clearRect(0, 0, TEX_W, TEX_H);
  drawSeams(all, kg, 'rgba(48, 54, 70, .95)', 2.6); drawSeams(all, kg, 'rgba(255, 255, 255, .5)', 0.6);
  xg.fillStyle = '#000'; xg.fillRect(0, 0, TEX_W, TEX_H);
  drawSeams(all, xg, 'rgb(128,128,128)', 17); drawSeams(all, xg, '#fff', 12);
  dirty(cosmicTex);
  cosmicAmt.value = 1; layer.seams = 0; layer.cracks = 0;
  composite();
  // the gold mist comes back to the glass, ready to return to the seams
  splatter.showAt(1);
  flock.birds.forEach((b, i) => flock.land(i, 0.4 + i * 0.22));
  controls.autoRotate = false;
}
const ramp = (x, a, b) => Math.min(1, Math.max(0, (x - a) / (b - a)));
function ending(dt) {
  endT += dt;
  const e1 = ramp(endT, 0.2, 1.8), e2 = ramp(endT, 2.0, 3.6), e3 = ramp(endT, 3.8, 5.4);
  cosmicAmt.value = 1 - e1;                 // night closes, and the gold returns into the seams
  splatter.showAt(1 - e1);
  layer.seams = e1 * (1 - e2);              // then the gold gives way to the bare crack
  layer.cracks = e2 * (1 - e3);             // and the crack seals
  // the vase's texture is large: refresh it a dozen times a second, not every frame
  endTick += dt;
  if (endTick > 0.08) { endTick = 0; composite(); }
  if (endT > 5.6 && flock.landed()) reset();
}
function reset() {
  sealed.length = 0; breaks = 0; awe = 0; returning = false; meltAt = -1;
  for (const c of [sg, kg]) c.clearRect(0, 0, TEX_W, TEX_H);
  xg.fillStyle = '#000'; xg.fillRect(0, 0, TEX_W, TEX_H); dirty(cosmicTex);
  og.fillStyle = 'rgb(0, 60, 0)'; og.fillRect(0, 0, TEX_W, TEX_H); dirty(ormTex);
  layer.seams = 1; layer.cracks = 1; cosmicAmt.value = 1;
  splatter.end();
  universe.clearGold();
  intact();
  composite();
  state = 'whole';
  controls.autoRotate = !reduceMotion;
  say('Tap the vase');
}
flock.onLand = () => composite();

// ---------- input: tap to break, drag to orbit, hold to rewind ----------
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
let down = null, holdTimer = 0;
canvas.addEventListener('pointerdown', e => {
  down = { x: e.clientX, y: e.clientY, t: performance.now(), moved: false };
  clearTimeout(holdTimer);
  holdTimer = setTimeout(() => { if (down && !down.moved && state === 'breaking') { holding = true; canvas.classList.add('rewinding'); } }, 260);
});
canvas.addEventListener('pointermove', e => {
  if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 7) down.moved = true;
});
function release(e) {
  clearTimeout(holdTimer);
  const wasHolding = holding;
  holding = false; canvas.classList.remove('rewinding');
  if (!down) return;
  const quick = !down.moved && performance.now() - down.t < 260;
  down = null;
  if (wasHolding || !quick || state !== 'whole') return;
  const r = canvas.getBoundingClientRect();
  ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const hit = ray.intersectObjects(group.children, false)[0];
  if (hit && hit.uv) tapVase(hit.point, hit.uv);
}
canvas.addEventListener('pointerup', release);
canvas.addEventListener('pointercancel', release);
addEventListener('keydown', e => {
  if (e.code === 'Space' && !e.repeat) {
    e.preventDefault();
    if (state === 'whole') {
      const a = Math.random() * Math.PI * 2, y = 0.6 + Math.random() * 0.7, v = profile.vAtY(y), s = profile.sample(v);
      const tp = taps[0];
      const aa = tp ? tp.u * Math.PI * 2 + (Math.random() - 0.5) * 0.6 : a, vv = tp ? tp.v : v, ss = profile.sample(vv);
      tapVase(new THREE.Vector3(Math.cos(aa) * ss.r, ss.y, Math.sin(aa) * ss.r), new THREE.Vector2(aa / (Math.PI * 2), vv));
    } else if (state === 'breaking') { holding = true; canvas.classList.add('rewinding'); }
  }
});
addEventListener('keyup', e => { if (e.code === 'Space') { holding = false; canvas.classList.remove('rewinding'); } });

// ---------- loop ----------
function resize() {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (canvas.width !== Math.floor(w * renderer.getPixelRatio()) || canvas.height !== Math.floor(h * renderer.getPixelRatio())) {
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // keep the whole vase in view on tall phones
    camera.fov = w < h ? 44 : 32;
    camera.updateProjectionMatrix();
  }
}

const clock = new THREE.Clock();
// if the device cannot keep up, draw at fewer pixels rather than stutter
let slowFor = 0, fpsAvg = 60;
function adapt(raw) {
  fpsAvg += (1 / Math.max(raw, 1e-3) - fpsAvg) * 0.05;
  slowFor = fpsAvg < 40 ? slowFor + raw : 0;
  if (slowFor > 2 && dpr > 1) {
    dpr = Math.max(1, dpr - 0.5);
    renderer.setPixelRatio(dpr); universe.dpr = dpr;
    canvas.width = 0;   // forces resize() to apply the new size
    slowFor = 0; fpsAvg = 50;
  }
}
function frame() {
  const raw = clock.getDelta();
  adapt(raw);
  const dt = Math.min(raw, 0.1);
  resize();

  if (state === 'breaking') {
    sinceBreak += dt;
    // the first instant runs at full speed, then time all but stops
    // the third time it does not stop: the pieces keep going, out to where they will shine
    let target = sinceBreak < 0.13 ? 1 : (cosmic ? 0.8 : 0.018);
    // once the universe has stood a while, time turns back on its own
    if (cosmic && universe.fade >= 1) { awe += dt; if (awe > 10 && !returning) { returning = true; say('Time turns back'); } }
    if (returning) target = -1.4;
    if (holding) target = cosmic ? -1.4 : -0.55;
    const k = holding ? 3 : (sinceBreak < 0.13 ? 60 : 7);
    scale += (target - scale) * Math.min(1, dt * k);
    t = Math.min(t + dt * scale, cosmic ? 7 : 3);
    if (meltAt >= 0) {
      // the gold flashes hot and leaves the seams in the instant of the burst
      if (meltAt === 0) { meltGold(); meltAt = 1; }
      else if (meltAt === 1 && sinceBreak > 0.1) { goldGone(); meltAt = 2; }
    }
    let peeled = false;
    for (const p of peelPlan) if (!p.done && sinceBreak >= p.at) { p.done = true; flock.peel(p.i, p.attach, p.size); peeled = true; }
    if (peeled) composite();
    if (t <= 0 && sinceBreak > 0.3) { peelPlan = []; if (cosmic) beginEnding(); else healed(); }
    else pose(Math.max(t, 0));
  }
  if (state === 'ending') ending(dt);
  if (shake > 0) {
    shake = Math.max(0, shake - dt * 5);
    const w = Math.sin(performance.now() * 0.09) * 0.022 * shake * shake;
    group.position.copy(shakeDir).multiplyScalar(w);
  }
  if (heat > 0) {
    heat = Math.max(0, heat - dt / 3.2);
    glaze.emissiveIntensity = 2.6 * heat * heat;
  }

  universe.follow(camera);
  flock.update(dt, performance.now() / 1000, camera.position);
  splatter.update(dt, holding && state === 'breaking');
  controls.update();
  upload();
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}

// with ?debug in the address, the story can be checked from the console
if (new URLSearchParams(location.search).has('debug')) {
  window.__kintsugi = { get breaks() { return breaks; }, set breaks(n) { breaks = n; }, get state() { return state; }, get dpr() { return dpr; }, splatter, universe, camera };
}

loadFracture('wasm/fracture.wasm').then(() => {
  intact();
  universe.warm(renderer, scene, camera);
  state = 'whole';
  document.documentElement.classList.add('ready');
  say('Tap the vase');
  requestAnimationFrame(frame);
}).catch(err => {
  console.error(err);
  document.documentElement.classList.add('failed');
});
