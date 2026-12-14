import type { WorkerEffect } from '../protocol';
import { BLUR, COMPOSITE, COPY, VERTEX } from '../shaders/shaders.glsl';

/** The blur runs at this fraction of the output size: cheap, and blurrier per tap. */
const BLUR_SCALE = 4;

interface Target {
  tex: WebGLTexture;
  fbo: WebGLFramebuffer;
}

/** Cover-fit: which part of a `bw`×`bh` image fills a `w`×`h` frame, as a uv scale and offset. */
export function coverFit(w: number, h: number, bw: number, bh: number): { scale: [number, number]; offset: [number, number] } {
  const s = Math.max(w / bw, h / bh);
  const sx = w / s / bw;
  const sy = h / s / bh;
  return { scale: [sx, sy], offset: [(1 - sx) / 2, (1 - sy) / 2] };
}

/** Blur passes for a strength from 0 to 1: the sample spacing (in texels) and how many times to blur. */
export function blurPlan(strength: number): { step: number; passes: number } {
  const s = Math.min(1, Math.max(0, strength));
  return { step: 0.75 + 2.25 * s, passes: s > 0.6 ? 2 : 1 };
}

/** Draws the processed frame with WebGL2 on one canvas: segmentation mask in, composited frame out. */
export class Compositor {
  private readonly gl: WebGL2RenderingContext;
  private readonly copy: WebGLProgram;
  private readonly blur: WebGLProgram;
  private readonly composite: WebGLProgram;
  private readonly frameTex: WebGLTexture;
  private readonly maskTex: WebGLTexture;
  private readonly bgTex: WebGLTexture;
  private small: [Target, Target] | null = null;
  /** The frame shrunk for the segmenter, and the reusable buffer it's read back into. */
  private shrunk: { target: Target; image: ImageData; pixels: Uint8Array } | null = null;
  private bgSize: { width: number; height: number } | null = null;
  private lost = false;

  constructor(
    readonly canvas: OffscreenCanvas,
    onLost: () => void,
  ) {
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, premultipliedAlpha: false, preserveDrawingBuffer: true });
    if (!gl) throw new Error('WebGL2 is not available in the worker');
    this.gl = gl;
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.lost = true;
      onLost();
    });
    this.copy = this.program(COPY);
    this.blur = this.program(BLUR);
    this.composite = this.program(COMPOSITE);
    const quad = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    this.frameTex = this.texture();
    this.maskTex = this.texture();
    this.bgTex = this.texture();
  }

  /** The output size; the blur targets follow it. */
  resize(width: number, height: number): void {
    if (this.canvas.width === width && this.canvas.height === height && this.small) return;
    this.canvas.width = width;
    this.canvas.height = height;
    this.small?.forEach((t) => this.dropTarget(t));
    const w = Math.max(1, Math.round(width / BLUR_SCALE));
    const h = Math.max(1, Math.round(height / BLUR_SCALE));
    this.small = [this.target(w, h), this.target(w, h)];
  }

  setBackground(bitmap: ImageBitmap | null): void {
    if (!bitmap) return;
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.bgTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bitmap);
    this.bgSize = { width: bitmap.width, height: bitmap.height };
    bitmap.close();
  }

  /** Uploads the camera frame once; `shrink` and `render` both read it. */
  upload(frame: TexImageSource): void {
    if (this.lost) return;
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.frameTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, frame);
  }

  /**
   * The uploaded frame at `width`×`height`, for the segmenter, shrunk on the GPU and read back into a
   * reused buffer (row 0 is the top: offscreen passes don't flip). Null once the context is lost.
   */
  shrink(width: number, height: number): ImageData | null {
    if (this.lost) return null;
    const gl = this.gl;
    if (!this.shrunk || this.shrunk.image.width !== width || this.shrunk.image.height !== height) {
      if (this.shrunk) this.dropTarget(this.shrunk.target);
      const image = new ImageData(width, height);
      this.shrunk = { target: this.target(width, height), image, pixels: new Uint8Array(image.data.buffer) };
    }
    const { target, pixels, image } = this.shrunk;
    this.pass(this.copy, target.fbo, width, height, { u_src: this.frameTex });
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return image;
  }

  /** Draws the uploaded frame. `mask`: one byte per pixel, 255 = person, at `maskW`×`maskH` (smaller than the frame). */
  render(mask: Uint8Array, maskW: number, maskH: number, effect: WorkerEffect): void {
    if (this.lost || !this.small) return;
    const gl = this.gl;
    const { width, height } = this.canvas;
    gl.bindTexture(gl.TEXTURE_2D, this.maskTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, maskW, maskH, 0, gl.RED, gl.UNSIGNED_BYTE, mask);

    const [a, b] = this.small;
    if (effect.kind === 'blur') {
      const sw = Math.max(1, Math.round(width / BLUR_SCALE));
      const sh = Math.max(1, Math.round(height / BLUR_SCALE));
      this.pass(this.copy, a.fbo, sw, sh, { u_src: this.frameTex });
      const { step, passes } = blurPlan(effect.strength);
      for (let i = 0; i < passes; i++) {
        this.pass(this.blur, b.fbo, sw, sh, { u_src: a.tex, u_mask: this.maskTex }, { u_step: [step / sw, 0] });
        this.pass(this.blur, a.fbo, sw, sh, { u_src: b.tex, u_mask: this.maskTex }, { u_step: [0, step / sh] });
      }
    }
    const fit = this.bgSize ? coverFit(width, height, this.bgSize.width, this.bgSize.height) : { scale: [1, 1], offset: [0, 0] };
    this.pass(
      this.composite,
      null,
      width,
      height,
      { u_frame: this.frameTex, u_mask: this.maskTex, u_blurred: a.tex, u_bg: this.bgTex },
      { u_bgScale: fit.scale as [number, number], u_bgOffset: fit.offset as [number, number] },
      effect.kind === 'blur' ? 0 : 1,
    );
  }

  destroy(): void {
    this.gl.getExtension('WEBGL_lose_context')?.loseContext();
  }

  private pass(
    program: WebGLProgram,
    fbo: WebGLFramebuffer | null,
    width: number,
    height: number,
    textures: Record<string, WebGLTexture>,
    vec2s: Record<string, [number, number]> = {},
    mode?: number,
  ): void {
    const gl = this.gl;
    gl.useProgram(program);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.viewport(0, 0, width, height);
    gl.uniform1f(gl.getUniformLocation(program, 'u_screen'), fbo === null ? 1 : 0);
    Object.entries(textures).forEach(([name, tex], unit) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform1i(gl.getUniformLocation(program, name), unit);
    });
    for (const [name, [x, y]] of Object.entries(vec2s)) gl.uniform2f(gl.getUniformLocation(program, name), x, y);
    if (mode !== undefined) gl.uniform1i(gl.getUniformLocation(program, 'u_mode'), mode);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  private program(fragment: string): WebGLProgram {
    const gl = this.gl;
    const compile = (type: number, source: string) => {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(`shader: ${gl.getShaderInfoLog(shader)}`);
      return shader;
    };
    const program = gl.createProgram()!;
    gl.attachShader(program, compile(gl.VERTEX_SHADER, VERTEX));
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, fragment));
    gl.bindAttribLocation(program, 0, 'a_pos');
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(`program: ${gl.getProgramInfoLog(program)}`);
    return program;
  }

  private texture(): WebGLTexture {
    const gl = this.gl;
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    // 1×1 placeholder, so a pass never samples an empty texture.
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
    return tex;
  }

  private target(width: number, height: number): Target {
    const gl = this.gl;
    const tex = this.texture();
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    const fbo = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { tex, fbo };
  }

  private dropTarget(t: Target): void {
    this.gl.deleteTexture(t.tex);
    this.gl.deleteFramebuffer(t.fbo);
  }
}
