// Shared pure utilities, deterministic PRNG, color helpers, slider math, and WebGL helpers.

export function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function mixRgb(
  a: [number, number, number],
  b: [number, number, number],
  t: number
): [number, number, number] {
  const k = Math.max(0, Math.min(1, t));
  return [
    a[0] + (b[0] - a[0]) * k,
    a[1] + (b[1] - a[1]) * k,
    a[2] + (b[2] - a[2]) * k,
  ];
}

export function wrapAngleDelta(delta: number): number {
  let d = (((delta + Math.PI) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

const MIN_SPEED = 1 / 1440;
const MAX_SPEED = 365;
const LOG_MIN = Math.log(MIN_SPEED);
const LOG_MAX = Math.log(MAX_SPEED);

export function speedToSlider(absDaysPerSec: number): number {
  const clamped = Math.max(MIN_SPEED, Math.min(MAX_SPEED, absDaysPerSec));
  return ((Math.log(clamped) - LOG_MIN) / (LOG_MAX - LOG_MIN)) * 100;
}

export function sliderToSpeed(sliderVal: number): number {
  const t = Math.max(0, Math.min(1, sliderVal / 100));
  return Math.exp(LOG_MIN + t * (LOG_MAX - LOG_MIN));
}

export function formatTimeScale(daysPerSec: number): string {
  const sign = daysPerSec < 0 ? '-' : '';
  const abs = Math.abs(daysPerSec);
  if (abs >= 360) return `${sign}${(abs / 365.25).toFixed(1)} yr/s`;
  if (abs >= 10) return `${sign}${abs.toFixed(0)} d/s`;
  if (abs >= 1) return `${sign}${abs.toFixed(1)} d/s`;
  if (abs >= 1 / 24) return `${sign}${(abs * 24).toFixed(1)} hr/s`;
  return `${sign}${Math.max(1, Math.round(abs * 1440))} min/s`;
}

let cachedSoftwareGl: boolean | null = null;

export function detectSoftwareWebGL(): boolean {
  if (cachedSoftwareGl !== null) return cachedSoftwareGl;
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) {
      cachedSoftwareGl = true;
      return true;
    }
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    cachedSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    return cachedSoftwareGl;
  } catch {
    cachedSoftwareGl = true;
    return true;
  }
}

/**
 * Software-WebGL frame pacer: waits for the GPU/CPU command queue to flush
 * via a WebGL2 fenceSync before scheduling the next tick after a short yield.
 */
export function scheduleAfterDraw(
  gl: WebGL2RenderingContext | null,
  isDisposed: () => boolean,
  setTimer: (id: number) => void,
  cb: () => void,
  delayMs = 80
): void {
  if (!gl || typeof gl.fenceSync !== 'function') {
    setTimer(window.setTimeout(cb, delayMs));
    return;
  }
  const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  gl.flush();
  const poll = () => {
    if (isDisposed()) {
      if (sync) gl.deleteSync(sync);
      return;
    }
    const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
    if (state === gl.UNSIGNALED) {
      setTimer(window.setTimeout(poll, 5));
    } else {
      if (sync) gl.deleteSync(sync);
      setTimer(window.setTimeout(cb, delayMs));
    }
  };
  setTimer(window.setTimeout(poll, 5));
}
