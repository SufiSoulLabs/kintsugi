// A procedural universe as seen along a direction: stars in three depths and
// soft nebulae. The black seams look into it, and later the whole sky becomes it.

export const COSMOS_GLSL = /* glsl */`
float k_h13(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
vec3 k_h33(vec3 p) { p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
float k_noise(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(mix(k_h13(i), k_h13(i + vec3(1,0,0)), f.x), mix(k_h13(i + vec3(0,1,0)), k_h13(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(k_h13(i + vec3(0,0,1)), k_h13(i + vec3(1,0,1)), f.x), mix(k_h13(i + vec3(0,1,1)), k_h13(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float k_fbm(vec3 p) { float a = .5, s = 0.; for (int i = 0; i < 5; i++) { s += a * k_noise(p); p *= 2.03; a *= .5; } return s; }
float k_stars(vec3 d, float scale, float density) {
  vec3 p = d * scale, c = floor(p), f = fract(p);
  vec3 r = k_h33(c);
  vec3 o = .15 + r * .7;
  float on = step(1. - density, k_h13(c + 17.1));
  float dist = length(f - o);
  return on * (smoothstep(.12, 0., dist) * .6 + smoothstep(.035, 0., dist)) * (.35 + r.y * .9);
}
// uCosmosScale > 1 crowds more sky into a small window, so a narrow seam still shows stars
uniform float uCosmosScale;
uniform float uNebula;
uniform float uStars;   // 0 leaves the sky to the gold stars
vec3 cosmos(vec3 d) {
  float n = k_fbm(d * 2.4 * uCosmosScale + vec3(3.1, 1.7, 5.2));
  float m = k_fbm(d * 4.8 * uCosmosScale + vec3(7.3, 2.2, 0.4));
  vec3 neb = vec3(.32, .07, .48) * smoothstep(.42, .78, n)
           + vec3(.04, .22, .52) * smoothstep(.48, .82, m) * .9
           + vec3(.75, .28, .35) * pow(smoothstep(.5, .85, n * m * 1.7), 2.);
  float z = uCosmosScale;
  float s = k_stars(d, 110. * z, .3) * 1.4 + k_stars(d, 260. * z, .38) * .9 + k_stars(d, 560. * z, .45) * .6;
  // every star in this universe is gold
  vec3 tint = mix(vec3(1., .74, .36), vec3(1., .92, .7), k_h13(floor(d * 150.)));
  return vec3(.008, .006, .02) + neb * uNebula + tint * s * 1.8 * uStars;
}
`;
