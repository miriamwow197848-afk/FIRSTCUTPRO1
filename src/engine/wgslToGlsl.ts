import type { EffectPackage } from '../types/effects';

const GLSL_LIBRARY = /* glsl */ `
precision highp float;
precision highp int;

uniform sampler2D u_source;
uniform sampler2D u_from;
uniform sampler2D u_to;
uniform vec2 u_size;
uniform float u_time;
uniform float u_intensity;
uniform float u_clip_time;
uniform float u_progress;

struct FrameData {
  vec2 size;
  float time;
  float intensity;
  float clip_time;
  float progress;
};

FrameData frame;

in vec2 v_uv;
out vec4 fragColor;

vec2 texel() {
  return vec2(1.0) / max(frame.size, vec2(1.0));
}

float luma(vec3 rgb) {
  return dot(rgb, vec3(0.2126, 0.7152, 0.0722));
}

float hash(vec2 p, float seed) {
  uint h = floatBitsToUint(p.x) ^ (floatBitsToUint(p.y) * 0x9e3779b9u) ^ (floatBitsToUint(seed) * 0x85ebca6bu);
  h = (h ^ (h >> 16u)) * 0x7feb352du;
  h = (h ^ (h >> 15u)) * 0x846ca68bu;
  h = h ^ (h >> 16u);
  return float(h >> 8u) / 16777216.0;
}

vec3 to_display(vec3 rgb) {
  return sign(rgb) * pow(abs(rgb), vec3(1.0 / 2.4));
}

vec3 from_display(vec3 encoded) {
  return sign(encoded) * pow(abs(encoded), vec3(2.4));
}

vec3 to_log(vec3 rgb) {
  vec3 toe = rgb * 10.5402377416545 + vec3(0.0729055341958355);
  vec3 curve = (log2(max(rgb, vec3(0.0078125))) + vec3(9.72)) / 17.52;
  return mix(curve, toe, vec3(lessThanEqual(rgb, vec3(0.0078125))));
}

vec3 from_log(vec3 lg) {
  vec3 toe = (lg - vec3(0.0729055341958355)) / 10.5402377416545;
  vec3 curve = min(exp2(lg * 17.52 - vec3(9.72)), vec3(65504.0));
  return mix(curve, toe, vec3(lessThanEqual(lg, vec3(0.155251141552511))));
}

vec3 lut(vec3 rgb) {
  return clamp(rgb, vec3(0.0), vec3(1.0));
}

vec3 look(vec3 rgb) {
  return rgb;
}

float reveal_order(vec2 uv) {
  return 0.0;
}

vec4 held(vec4 colour) {
  return clamp(colour, vec4(-65504.0), vec4(65504.0));
}

vec4 srgb_to_linear_4(vec4 c) {
  return vec4(from_display(c.rgb), c.a);
}

vec3 wheel_hue(vec3 wheel) {
  float reach = min(length(wheel.xy), 1.0);
  if (reach < 1e-5) return vec3(0.0);
  float turn = fract(atan(wheel.x, wheel.y) / 6.28318530718 + 1.0);
  vec3 hue = clamp(abs(fract(vec3(turn) + vec3(1.0, 2.0 / 3.0, 1.0 / 3.0)) * 6.0 - vec3(3.0)) - vec3(1.0), vec3(0.0), vec3(1.0));
  vec3 chroma = hue - vec3(luma(hue));
  return chroma / max(max(abs(chroma.r), abs(chroma.g)), abs(chroma.b)) * reach;
}

vec3 grade_wheels(vec3 level, vec3 lift, vec3 gamma, vec3 gain) {
  if (lift == vec3(0.0) && gamma == vec3(0.0) && gain == vec3(0.0)) return level;
  vec3 black = wheel_hue(lift) * 0.25 + vec3(lift.z * 0.5);
  vec3 bend = wheel_hue(gamma) * 0.5 + vec3(gamma.z);
  vec3 scale = wheel_hue(gain) * 0.5 + vec3(gain.z);
  vec3 below = min(level, vec3(1.0));
  vec3 graded = below + black * (vec3(1.0) - below);
  if (bend != vec3(0.0)) {
    graded = sign(graded) * pow(abs(graded), exp2(-bend));
  }
  return (graded + (level - below)) * exp2(scale);
}

float curve_at(vec4 points[8], float level) {
  float inside = clamp(level, 0.0, 1.0);
  int count = clamp(int(points[0].w), 2, 8);
  int i = 0;
  for (int k = 1; k < 7; k++) {
    if (k < count - 1 && inside >= points[k].x) {
      i = k;
    }
  }
  vec4 a = points[i];
  vec4 b = points[i + 1];
  float y;
  if (inside <= points[0].x) {
    y = points[0].y;
  } else if (inside >= points[count - 1].x) {
    y = points[count - 1].y;
  } else {
    float h = max(b.x - a.x, 1e-6);
    float s = (inside - a.x) / h;
    float s2 = s * s;
    float s3 = s2 * s;
    y = (2.0 * s3 - 3.0 * s2 + 1.0) * a.y + (s3 - 2.0 * s2 + s) * h * a.z
      + (3.0 * s2 - 2.0 * s3) * b.y + (s3 - s2) * h * b.z;
  }
  return y + (level - inside);
}

bool curve_is_straight(vec4 curve[8]) {
  return curve[0].w < 2.5 && curve[0].xy == vec2(0.0) && curve[1].xy == vec2(1.0);
}

vec3 grade_curves(vec3 level, vec4 bright[8], vec4 red[8], vec4 green[8], vec4 blue[8]) {
  if (curve_is_straight(bright) && curve_is_straight(red) && curve_is_straight(green) && curve_is_straight(blue)) {
    return level;
  }
  float y = luma(level);
  float moved = curve_at(bright, y);
  vec3 c = abs(y) > 1e-4 ? (level * (moved / y)) : (level + vec3(moved - y));
  return vec3(curve_at(red, c.r), curve_at(green, c.g), curve_at(blue, c.b));
}
`;

const GLSL_EFFECT_SAMPLE_LINEAR = /* glsl */ `
vec4 into_space(vec4 c) {
  return vec4(from_display(c.rgb), c.a);
}

vec4 sample_tex(vec2 uv) {
  return into_space(textureLod(u_source, uv, 0.0));
}

vec4 sample_premultiplied(vec2 uv) {
  vec4 c = sample_tex(uv);
  return vec4(c.rgb * c.a, c.a);
}
`;

const GLSL_EFFECT_SAMPLE_DISPLAY = /* glsl */ `
vec4 into_space(vec4 c) {
  return c;
}

vec4 sample_tex(vec2 uv) {
  return textureLod(u_source, uv, 0.0);
}

vec4 sample_premultiplied(vec2 uv) {
  vec4 c = sample_tex(uv);
  return vec4(c.rgb * c.a, c.a);
}
`;

const GLSL_TRANSITION_SAMPLE = /* glsl */ `
vec4 from_at(vec2 uv) {
  return vec4(from_display(textureLod(u_from, uv, 0.0).rgb), textureLod(u_from, uv, 0.0).a);
}

vec4 to_at(vec2 uv) {
  return vec4(from_display(textureLod(u_to, uv, 0.0).rgb), textureLod(u_to, uv, 0.0).a);
}

vec4 sample_tex(vec2 uv) {
  return from_at(uv);
}

vec4 sample_premultiplied(vec2 uv) {
  vec4 c = from_at(uv);
  return vec4(c.rgb * c.a, c.a);
}
`;

const GLSL_DISPLAY_HELPERS = /* glsl */ `
vec3 screen_blend(vec3 base, vec3 over) {
  vec3 b = min(base, vec3(1.0));
  return vec3(1.0) - (vec3(1.0) - b) * (vec3(1.0) - over) + (base - b);
}

vec3 saturation(vec3 rgb, float amount) {
  return mix(vec3(luma(rgb)), rgb, amount);
}

vec3 vibrance(vec3 rgb, float amount) {
  float mx = max(max(rgb.r, rgb.g), rgb.b);
  float mn = min(min(rgb.r, rgb.g), rgb.b);
  return saturation(rgb, 1.0 + amount * max(1.0 - (mx - mn), 0.0));
}

vec3 contrast(vec3 rgb, float amount) {
  return (rgb - vec3(0.5)) * amount + vec3(0.5);
}

vec3 s_curve(vec3 rgb, float amount) {
  vec3 c = clamp(rgb, vec3(0.0), vec3(1.0));
  return mix(c, c * c * (vec3(3.0) - 2.0 * c), amount) + (rgb - c);
}

vec3 fade(vec3 rgb, float lift) {
  return rgb * (1.0 - lift) + vec3(lift);
}

vec3 lift_gamma_gain(vec3 rgb, vec3 lift, vec3 gamma, vec3 gain) {
  vec3 lifted = rgb * (vec3(1.0) - lift) + lift;
  vec3 gained = max(lifted * gain, vec3(0.0));
  return pow(gained, vec3(1.0) / max(gamma, vec3(0.01)));
}

float shadows(vec3 rgb) {
  return 1.0 - smoothstep(0.0, 0.6, luma(rgb));
}

float highlights(vec3 rgb) {
  return smoothstep(0.4, 1.0, luma(rgb));
}

float midtones(vec3 rgb) {
  return 1.0 - min(abs(luma(rgb) - 0.5) * 2.0, 1.0);
}

vec3 split_tone(vec3 rgb, vec3 shadow, vec3 highlight, float amount) {
  return rgb + (shadow * shadows(rgb) + highlight * highlights(rgb)) * amount;
}

vec3 tint_midtones(vec3 rgb, vec3 tint, float amount) {
  return rgb + tint * midtones(rgb) * amount;
}

vec3 kelvin(float k) {
  float t = clamp(k, 1000.0, 40000.0) / 100.0;
  float r;
  float g;
  float b;
  if (t <= 66.0) {
    r = 1.0;
    g = clamp((99.4708 * log(t) - 161.1196) / 255.0, 0.0, 1.0);
    if (t <= 19.0) {
      b = 0.0;
    } else {
      b = clamp((138.5177 * log(t - 10.0) - 305.0448) / 255.0, 0.0, 1.0);
    }
  } else {
    r = clamp(329.6987 * pow(t - 60.0, -0.1332) / 255.0, 0.0, 1.0);
    g = clamp(288.1222 * pow(t - 60.0, -0.0755) / 255.0, 0.0, 1.0);
    b = 1.0;
  }
  return vec3(r, g, b);
}

vec3 white_balance(vec3 rgb, float k) {
  vec3 tint = kelvin(k) / kelvin(6500.0);
  return rgb * (tint / max(luma(tint), 0.001));
}

vec3 vignette(vec3 rgb, vec2 uv, float amount) {
  float d = distance(uv, vec2(0.5)) * 1.4142;
  return rgb * (1.0 - smoothstep(0.35, 1.1, d) * amount);
}

vec3 mono(vec3 rgb, vec3 weights) {
  vec3 w = weights / max(weights.r + weights.g + weights.b, 0.001);
  return vec3(dot(rgb, w));
}

vec3 matte(vec3 rgb, float black, float white) {
  return rgb * (white - black) + vec3(black);
}

vec3 film_curve(vec3 rgb, float toe, float shoulder) {
  vec3 c = clamp(rgb, vec3(0.0), vec3(1.0));
  vec3 t = mix(c, c * c, vec3(toe) * (vec3(1.0) - c));
  vec3 curved = mix(t, vec3(1.0) - (vec3(1.0) - t) * (vec3(1.0) - t), vec3(shoulder) * t);
  return curved + (rgb - c);
}

vec3 hue_rotate(vec3 rgb, float degrees) {
  float a = radians(degrees);
  float y = dot(rgb, vec3(0.299, 0.587, 0.114));
  float i = dot(rgb, vec3(0.596, -0.274, -0.322));
  float q = dot(rgb, vec3(0.211, -0.523, 0.312));
  float i2 = i * cos(a) - q * sin(a);
  float q2 = i * sin(a) + q * cos(a);
  return vec3(
    y + 0.956 * i2 + 0.621 * q2,
    y - 0.272 * i2 - 0.647 * q2,
    y - 1.106 * i2 + 1.703 * q2
  );
}

float hue_of(vec3 rgb) {
  float mx = max(max(rgb.r, rgb.g), rgb.b);
  float mn = min(min(rgb.r, rgb.g), rgb.b);
  float d = mx - mn;
  if (d < 0.0001) return 0.0;
  float h;
  if (mx == rgb.r) h = (rgb.g - rgb.b) / d;
  else if (mx == rgb.g) h = 2.0 + (rgb.b - rgb.r) / d;
  else h = 4.0 + (rgb.r - rgb.g) / d;
  return fract(h / 6.0) * 360.0;
}

float chroma_of(vec3 rgb) {
  return max(max(rgb.r, rgb.g), rgb.b) - min(min(rgb.r, rgb.g), rgb.b);
}

float hue_mask(vec3 rgb, float centre, float width) {
  float d = abs(fract((hue_of(rgb) - centre) / 360.0 + 0.5) * 360.0 - 180.0);
  return (1.0 - smoothstep(width * 0.5, width, d)) * smoothstep(0.0, 0.25, chroma_of(rgb));
}

float skin_mask(vec3 rgb) {
  return hue_mask(rgb, 25.0, 40.0);
}

vec3 hsl_band(vec3 rgb, float centre, float width, float turn, float sat, float lum) {
  float w = hue_mask(rgb, centre, width);
  vec3 outc = hue_rotate(rgb, turn);
  outc = saturation(outc, sat);
  outc = outc * lum;
  return mix(rgb, outc, w);
}

vec3 halation(vec2 uv, vec3 rgb, float threshold, float radius, vec3 tint, float amount) {
  vec2 t = texel() * radius * 0.5;
  vec3 sum = vec3(0.0);
  for (int y = -2; y <= 2; y++) {
    for (int x = -2; x <= 2; x++) {
      vec4 s = sample_premultiplied(uv + vec2(float(x), float(y)) * t);
      float bright = smoothstep(threshold, 1.0, luma(s.rgb / max(s.a, 1e-6)));
      sum += s.rgb * bright;
    }
  }
  vec3 glow = max(sum / 25.0 * tint * amount, vec3(0.0));
  return screen_blend(rgb, glow);
}

vec3 soften(vec2 uv, float radius) {
  vec2 t = texel() * radius * 0.5;
  vec4 sum = vec4(0.0);
  for (int y = -2; y <= 2; y++) {
    for (int x = -2; x <= 2; x++) {
      sum += sample_premultiplied(uv + vec2(float(x), float(y)) * t);
    }
  }
  return sum.rgb / max(sum.a, 1e-6);
}

vec3 grain_at(vec2 uv, float amount) {
  float n = hash(floor(uv * frame.size), fract(frame.time * 7.31)) - 0.5;
  return vec3(n * amount);
}

float edge_at(vec2 uv) {
  vec2 t = texel();
  float tl = luma(sample_tex(uv + vec2(-t.x, -t.y)).rgb);
  float tc = luma(sample_tex(uv + vec2(0.0, -t.y)).rgb);
  float tr = luma(sample_tex(uv + vec2(t.x, -t.y)).rgb);
  float ml = luma(sample_tex(uv + vec2(-t.x, 0.0)).rgb);
  float mr = luma(sample_tex(uv + vec2(t.x, 0.0)).rgb);
  float bl = luma(sample_tex(uv + vec2(-t.x, t.y)).rgb);
  float bc = luma(sample_tex(uv + vec2(0.0, t.y)).rgb);
  float br = luma(sample_tex(uv + vec2(t.x, t.y)).rgb);
  float gx = (tr + 2.0 * mr + br) - (tl + 2.0 * ml + bl);
  float gy = (bl + 2.0 * bc + br) - (tl + 2.0 * tc + tr);
  return clamp(sqrt(gx * gx + gy * gy), 0.0, 1.0);
}
`;

const GLSL_LINEAR_HELPERS = /* glsl */ `
const float MID_GREY = 0.18;

vec3 exposure(vec3 rgb, float stops) {
  return rgb * exp2(stops);
}

vec3 contrast(vec3 rgb, float amount) {
  vec3 pushed = MID_GREY * pow(max(rgb, vec3(1e-10)) / MID_GREY, vec3(amount));
  return mix(rgb, min(pushed, vec3(65504.0)), vec3(greaterThan(rgb, vec3(0.0))));
}

vec3 saturation(vec3 rgb, float amount) {
  return mix(vec3(luma(rgb)), rgb, amount);
}

const mat3 BRADFORD = mat3(
  vec3(0.8951, -0.7502, 0.0389),
  vec3(0.2664, 1.7135, -0.0685),
  vec3(-0.1614, 0.0367, 1.0296)
);

const mat3 CONES = mat3(
  vec3(0.4227252927, 0.0556997770, 0.0213826437),
  vec3(0.4913453244, 0.9615340509, 0.0876418678),
  vec3(0.0273579445, 0.0231838105, 0.9805081326)
);

const mat3 FROM_CONES = mat3(
  vec3(2.5380445168, -0.1460040576, -0.0422985104),
  vec3(-1.2932769979, 1.1166483055, -0.0716072203),
  vec3(-0.0402368843, -0.0223290262, 1.0227526883)
);

vec2 planckian(float kelv) {
  float t = clamp(kelv, 1667.0, 25000.0);
  float k = 1000.0 / t;
  float x;
  if (t <= 4000.0) {
    x = ((-0.2661239 * k - 0.2343589) * k + 0.8776956) * k + 0.179910;
  } else {
    x = ((-3.0258469 * k + 2.1070379) * k + 0.2226347) * k + 0.240390;
  }
  float y;
  if (t <= 2222.0) {
    y = ((-1.1063814 * x - 1.34811020) * x + 2.18555832) * x - 0.20219683;
  } else if (t <= 4000.0) {
    y = ((-0.9549476 * x - 1.37418593) * x + 2.09137015) * x - 0.16748867;
  } else {
    y = ((3.0817580 * x - 5.87338670) * x + 3.75112997) * x - 0.37001483;
  }
  return vec2(4.0 * x, 6.0 * y) / (-2.0 * x + 12.0 * y + 3.0);
}

vec3 white_cones(float kelv, float tint) {
  vec2 here = planckian(kelv);
  vec2 along = normalize(planckian(kelv * 1.01) - here);
  vec2 across = vec2(along.y, -along.x);
  vec2 magenta = across.y > 0.0 ? -across : across;
  vec2 uv = here + magenta * (tint * 0.0007);
  float d = 2.0 * uv.x - 8.0 * uv.y + 4.0;
  float x = 3.0 * uv.x / d;
  float y = 2.0 * uv.y / d;
  return BRADFORD * vec3(x / y, 1.0, (1.0 - x - y) / y);
}

vec3 white_balance(vec3 rgb, float kelv, float tint) {
  vec3 gains = white_cones(kelv, tint) / white_cones(6500.0, 0.0);
  mat3 adapt = FROM_CONES * mat3(CONES[0] * gains, CONES[1] * gains, CONES[2] * gains);
  return adapt * rgb / luma(adapt * vec3(1.0));
}

vec3 vignette(vec3 rgb, vec2 uv, float amount) {
  float d = distance(uv, vec2(0.5)) * 1.4142;
  return rgb * (1.0 - smoothstep(0.35, 1.1, d) * amount);
}

vec3 soften(vec2 uv, float radius) {
  vec2 t = texel() * radius * 0.5;
  vec4 sum = vec4(0.0);
  for (int y = -2; y <= 2; y++) {
    for (int x = -2; x <= 2; x++) {
      sum += sample_premultiplied(uv + vec2(float(x), float(y)) * t);
    }
  }
  return sum.rgb / max(sum.a, 1e-6);
}

vec3 grain_at(vec2 uv, float amount) {
  float n = hash(floor(uv * frame.size), fract(frame.time * 7.31)) - 0.5;
  return vec3(n * amount);
}

vec3 hue_rotate(vec3 rgb, float degrees) {
  float a = radians(degrees);
  float y = dot(rgb, vec3(0.299, 0.587, 0.114));
  float i = dot(rgb, vec3(0.596, -0.274, -0.322));
  float q = dot(rgb, vec3(0.211, -0.523, 0.312));
  float i2 = i * cos(a) - q * sin(a);
  float q2 = i * sin(a) + q * cos(a);
  return vec3(
    y + 0.956 * i2 + 0.621 * q2,
    y - 0.272 * i2 - 0.647 * q2,
    y - 1.106 * i2 + 1.703 * q2
  );
}

vec3 matte(vec3 rgb, float black, float white) {
  return rgb * (white - black) + vec3(black);
}

vec3 film_curve(vec3 rgb, float toe, float shoulder) {
  vec3 c = clamp(rgb, vec3(0.0), vec3(1.0));
  vec3 t = mix(c, c * c, vec3(toe) * (vec3(1.0) - c));
  vec3 curved = mix(t, vec3(1.0) - (vec3(1.0) - t) * (vec3(1.0) - t), vec3(shoulder) * t);
  return curved + (rgb - c);
}

vec3 mono(vec3 rgb, vec3 weights) {
  vec3 w = weights / max(weights.r + weights.g + weights.b, 0.001);
  return vec3(dot(rgb, w));
}

vec3 fade(vec3 rgb, float lift) {
  return rgb * (1.0 - lift) + vec3(lift);
}

vec3 s_curve(vec3 rgb, float amount) {
  vec3 c = clamp(rgb, vec3(0.0), vec3(1.0));
  return mix(c, c * c * (vec3(3.0) - 2.0 * c), amount) + (rgb - c);
}
`;

function mapWgslType(wgslType: string): { base: string; arrayLen?: number } {
  const t = wgslType.trim();
  const arrMatch = t.match(/^array<\s*([^,]+)\s*,\s*(\d+)\s*>$/);
  if (arrMatch) {
    return { base: mapWgslType(arrMatch[1]).base, arrayLen: parseInt(arrMatch[2], 10) };
  }
  if (t === 'f32') return { base: 'float' };
  if (t === 'i32') return { base: 'int' };
  if (t === 'u32') return { base: 'uint' };
  if (t === 'bool') return { base: 'bool' };
  if (t === 'vec2<f32>' || t === 'vec2f') return { base: 'vec2' };
  if (t === 'vec3<f32>' || t === 'vec3f') return { base: 'vec3' };
  if (t === 'vec4<f32>' || t === 'vec4f') return { base: 'vec4' };
  if (t === 'vec2<i32>' || t === 'vec2i') return { base: 'ivec2' };
  if (t === 'vec3<i32>' || t === 'vec3i') return { base: 'ivec3' };
  if (t === 'vec4<i32>' || t === 'vec4i') return { base: 'ivec4' };
  if (t === 'vec2<u32>' || t === 'vec2u') return { base: 'uvec2' };
  if (t === 'mat3x3<f32>') return { base: 'mat3' };
  return { base: t };
}

function splitTopLevelArgs(s: string): string[] {
  const args: string[] = [];
  let depth = 0;
  let angle = 0;
  let cur = '';
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === '(' || ch === '[') depth++;
    else if (ch === ')' || ch === ']') depth--;
    else if (ch === '<' && s.slice(Math.max(0, i - 6), i).match(/(?:vec[234]|array|mat\dx\d)$/)) angle++;
    else if (ch === '>' && angle > 0) angle--;
    else if (ch === ',' && depth === 0 && angle === 0) {
      args.push(cur.trim());
      cur = '';
      continue;
    }
    cur += ch;
  }
  if (cur.trim()) args.push(cur.trim());
  return args;
}

function replaceCalls(code: string, fnName: string, replacer: (args: string[]) => string): string {
  const re = new RegExp(`\\b${fnName}\\s*\\(`, 'g');
  let out = '';
  let idx = 0;
  while (true) {
    re.lastIndex = idx;
    const m = re.exec(code);
    if (!m) {
      out += code.slice(idx);
      break;
    }
    out += code.slice(idx, m.index);
    const startArgs = m.index + m[0].length;
    let depth = 1;
    let i = startArgs;
    while (i < code.length && depth > 0) {
      if (code[i] === '(') depth++;
      else if (code[i] === ')') depth--;
      i++;
    }
    const inner = code.slice(startArgs, i - 1);
    const convertedInner = replaceCalls(inner, fnName, replacer);
    const args = splitTopLevelArgs(convertedInner);
    out += replacer(args);
    idx = i;
  }
  return out;
}

function promoteType(a: string, b: string): string {
  const rank: Record<string, number> = {
    int: 1,
    uint: 1,
    float: 2,
    ivec2: 3,
    vec2: 4,
    ivec3: 5,
    vec3: 6,
    ivec4: 7,
    vec4: 8,
    mat3: 9,
  };
  return (rank[a] || 0) >= (rank[b] || 0) ? a : b;
}

function inferExprType(
  expr: string,
  env: Map<string, string>,
  fnRet: Map<string, string>,
  paramTypes: Map<string, string>,
): string {
  const e = expr.trim();
  if (!e) return 'float';
  if (e.startsWith('(') && e.endsWith(')')) {
    let d = 0;
    let wraps = true;
    for (let i = 0; i < e.length - 1; i++) {
      if (e[i] === '(') d++;
      else if (e[i] === ')') d--;
      if (d === 0) {
        wraps = false;
        break;
      }
    }
    if (wraps) return inferExprType(e.slice(1, -1), env, fnRet, paramTypes);
  }
  if (e.startsWith('!')) return 'bool';
  if ((e.startsWith('-') || e.startsWith('+')) && !/^-[\d.]/.test(e)) {
    return inferExprType(e.slice(1), env, fnRet, paramTypes);
  }
  if (e.includes('?') && e.includes(':')) {
    const q = e.indexOf('?');
    const c = e.lastIndexOf(':');
    if (q > 0 && c > q) {
      const tBranch = inferExprType(e.slice(q + 1, c), env, fnRet, paramTypes);
      const fBranch = inferExprType(e.slice(c + 1), env, fnRet, paramTypes);
      return promoteType(tBranch, fBranch);
    }
  }
  if (/^-?\d+[ui]?$/.test(e) || /^0x[0-9a-fA-F]+u?$/.test(e)) {
    return e.endsWith('u') ? 'uint' : 'int';
  }
  if (/^-?(?:\d+\.\d*|\.\d+)(?:[eE][+-]?\d+)?f?$/.test(e)) return 'float';
  if (e === 'true' || e === 'false') return 'bool';

  if (/^[a-zA-Z_][a-zA-Z0-9_]*\.[a-zA-Z0-9_.]+$/.test(e)) {
    const parts = e.split('.');
    if (parts[0] === 'frame') {
      if (parts[1] === 'size') {
        if (parts.length === 2) return 'vec2';
        const swiz = parts[parts.length - 1];
        return swiz.length === 1 ? 'float' : `vec${swiz.length}`;
      }
      return 'float';
    }
    if (parts[0] === 'params') {
      const pt = paramTypes.get(parts[1]) || 'float';
      if (parts.length === 2) return pt;
      const swiz = parts[parts.length - 1];
      if (swiz.length === 1) return pt.startsWith('ivec') ? 'int' : 'float';
      return `vec${swiz.length}`;
    }
    const base = env.get(parts[0]);
    if (base) {
      const swiz = parts[parts.length - 1];
      if (/^[xyzwrgba]{1,4}$/.test(swiz)) {
        if (swiz.length === 1) return base.startsWith('ivec') ? 'int' : base.startsWith('uvec') ? 'uint' : 'float';
        return (base.startsWith('ivec') ? 'ivec' : 'vec') + swiz.length;
      }
      return base;
    }
    const swiz = parts[parts.length - 1];
    if (/^[xyzwrgba]{1,4}$/.test(swiz)) {
      return swiz.length === 1 ? 'float' : `vec${swiz.length}`;
    }
  }

  if (/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(e)) {
    return env.get(e) || 'float';
  }

  const callMatch = e.match(/^([a-zA-Z_][a-zA-Z0-9_]*)\s*\(([\s\S]*)\)$/);
  if (callMatch) {
    let depth = 0;
    let isSingleCall = true;
    const startP = e.indexOf('(');
    for (let i = startP; i < e.length - 1; i++) {
      if (e[i] === '(') depth++;
      else if (e[i] === ')') depth--;
      if (depth === 0) {
        isSingleCall = false;
        break;
      }
    }
    if (isSingleCall) {
      const fn = callMatch[1];
      const args = splitTopLevelArgs(callMatch[2]);
      if (
        fn === 'vec2' ||
        fn === 'vec3' ||
        fn === 'vec4' ||
        fn === 'ivec2' ||
        fn === 'ivec3' ||
        fn === 'ivec4' ||
        fn === 'mat3' ||
        fn === 'float' ||
        fn === 'int' ||
        fn === 'uint'
      ) {
        return fn;
      }
      if (fnRet.has(fn)) return fnRet.get(fn)!;
      if (['any', 'all', 'curve_is_straight'].includes(fn)) return 'bool';
      if (
        [
          'luma',
          'hash',
          'edge_at',
          'shadows',
          'highlights',
          'midtones',
          'hue_of',
          'chroma_of',
          'hue_mask',
          'skin_mask',
          'curve_at',
          'reveal_order',
          'length',
          'distance',
          'dot',
        ].includes(fn)
      ) {
        return 'float';
      }
      if (['texel', 'planckian'].includes(fn) || fn.endsWith('_texel')) return 'vec2';
      if (
        [
          'soften',
          'white_balance',
          'grade_wheels',
          'grade_curves',
          'wheel_hue',
          'exposure',
          'contrast',
          'saturation',
          'vibrance',
          's_curve',
          'fade',
          'lift_gamma_gain',
          'split_tone',
          'tint_midtones',
          'kelvin',
          'vignette',
          'mono',
          'matte',
          'film_curve',
          'hue_rotate',
          'hsl_band',
          'halation',
          'screen_blend',
          'grain_at',
          'to_display',
          'from_display',
          'to_log',
          'from_log',
          'lut',
          'look',
          'white_cones',
        ].includes(fn)
      ) {
        return 'vec3';
      }
      if (
        ['sample_tex', 'sample_premultiplied', 'from_at', 'to_at', 'textureLod', 'texelFetch', 'held'].includes(fn) ||
        fn.endsWith('_at')
      ) {
        return 'vec4';
      }
      if (fn === 'select' && args.length === 3) {
        return promoteType(
          inferExprType(args[0], env, fnRet, paramTypes),
          inferExprType(args[1], env, fnRet, paramTypes),
        );
      }
      if (args.length > 0) {
        let t = inferExprType(args[0], env, fnRet, paramTypes);
        for (let ai = 1; ai < args.length; ai++) {
          t = promoteType(t, inferExprType(args[ai], env, fnRet, paramTypes));
        }
        return t;
      }
      return 'float';
    }
  }

  const tokens: string[] = [];
  let depth = 0;
  let cur = '';
  for (let i = 0; i < e.length; i++) {
    const ch = e[i];
    if (ch === '(' || ch === '[') depth++;
    else if (ch === ')' || ch === ']') depth--;
    const isBinaryOp =
      ch === '*' ||
      ch === '/' ||
      ((ch === '+' || ch === '-') && cur.trim().length > 0 && !/[+\-*/(,?:]$/.test(cur.trim()));
    if (depth === 0 && isBinaryOp) {
      if (cur.trim()) tokens.push(cur.trim());
      cur = '';
    } else if (
      depth === 0 &&
      (e.slice(i, i + 2) === '==' ||
        e.slice(i, i + 2) === '!=' ||
        e.slice(i, i + 2) === '<=' ||
        e.slice(i, i + 2) === '>=' ||
        e.slice(i, i + 2) === '&&' ||
        e.slice(i, i + 2) === '||')
    ) {
      return 'bool';
    } else if (depth === 0 && (ch === '<' || ch === '>')) {
      return 'bool';
    } else {
      cur += ch;
    }
  }
  if (cur.trim()) tokens.push(cur.trim());
  if (tokens.length > 1) {
    let best = inferExprType(tokens[0], env, fnRet, paramTypes);
    for (let i = 1; i < tokens.length; i++) {
      best = promoteType(best, inferExprType(tokens[i], env, fnRet, paramTypes));
    }
    return best;
  }

  const swizEnd = e.match(/\)\.([xyzwrgba]{1,4})$/);
  if (swizEnd) {
    const s = swizEnd[1];
    return s.length === 1 ? 'float' : `vec${s.length}`;
  }
  return 'float';
}

const GLSL_RESERVED_IDENTIFIERS = new Set([
  'out',
  'in',
  'inout',
  'half',
  'flat',
  'smooth',
  'sample',
  'filter',
  'input',
  'output',
  'active',
  'common',
  'partition',
  'patch',
  'resource',
  'subroutine',
  'fixed',
  'long',
  'short',
  'unsigned',
  'superp',
  'hvec2',
  'hvec3',
  'hvec4',
  'fvec2',
  'fvec3',
  'fvec4',
  'centroid',
  'noperspective',
  'invariant',
  'precise',
  'lowp',
  'mediump',
  'highp',
  'precision',
  'sizeof',
  'cast',
  'namespace',
  'using',
  'class',
  'union',
  'enum',
  'typedef',
  'template',
  'this',
  'packed',
  'goto',
  'inline',
  'noinline',
  'volatile',
  'public',
  'static',
  'extern',
  'external',
  'interface',
  'asm',
]);

const GLSL_SHADOWABLE_GLOBALS = new Set([
  'screen_blend',
  'saturation',
  'vibrance',
  'contrast',
  's_curve',
  'fade',
  'lift_gamma_gain',
  'shadows',
  'highlights',
  'midtones',
  'split_tone',
  'tint_midtones',
  'kelvin',
  'white_balance',
  'vignette',
  'mono',
  'matte',
  'film_curve',
  'hue_rotate',
  'hue_of',
  'chroma_of',
  'hue_mask',
  'skin_mask',
  'hsl_band',
  'halation',
  'soften',
  'grain_at',
  'edge_at',
  'exposure',
  'planckian',
  'white_cones',
  'wheel_hue',
  'grade_wheels',
  'curve_at',
  'curve_is_straight',
  'grade_curves',
  'luma',
  'hash',
  'to_display',
  'from_display',
  'to_log',
  'from_log',
  'lut',
  'look',
  'reveal_order',
  'held',
  'srgb_to_linear_4',
  'into_space',
  'sample_tex',
  'sample_premultiplied',
  'from_at',
  'to_at',
  'texel',
  'step',
  'length',
  'distance',
  'dot',
  'mix',
  'clamp',
  'min',
  'max',
  'smoothstep',
  'pow',
  'sin',
  'cos',
  'atan',
  'floor',
  'ceil',
  'round',
  'abs',
  'sign',
  'fract',
  'mod',
  'exp',
  'exp2',
  'log',
  'log2',
  'sqrt',
  'normalize',
  'reflect',
  'refract',
]);

function safeGlslIdent(name: string): string {
  return GLSL_RESERVED_IDENTIFIERS.has(name) ? `_v_${name}` : name;
}

function safeLocalGlslIdent(name: string, fnRet: Map<string, string>): string {
  if (GLSL_RESERVED_IDENTIFIERS.has(name) || fnRet.has(name) || GLSL_SHADOWABLE_GLOBALS.has(name)) {
    return `_v_${name}`;
  }
  return name;
}

function applyIdentRenames(code: string, renames: Map<string, string>): string {
  if (renames.size === 0) return code;
  let result = code;
  for (const [orig, safe] of renames.entries()) {
    const re = new RegExp(`(?<![.\\w])${orig}\\b(?!\\s*\\()`, 'g');
    result = result.replace(re, safe);
  }
  return result;
}

function isVectorComparison(
  cond: string,
  env: Map<string, string>,
  fnRet: Map<string, string>,
  paramTypes: Map<string, string>,
): boolean {
  const cmp = splitTopLevelComparison(cond);
  if (!cmp) return false;
  const lt = inferExprType(cmp.lhs, env, fnRet, paramTypes);
  const rt = inferExprType(cmp.rhs, env, fnRet, paramTypes);
  const isVec = (t: string) =>
    t.startsWith('vec') || t.startsWith('ivec') || t.startsWith('uvec') || t.startsWith('bvec');
  return isVec(lt) || isVec(rt);
}

function resolveSelectAndVectorBools(
  expr: string,
  env: Map<string, string>,
  fnRet: Map<string, string>,
  paramTypes: Map<string, string>,
): string {
  let out = replaceCalls(expr, 'select', (args) => {
    if (args.length === 3) {
      const [falseVal, trueVal, cond] = args;
      if (isVectorComparison(cond, env, fnRet, paramTypes)) {
        const bvec = toGlslVectorBvec(cond);
        if (bvec) return `mix(${falseVal}, ${trueVal}, ${bvec})`;
      }
      return `((${cond}) ? (${trueVal}) : (${falseVal}))`;
    }
    return `select(${args.join(', ')})`;
  });
  out = replaceCalls(out, 'any', (args) => {
    const arg = args[0] || '';
    const bvec = toGlslVectorBvec(arg);
    if (bvec) return `any(${bvec})`;
    return `any(${arg})`;
  });
  out = replaceCalls(out, 'all', (args) => {
    const arg = args[0] || '';
    const bvec = toGlslVectorBvec(arg);
    if (bvec) return `all(${bvec})`;
    return `all(${arg})`;
  });
  out = replaceCalls(out, 'pow', (args) => {
    if (args.length === 2) {
      const exp = args[1].trim();
      if (exp === '2.0') {
        return `pow(abs(${args[0]}), 2.0)`;
      }
    }
    return `pow(${args.join(', ')})`;
  });
  return out;
}

function convertBlock(
  body: string,
  parentEnv: Map<string, string>,
  fnRet: Map<string, string>,
  paramTypes: Map<string, string>,
  initialRenames?: Map<string, string>,
): string {
  const env = new Map(parentEnv);
  let out = '';
  let i = 0;
  const scopeStack: Map<string, string>[] = [env];
  const renameStack: Map<string, string>[] = [new Map(initialRenames ?? [])];
  const currentEnv = () => scopeStack[scopeStack.length - 1];
  const currentRenames = () => renameStack[renameStack.length - 1];

  while (i < body.length) {
    const slice = body.slice(i);
    const forMatch = slice.match(
      /^for\s*\(\s*var\s+([a-zA-Z_][a-zA-Z0-9_]*)(?:\s*:\s*([a-zA-Z0-9_<>]+))?\s*=\s*([^;]+);([^;]+);([^)]+)\)/,
    );
    if (forMatch && (i === 0 || !/[a-zA-Z0-9_]/.test(body[i - 1]))) {
      const rawVarName = forMatch[1];
      const varName = safeLocalGlslIdent(rawVarName, fnRet);
      if (varName !== rawVarName) currentRenames().set(rawVarName, varName);
      const initExpr = resolveSelectAndVectorBools(
        applyIdentRenames(forMatch[3].trim(), currentRenames()),
        currentEnv(),
        fnRet,
        paramTypes,
      );
      const condExpr = resolveSelectAndVectorBools(
        applyIdentRenames(forMatch[4].trim(), currentRenames()),
        currentEnv(),
        fnRet,
        paramTypes,
      );
      const stepExpr = resolveSelectAndVectorBools(
        applyIdentRenames(forMatch[5].trim(), currentRenames()),
        currentEnv(),
        fnRet,
        paramTypes,
      );
      const explicit = forMatch[2]
        ? mapWgslType(forMatch[2]).base
        : inferExprType(initExpr, currentEnv(), fnRet, paramTypes);
      currentEnv().set(varName, explicit);
      if (varName !== rawVarName) currentEnv().set(rawVarName, explicit);
      out += `for (${explicit} ${varName} = ${initExpr}; ${condExpr}; ${stepExpr})`;
      i += forMatch[0].length;
      continue;
    }

    const declMatch = slice.match(
      /^(let|var)\s+([a-zA-Z_][a-zA-Z0-9_]*)(?:\s*:\s*([a-zA-Z0-9_<>,\s]+))?(?:\s*=\s*([^;]+))?\s*;/,
    );
    if (declMatch && (i === 0 || !/[a-zA-Z0-9_]/.test(body[i - 1]))) {
      const rawName = declMatch[2];
      const name = safeLocalGlslIdent(rawName, fnRet);
      const explicit = declMatch[3] ? mapWgslType(declMatch[3]) : null;
      const rawInit = declMatch[4]?.trim();
      const renamedInit = rawInit ? applyIdentRenames(rawInit, currentRenames()) : undefined;
      const init = renamedInit
        ? resolveSelectAndVectorBools(renamedInit, currentEnv(), fnRet, paramTypes)
        : undefined;
      const typ = explicit ? explicit.base : init ? inferExprType(init, currentEnv(), fnRet, paramTypes) : 'float';
      if (name !== rawName) currentRenames().set(rawName, name);
      currentEnv().set(name, typ);
      if (name !== rawName) currentEnv().set(rawName, typ);
      if (init) {
        out += `${typ} ${name} = ${init};`;
      } else {
        out += `${typ} ${name};`;
      }
      i += declMatch[0].length;
      continue;
    }

    const ch = body[i];
    if (ch === '{') {
      scopeStack.push(new Map(currentEnv()));
      renameStack.push(new Map(currentRenames()));
      out += ch;
      i++;
      continue;
    }
    if (ch === '}') {
      if (scopeStack.length > 1) scopeStack.pop();
      if (renameStack.length > 1) renameStack.pop();
      out += ch;
      i++;
      continue;
    }

    if (/[a-zA-Z_]/.test(ch) && (i === 0 || !/[a-zA-Z0-9_.]/.test(body[i - 1]))) {
      const callMatch = slice.match(/^(select|any|all|pow)\s*\(/);
      if (callMatch) {
        const startArgs = callMatch[0].length;
        let d = 1;
        let k = startArgs;
        while (k < slice.length && d > 0) {
          if (slice[k] === '(') d++;
          else if (slice[k] === ')') d--;
          k++;
        }
        const rawCall = slice.slice(0, k);
        const renamedCall = applyIdentRenames(rawCall, currentRenames());
        out += resolveSelectAndVectorBools(renamedCall, currentEnv(), fnRet, paramTypes);
        i += k;
        continue;
      }

      const idMatch = slice.match(/^([a-zA-Z_][a-zA-Z0-9_]*)/);
      if (idMatch) {
        const word = idMatch[1];
        const after = slice.slice(word.length);
        const mapped = currentRenames().get(word);
        if (mapped && !/^\s*\(/.test(after)) {
          out += mapped;
          i += word.length;
          continue;
        }
        out += word;
        i += word.length;
        continue;
      }
    }

    out += ch;
    i++;
  }
  return out;
}

function splitTopLevelComparison(cond: string): { lhs: string; op: string; rhs: string } | null {
  let depth = 0;
  for (let i = 0; i < cond.length; i++) {
    const ch = cond[i];
    if (ch === '(' || ch === '[') depth++;
    else if (ch === ')' || ch === ']') depth--;
    else if (depth === 0) {
      const two = cond.slice(i, i + 2);
      if (two === '>=' || two === '<=' || two === '==' || two === '!=') {
        return { lhs: cond.slice(0, i).trim(), op: two, rhs: cond.slice(i + 2).trim() };
      }
      if (ch === '>' || ch === '<') {
        return { lhs: cond.slice(0, i).trim(), op: ch, rhs: cond.slice(i + 1).trim() };
      }
    }
  }
  return null;
}

function toGlslVectorBvec(cond: string): string | null {
  const cmp = splitTopLevelComparison(cond);
  if (!cmp) return null;
  const fnMap: Record<string, string> = {
    '>=': 'greaterThanEqual',
    '<=': 'lessThanEqual',
    '>': 'greaterThan',
    '<': 'lessThan',
    '==': 'equal',
    '!=': 'notEqual',
  };
  return `${fnMap[cmp.op]}(${cmp.lhs}, ${cmp.rhs})`;
}

function convertWgslBodyToGlsl(
  rawWgsl: string,
  pkg: EffectPackage,
  passTargets: string[],
): { glsl: string; hasParamsStruct: boolean; paramTypes: Map<string, string> } {
  let src = rawWgsl
    .replace(/\/\/[^\n]*/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '');

  const paramTypes = new Map<string, string>();
  const paramDecls: string[] = [];
  let hasParamsStruct = false;
  src = src.replace(/struct\s+Params\s*\{([\s\S]*?)\}\s*;?/g, (_, body: string) => {
    hasParamsStruct = true;
    const fields = splitTopLevelArgs(body.replace(/[;\n]/g, ','));
    for (const f of fields) {
      const m = f.match(/^([a-zA-Z_][a-zA-Z0-9_]*)\s*:\s*(.+)$/);
      if (m) {
        const mapped = mapWgslType(m[2]);
        paramTypes.set(m[1], mapped.arrayLen ? `${mapped.base}[${mapped.arrayLen}]` : mapped.base);
        paramDecls.push(
          mapped.arrayLen
            ? `  ${mapped.base} ${m[1]}[${mapped.arrayLen}];`
            : `  ${mapped.base} ${m[1]};`,
        );
      }
    }
    return '';
  });

  for (const p of pkg.params) {
    if (!paramTypes.has(p.key)) {
      if (p.type === 'wheel') paramTypes.set(p.key, 'vec3');
      else if (p.type === 'curve') paramTypes.set(p.key, 'vec4[8]');
      else if (p.type === 'color') paramTypes.set(p.key, 'vec4');
      else paramTypes.set(p.key, 'float');
    }
  }

  src = src
    .replace(/\bvec2<f32>/g, 'vec2')
    .replace(/\bvec3<f32>/g, 'vec3')
    .replace(/\bvec4<f32>/g, 'vec4')
    .replace(/\bvec2<i32>/g, 'ivec2')
    .replace(/\bvec3<i32>/g, 'ivec3')
    .replace(/\bvec4<i32>/g, 'ivec4')
    .replace(/\bvec2<u32>/g, 'uvec2')
    .replace(/\bmat3x3<f32>/g, 'mat3')
    .replace(/\bf32\s*\(/g, 'float(')
    .replace(/\bi32\s*\(/g, 'int(')
    .replace(/\bu32\s*\(/g, 'uint(')
    .replace(/\batan2\s*\(/g, 'atan(')
    .replace(/\bsample\s*\(/g, 'sample_tex(')
    .replace(/\bbitcast<u32>\s*\(/g, 'floatBitsToUint(');

  src = src.replace(/\bfn\s+screen\s*\(/g, 'fn screen_blend(');
  if (src.includes('fn screen_blend(')) {
    src = src.replace(/\bfn\s+screen_blend\s*\(/g, 'fn local_screen_blend(');
    src = src.replace(/\bscreen\s*\(/g, 'local_screen_blend(');
  } else {
    src = src.replace(/\bscreen\s*\(/g, 'screen_blend(');
  }

  src = replaceCalls(src, 'textureSampleLevel', (args) => {
    const tex =
      args[0] === 'source'
        ? 'u_source'
        : args[0] === 'from_texture'
          ? 'u_from'
          : args[0] === 'to_texture'
            ? 'u_to'
            : args[0];
    return `textureLod(${tex}, ${args[2]}, ${args[3] ?? '0.0'})`;
  });
  src = replaceCalls(src, 'textureLoad', (args) => {
    const tex = args[0] === 'source' ? 'u_source' : args[0];
    return `texelFetch(${tex}, ${args[1]}, ${args[2] ?? '0'})`;
  });

  const fnRet = new Map<string, string>();
  for (const m of src.matchAll(/\bfn\s+([a-zA-Z_][a-zA-Z0-9_]*)\s*\(([^)]*)\)\s*(?:->\s*([a-zA-Z0-9_<>,\s]+))?\s*\{/g)) {
    const ret = m[3] ? mapWgslType(m[3]).base : 'void';
    fnRet.set(m[1], ret);
  }

  src = src.replace(/\bconst\s+([a-zA-Z_][a-zA-Z0-9_]*)\s*:\s*([^=]+)=\s*([^;]+);/g, (_, name, type, val) => {
    const mapped = mapWgslType(type);
    return `const ${mapped.base} ${safeGlslIdent(name)} = ${val.trim()};`;
  });

  let result = '';
  const prototypes: string[] = [];
  let cursor = 0;
  const fnRe = /\bfn\s+([a-zA-Z_][a-zA-Z0-9_]*)\s*\(([^)]*)\)\s*(?:->\s*([a-zA-Z0-9_<>,\s]+))?\s*\{/g;
  while (true) {
    fnRe.lastIndex = cursor;
    const m = fnRe.exec(src);
    if (!m) {
      result += src.slice(cursor);
      break;
    }
    result += src.slice(cursor, m.index);
    const fnName = m[1];
    const rawParams = m[2].trim();
    const retType = m[3] ? mapWgslType(m[3]).base : 'void';
    const env = new Map<string, string>();
    const paramRenames = new Map<string, string>();
    const glslParams: string[] = [];
    if (rawParams) {
      for (const p of splitTopLevelArgs(rawParams)) {
        const pm = p.match(/^([a-zA-Z_][a-zA-Z0-9_]*)\s*:\s*(.+)$/);
        if (pm) {
          const rawPName = pm[1];
          const pName = safeLocalGlslIdent(rawPName, fnRet);
          if (pName !== rawPName) paramRenames.set(rawPName, pName);
          const mapped = mapWgslType(pm[2]);
          if (mapped.arrayLen) {
            glslParams.push(`${mapped.base} ${pName}[${mapped.arrayLen}]`);
            env.set(pName, `${mapped.base}[${mapped.arrayLen}]`);
            if (pName !== rawPName) env.set(rawPName, `${mapped.base}[${mapped.arrayLen}]`);
          } else {
            glslParams.push(`${mapped.base} ${pName}`);
            env.set(pName, mapped.base);
            if (pName !== rawPName) env.set(rawPName, mapped.base);
          }
        }
      }
    }

    const bodyStart = m.index + m[0].length;
    let depth = 1;
    let i = bodyStart;
    while (i < src.length && depth > 0) {
      if (src[i] === '{') depth++;
      else if (src[i] === '}') depth--;
      i++;
    }
    const body = src.slice(bodyStart, i - 1);
    const convertedBody = convertBlock(body, env, fnRet, paramTypes, paramRenames);
    const sig = `${retType} ${fnName}(${glslParams.join(', ')})`;
    prototypes.push(`${sig};`);
    result += `${sig} {\n${convertedBody}\n}`;
    cursor = i;
  }

  const passDecls = passTargets
    .map(
      (t) =>
        `uniform sampler2D u_pass_${t};\nuniform vec2 u_pass_${t}_texel;\nvec4 ${t}_at(vec2 uv) { return textureLod(u_pass_${t}, uv, 0.0); }\nvec2 ${t}_texel() { return u_pass_${t}_texel; }\n`,
    )
    .join('\n');

  const structBlock =
    hasParamsStruct && paramDecls.length > 0
      ? `struct Params {\n${paramDecls.join('\n')}\n};\nParams params;\n`
      : '';

  const protoBlock = prototypes.length > 0 ? `${prototypes.join('\n')}\n` : '';

  return {
    glsl: `${passDecls}\n${structBlock}\n${protoBlock}${result}`,
    hasParamsStruct: hasParamsStruct && paramDecls.length > 0,
    paramTypes,
  };
}

export interface CompiledPassSource {
  target: string;
  fragmentShader: string;
  shrink?: [string, string];
}

export interface CompiledPackageShaders {
  passes: CompiledPassSource[];
  uniformParams: Array<{ key: string; glslType: string }>;
}

export function transpilePackageToGlsl(pkg: EffectPackage): CompiledPackageShaders {
  const passTargets = pkg.passes.map((p) => p.target);
  const { glsl: convertedUserCode, hasParamsStruct, paramTypes } = convertWgslBodyToGlsl(
    pkg.wgsl,
    pkg,
    passTargets,
  );

  const uniformDecls: string[] = [];
  const uniformParams: Array<{ key: string; glslType: string }> = [];
  const paramAssignments: string[] = [];

  for (const [key, glslType] of paramTypes.entries()) {
    uniformParams.push({ key, glslType });
    if (glslType.endsWith('[8]')) {
      const base = glslType.slice(0, -3);
      uniformDecls.push(`uniform ${base} u_p_${key}[8];`);
      if (hasParamsStruct) {
        for (let k = 0; k < 8; k++) {
          paramAssignments.push(`  params.${key}[${k}] = u_p_${key}[${k}];`);
        }
      }
    } else {
      uniformDecls.push(`uniform ${glslType} u_p_${key};`);
      if (hasParamsStruct) {
        paramAssignments.push(`  params.${key} = u_p_${key};`);
      }
    }
  }

  const spaceSample =
    pkg.kind === 'transition'
      ? GLSL_TRANSITION_SAMPLE
      : pkg.space === 'display'
        ? GLSL_EFFECT_SAMPLE_DISPLAY
        : GLSL_EFFECT_SAMPLE_LINEAR;

  const helpers = pkg.space === 'display' ? GLSL_DISPLAY_HELPERS : GLSL_LINEAR_HELPERS;

  const commonHeader = `#version 300 es
${GLSL_LIBRARY}
${spaceSample}
${helpers}
${uniformDecls.join('\n')}
${convertedUserCode}
`;

  const initFrameAndParams = `  frame.size = u_size;
  frame.time = u_time;
  frame.intensity = u_intensity;
  frame.clip_time = u_clip_time;
  frame.progress = u_progress;
${paramAssignments.join('\n')}`;

  const passes: CompiledPassSource[] = [];

  for (const pass of pkg.passes) {
    passes.push({
      target: pass.target,
      shrink: pass.shrink,
      fragmentShader: `${commonHeader}
void main() {
${initFrameAndParams}
  fragColor = ${pass.target}(v_uv);
}
`,
    });
  }

  let mainOutputExpr = '';
  if (pkg.kind === 'transition') {
    mainOutputExpr = `
  vec4 outc = transition(v_uv, frame.progress);
  fragColor = vec4(to_display(max(outc.rgb, vec3(0.0))), clamp(outc.a, 0.0, 1.0));`;
  } else if (pkg.space === 'display') {
    mainOutputExpr = `
  vec4 base = textureLod(u_source, v_uv, 0.0);
  vec4 treated = effect(v_uv);
  vec4 base_lin = vec4(from_display(base.rgb), base.a);
  vec4 treated_lin = vec4(from_display(treated.rgb), treated.a);
  vec4 mixed_lin = held(mix(base_lin, treated_lin, clamp(frame.intensity, 0.0, 1.0)));
  fragColor = vec4(to_display(max(mixed_lin.rgb, vec3(0.0))), clamp(mixed_lin.a, 0.0, 1.0));`;
  } else {
    mainOutputExpr = `
  vec4 base = sample_tex(v_uv);
  vec4 treated = effect(v_uv);
  vec4 mixed_lin = held(mix(base, treated, clamp(frame.intensity, 0.0, 1.0)));
  fragColor = vec4(to_display(max(mixed_lin.rgb, vec3(0.0))), clamp(mixed_lin.a, 0.0, 1.0));`;
  }

  passes.push({
    target: 'effect',
    fragmentShader: `${commonHeader}
void main() {
${initFrameAndParams}
${mainOutputExpr}
}
`,
  });

  return { passes, uniformParams };
}
