import type { VideoEffectsSupport } from '@dmeet/core';
import type { Tier } from './health';

/** Software WebGL: effects would be far too slow there (Daily Prebuilt turns them off the same way). */
const SOFTWARE_RENDERER = /swiftshader|llvmpipe|softpipe|software rasterizer|microsoft basic render/i;

export function isSoftwareRenderer(renderer: string): boolean {
  return SOFTWARE_RENDERER.test(renderer);
}

/** 'lite' on machines with 4 or fewer logical cores, unless the app asks for a tier. */
export function chooseTier(cores: number | undefined, requested: 'auto' | Tier = 'auto'): Tier {
  if (requested !== 'auto') return requested;
  return cores !== undefined && cores > 0 && cores <= 4 ? 'lite' : 'full';
}

/** Phones and tablets: the browser says so, or a touch-only screen that is phone-sized. */
export function isMobileBrowser(env: { uaMobile?: boolean; userAgent: string; coarsePointer: boolean; screenMin: number }): boolean {
  if (env.uaMobile === true) return true;
  if (/Android|iPhone|iPod|Mobile/i.test(env.userAgent)) return true;
  return env.coarsePointer && env.screenMin > 0 && env.screenMin < 600;
}

/** A module with one SIMD instruction: XNNPACK needs WebAssembly SIMD. */
const SIMD_PROBE = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]);
const EMPTY_MODULE = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0]);

function webgl2Renderer(): string | null {
  const canvas = typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(1, 1) : null;
  const gl = canvas?.getContext('webgl2') as WebGL2RenderingContext | null | undefined;
  if (!gl) return null;
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const renderer = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? '');
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return renderer;
}

/** The browser checks behind `engine.checkSupport()`. Runs on the page; never throws. */
export function detectSupport(options: { allowSoftwareRenderer?: boolean; tier?: 'auto' | Tier }): VideoEffectsSupport {
  try {
    const nav = navigator as Navigator & { userAgentData?: { mobile?: boolean } };
    const coarsePointer = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches;
    const screenMin = typeof screen === 'object' ? Math.min(screen.width, screen.height) : 0;
    if (isMobileBrowser({ uaMobile: nav.userAgentData?.mobile, userAgent: nav.userAgent, coarsePointer, screenMin })) return { supported: false, reason: 'mobile-browser' };
    if (typeof Worker !== 'function') return { supported: false, reason: 'no-worker' };
    if (typeof WebAssembly !== 'object' || !WebAssembly.validate(SIMD_PROBE)) return { supported: false, reason: 'no-wasm' };
    try {
      new WebAssembly.Module(EMPTY_MODULE);
    } catch {
      // Valid bytes that won't compile: the page's CSP has no 'wasm-unsafe-eval'.
      return { supported: false, reason: 'blocked-by-csp' };
    }
    const renderer = webgl2Renderer();
    if (renderer === null) return { supported: false, reason: 'no-webgl2' };
    if (isSoftwareRenderer(renderer) && !options.allowSoftwareRenderer) return { supported: false, reason: 'software-renderer' };
    return { supported: true, tier: chooseTier(nav.hardwareConcurrency, options.tier) };
  } catch {
    return { supported: false, reason: 'no-webgl2' };
  }
}
