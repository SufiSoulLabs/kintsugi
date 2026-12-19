//! Fracture for a thin porcelain shell, done on its unrolled surface.
//!
//! The vase is a surface of revolution, so every point on it has a (u, v):
//! u goes around (and wraps), v goes from the centre of the base to the lip.
//! We break that flat sheet into Voronoi cells, give the crack lines a ragged,
//! glass-like wander, and triangulate each cell. JavaScript then wraps each
//! cell back onto the vase as a shard with an outer skin, inner skin and edges.
//!
//! Interface (no bindings, just numbers in linear memory):
//!   seeds_ptr(n)  -> where to write n seeds as (x, y) pairs
//!   fracture(...) -> number of f32s written to the output
//!   out_ptr()     -> the output buffer
//!
//! Output: [cells, then for each cell: nv, nt, m, verts (2nv), tris (3nt), kinds (m)]
//! The last m verts of a cell are its boundary loop; kinds[i] describes the
//! boundary segment starting at loop point i: 1 crack, 2 lip, 0 base.

use std::f64::consts::PI;

static mut SEEDS: Vec<f32> = Vec::new();
static mut OUT: Vec<f32> = Vec::new();

#[no_mangle]
pub extern "C" fn seeds_ptr(n: u32) -> *mut f32 {
    unsafe {
        let s = &mut *std::ptr::addr_of_mut!(SEEDS);
        s.clear();
        s.resize((n as usize) * 2, 0.0);
        s.as_mut_ptr()
    }
}

#[no_mangle]
pub extern "C" fn out_ptr() -> *const f32 {
    unsafe { (*std::ptr::addr_of!(OUT)).as_ptr() }
}

#[derive(Clone, Copy)]
struct P {
    x: f64,
    y: f64,
}

/// Keep the part of `poly` on seed `a`'s side of the bisector between a and b.
fn clip(poly: &[P], a: P, b: P) -> Vec<P> {
    let (dx, dy) = (b.x - a.x, b.y - a.y);
    let (mx, my) = ((a.x + b.x) * 0.5, (a.y + b.y) * 0.5);
    let side = |p: &P| (p.x - mx) * dx + (p.y - my) * dy;
    let mut out = Vec::with_capacity(poly.len() + 2);
    for i in 0..poly.len() {
        let p = poly[i];
        let q = poly[(i + 1) % poly.len()];
        let (sp, sq) = (side(&p), side(&q));
        if sp <= 0.0 {
            out.push(p);
        }
        if (sp <= 0.0) != (sq <= 0.0) {
            let t = sp / (sp - sq);
            out.push(P { x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t });
        }
    }
    out
}

/// A tiny deterministic generator so each break wanders differently.
struct Rng(u32);
impl Rng {
    fn next(&mut self) -> f64 {
        self.0 = self.0.wrapping_mul(1664525).wrapping_add(1013904223);
        (self.0 as f64) / 4294967296.0
    }
}

/// Smooth wandering plus fine jitter, periodic around the vase so the wrap
/// seam never shows, and pinned at the base centre and the lip.
struct Warp {
    waves: Vec<(f64, f64, f64, f64, f64)>, // kx (integer), ky, phase, amp, axis 0=x 1=y
    ax: f64,
}
impl Warp {
    fn new(seed: u32, amp: f64, ax: f64) -> Warp {
        let mut r = Rng(seed ^ 0x9e37_79b9);
        let mut waves = Vec::new();
        // a few broad bends, then many small ones for the jagged look of a real break
        for i in 0..18 {
            let fine = i >= 6;
            let kx = if fine { 9.0 + (r.next() * 30.0).floor() } else { 2.0 + (r.next() * 6.0).floor() };
            let ky = if fine { 10.0 + r.next() * 40.0 } else { 1.0 + r.next() * 4.0 };
            let a = if fine { amp * 0.22 } else { amp };
            waves.push((kx, ky, r.next() * 2.0 * PI, a * (0.5 + r.next() * 0.5), (i % 2) as f64));
        }
        Warp { waves, ax }
    }
    fn apply(&self, p: P) -> P {
        let u = p.x / self.ax;
        let pin = (PI * p.y.clamp(0.0, 1.0)).sin();
        let (mut dx, mut dy) = (0.0, 0.0);
        for &(kx, ky, ph, a, axis) in &self.waves {
            let s = (2.0 * PI * (kx * u + ky * p.y) + ph).sin() * a;
            if axis == 0.0 { dx += s } else { dy += s }
        }
        P { x: p.x + dx * self.ax, y: (p.y + dy * pin).clamp(0.0, 1.0) }
    }
}

#[no_mangle]
pub extern "C" fn fracture(n: u32, ax: f32, h: f32, warp_seed: u32, warp_amp: f32) -> u32 {
    let (ax, h) = (ax as f64, h as f64);
    let seeds: Vec<P> = unsafe {
        let s = &*std::ptr::addr_of!(SEEDS);
        (0..n as usize).map(|i| P { x: s[2 * i] as f64, y: s[2 * i + 1] as f64 }).collect()
    };
    let warp = Warp::new(warp_seed, warp_amp as f64, ax);
    let out = unsafe { &mut *std::ptr::addr_of_mut!(OUT) };
    out.clear();
    out.push(0.0);
    let mut cells = 0u32;

    for (i, &s) in seeds.iter().enumerate() {
        // the cell starts as a full turn around the vase centred on its seed
        let mut poly = vec![
            P { x: s.x - ax * 0.5, y: 0.0 },
            P { x: s.x + ax * 0.5, y: 0.0 },
            P { x: s.x + ax * 0.5, y: 1.0 },
            P { x: s.x - ax * 0.5, y: 1.0 },
        ];
        for (j, &o) in seeds.iter().enumerate() {
            for k in [-1.0, 0.0, 1.0] {
                if j == i && k == 0.0 {
                    continue;
                }
                let b = P { x: o.x + k * ax, y: o.y };
                if (b.x - s.x).abs() < 1e-12 && (b.y - s.y).abs() < 1e-12 {
                    continue;
                }
                poly = clip(&poly, s, b);
                if poly.len() < 3 {
                    break;
                }
            }
            if poly.len() < 3 {
                break;
            }
        }
        if poly.len() < 3 {
            continue;
        }

        // walk the boundary in short, even steps so neighbours share exact points
        let mut loop_pts: Vec<P> = Vec::new();
        let mut kinds: Vec<f32> = Vec::new();
        for e in 0..poly.len() {
            let a = poly[e];
            let b = poly[(e + 1) % poly.len()];
            let len = ((b.x - a.x).powi(2) + (b.y - a.y).powi(2)).sqrt();
            if len < 1e-9 {
                continue;
            }
            let steps = ((len / h).ceil() as usize).max(1);
            let kind = if a.y < 1e-7 && b.y < 1e-7 {
                0.0
            } else if a.y > 1.0 - 1e-7 && b.y > 1.0 - 1e-7 {
                2.0
            } else {
                1.0
            };
            for k in 0..steps {
                let t = k as f64 / steps as f64;
                loop_pts.push(P { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
                kinds.push(kind);
            }
        }
        let m = loop_pts.len();
        if m < 3 {
            continue;
        }

        // concentric rings from the cell's centre out to its boundary
        let (mut cx, mut cy) = (0.0, 0.0);
        for p in &poly {
            cx += p.x;
            cy += p.y;
        }
        cx /= poly.len() as f64;
        cy /= poly.len() as f64;
        let mut rmax: f64 = 0.0;
        for p in &loop_pts {
            rmax = rmax.max(((p.x - cx).powi(2) + (p.y - cy).powi(2)).sqrt());
        }
        let rings = ((rmax / h).ceil() as usize).max(1);

        let mut verts: Vec<P> = Vec::with_capacity(1 + rings * m);
        verts.push(P { x: cx, y: cy });
        for k in 1..=rings {
            let t = k as f64 / rings as f64;
            for p in &loop_pts {
                verts.push(P { x: cx + (p.x - cx) * t, y: cy + (p.y - cy) * t });
            }
        }
        let mut tris: Vec<u32> = Vec::with_capacity(3 * m * (2 * rings - 1));
        for i in 0..m {
            let j = (i + 1) % m;
            tris.extend_from_slice(&[0, 1 + i as u32, 1 + j as u32]);
        }
        for k in 0..rings - 1 {
            let a = 1 + k * m;
            let b = 1 + (k + 1) * m;
            for i in 0..m {
                let j = (i + 1) % m;
                let (ai, aj, bi, bj) = ((a + i) as u32, (a + j) as u32, (b + i) as u32, (b + j) as u32);
                tris.extend_from_slice(&[ai, bi, bj, ai, bj, aj]);
            }
        }

        out.push(verts.len() as f32);
        out.push((tris.len() / 3) as f32);
        out.push(m as f32);
        for v in &verts {
            let w = warp.apply(*v);
            out.push(w.x as f32);
            out.push(w.y as f32);
        }
        for t in &tris {
            out.push(*t as f32);
        }
        out.extend_from_slice(&kinds);
        cells += 1;
    }
    out[0] = cells as f32;
    out.len() as u32
}
