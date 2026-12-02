import type { AppliedLayer, EffectPackage, TransitionConfig } from '../types/effects';
import { transpilePackageToGlsl } from './wgslToGlsl';
import { evaluateShrink, packCurveUniform, uintToRgbaFloats } from '../utils/sampleMedia';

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
  private programCache = new Map<string, CompiledPackagePrograms>();
  private pingPong: [RenderTarget | null, RenderTarget | null] = [null, null];
  private passTargets = new Map<string, RenderTarget>();
  private sourceTexA: WebGLTexture;
  private sourceTexB: WebGLTexture;
  private canvas: HTMLCanvasElement;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      preserveDrawingBuffer: true,
      premultipliedAlpha: false,
    });
    if (!gl) {
      throw new Error('WebGL2 no está disponible en este navegador.');
    }
    this.gl = gl;

    // Create fullscreen quad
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

    this.sourceTexA = this.createEmptyTexture();
    this.sourceTexB = this.createEmptyTexture();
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
    intensity: number,
    progress: number,
  ): void {
    const { gl } = this;
    const loc = (name: string) => gl.getUniformLocation(program, name);
    gl.uniform2f(loc('u_size'), width, height);
    gl.uniform1f(loc('u_time'), time);
    gl.uniform1f(loc('u_clip_time'), time);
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
    intensity: number,
    progress: number,
  ): string | null {
    const compiled = this.compilePackage(pkg);
    if (compiled.failedError || compiled.passes.length === 0) {
      return compiled.failedError ?? 'Shader compilation failed';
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

      // Bind prior pass outputs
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

    // Final blit onto screen canvas (flips Y for display)
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, w, h);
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
    gl.deleteProgram(this.blitProgram);
    gl.deleteShader(this.vsOffscreen);
    gl.deleteShader(this.vsScreen);
    gl.deleteTexture(this.sourceTexA);
    gl.deleteTexture(this.sourceTexB);
    gl.deleteBuffer(this.quadBuf);
    gl.deleteVertexArray(this.quadVao);
  }
}
