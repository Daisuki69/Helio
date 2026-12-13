import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { detectSoftwareWebGL } from './shared';

export type ActiveRenderMode = 'Orbital' | 'Surface';

export interface AttachRendererOptions {
  mode: ActiveRenderMode;
  shadows: boolean;
  exposure: number;
  onContextLost?: (e: Event) => void;
  onContextRestored?: () => void;
}

export interface AttachedRendererResult {
  renderer: THREE.WebGLRenderer;
  envTexture: THREE.Texture | null;
  isSoftwareGl: boolean;
}

export interface SharedRendererStats {
  calls: number;
  triangles: number;
  geometries: number;
  textures: number;
  programs: number;
  mode: ActiveRenderMode;
}

let singletonRenderer: THREE.WebGLRenderer | null = null;
let sharedEnvTexture: THREE.Texture | null = null;
let cachedSoftwareGl: boolean | null = null;
let activeContainer: HTMLElement | null = null;
let activeMode: ActiveRenderMode = 'Orbital';
let activeOnContextLost: ((e: Event) => void) | undefined;
let activeOnContextRestored: (() => void) | undefined;
let listenersBound = false;

function getIsSoftwareGl(): boolean {
  if (cachedSoftwareGl === null) {
    cachedSoftwareGl = detectSoftwareWebGL();
  }
  return cachedSoftwareGl;
}

function handleCanvasContextLost(e: Event): void {
  e.preventDefault();
  activeOnContextLost?.(e);
}

function handleCanvasContextRestored(): void {
  activeOnContextRestored?.();
}

function ensureSingletonRenderer(): THREE.WebGLRenderer | null {
  const isSoftwareGl = getIsSoftwareGl();
  if (!singletonRenderer) {
    try {
      singletonRenderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      return null;
    }

    singletonRenderer.outputColorSpace = THREE.SRGBColorSpace;
    singletonRenderer.toneMapping = THREE.ACESFilmicToneMapping;
    singletonRenderer.toneMappingExposure = 1.06;
    singletonRenderer.setPixelRatio(
      isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 1.5)
    );
    singletonRenderer.shadowMap.type = THREE.PCFSoftShadowMap;
    singletonRenderer.info.autoReset = false;
    singletonRenderer.domElement.style.touchAction = 'none';
    singletonRenderer.domElement.style.display = 'block';
  }

  if (!listenersBound) {
    singletonRenderer.domElement.addEventListener(
      'webglcontextlost',
      handleCanvasContextLost
    );
    singletonRenderer.domElement.addEventListener(
      'webglcontextrestored',
      handleCanvasContextRestored
    );
    listenersBound = true;
  }

  if (!sharedEnvTexture) {
    const pmrem = new THREE.PMREMGenerator(singletonRenderer);
    sharedEnvTexture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
  }

  return singletonRenderer;
}

export function attachRenderer(
  container: HTMLElement,
  opts: AttachRendererOptions
): AttachedRendererResult | null {
  const renderer = ensureSingletonRenderer();
  if (!renderer) return null;

  const isSoftwareGl = getIsSoftwareGl();
  activeContainer = container;
  activeMode = opts.mode;
  activeOnContextLost = opts.onContextLost;
  activeOnContextRestored = opts.onContextRestored;

  renderer.setRenderTarget(null);
  renderer.autoClear = true;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = opts.exposure;
  renderer.shadowMap.enabled = opts.shadows && !isSoftwareGl;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = true;

  const pixelRatio = isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 1.5);
  renderer.setPixelRatio(pixelRatio);

  const width = container.clientWidth || window.innerWidth;
  const height = container.clientHeight || window.innerHeight;
  renderer.setSize(width, height);

  if (renderer.domElement.parentNode !== container) {
    container.appendChild(renderer.domElement);
  }

  return {
    renderer,
    envTexture: sharedEnvTexture,
    isSoftwareGl,
  };
}

export function detachRenderer(container: HTMLElement): void {
  if (!singletonRenderer) return;
  if (activeContainer === container) {
    activeContainer = null;
    activeOnContextLost = undefined;
    activeOnContextRestored = undefined;
  }
  if (singletonRenderer.domElement.parentNode === container) {
    container.removeChild(singletonRenderer.domElement);
  }
}

export function getSharedRenderer(): THREE.WebGLRenderer | null {
  return singletonRenderer;
}

export function beginRendererFrame(): void {
  singletonRenderer?.info.reset();
}

export function getSharedRendererStats(): SharedRendererStats {
  if (!singletonRenderer) {
    return {
      calls: 0,
      triangles: 0,
      geometries: 0,
      textures: 0,
      programs: 0,
      mode: activeMode,
    };
  }
  const info = singletonRenderer.info;
  return {
    calls: info.render.calls,
    triangles: info.render.triangles,
    geometries: info.memory.geometries,
    textures: info.memory.textures,
    programs: info.programs?.length ?? 0,
    mode: activeMode,
  };
}
