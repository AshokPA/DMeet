/**
 * GLSL for the compositor. Coordinates: uv (0,0) is the top-left of every texture. The vertex shader
 * flips y only when drawing to the canvas (`u_screen`), so offscreen passes keep the textures' layout.
 */

export const VERTEX = `#version 300 es
in vec2 a_pos;
out vec2 v_uv;
uniform float u_screen;
void main() {
  v_uv = vec2(a_pos.x * 0.5 + 0.5, u_screen > 0.5 ? 0.5 - a_pos.y * 0.5 : 0.5 + a_pos.y * 0.5);
  gl_Position = vec4(a_pos, 0.0, 1.0);
}`;

/** Copies a texture (downsampling with linear filtering). */
export const COPY = `#version 300 es
precision mediump float;
in vec2 v_uv;
out vec4 o;
uniform sampler2D u_src;
void main() { o = texture(u_src, v_uv); }`;

/**
 * One direction of a separable Gaussian. Samples are weighted by how much background they are
 * (1 - mask), so the person's colours don't bleed into the blurred background as a halo.
 */
export const BLUR = `#version 300 es
precision mediump float;
in vec2 v_uv;
out vec4 o;
uniform sampler2D u_src;
uniform sampler2D u_mask;
uniform vec2 u_step;
const float W[5] = float[5](0.227027, 0.1945946, 0.1216216, 0.054054, 0.016216);
void main() {
  vec4 sum = vec4(0.0);
  float total = 0.0;
  for (int i = -4; i <= 4; i++) {
    vec2 uv = v_uv + u_step * float(i);
    float w = W[abs(i)] * (1.0 - texture(u_mask, uv).r * 0.9);
    sum += texture(u_src, uv) * w;
    total += w;
  }
  o = sum / max(total, 1e-4);
}`;

/**
 * The output frame. `u_mode` 0: blur (the person over the blurred camera), 1: image (the person over the
 * picture, cover-fitted with `u_bgScale`/`u_bgOffset`). The mask edge is feathered with smoothstep, and
 * near the edge a little of the new background "wraps" onto the person so they don't look cut out.
 */
export const COMPOSITE = `#version 300 es
precision mediump float;
in vec2 v_uv;
out vec4 o;
uniform sampler2D u_frame;
uniform sampler2D u_mask;
uniform sampler2D u_blurred;
uniform sampler2D u_bg;
uniform int u_mode;
uniform vec2 u_bgScale;
uniform vec2 u_bgOffset;
void main() {
  vec4 person = texture(u_frame, v_uv);
  float a = smoothstep(0.35, 0.75, texture(u_mask, v_uv).r);
  vec4 back = u_mode == 0 ? texture(u_blurred, v_uv) : texture(u_bg, v_uv * u_bgScale + u_bgOffset);
  vec4 color = mix(back, person, a);
  if (u_mode == 1) color = mix(color, back, a * (1.0 - a) * 0.6);
  o = vec4(color.rgb, 1.0);
}`;
