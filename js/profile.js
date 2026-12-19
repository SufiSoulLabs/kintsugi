// The vase's silhouette, turned on a wheel: a radius and height for every point
// from the centre of the base, out over the foot, up the belly, in at the neck
// and out to the lip. Everything else (painting, fracture) is laid out along it.

const CTRL = [
  [0.00, 0.000], [0.40, 0.000], [0.44, 0.050], [0.47, 0.140], [0.58, 0.450],
  [0.72, 0.900], [0.79, 1.250], [0.74, 1.550], [0.50, 1.860], [0.27, 2.040],
  [0.23, 2.140], [0.31, 2.300]
];

export const THICK = 0.032;

export function makeProfile() {
  // Catmull-Rom through the control points
  const pts = [];
  const n = CTRL.length;
  for (let i = 0; i < n - 1; i++) {
    const p0 = CTRL[Math.max(i - 1, 0)], p1 = CTRL[i], p2 = CTRL[i + 1], p3 = CTRL[Math.min(i + 2, n - 1)];
    for (let s = 0; s < 24; s++) {
      const t = s / 24, t2 = t * t, t3 = t2 * t;
      const f = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      pts.push([Math.max(0, f(p0[0], p1[0], p2[0], p3[0])), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  pts.push(CTRL[n - 1]);

  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const L = cum[cum.length - 1];

  // resample evenly by arc length, so texture v is never stretched
  const N = 1024, R = new Float32Array(N), Y = new Float32Array(N), NR = new Float32Array(N), NY = new Float32Array(N);
  let j = 0;
  for (let k = 0; k < N; k++) {
    const s = (k / (N - 1)) * L;
    while (j < cum.length - 2 && cum[j + 1] < s) j++;
    const a = (s - cum[j]) / Math.max(cum[j + 1] - cum[j], 1e-9);
    R[k] = pts[j][0] + (pts[j + 1][0] - pts[j][0]) * a;
    Y[k] = pts[j][1] + (pts[j + 1][1] - pts[j][1]) * a;
  }
  for (let k = 0; k < N; k++) {
    const a = Math.max(k - 1, 0), b = Math.min(k + 1, N - 1);
    const tr = R[b] - R[a], ty = Y[b] - Y[a], l = Math.hypot(tr, ty) || 1;
    NR[k] = ty / l; NY[k] = -tr / l;   // outward normal in the (r, y) plane
  }

  let rMax = 0;
  for (let k = 0; k < N; k++) rMax = Math.max(rMax, R[k]);

  function sample(v) {
    const x = Math.min(Math.max(v, 0), 1) * (N - 1), i = Math.min(Math.floor(x), N - 2), f = x - i;
    return {
      r: R[i] + (R[i + 1] - R[i]) * f,
      y: Y[i] + (Y[i + 1] - Y[i]) * f,
      nr: NR[i] + (NR[i + 1] - NR[i]) * f,
      ny: NY[i] + (NY[i + 1] - NY[i]) * f
    };
  }
  // v for a height on the outside wall (above the base)
  function vAtY(y) {
    for (let k = 1; k < N; k++) if (Y[k] >= y && R[k] > 0.3) return k / (N - 1);
    return 1;
  }
  // a point on the outer or inner skin
  function point(u, v, inner, out) {
    const s = sample(v), th = u * Math.PI * 2, c = Math.cos(th), sn = Math.sin(th);
    let r = s.r, y = s.y;
    if (inner) { r = Math.max(0, r - s.nr * THICK); y = y - s.ny * THICK; }
    out.px = r * c; out.py = y; out.pz = r * sn;
    const sg = inner ? -1 : 1;
    out.nx = s.nr * c * sg; out.ny = s.ny * sg; out.nz = s.nr * sn * sg;
    return out;
  }

  return { L, rMax, sample, vAtY, point, height: CTRL[n - 1][1] };
}
