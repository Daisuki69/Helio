import * as THREE from 'three';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

export interface DualKawaseSizes {
  fullW: number;
  fullH: number;
  halfW: number;
  halfH: number;
  quarterW: number;
  quarterH: number;
  eighthW: number;
  eighthH: number;
}

export interface AdaptiveDprState {
  currentDpr: number;
  emaFrameMs: number;
  slowStreak: number;
  fastStreak: number;
}

export function computeDualKawaseSizes(
  width: number,
  height: number,
  pixelRatio: number
): DualKawaseSizes {
  const safePr = Math.max(0.5, pixelRatio);
  const fullW = Math.max(1, Math.round(width * safePr));
  const fullH = Math.max(1, Math.round(height * safePr));
  const halfW = Math.max(1, Math.ceil(fullW * 0.5));
  const halfH = Math.max(1, Math.ceil(fullH * 0.5));
  const quarterW = Math.max(1, Math.ceil(halfW * 0.5));
  const quarterH = Math.max(1, Math.ceil(halfH * 0.5));
  const eighthW = Math.max(1, Math.ceil(quarterW * 0.5));
  const eighthH = Math.max(1, Math.ceil(quarterH * 0.5));
  return { fullW, fullH, halfW, halfH, quarterW, quarterH, eighthW, eighthH };
}

export function createAdaptiveDprState(initialDpr: number): AdaptiveDprState {
  return {
    currentDpr: initialDpr,
    emaFrameMs: 16.0,
    slowStreak: 0,
    fastStreak: 0,
  };
}

export function computeAdaptivePixelRatio(
  state: AdaptiveDprState,
  frameMs: number,
  minDpr: number,
  maxDpr: number
): number {
  const clampedMs = Math.max(4, Math.min(80, frameMs));
  state.emaFrameMs = state.emaFrameMs * 0.9 + clampedMs * 0.1;

  if (state.emaFrameMs > 20.5) {
    state.slowStreak += 1;
    state.fastStreak = 0;
    if (state.slowStreak >= 18) {
      state.slowStreak = 0;
      state.currentDpr = Math.max(
        minDpr,
        Math.round((state.currentDpr - 0.1) * 100) / 100
      );
    }
  } else if (state.emaFrameMs < 13.8 && state.currentDpr < maxDpr) {
    state.fastStreak += 1;
    state.slowStreak = 0;
    if (state.fastStreak >= 34) {
      state.fastStreak = 0;
      state.currentDpr = Math.min(
        maxDpr,
        Math.round((state.currentDpr + 0.08) * 100) / 100
      );
    }
  } else {
    state.slowStreak = Math.max(0, state.slowStreak - 1);
    state.fastStreak = Math.max(0, state.fastStreak - 1);
  }

  return state.currentDpr;
}

const FULLSCREEN_VERTEX = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const BRIGHT_EXTRACT_FRAGMENT = `
  uniform sampler2D uTex;
  uniform vec2 uTexelSize;
  uniform float uThreshold;
  varying vec2 vUv;

  vec3 prefilter(vec3 c) {
    float br = max(c.r, max(c.g, c.b));
    float knee = 0.24;
    float soft = br - uThreshold + knee;
    soft = clamp(soft, 0.0, 2.0 * knee);
    soft = (soft * soft) / max(4.0 * knee, 1e-4);
    float contrib = max(soft, br - uThreshold) / max(br, 1e-4);
    return c * clamp(contrib, 0.0, 4.0);
  }

  void main() {
    vec2 h = uTexelSize * 0.5;
    vec3 s0 = prefilter(texture2D(uTex, vUv + vec2(-h.x, -h.y)).rgb);
    vec3 s1 = prefilter(texture2D(uTex, vUv + vec2( h.x, -h.y)).rgb);
    vec3 s2 = prefilter(texture2D(uTex, vUv + vec2(-h.x,  h.y)).rgb);
    vec3 s3 = prefilter(texture2D(uTex, vUv + vec2( h.x,  h.y)).rgb);
    gl_FragColor = vec4((s0 + s1 + s2 + s3) * 0.25, 1.0);
  }
`;

const KAWASE_DOWN_FRAGMENT = `
  uniform sampler2D uTex;
  uniform vec2 uTexelSize;
  varying vec2 vUv;

  void main() {
    vec2 o = uTexelSize * 1.15;
    vec3 sum = texture2D(uTex, vUv).rgb * 4.0;
    sum += texture2D(uTex, vUv + vec2(-o.x, -o.y)).rgb;
    sum += texture2D(uTex, vUv + vec2( o.x, -o.y)).rgb;
    sum += texture2D(uTex, vUv + vec2(-o.x,  o.y)).rgb;
    sum += texture2D(uTex, vUv + vec2( o.x,  o.y)).rgb;
    gl_FragColor = vec4(sum * 0.125, 1.0);
  }
`;

const KAWASE_UP_FRAGMENT = `
  uniform sampler2D uTex;
  uniform sampler2D uBaseTex;
  uniform vec2 uTexelSize;
  uniform float uBlend;
  varying vec2 vUv;

  void main() {
    vec2 o = uTexelSize * 1.25;
    vec3 sum = texture2D(uTex, vUv + vec2(-o.x * 2.0, 0.0)).rgb;
    sum += texture2D(uTex, vUv + vec2( o.x * 2.0, 0.0)).rgb;
    sum += texture2D(uTex, vUv + vec2(0.0, -o.y * 2.0)).rgb;
    sum += texture2D(uTex, vUv + vec2(0.0,  o.y * 2.0)).rgb;
    sum += texture2D(uTex, vUv + vec2(-o.x, -o.y)).rgb * 2.0;
    sum += texture2D(uTex, vUv + vec2( o.x, -o.y)).rgb * 2.0;
    sum += texture2D(uTex, vUv + vec2(-o.x,  o.y)).rgb * 2.0;
    sum += texture2D(uTex, vUv + vec2( o.x,  o.y)).rgb * 2.0;
    vec3 up = sum / 12.0;
    vec3 base = texture2D(uBaseTex, vUv).rgb;
    gl_FragColor = vec4(mix(base, up, uBlend) + up * 0.35, 1.0);
  }
`;

const COMPOSITE_LENSING_FRAGMENT = `
  uniform sampler2D uSceneTex;
  uniform sampler2D uBloomTex;
  uniform float uBloomStrength;
  uniform float uAspect;
  uniform int uBhCount;
  uniform vec4 uBhData[4];
  varying vec2 vUv;

  void main() {
    vec2 sampleUv = vUv;
    float horizonMask = 1.0;
    vec3 photonGlow = vec3(0.0);

    for (int i = 0; i < 4; i++) {
      if (i >= uBhCount) break;
      vec4 bh = uBhData[i];
      float rs = bh.z;
      if (rs <= 0.0005 || bh.w <= 0.001) continue;

      vec2 delta = vec2((sampleUv.x - bh.x) * uAspect, sampleUv.y - bh.y);
      float r = length(delta);
      float maxInfl = rs * 7.8;
      if (r >= maxInfl) continue;

      float falloff = smoothstep(maxInfl, rs * 1.08, r);
      float safeR = max(r, rs * 0.42);
      float bendMag = (rs * rs) / (safeR * safeR) * 0.48 * bh.w * falloff;
      vec2 dirUv = delta / max(r, 1e-4);
      vec2 deflect = vec2(dirUv.x / max(uAspect, 0.2), dirUv.y) * min(bendMag * rs * 2.6, 0.28);
      sampleUv -= deflect;

      float eh = smoothstep(rs * 0.86, rs * 1.04, r);
      horizonMask = min(horizonMask, mix(1.0, eh, clamp(bh.w, 0.0, 1.0)));

      float ringDist = abs(r - rs * 1.14) / max(rs * 0.24, 0.002);
      float photon = exp(-ringDist * ringDist * 1.65) * bh.w;
      float outerHalo = exp(-max(0.0, r - rs * 1.1) / max(rs * 1.35, 0.004)) * 0.28 * bh.w;
      float doppler = clamp(0.5 + 0.5 * (dirUv.x * 0.85 - dirUv.y * 0.52), 0.0, 1.0);
      vec3 ringTint = mix(vec3(0.52, 0.32, 1.0), vec3(1.0, 0.72, 0.28), doppler);
      photonGlow += ringTint * (photon * 1.45 + outerHalo) * smoothstep(rs * 0.82, rs * 1.02, r);
    }

    vec2 clampedUv = clamp(sampleUv, vec2(0.001), vec2(0.999));
    vec3 sceneCol = texture2D(uSceneTex, clampedUv).rgb;
    vec3 bloomCol = texture2D(uBloomTex, clampedUv).rgb;
    vec3 hdr = (sceneCol + bloomCol * uBloomStrength) * horizonMask + photonGlow;

    gl_FragColor = vec4(hdr, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

function createTarget(
  w: number,
  h: number,
  depthBuffer: boolean
): THREE.WebGLRenderTarget {
  return new THREE.WebGLRenderTarget(w, h, {
    type: THREE.HalfFloatType,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    format: THREE.RGBAFormat,
    depthBuffer,
    stencilBuffer: false,
    samples: 0,
  });
}

export class DualKawaseLensingComposer {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.Camera;

  private readonly postScene: THREE.Scene;
  private readonly postCamera: THREE.OrthographicCamera;
  private readonly quadGeo: THREE.BufferGeometry;
  private readonly quadMesh: THREE.Mesh;

  private sceneRT: THREE.WebGLRenderTarget;
  private halfRT: THREE.WebGLRenderTarget;
  private quarterRT: THREE.WebGLRenderTarget;
  private eighthRT: THREE.WebGLRenderTarget;
  private quarterUpRT: THREE.WebGLRenderTarget;
  private halfUpRT: THREE.WebGLRenderTarget;

  private readonly brightMat: THREE.ShaderMaterial;
  private readonly downMat: THREE.ShaderMaterial;
  private readonly upMat: THREE.ShaderMaterial;
  private readonly compositeMat: THREE.ShaderMaterial;

  private width: number;
  private height: number;
  private pixelRatio: number;
  private sizes: DualKawaseSizes;

  private readonly bhUniforms: THREE.Vector4[] = [
    new THREE.Vector4(),
    new THREE.Vector4(),
    new THREE.Vector4(),
    new THREE.Vector4(),
  ];

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.Camera,
    width: number,
    height: number,
    pixelRatio: number,
    bloomStrength = 0.36,
    bloomThreshold = 0.88
  ) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.pixelRatio = Math.max(0.5, pixelRatio);
    this.sizes = computeDualKawaseSizes(this.width, this.height, this.pixelRatio);

    this.sceneRT = createTarget(this.sizes.fullW, this.sizes.fullH, true);
    this.halfRT = createTarget(this.sizes.halfW, this.sizes.halfH, false);
    this.quarterRT = createTarget(this.sizes.quarterW, this.sizes.quarterH, false);
    this.eighthRT = createTarget(this.sizes.eighthW, this.sizes.eighthH, false);
    this.quarterUpRT = createTarget(this.sizes.quarterW, this.sizes.quarterH, false);
    this.halfUpRT = createTarget(this.sizes.halfW, this.sizes.halfH, false);

    this.quadGeo = new THREE.BufferGeometry();
    this.quadGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)
    );
    this.quadGeo.setAttribute(
      'uv',
      new THREE.BufferAttribute(new Float32Array([0, 0, 2, 0, 0, 2]), 2)
    );

    this.brightMat = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERTEX,
      fragmentShader: BRIGHT_EXTRACT_FRAGMENT,
      uniforms: {
        uTex: { value: null },
        uTexelSize: { value: new THREE.Vector2(1 / this.sizes.fullW, 1 / this.sizes.fullH) },
        uThreshold: { value: bloomThreshold },
      },
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });

    this.downMat = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERTEX,
      fragmentShader: KAWASE_DOWN_FRAGMENT,
      uniforms: {
        uTex: { value: null },
        uTexelSize: { value: new THREE.Vector2() },
      },
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });

    this.upMat = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERTEX,
      fragmentShader: KAWASE_UP_FRAGMENT,
      uniforms: {
        uTex: { value: null },
        uBaseTex: { value: null },
        uTexelSize: { value: new THREE.Vector2() },
        uBlend: { value: 0.62 },
      },
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });

    this.compositeMat = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERTEX,
      fragmentShader: COMPOSITE_LENSING_FRAGMENT,
      uniforms: {
        uSceneTex: { value: this.sceneRT.texture },
        uBloomTex: { value: this.halfUpRT.texture },
        uBloomStrength: { value: bloomStrength },
        uAspect: { value: this.sizes.fullW / Math.max(1, this.sizes.fullH) },
        uBhCount: { value: 0 },
        uBhData: { value: this.bhUniforms },
      },
      depthTest: false,
      depthWrite: false,
      toneMapped: true,
    });

    this.quadMesh = new THREE.Mesh(this.quadGeo, this.compositeMat);
    this.quadMesh.frustumCulled = false;
    this.postScene = new THREE.Scene();
    this.postScene.add(this.quadMesh);
    this.postCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  }

  public setBlackHoles(count: number): void {
    this.compositeMat.uniforms.uBhCount.value = Math.max(0, Math.min(4, count));
  }

  public setBlackHoleSlot(
    index: number,
    uvX: number,
    uvY: number,
    radiusUv: number,
    intensity: number
  ): void {
    if (index < 0 || index >= 4) return;
    this.bhUniforms[index].set(uvX, uvY, radiusUv, intensity);
  }

  public setPixelRatio(pixelRatio: number): void {
    const safePr = Math.max(0.5, pixelRatio);
    if (Math.abs(safePr - this.pixelRatio) < 0.005) return;
    this.pixelRatio = safePr;
    this.resizeTargets();
  }

  public setSize(width: number, height: number): void {
    const w = Math.max(1, width);
    const h = Math.max(1, height);
    if (w === this.width && h === this.height) return;
    this.width = w;
    this.height = h;
    this.resizeTargets();
  }

  private resizeTargets(): void {
    this.sizes = computeDualKawaseSizes(this.width, this.height, this.pixelRatio);
    this.sceneRT.setSize(this.sizes.fullW, this.sizes.fullH);
    this.halfRT.setSize(this.sizes.halfW, this.sizes.halfH);
    this.quarterRT.setSize(this.sizes.quarterW, this.sizes.quarterH);
    this.eighthRT.setSize(this.sizes.eighthW, this.sizes.eighthH);
    this.quarterUpRT.setSize(this.sizes.quarterW, this.sizes.quarterH);
    this.halfUpRT.setSize(this.sizes.halfW, this.sizes.halfH);
    this.compositeMat.uniforms.uAspect.value =
      this.sizes.fullW / Math.max(1, this.sizes.fullH);
  }

  public render(): void {
    const prevAutoClear = this.renderer.autoClear;
    this.renderer.autoClear = true;

    this.renderer.setRenderTarget(this.sceneRT);
    this.renderer.render(this.scene, this.camera);

    this.renderer.autoClear = false;

    this.brightMat.uniforms.uTex.value = this.sceneRT.texture;
    this.brightMat.uniforms.uTexelSize.value.set(
      1 / this.sizes.fullW,
      1 / this.sizes.fullH
    );
    this.quadMesh.material = this.brightMat;
    this.renderer.setRenderTarget(this.halfRT);
    this.renderer.render(this.postScene, this.postCamera);

    this.downMat.uniforms.uTex.value = this.halfRT.texture;
    this.downMat.uniforms.uTexelSize.value.set(
      1 / this.sizes.halfW,
      1 / this.sizes.halfH
    );
    this.quadMesh.material = this.downMat;
    this.renderer.setRenderTarget(this.quarterRT);
    this.renderer.render(this.postScene, this.postCamera);

    this.downMat.uniforms.uTex.value = this.quarterRT.texture;
    this.downMat.uniforms.uTexelSize.value.set(
      1 / this.sizes.quarterW,
      1 / this.sizes.quarterH
    );
    this.renderer.setRenderTarget(this.eighthRT);
    this.renderer.render(this.postScene, this.postCamera);

    this.upMat.uniforms.uTex.value = this.eighthRT.texture;
    this.upMat.uniforms.uBaseTex.value = this.quarterRT.texture;
    this.upMat.uniforms.uTexelSize.value.set(
      1 / this.sizes.eighthW,
      1 / this.sizes.eighthH
    );
    this.upMat.uniforms.uBlend.value = 0.65;
    this.quadMesh.material = this.upMat;
    this.renderer.setRenderTarget(this.quarterUpRT);
    this.renderer.render(this.postScene, this.postCamera);

    this.upMat.uniforms.uTex.value = this.quarterUpRT.texture;
    this.upMat.uniforms.uBaseTex.value = this.halfRT.texture;
    this.upMat.uniforms.uTexelSize.value.set(
      1 / this.sizes.quarterW,
      1 / this.sizes.quarterH
    );
    this.upMat.uniforms.uBlend.value = 0.56;
    this.renderer.setRenderTarget(this.halfUpRT);
    this.renderer.render(this.postScene, this.postCamera);

    this.compositeMat.uniforms.uSceneTex.value = this.sceneRT.texture;
    this.compositeMat.uniforms.uBloomTex.value = this.halfUpRT.texture;
    this.quadMesh.material = this.compositeMat;
    this.renderer.setRenderTarget(null);
    this.renderer.render(this.postScene, this.postCamera);

    this.renderer.autoClear = prevAutoClear;
  }

  public dispose(): void {
    this.sceneRT.dispose();
    this.halfRT.dispose();
    this.quarterRT.dispose();
    this.eighthRT.dispose();
    this.quarterUpRT.dispose();
    this.halfUpRT.dispose();
    this.brightMat.dispose();
    this.downMat.dispose();
    this.upMat.dispose();
    this.compositeMat.dispose();
    this.quadGeo.dispose();
  }
}

export interface GravitationalLensingPassHandle {
  pass: ShaderPass;
  setAspect: (aspect: number) => void;
  setBlackHoles: (count: number) => void;
  setBlackHoleSlot: (
    index: number,
    uvX: number,
    uvY: number,
    radiusUv: number,
    intensity: number
  ) => void;
}

const PASS_LENSING_VERTEX = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const PASS_LENSING_FRAGMENT = `
  uniform sampler2D tDiffuse;
  uniform float uAspect;
  uniform int uBhCount;
  uniform vec4 uBhData[4];
  varying vec2 vUv;

  void main() {
    vec2 sampleUv = vUv;
    float horizonMask = 1.0;
    vec3 photonGlow = vec3(0.0);

    for (int i = 0; i < 4; i++) {
      if (i >= uBhCount) break;
      vec4 bh = uBhData[i];
      float rs = bh.z;
      if (rs <= 0.0005 || bh.w <= 0.001) continue;

      vec2 delta = vec2((sampleUv.x - bh.x) * uAspect, sampleUv.y - bh.y);
      float r = length(delta);
      float maxInfl = rs * 7.8;
      if (r >= maxInfl) continue;

      float falloff = smoothstep(maxInfl, rs * 1.08, r);
      float safeR = max(r, rs * 0.42);
      float bendMag = (rs * rs) / (safeR * safeR) * 0.48 * bh.w * falloff;
      vec2 dirUv = delta / max(r, 1e-4);
      vec2 deflect = vec2(dirUv.x / max(uAspect, 0.2), dirUv.y) * min(bendMag * rs * 2.6, 0.28);
      sampleUv -= deflect;

      float eh = smoothstep(rs * 0.86, rs * 1.04, r);
      horizonMask = min(horizonMask, mix(1.0, eh, clamp(bh.w, 0.0, 1.0)));

      float ringDist = abs(r - rs * 1.14) / max(rs * 0.24, 0.002);
      float photon = exp(-ringDist * ringDist * 1.65) * bh.w;
      float outerHalo = exp(-max(0.0, r - rs * 1.1) / max(rs * 1.35, 0.004)) * 0.28 * bh.w;
      float doppler = clamp(0.5 + 0.5 * (dirUv.x * 0.85 - dirUv.y * 0.52), 0.0, 1.0);
      vec3 ringTint = mix(vec3(0.52, 0.32, 1.0), vec3(1.0, 0.72, 0.28), doppler);
      photonGlow += ringTint * (photon * 1.45 + outerHalo) * smoothstep(rs * 0.82, rs * 1.02, r);
    }

    vec2 clampedUv = clamp(sampleUv, vec2(0.001), vec2(0.999));
    vec4 base = texture2D(tDiffuse, clampedUv);
    gl_FragColor = vec4(base.rgb * horizonMask + photonGlow, base.a);
  }
`;

export function createGravitationalLensingPass(
  aspect: number
): GravitationalLensingPassHandle {
  const bhSlots = [
    new THREE.Vector4(),
    new THREE.Vector4(),
    new THREE.Vector4(),
    new THREE.Vector4(),
  ];
  const pass = new ShaderPass({
    uniforms: {
      tDiffuse: { value: null },
      uAspect: { value: Math.max(0.2, aspect) },
      uBhCount: { value: 0 },
      uBhData: { value: bhSlots },
    },
    vertexShader: PASS_LENSING_VERTEX,
    fragmentShader: PASS_LENSING_FRAGMENT,
  });
  pass.enabled = false;
  return {
    pass,
    setAspect: (nextAspect: number) => {
      pass.uniforms.uAspect.value = Math.max(0.2, nextAspect);
    },
    setBlackHoles: (count: number) => {
      const clamped = Math.max(0, Math.min(4, count));
      pass.uniforms.uBhCount.value = clamped;
      pass.enabled = clamped > 0;
    },
    setBlackHoleSlot: (
      index: number,
      uvX: number,
      uvY: number,
      radiusUv: number,
      intensity: number
    ) => {
      if (index < 0 || index >= 4) return;
      (pass.uniforms.uBhData.value as THREE.Vector4[])[index].set(
        uvX,
        uvY,
        radiusUv,
        intensity
      );
    },
  };
}
