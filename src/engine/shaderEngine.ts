import type { AppliedLayer, EffectPackage, TransitionConfig } from '../types/effects';
import { transpilePackageToGlsl } from './wgslToGlsl';
import { resolveLutBytes, type ClipLutSpec } from '../utils/lutParser';
import { evaluateShrink, packCurveUniform, uintToRgbaFloats, type CurvePoint } from '../utils/sampleMedia';

const VERTEX_OFFSCREEN = `#version 300 es
in vec2 a_pos;
out vec2 v_uv;
void main() {
  gl_Position = vec4(a_pos, 0.0, 1.0);
  v_uv = a_pos * 0.5 + 0.5;
}
`;

const VERTEX_SCREEN = `#version 300 es
in vec2 a_pos;
out vec2 v_uv;
void main() {
  gl_Position = vec4(a_pos, 0.0, 1.0);
  v_uv = vec2(a_pos.x * 0.5 + 0.5, 0.5 - a_pos.y * 0.5);
}
`;

const FRAGMENT_BLIT = `#version 300 es
precision highp float;
uniform sampler2D u_tex_a;
uniform sampler2D u_tex_b;
uniform float u_compare_split;
uniform int u_compare_enabled;
in vec2 v_uv;
out vec4 fragColor;

void main() {
  vec4 processed = textureLod(u_tex_b, v_uv, 0.0);
  if (u_compare_enabled == 1) {
    vec4 original = textureLod(u_tex_a, v_uv, 0.0);
    if (v_uv.x < u_compare_split) {
      fragColor = original;
      return;
    }
    if (abs(v_uv.x - u_compare_split) < 0.0025) {
      fragColor = vec4(0.796, 0.961, 0.247, 1.0);
      return;
    }
  }
  fragColor = processed;
}
`;

const FRAGMENT_OPTICAL_FLOW = `#version 300 es
precision highp float;
uniform sampler2D u_tex_a;
uniform sampler2D u_tex_b;
uniform float u_alpha;
uniform vec2 u_texel;
uniform vec4 u_rect;
uniform int u_clear_bg;
in vec2 v_uv;
out vec4 fragColor;

float patchSad(vec2 uvA, vec2 uvB) {
  vec2 d = u_texel * 1.5;
  vec3 c0 = abs(textureLod(u_tex_a, clamp(uvA, 0.0, 1.0), 0.0).rgb - textureLod(u_tex_b, clamp(uvB, 0.0, 1.0), 0.0).rgb);
  vec3 c1 = abs(textureLod(u_tex_a, clamp(uvA + vec2(-d.x, -d.y), 0.0, 1.0), 0.0).rgb - textureLod(u_tex_b, clamp(uvB + vec2(-d.x, -d.y), 0.0, 1.0), 0.0).rgb);
  vec3 c2 = abs(textureLod(u_tex_a, clamp(uvA + vec2( d.x, -d.y), 0.0, 1.0), 0.0).rgb - textureLod(u_tex_b, clamp(uvB + vec2( d.x, -d.y), 0.0, 1.0), 0.0).rgb);
  vec3 c3 = abs(textureLod(u_tex_a, clamp(uvA + vec2(-d.x,  d.y), 0.0, 1.0), 0.0).rgb - textureLod(u_tex_b, clamp(uvB + vec2(-d.x,  d.y), 0.0, 1.0), 0.0).rgb);
  vec3 c4 = abs(textureLod(u_tex_a, clamp(uvA + vec2( d.x,  d.y), 0.0, 1.0), 0.0).rgb - textureLod(u_tex_b, clamp(uvB + vec2( d.x,  d.y), 0.0, 1.0), 0.0).rgb);
  vec3 sum = c0 * 1.4 + c1 + c2 + c3 + c4;
  return dot(sum, vec3(0.32, 0.46, 0.22)) / 5.4;
}

void main() {
  vec2 muv = (v_uv - u_rect.xy) / max(u_rect.zw, vec2(1e-5));
  if (muv.x < 0.0 || muv.x > 1.0 || muv.y < 0.0 || muv.y > 1.0) {
    fragColor = (u_clear_bg == 1) ? vec4(0.0, 0.0, 0.0, 1.0) : vec4(0.0);
    return;
  }

  vec2 bestVec = vec2(0.0);
  float bestErr = patchSad(muv, muv) * 0.985;

  // Coarse 5x5 search (+/- 12 texels)
  for (int dy = -2; dy <= 2; dy++) {
    for (int dx = -2; dx <= 2; dx++) {
      if (dx == 0 && dy == 0) continue;
      vec2 cand = vec2(float(dx), float(dy)) * 6.0 * u_texel;
      float err = patchSad(muv - cand * u_alpha, muv + cand * (1.0 - u_alpha));
      if (err < bestErr) {
        bestErr = err;
        bestVec = cand;
      }
    }
  }

  // Fine 3x3 refinement (+/- 2.2 texels)
  vec2 coarseVec = bestVec;
  for (int dy = -1; dy <= 1; dy++) {
    for (int dx = -1; dx <= 1; dx++) {
      if (dx == 0 && dy == 0) continue;
      vec2 cand = coarseVec + vec2(float(dx), float(dy)) * 2.2 * u_texel;
      float err = patchSad(muv - cand * u_alpha, muv + cand * (1.0 - u_alpha));
      if (err < bestErr) {
        bestErr = err;
        bestVec = cand;
      }
    }
  }

  // Sub-pixel 3x3 refinement (+/- 0.75 texels)
  vec2 fineVec = bestVec;
  for (int dy = -1; dy <= 1; dy++) {
    for (int dx = -1; dx <= 1; dx++) {
      if (dx == 0 && dy == 0) continue;
      vec2 cand = fineVec + vec2(float(dx), float(dy)) * 0.75 * u_texel;
      float err = patchSad(muv - cand * u_alpha, muv + cand * (1.0 - u_alpha));
      if (err < bestErr) {
        bestErr = err;
        bestVec = cand;
      }
    }
  }

  vec4 warpA = textureLod(u_tex_a, clamp(muv - bestVec * u_alpha, 0.0, 1.0), 0.0);
  vec4 warpB = textureLod(u_tex_b, clamp(muv + bestVec * (1.0 - u_alpha), 0.0, 1.0), 0.0);
  vec4 warped = mix(warpA, warpB, u_alpha);

  vec4 staticA = textureLod(u_tex_a, clamp(muv, 0.0, 1.0), 0.0);
  vec4 staticB = textureLod(u_tex_b, clamp(muv, 0.0, 1.0), 0.0);
  vec4 blended = mix(staticA, staticB, u_alpha);

  // Occlusion / scene-cut confidence guard: smoothly blend back if block match diverges
  float conf = 1.0 - smoothstep(0.06, 0.22, bestErr);
  fragColor = mix(blended, warped, conf);
}
`;

const FRAGMENT_GRADE = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler3D;

uniform sampler2D u_source;
uniform sampler3D u_lut_tex;
uniform vec4 u_rect;
uniform int u_apply_rect;
uniform int u_clear_bg;

uniform float u_brightness;
uniform float u_contrast;
uniform float u_saturation;
uniform float u_hue_rad;
uniform float u_exposure;
uniform float u_temperature;
uniform float u_tint;

uniform vec3 u_wheel_shadows;
uniform vec3 u_wheel_midtones;
uniform vec3 u_wheel_highlights;

uniform vec4 u_curve_luma[8];
uniform vec4 u_curve_red[8];
uniform vec4 u_curve_green[8];
uniform vec4 u_curve_blue[8];

uniform int u_lut_enabled;
uniform float u_lut_intensity;
uniform float u_lut_size;
uniform int u_lut_placement;

in vec2 v_uv;
out vec4 fragColor;

float gradeLuma(vec3 rgb) {
  return dot(rgb, vec3(0.2126, 0.7152, 0.0722));
}

vec3 applyHueRotate(vec3 col, float angleRad) {
  float c = cos(angleRad);
  float s = sin(angleRad);
  mat3 m = mat3(
    0.213 + c * 0.787 - s * 0.213, 0.213 - c * 0.213 + s * 0.143, 0.213 - c * 0.213 - s * 0.787,
    0.715 - c * 0.715 - s * 0.715, 0.715 + c * 0.285 + s * 0.140, 0.715 - c * 0.715 + s * 0.715,
    0.072 - c * 0.072 + s * 0.928, 0.072 - c * 0.072 - s * 0.283, 0.072 + c * 0.928 + s * 0.072
  );
  return m * col;
}

vec3 wheelHue(vec3 wheel) {
  float reach = min(length(wheel.xy), 1.0);
  if (reach < 1e-5) return vec3(0.0);
  float turn = fract(atan(wheel.x, wheel.y) / 6.28318530718 + 1.0);
  vec3 hue = clamp(abs(fract(vec3(turn) + vec3(1.0, 2.0 / 3.0, 1.0 / 3.0)) * 6.0 - vec3(3.0)) - vec3(1.0), vec3(0.0), vec3(1.0));
  vec3 chroma = hue - vec3(gradeLuma(hue));
  return chroma / max(max(abs(chroma.r), abs(chroma.g)), abs(chroma.b)) * reach;
}

vec3 applyWheels(vec3 level, vec3 lift, vec3 gammaW, vec3 gain) {
  if (lift == vec3(0.0) && gammaW == vec3(0.0) && gain == vec3(0.0)) return level;
  vec3 black = wheelHue(lift) * 0.25 + vec3(lift.z * 0.45);
  vec3 bend = wheelHue(gammaW) * 0.5 + vec3(gammaW.z);
  vec3 scale = wheelHue(gain) * 0.5 + vec3(gain.z);
  vec3 lin = pow(max(level, vec3(0.0)), vec3(2.2));
  vec3 below = min(lin, vec3(1.0));
  vec3 graded = below + black * (vec3(1.0) - below);
  graded = max(graded, vec3(0.0));
  if (bend != vec3(0.0)) {
    graded = pow(max(graded, vec3(1e-5)), exp2(-bend));
  }
  lin = (graded + (lin - below)) * exp2(scale);
  return pow(clamp(lin, vec3(0.0), vec3(1.0)), vec3(1.0 / 2.2));
}

float evalCurveAt(vec4 points[8], float level) {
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
  return clamp(y + (level - inside), 0.0, 1.0);
}

bool curveIsIdentity(vec4 curve[8]) {
  return curve[0].w < 2.5 && length(curve[0].xy) < 1e-4 && length(curve[1].xy - vec2(1.0)) < 1e-4;
}

vec3 applyCurves(vec3 rgb) {
  bool noLuma = curveIsIdentity(u_curve_luma);
  bool noR = curveIsIdentity(u_curve_red);
  bool noG = curveIsIdentity(u_curve_green);
  bool noB = curveIsIdentity(u_curve_blue);
  if (noLuma && noR && noG && noB) return rgb;
  vec3 c = rgb;
  if (!noLuma) {
    float y = gradeLuma(c);
    float moved = evalCurveAt(u_curve_luma, y);
    c = y > 1e-4 ? clamp(c * (moved / y), 0.0, 1.0) : clamp(c + vec3(moved - y), 0.0, 1.0);
  }
  return vec3(
    noR ? c.r : evalCurveAt(u_curve_red, c.r),
    noG ? c.g : evalCurveAt(u_curve_green, c.g),
    noB ? c.b : evalCurveAt(u_curve_blue, c.b)
  );
}

vec3 apply3dLut(vec3 rgb) {
  if (u_lut_enabled == 0 || u_lut_intensity <= 0.001 || u_lut_size < 2.0) return rgb;
  vec3 clamped = clamp(rgb, vec3(0.0), vec3(1.0));
  vec3 coord = (clamped * (u_lut_size - 1.0) + 0.5) / u_lut_size;
  vec3 mapped = textureLod(u_lut_tex, coord, 0.0).rgb;
  return mix(clamped, mapped, clamp(u_lut_intensity, 0.0, 1.0));
}

void main() {
  vec2 muv = (v_uv - u_rect.xy) / max(u_rect.zw, vec2(1e-5));
  if (muv.x < 0.0 || muv.x > 1.0 || muv.y < 0.0 || muv.y > 1.0) {
    fragColor = (u_clear_bg == 1) ? vec4(0.0, 0.0, 0.0, 1.0) : vec4(0.0);
    return;
  }

  vec2 sampleUv = (u_apply_rect == 1) ? muv : v_uv;
  vec4 col = textureLod(u_source, clamp(sampleUv, 0.0, 1.0), 0.0);
  vec3 rgb = col.rgb;

  if (u_lut_placement == 0) {
    rgb = apply3dLut(rgb);
  }

  if (abs(u_exposure) > 0.001) {
    rgb *= exp2(u_exposure);
  }
  if (abs(u_temperature) > 0.001 || abs(u_tint) > 0.001) {
    vec3 wb = vec3(
      1.0 + u_temperature * 0.18 + u_tint * 0.07,
      1.0 - u_tint * 0.14,
      1.0 - u_temperature * 0.18 + u_tint * 0.07
    );
    rgb = clamp(rgb * max(wb, vec3(0.35)), 0.0, 1.0);
  }

  rgb *= u_brightness;
  rgb = (rgb - 0.5) * u_contrast + 0.5;
  float lum = gradeLuma(rgb);
  rgb = mix(vec3(lum), rgb, u_saturation);
  if (abs(u_hue_rad) > 0.001) {
    rgb = applyHueRotate(rgb, u_hue_rad);
  }
  rgb = clamp(rgb, 0.0, 1.0);

  rgb = applyWheels(rgb, u_wheel_shadows, u_wheel_midtones, u_wheel_highlights);
  rgb = applyCurves(rgb);

  if (u_lut_placement == 1) {
    rgb = apply3dLut(rgb);
  }

  fragColor = vec4(clamp(rgb, 0.0, 1.0), col.a);
}
`;

export interface GpuColorParams {
  brightness: number;
  contrast: number;
  saturation: number;
  hue: number;
  exposure?: number;
  temperature?: number;
  tint?: number;
  shadows?: { x: number; y: number; m: number };
  midtones?: { x: number; y: number; m: number };
  highlights?: { x: number; y: number; m: number };
  curves?: {
    luma?: CurvePoint[];
    red?: CurvePoint[];
    green?: CurvePoint[];
    blue?: CurvePoint[];
  };
  lut?: ClipLutSpec;
}

export interface GpuMediaSource {
  primary: TexImageSource;
  secondary?: TexImageSource | null;
  blendAlpha?: number;
  sw: number;
  sh: number;
}

interface CompiledPassProgram {
  target: string;
  shrink?: [string, string];
  program: WebGLProgram;
}

interface CompiledPackagePrograms {
  passes: CompiledPassProgram[];
  uniformParams: Array<{ key: string; glslType: string }>;
  failedError?: string;
}

interface RenderTarget {
  fbo: WebGLFramebuffer;
  tex: WebGLTexture;
  width: number;
  height: number;
}

export class ConcatShaderEngine {
  private gl: WebGL2RenderingContext;
  private quadVao: WebGLVertexArrayObject;
  private quadBuf: WebGLBuffer;
  private vsOffscreen: WebGLShader;
  private vsScreen: WebGLShader;
  private blitProgram: WebGLProgram;
  private opticalFlowProgram: WebGLProgram;
  private gradeProgram: WebGLProgram;
  private programCache = new Map<string, CompiledPackagePrograms>();
  private pingPong: [RenderTarget | null, RenderTarget | null] = [null, null];
  private passTargets = new Map<string, RenderTarget>();
  private lutTextures = new Map<string, { tex: WebGLTexture; size: number }>();
  private defaultLutTex: WebGLTexture;
  private sourceTexA: WebGLTexture;
  private sourceTexB: WebGLTexture;
  public readonly canvas: HTMLCanvasElement;

  constructor(canvas: HTMLCanvasElement, options?: { alpha?: boolean }) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', {
      alpha: options?.alpha ?? false,
      antialias: false,
      preserveDrawingBuffer: true,
      premultipliedAlpha: false,
    });
    if (!gl) {
      throw new Error('WebGL2 no está disponible en este navegador.');
    }
    this.gl = gl;

    const vao = gl.createVertexArray()!;
    const buf = gl.createBuffer()!;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW,
    );
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
    this.quadVao = vao;
    this.quadBuf = buf;

    this.vsOffscreen = this.compileShader(gl.VERTEX_SHADER, VERTEX_OFFSCREEN);
    this.vsScreen = this.compileShader(gl.VERTEX_SHADER, VERTEX_SCREEN);
    this.blitProgram = this.linkProgram(this.vsScreen, FRAGMENT_BLIT);
    this.opticalFlowProgram = this.linkProgram(this.vsOffscreen, FRAGMENT_OPTICAL_FLOW);
    this.gradeProgram = this.linkProgram(this.vsOffscreen, FRAGMENT_GRADE);

    this.sourceTexA = this.createEmptyTexture();
    this.sourceTexB = this.createEmptyTexture();
    this.defaultLutTex = this.createDefaultLutTexture();
  }

  private compileShader(type: number, source: string): WebGLShader {
    const { gl } = this;
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(shader) || 'Shader compile error';
      gl.deleteShader(shader);
      throw new Error(log);
    }
    return shader;
  }

  private linkProgram(vs: WebGLShader, fsSource: string): WebGLProgram {
    const { gl } = this;
    const fs = this.compileShader(gl.FRAGMENT_SHADER, fsSource);
    const prog = gl.createProgram()!;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.bindAttribLocation(prog, 0, 'a_pos');
    gl.linkProgram(prog);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      const log = gl.getProgramInfoLog(prog) || 'Program link error';
      gl.deleteProgram(prog);
      throw new Error(log);
    }
    return prog;
  }

  private createEmptyTexture(): WebGLTexture {
    const { gl } = this;
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA8,
      2,
      2,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      new Uint8Array([30, 30, 34, 255, 30, 30, 34, 255, 30, 30, 34, 255, 30, 30, 34, 255]),
    );
    return tex;
  }

  private createDefaultLutTexture(): WebGLTexture {
    const { gl } = this;
    const identity = new Uint8Array([
      0, 0, 0, 255,     255, 0, 0, 255,
      0, 255, 0, 255,   255, 255, 0, 255,
      0, 0, 255, 255,   255, 0, 255, 255,
      0, 255, 255, 255, 255, 255, 255, 255,
    ]);
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_3D, tex);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA8, 2, 2, 2, 0, gl.RGBA, gl.UNSIGNED_BYTE, identity);
    return tex;
  }

  private getLutTexture(lut: ClipLutSpec | undefined): { tex: WebGLTexture; size: number } | null {
    if (!lut || lut.enabled === false || lut.intensity <= 0.5) return null;
    const cached = this.lutTextures.get(lut.id);
    if (cached) return cached;
    const resolved = resolveLutBytes(lut);
    if (!resolved) return null;
    const { gl } = this;
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_3D, tex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage3D(
      gl.TEXTURE_3D,
      0,
      gl.RGBA8,
      resolved.size,
      resolved.size,
      resolved.size,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      resolved.bytes,
    );
    const entry = { tex, size: resolved.size };
    this.lutTextures.set(lut.id, entry);
    return entry;
  }

  private packPointsUniform(pts: CurvePoint[] | undefined): Float32Array {
    if (!pts || pts.length < 2) {
      const out = new Float32Array(32);
      out[0] = 0;
      out[1] = 0;
      out[2] = 1;
      out[3] = 2;
      out[4] = 1;
      out[5] = 1;
      out[6] = 1;
      out[7] = 0;
      return out;
    }
    const clamped = [...pts]
      .slice(0, 8)
      .map((pt) => ({ x: Math.max(0, Math.min(1, pt.x)), y: Math.max(0, Math.min(1, pt.y)) }))
      .sort((a, b) => a.x - b.x);
    const n = clamped.length;
    const tangents = new Array<number>(n).fill(1);
    for (let i = 0; i < n; i++) {
      if (i === 0) {
        const dx = Math.max(clamped[1].x - clamped[0].x, 1e-4);
        tangents[i] = (clamped[1].y - clamped[0].y) / dx;
      } else if (i === n - 1) {
        const dx = Math.max(clamped[n - 1].x - clamped[n - 2].x, 1e-4);
        tangents[i] = (clamped[n - 1].y - clamped[n - 2].y) / dx;
      } else {
        const dx0 = Math.max(clamped[i].x - clamped[i - 1].x, 1e-4);
        const dx1 = Math.max(clamped[i + 1].x - clamped[i].x, 1e-4);
        const s0 = (clamped[i].y - clamped[i - 1].y) / dx0;
        const s1 = (clamped[i + 1].y - clamped[i].y) / dx1;
        tangents[i] = s0 * s1 <= 0 ? 0 : (s0 + s1) * 0.5;
      }
    }
    const out = new Float32Array(32);
    for (let i = 0; i < n; i++) {
      out[i * 4 + 0] = clamped[i].x;
      out[i * 4 + 1] = clamped[i].y;
      out[i * 4 + 2] = tangents[i];
      out[i * 4 + 3] = i === 0 ? n : 0;
    }
    return out;
  }

  private bindGradeProgramUniforms(
    sourceTex: WebGLTexture,
    rectX: number,
    rectY: number,
    rectW: number,
    rectH: number,
    applyRect: boolean,
    clearBg: boolean,
    color: GpuColorParams,
  ): void {
    const { gl } = this;
    const prog = this.gradeProgram;
    const loc = (name: string) => gl.getUniformLocation(prog, name);

    gl.useProgram(prog);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, sourceTex);
    gl.uniform1i(loc('u_source'), 0);

    const lutEntry = this.getLutTexture(color.lut);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_3D, lutEntry ? lutEntry.tex : this.defaultLutTex);
    gl.uniform1i(loc('u_lut_tex'), 1);
    gl.uniform1i(loc('u_lut_enabled'), lutEntry ? 1 : 0);
    gl.uniform1f(loc('u_lut_intensity'), lutEntry && color.lut ? color.lut.intensity / 100 : 0);
    gl.uniform1f(loc('u_lut_size'), lutEntry ? lutEntry.size : 2);
    gl.uniform1i(loc('u_lut_placement'), color.lut?.placement === 'post' ? 1 : 0);

    gl.uniform4f(loc('u_rect'), rectX, rectY, rectW, rectH);
    gl.uniform1i(loc('u_apply_rect'), applyRect ? 1 : 0);
    gl.uniform1i(loc('u_clear_bg'), clearBg ? 1 : 0);

    gl.uniform1f(loc('u_brightness'), color.brightness / 100);
    gl.uniform1f(loc('u_contrast'), color.contrast / 100);
    gl.uniform1f(loc('u_saturation'), color.saturation / 100);
    gl.uniform1f(loc('u_hue_rad'), (color.hue * Math.PI) / 180);
    gl.uniform1f(loc('u_exposure'), color.exposure ?? 0);
    gl.uniform1f(loc('u_temperature'), (color.temperature ?? 0) / 100);
    gl.uniform1f(loc('u_tint'), (color.tint ?? 0) / 100);

    const sh = color.shadows;
    const md = color.midtones;
    const hi = color.highlights;
    gl.uniform3f(loc('u_wheel_shadows'), sh?.x ?? 0, sh?.y ?? 0, sh?.m ?? 0);
    gl.uniform3f(loc('u_wheel_midtones'), md?.x ?? 0, md?.y ?? 0, md?.m ?? 0);
    gl.uniform3f(loc('u_wheel_highlights'), hi?.x ?? 0, hi?.y ?? 0, hi?.m ?? 0);

    const bindCurve = (uName: string, pts: CurvePoint[] | undefined) => {
      const l = loc(`${uName}[0]`) ?? loc(uName);
      if (l) gl.uniform4fv(l, this.packPointsUniform(pts));
    };
    bindCurve('u_curve_luma', color.curves?.luma);
    bindCurve('u_curve_red', color.curves?.red);
    bindCurve('u_curve_green', color.curves?.green);
    bindCurve('u_curve_blue', color.curves?.blue);
  }

  private ensureTarget(existing: RenderTarget | null, width: number, height: number): RenderTarget {
    const { gl } = this;
    const w = Math.max(1, Math.round(width));
    const h = Math.max(1, Math.round(height));
    if (existing && existing.width === w && existing.height === h) {
      return existing;
    }
    if (existing) {
      gl.deleteFramebuffer(existing.fbo);
      gl.deleteTexture(existing.tex);
    }
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);

    const fbo = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { fbo, tex, width: w, height: h };
  }

  private getPassTarget(key: string, width: number, height: number): RenderTarget {
    const next = this.ensureTarget(this.passTargets.get(key) ?? null, width, height);
    this.passTargets.set(key, next);
    return next;
  }

  public uploadSource(slot: 'a' | 'b', source: TexImageSource): void {
    const { gl } = this;
    const tex = slot === 'a' ? this.sourceTexA : this.sourceTexB;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
  }

  public compilePackage(pkg: EffectPackage): CompiledPackagePrograms {
    const cached = this.programCache.get(pkg.id);
    if (cached) return cached;

    const transpiled = transpilePackageToGlsl(pkg);
    const passes: CompiledPassProgram[] = [];
    try {
      for (const p of transpiled.passes) {
        const program = this.linkProgram(this.vsOffscreen, p.fragmentShader);
        passes.push({ target: p.target, shrink: p.shrink, program });
      }
      const entry: CompiledPackagePrograms = {
        passes,
        uniformParams: transpiled.uniformParams,
      };
      this.programCache.set(pkg.id, entry);
      return entry;
    } catch (err) {
      for (const compiled of passes) {
        this.gl.deleteProgram(compiled.program);
      }
      const message = err instanceof Error ? err.message : String(err);
      const entry: CompiledPackagePrograms = {
        passes: [],
        uniformParams: transpiled.uniformParams,
        failedError: message,
      };
      this.programCache.set(pkg.id, entry);
      return entry;
    }
  }

  private bindPackageUniforms(
    program: WebGLProgram,
    pkg: EffectPackage,
    uniformParams: Array<{ key: string; glslType: string }>,
    params: Record<string, number>,
    width: number,
    height: number,
    time: number,
    clipTime: number,
    intensity: number,
    progress: number,
  ): void {
    const { gl } = this;
    const loc = (name: string) => gl.getUniformLocation(program, name);
    gl.uniform2f(loc('u_size'), width, height);
    gl.uniform1f(loc('u_time'), time);
    gl.uniform1f(loc('u_clip_time'), clipTime);
    gl.uniform1f(loc('u_intensity'), intensity);
    gl.uniform1f(loc('u_progress'), progress);

    const defByKey = new Map(pkg.params.map((p) => [p.key, p]));

    for (const u of uniformParams) {
      const def = defByKey.get(u.key);
      if (u.glslType === 'vec3') {
        const x = params[`${u.key}.x`] ?? 0;
        const y = params[`${u.key}.y`] ?? 0;
        const m = params[`${u.key}.m`] ?? 0;
        gl.uniform3f(loc(`u_p_${u.key}`), x, y, m);
      } else if (u.glslType === 'vec4') {
        const raw = params[u.key] ?? def?.default ?? 0xffffffff;
        const [r, g, b, a] = uintToRgbaFloats(raw);
        gl.uniform4f(loc(`u_p_${u.key}`), r, g, b, a);
      } else if (u.glslType === 'vec4[8]') {
        const packed = packCurveUniform(params, u.key);
        const l = loc(`u_p_${u.key}[0]`) ?? loc(`u_p_${u.key}`);
        if (l) gl.uniform4fv(l, packed);
      } else {
        const val = params[u.key] ?? def?.default ?? 0;
        gl.uniform1f(loc(`u_p_${u.key}`), val);
      }
    }
  }

  private drawPackagePasses(
    pkg: EffectPackage,
    inputTex: WebGLTexture,
    outputTarget: RenderTarget,
    params: Record<string, number>,
    width: number,
    height: number,
    time: number,
    clipTime: number,
    intensity: number,
    progress: number,
  ): string | null {
    const compiled = this.compilePackage(pkg);
    if (compiled.failedError || compiled.passes.length === 0) {
      return compiled.failedError ?? 'Error al compilar el shader';
    }

    const { gl } = this;
    const preTargets: Array<{ target: string; rt: RenderTarget }> = [];

    for (let i = 0; i < compiled.passes.length; i++) {
      const pass = compiled.passes[i];
      const isFinal = i === compiled.passes.length - 1;
      let targetRt: RenderTarget;
      if (isFinal) {
        targetRt = outputTarget;
      } else {
        const sx = evaluateShrink(pass.shrink?.[0], params);
        const sy = evaluateShrink(pass.shrink?.[1], params);
        const pw = Math.max(1, Math.floor(width / sx));
        const ph = Math.max(1, Math.floor(height / sy));
        targetRt = this.getPassTarget(`${pkg.id}:${pass.target}`, pw, ph);
      }

      gl.bindFramebuffer(gl.FRAMEBUFFER, targetRt.fbo);
      gl.viewport(0, 0, targetRt.width, targetRt.height);
      gl.useProgram(pass.program);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, inputTex);
      gl.uniform1i(gl.getUniformLocation(pass.program, 'u_source'), 0);

      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.sourceTexA);
      gl.uniform1i(gl.getUniformLocation(pass.program, 'u_from'), 1);

      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, this.sourceTexB);
      gl.uniform1i(gl.getUniformLocation(pass.program, 'u_to'), 2);

      for (let j = 0; j < preTargets.length; j++) {
        const pt = preTargets[j];
        const unit = 3 + j;
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, pt.rt.tex);
        gl.uniform1i(gl.getUniformLocation(pass.program, `u_pass_${pt.target}`), unit);
        gl.uniform2f(
          gl.getUniformLocation(pass.program, `u_pass_${pt.target}_texel`),
          1 / pt.rt.width,
          1 / pt.rt.height,
        );
      }

      this.bindPackageUniforms(
        pass.program,
        pkg,
        compiled.uniformParams,
        params,
        width,
        height,
        time,
        clipTime,
        intensity,
        progress,
      );

      gl.bindVertexArray(this.quadVao);
      gl.drawArrays(gl.TRIANGLES, 0, 6);

      if (!isFinal) {
        preTargets.push({ target: pass.target, rt: targetRt });
      }
    }
    return null;
  }

  public renderFrame(options: {
    width: number;
    height: number;
    time: number;
    clipTime?: number;
    mode: 'stack' | 'transition';
    layers: AppliedLayer[];
    transition: TransitionConfig | null;
    packagesById: Map<string, EffectPackage>;
    compareSplit: number;
    compareEnabled: boolean;
  }): { errors: string[] } {
    const {
      width,
      height,
      time,
      clipTime = time,
      mode,
      layers,
      transition,
      packagesById,
      compareSplit,
      compareEnabled,
    } = options;
    const { gl } = this;

    const w = Math.max(2, Math.round(width));
    const h = Math.max(2, Math.round(height));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }

    this.pingPong[0] = this.ensureTarget(this.pingPong[0], w, h);
    this.pingPong[1] = this.ensureTarget(this.pingPong[1], w, h);

    const errors: string[] = [];
    let currentTex: WebGLTexture = this.sourceTexA;
    let writeIdx = 0;

    if (mode === 'transition' && transition) {
      const pkg = packagesById.get(transition.packageId);
      if (pkg) {
        const err = this.drawPackagePasses(
          pkg,
          this.sourceTexA,
          this.pingPong[0]!,
          transition.params,
          w,
          h,
          time,
          clipTime,
          1.0,
          transition.progress,
        );
        if (err) {
          errors.push(`${pkg.name}: ${err}`);
        } else {
          currentTex = this.pingPong[0]!.tex;
        }
      }
    } else {
      const activeLayers = layers.filter((l) => l.enabled);
      for (const layer of activeLayers) {
        const pkg = packagesById.get(layer.packageId);
        if (!pkg) continue;
        const outRt = this.pingPong[writeIdx]!;
        const intensity = pkg.kind === 'filter' ? Math.max(0, Math.min(1, layer.intensity / 100)) : 1.0;
        const err = this.drawPackagePasses(
          pkg,
          currentTex,
          outRt,
          layer.params,
          w,
          h,
          time,
          clipTime,
          intensity,
          0.5,
        );
        if (err) {
          errors.push(`${pkg.name}: ${err}`);
        } else {
          currentTex = outRt.tex;
          writeIdx = 1 - writeIdx;
        }
      }
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, w, h);
    gl.disable(gl.BLEND);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(this.blitProgram);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.sourceTexA);
    gl.uniform1i(gl.getUniformLocation(this.blitProgram, 'u_tex_a'), 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, currentTex);
    gl.uniform1i(gl.getUniformLocation(this.blitProgram, 'u_tex_b'), 1);

    gl.uniform1f(gl.getUniformLocation(this.blitProgram, 'u_compare_split'), compareSplit);
    gl.uniform1i(
      gl.getUniformLocation(this.blitProgram, 'u_compare_enabled'),
      compareEnabled && mode === 'stack' ? 1 : 0,
    );

    gl.bindVertexArray(this.quadVao);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.bindVertexArray(null);

    return { errors };
  }

  public renderClipPipeline(options: {
    width: number;
    height: number;
    clearBg: boolean;
    media: GpuMediaSource;
    color: GpuColorParams;
    layers: AppliedLayer[];
    time: number;
    clipTime: number;
    packagesById: Map<string, EffectPackage>;
    enableOpticalFlow?: boolean;
  }): { errors: string[] } {
    const {
      width,
      height,
      clearBg,
      media,
      color,
      layers,
      time,
      clipTime,
      packagesById,
      enableOpticalFlow = true,
    } = options;
    const { gl } = this;

    const w = Math.max(2, Math.round(width));
    const h = Math.max(2, Math.round(height));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }

    this.pingPong[0] = this.ensureTarget(this.pingPong[0], w, h);
    this.pingPong[1] = this.ensureTarget(this.pingPong[1], w, h);

    const sw = Math.max(1, media.sw);
    const sh = Math.max(1, media.sh);
    const fitScale = Math.min(w / sw, h / sh);
    const dw = sw * fitScale;
    const dh = sh * fitScale;
    const ox = (w - dw) * 0.5;
    const oy = (h - dh) * 0.5;
    const rectX = ox / w;
    const rectY = oy / h;
    const rectW = dw / w;
    const rectH = dh / h;

    const hasSecondary = Boolean(
      enableOpticalFlow &&
        media.secondary &&
        media.blendAlpha !== undefined &&
        media.blendAlpha > 0.02 &&
        media.blendAlpha < 0.98,
    );
    const hasWheels = Boolean(
      (color.shadows && (Math.abs(color.shadows.x) > 1e-4 || Math.abs(color.shadows.y) > 1e-4 || Math.abs(color.shadows.m) > 1e-4)) ||
        (color.midtones && (Math.abs(color.midtones.x) > 1e-4 || Math.abs(color.midtones.y) > 1e-4 || Math.abs(color.midtones.m) > 1e-4)) ||
        (color.highlights && (Math.abs(color.highlights.x) > 1e-4 || Math.abs(color.highlights.y) > 1e-4 || Math.abs(color.highlights.m) > 1e-4)),
    );
    const hasCurves = Boolean(
      color.curves &&
        ((color.curves.luma && color.curves.luma.length > 2) ||
          (color.curves.red && color.curves.red.length > 2) ||
          (color.curves.green && color.curves.green.length > 2) ||
          (color.curves.blue && color.curves.blue.length > 2) ||
          [color.curves.luma, color.curves.red, color.curves.green, color.curves.blue].some(
            (arr) => arr && arr.length === 2 && (Math.abs(arr[0].y) > 1e-4 || Math.abs(arr[1].y - 1) > 1e-4),
          )),
    );
    const hasLut = Boolean(color.lut && color.lut.enabled !== false && color.lut.intensity > 0.5);
    const hasColorGrade =
      Math.abs(color.brightness - 100) > 0.5 ||
      Math.abs(color.contrast - 100) > 0.5 ||
      Math.abs(color.saturation - 100) > 0.5 ||
      Math.abs(color.hue) > 0.5 ||
      Math.abs(color.exposure ?? 0) > 0.01 ||
      Math.abs(color.temperature ?? 0) > 0.5 ||
      Math.abs(color.tint ?? 0) > 0.5 ||
      hasWheels ||
      hasCurves ||
      hasLut;

    this.uploadSource('a', media.primary);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(this.quadVao);

    let currentTex: WebGLTexture;
    let writeIdx: number;

    if (hasSecondary && media.secondary) {
      this.uploadSource('b', media.secondary);
      const outRt = this.pingPong[0]!;
      gl.bindFramebuffer(gl.FRAMEBUFFER, outRt.fbo);
      gl.viewport(0, 0, w, h);
      gl.useProgram(this.opticalFlowProgram);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.sourceTexA);
      gl.uniform1i(gl.getUniformLocation(this.opticalFlowProgram, 'u_tex_a'), 0);

      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.sourceTexB);
      gl.uniform1i(gl.getUniformLocation(this.opticalFlowProgram, 'u_tex_b'), 1);

      gl.uniform1f(gl.getUniformLocation(this.opticalFlowProgram, 'u_alpha'), media.blendAlpha ?? 0.5);
      gl.uniform2f(gl.getUniformLocation(this.opticalFlowProgram, 'u_texel'), 1 / sw, 1 / sh);
      gl.uniform4f(gl.getUniformLocation(this.opticalFlowProgram, 'u_rect'), rectX, rectY, rectW, rectH);
      gl.uniform1i(gl.getUniformLocation(this.opticalFlowProgram, 'u_clear_bg'), clearBg ? 1 : 0);

      gl.drawArrays(gl.TRIANGLES, 0, 6);
      currentTex = outRt.tex;
      writeIdx = 1;

      if (hasColorGrade) {
        const gradeRt = this.pingPong[1]!;
        gl.bindFramebuffer(gl.FRAMEBUFFER, gradeRt.fbo);
        gl.viewport(0, 0, w, h);
        this.bindGradeProgramUniforms(
          currentTex,
          rectX,
          rectY,
          rectW,
          rectH,
          false,
          clearBg,
          color,
        );
        gl.drawArrays(gl.TRIANGLES, 0, 6);
        currentTex = gradeRt.tex;
        writeIdx = 0;
      }
    } else {
      const gradeRt = this.pingPong[0]!;
      gl.bindFramebuffer(gl.FRAMEBUFFER, gradeRt.fbo);
      gl.viewport(0, 0, w, h);
      this.bindGradeProgramUniforms(
        this.sourceTexA,
        rectX,
        rectY,
        rectW,
        rectH,
        true,
        clearBg,
        color,
      );
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      currentTex = gradeRt.tex;
      writeIdx = 1;
    }

    const errors: string[] = [];
    const activeLayers = layers.filter((l) => l.enabled);
    for (const layer of activeLayers) {
      const pkg = packagesById.get(layer.packageId);
      if (!pkg) continue;
      const outRt = this.pingPong[writeIdx]!;
      const intensity = pkg.kind === 'filter' ? Math.max(0, Math.min(1, layer.intensity / 100)) : 1.0;
      const err = this.drawPackagePasses(
        pkg,
        currentTex,
        outRt,
        layer.params,
        w,
        h,
        time,
        clipTime,
        intensity,
        0.5,
      );
      if (err) {
        errors.push(`${pkg.name}: ${err}`);
      } else {
        currentTex = outRt.tex;
        writeIdx = 1 - writeIdx;
      }
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, w, h);
    gl.disable(gl.BLEND);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(this.blitProgram);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, currentTex);
    gl.uniform1i(gl.getUniformLocation(this.blitProgram, 'u_tex_a'), 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, currentTex);
    gl.uniform1i(gl.getUniformLocation(this.blitProgram, 'u_tex_b'), 1);

    gl.uniform1f(gl.getUniformLocation(this.blitProgram, 'u_compare_split'), 0.5);
    gl.uniform1i(gl.getUniformLocation(this.blitProgram, 'u_compare_enabled'), 0);

    gl.bindVertexArray(this.quadVao);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.bindVertexArray(null);

    return { errors };
  }

  public dispose(): void {
    const { gl } = this;
    for (const entry of this.programCache.values()) {
      for (const p of entry.passes) {
        gl.deleteProgram(p.program);
      }
    }
    this.programCache.clear();
    for (const rt of this.pingPong) {
      if (rt) {
        gl.deleteFramebuffer(rt.fbo);
        gl.deleteTexture(rt.tex);
      }
    }
    for (const rt of this.passTargets.values()) {
      gl.deleteFramebuffer(rt.fbo);
      gl.deleteTexture(rt.tex);
    }
    this.passTargets.clear();
    for (const lutEntry of this.lutTextures.values()) {
      gl.deleteTexture(lutEntry.tex);
    }
    this.lutTextures.clear();
    gl.deleteTexture(this.defaultLutTex);
    gl.deleteProgram(this.blitProgram);
    gl.deleteProgram(this.opticalFlowProgram);
    gl.deleteProgram(this.gradeProgram);
    gl.deleteShader(this.vsOffscreen);
    gl.deleteShader(this.vsScreen);
    gl.deleteTexture(this.sourceTexA);
    gl.deleteTexture(this.sourceTexB);
    gl.deleteBuffer(this.quadBuf);
    gl.deleteVertexArray(this.quadVao);
  }
}
