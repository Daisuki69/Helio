import * as THREE from 'three';

export interface PlanetSurfaceShaderUniforms {
  uTime: { value: number };
  uPlanetCenter: { value: THREE.Vector3 };
  uPlanetRadius: { value: number };
  uAtmoColor: { value: THREE.Color };
  uSunsetColor: { value: THREE.Color };
  uAtmoStrength: { value: number };
  uIsWaterWorld: { value: number };
  uIsGasGiant: { value: number };
  uHasClouds: { value: number };
  uCloudMap: { value: THREE.Texture | null };
  uCloudRotDelta: { value: number };
  uHasCityLights: { value: number };
  uCityLightsMap: { value: THREE.Texture | null };
  uHasRings: { value: number };
  uRingInner: { value: number };
  uRingOuter: { value: number };
  uRingNormal: { value: THREE.Vector3 };
  uRingTex: { value: THREE.Texture | null };
  uRingOpacity: { value: number };
  uCrackLevel: { value: number };
  uDamageMap: { value: THREE.Texture | null };
  uHasDamageMap: { value: number };
}

export interface PlanetCloudShaderUniforms {
  uTime: { value: number };
  uPlanetCenter: { value: THREE.Vector3 };
  uPlanetRadius: { value: number };
  uApproach: { value: number };
}

export interface PlanetAtmosphereHandle {
  material: THREE.ShaderMaterial;
  uniforms: {
    uColor: { value: THREE.Color };
    uSunsetColor: { value: THREE.Color };
    uIntensity: { value: number };
    uPlanetCenter: { value: THREE.Vector3 };
    uPlanetRadius: { value: number };
    uAtmoRadius: { value: number };
    uApproach: { value: number };
  };
}

export interface PlanetaryRingHandle {
  material: THREE.ShaderMaterial;
  uniforms: {
    uRingTex: { value: THREE.Texture };
    uOpacity: { value: number };
    uPlanetCenter: { value: THREE.Vector3 };
    uPlanetRadius: { value: number };
  };
}

const GLSL_NOISE_3D = /* glsl */ `
  float oHash3(vec3 p) {
    p = fract(p * 0.3183099 + vec3(0.11, 0.17, 0.23));
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }

  float oNoise3(vec3 x) {
    vec3 i = floor(x);
    vec3 f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(oHash3(i + vec3(0,0,0)), oHash3(i + vec3(1,0,0)), f.x),
          mix(oHash3(i + vec3(0,1,0)), oHash3(i + vec3(1,1,0)), f.x), f.y),
      mix(mix(oHash3(i + vec3(0,0,1)), oHash3(i + vec3(1,0,1)), f.x),
          mix(oHash3(i + vec3(0,1,1)), oHash3(i + vec3(1,1,1)), f.x), f.y),
      f.z
    );
  }

  float oFbm2(vec3 p) {
    return 0.62 * oNoise3(p) + 0.38 * oNoise3(p * 2.13 + vec3(0.19, -0.14, 0.11));
  }

  float oFbm3(vec3 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 3; i++) {
      v += a * oNoise3(p);
      p = p * 2.13 + vec3(0.19, -0.14, 0.11);
      a *= 0.5;
    }
    return v;
  }

  vec3 oHash3v(vec3 p) {
    p = vec3(
      dot(p, vec3(127.1, 311.7, 74.7)),
      dot(p, vec3(269.5, 183.3, 246.1)),
      dot(p, vec3(113.5, 271.9, 124.6))
    );
    return fract(sin(p) * 43758.5453);
  }

  float oVoronoiEdge(vec3 x) {
    vec3 n = floor(x);
    vec3 f = fract(x);
    float d1 = 8.0;
    float d2 = 8.0;
    for (int k = -1; k <= 1; k++) {
      for (int j = -1; j <= 1; j++) {
        for (int i = -1; i <= 1; i++) {
          vec3 g = vec3(float(i), float(j), float(k));
          vec3 o = oHash3v(n + g);
          vec3 r = g + o - f;
          float d = dot(r, r);
          if (d < d1) {
            d2 = d1;
            d1 = d;
          } else if (d < d2) {
            d2 = d;
          }
        }
      }
    }
    return sqrt(d2) - sqrt(d1);
  }

  vec3 oBlackbodyHeat(float h) {
    vec3 deepRed = vec3(0.88, 0.07, 0.015);
    vec3 orange = vec3(2.15, 0.56, 0.06);
    vec3 whiteHot = vec3(3.15, 2.42, 1.38);
    vec3 col = mix(vec3(0.0), deepRed, smoothstep(0.02, 0.34, h));
    col = mix(col, orange, smoothstep(0.34, 0.70, h));
    col = mix(col, whiteHot, smoothstep(0.70, 0.98, h));
    return col;
  }
`;

/**
 * Animated stellar photosphere with 3D procedural turbulent plasma granulation,
 * convective cells, sunspots, and realistic limb darkening.
 */
export function createStarSurfaceMaterial(
  coreHex: string,
  surfaceHex: string,
  coronaHex: string
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uCoreColor: { value: new THREE.Color(coreHex) },
      uSurfaceColor: { value: new THREE.Color(surfaceHex) },
      uCoronaColor: { value: new THREE.Color(coronaHex) },
    },
    vertexShader: `
      varying vec3 vNormal;
      varying vec3 vPos;
      varying vec3 vViewDir;

      void main() {
        vPos = normalize(position);
        vNormal = normalize(normalMatrix * normal);
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uCoreColor;
      uniform vec3 uSurfaceColor;
      uniform vec3 uCoronaColor;

      varying vec3 vNormal;
      varying vec3 vPos;
      varying vec3 vViewDir;

      ${GLSL_NOISE_3D}

      float fbm(vec3 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 4; i++) {
          v += a * oNoise3(p);
          p = p * 2.08 + vec3(0.15, -0.12, 0.08);
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 p = vPos * 4.8;
        float t = uTime * 0.22;
        float n1 = fbm(p + vec3(t, -t * 0.6, t * 0.4));
        float n2 = fbm(p * 2.1 - vec3(t * 0.8, t * 0.5, -t * 0.3) + n1 * 1.4);
        float granulation = clamp(n1 * 0.55 + n2 * 0.55, 0.0, 1.0);

        float spotMask = smoothstep(0.24, 0.36, n1);

        float ndotv = clamp(dot(normalize(vNormal), normalize(vViewDir)), 0.0, 1.0);
        float limb = pow(ndotv, 0.45);
        float rimGlow = pow(1.0 - ndotv, 2.4);

        vec3 col = mix(uCoronaColor, uSurfaceColor, granulation);
        col = mix(col, uCoreColor, smoothstep(0.52, 0.92, granulation) * (0.45 + 0.55 * limb));
        col *= (0.68 + 0.32 * spotMask);
        col += uCoronaColor * rimGlow * 0.92;

        gl_FragColor = vec4(col * 1.42, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    toneMapped: true,
  });
}

/**
 * Additive Fresnel chromosphere shell around a host star.
 */
export function createStarCoronaShellMaterial(coronaHex: string): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(coronaHex) },
      uTime: { value: 0 },
    },
    vertexShader: `
      varying vec3 vNormal;
      varying vec3 vViewDir;
      varying vec3 vPos;

      void main() {
        vPos = normalize(position);
        vNormal = normalize(normalMatrix * normal);
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uTime;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      varying vec3 vPos;

      void main() {
        float ndotv = max(0.0, dot(normalize(vNormal), normalize(vViewDir)));
        float fresnel = pow(1.0 - ndotv, 3.0);
        float shimmer = 0.86 + 0.14 * sin(vPos.y * 12.0 + uTime * 1.4) * cos(vPos.x * 10.0 - uTime);
        float alpha = fresnel * 0.72 * shimmer;
        gl_FragColor = vec4(uColor * 1.55, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.FrontSide,
    toneMapped: true,
  });
}

/**
 * Physical BackSide Rayleigh + Mie atmospheric sky-dome & curved horizon scattering shell.
 * Falls off cleanly to zero on the night side while concentrating warm amber-red scatter at the terminator.
 */
export function createAtmosphereMaterial(
  atmoHex: string,
  intensity = 0.7,
  planetRadius = 50.0,
  atmoRadius = 54.25
): PlanetAtmosphereHandle {
  const baseCol = new THREE.Color(atmoHex);
  const sunsetCol = baseCol.clone().lerp(new THREE.Color('#ff7a33'), 0.76);

  const uniforms = {
    uColor: { value: baseCol },
    uSunsetColor: { value: sunsetCol },
    uIntensity: { value: intensity },
    uPlanetCenter: { value: new THREE.Vector3() },
    uPlanetRadius: { value: planetRadius },
    uAtmoRadius: { value: atmoRadius },
    uApproach: { value: 0 },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: `
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;

      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform vec3 uSunsetColor;
      uniform float uIntensity;
      uniform vec3 uPlanetCenter;
      uniform float uPlanetRadius;
      uniform float uAtmoRadius;
      uniform float uApproach;

      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;

      void main() {
        vec3 ro = cameraPosition - uPlanetCenter;
        vec3 rd = normalize(vWorldPos - cameraPosition);
        float b = length(cross(ro, rd));
        float span = max(0.01, uAtmoRadius - uPlanetRadius);
        float h = clamp((b - uPlanetRadius) / span, 0.0, 1.0);
        float camDist = length(ro);
        float insideAtmo = smoothstep(uAtmoRadius * 1.18, uPlanetRadius * 1.012, camDist);

        float zenithFade = mix(0.28, 1.0, pow(clamp(b / max(0.01, uPlanetRadius), 0.0, 1.0), 2.0));
        float limbFalloff = exp(-h * 4.5) * pow(1.0 - h, 1.65) * zenithFade;
        float skyDomeFill = insideAtmo * zenithFade * pow(1.0 - h, 1.05) * 0.68;

        vec3 sampleDir = normalize(vWorldPos - uPlanetCenter);
        vec3 L = normalize(-uPlanetCenter - rd * 0.001);
        if (length(uPlanetCenter) > 0.01) {
          L = normalize(-uPlanetCenter);
        }

        float sunDot = dot(sampleDir, L);
        // Clean night-side drop to space black, zero glowing halo around dark limb
        float daySide = smoothstep(-0.18, 0.44, sunDot);
        // Warm amber-red Rayleigh/Mie twilight glow concentrated along terminator
        float terminator = exp(-pow((sunDot + 0.03) * 4.2, 2.0));
        float miePhase = pow(max(0.0, dot(rd, L)), 5.0);

        vec3 rayleighCol = mix(uColor, uColor * 1.38, 1.0 - h);
        vec3 termHue = mix(uSunsetColor, vec3(1.0, 0.34, 0.11), 0.45);
        vec3 scatterCol = mix(
          rayleighCol,
          termHue * 1.42,
          clamp(terminator * 0.82 + miePhase * 0.58, 0.0, 0.95)
        );

        float alpha = (
          limbFalloff * (daySide * 0.96 + terminator * 0.56) +
          skyDomeFill * (0.018 * insideAtmo + 0.98 * daySide)
        ) * uIntensity * (0.98 + 0.48 * uApproach);
        alpha = clamp(alpha, 0.0, 0.94);

        gl_FragColor = vec4(scatterCol * (1.12 + 0.36 * miePhase), alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.BackSide,
    toneMapped: true,
  });

  return { material, uniforms };
}

/**
 * Physical planetary ring shader with analytical ray-sphere planet eclipse shadow wedge
 * and subtle ice-crystal forward/backscatter phase-angle lighting.
 */
export function createPlanetaryRingMaterial(
  ringTex: THREE.Texture,
  opacity: number,
  planetRadius: number
): PlanetaryRingHandle {
  const uniforms = {
    uRingTex: { value: ringTex },
    uOpacity: { value: opacity },
    uPlanetCenter: { value: new THREE.Vector3() },
    uPlanetRadius: { value: Math.max(0.1, planetRadius) },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vWorldPos;

      void main() {
        vUv = uv;
        vec4 wPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = wPos.xyz;
        gl_Position = projectionMatrix * viewMatrix * wPos;
      }
    `,
    fragmentShader: `
      uniform sampler2D uRingTex;
      uniform float uOpacity;
      uniform vec3 uPlanetCenter;
      uniform float uPlanetRadius;

      varying vec2 vUv;
      varying vec3 vWorldPos;

      void main() {
        vec4 tex = texture2D(uRingTex, vec2(vUv.x, 0.5));
        if (tex.a < 0.005) discard;

        // Subtle radial micro-ringlet modulation close up
        float fineBand = 0.92 + 0.08 * sin(vUv.x * 1600.0);

        // Analytical ray-sphere eclipse shadow cast by host planet onto its own rings
        vec3 L = normalize(-vWorldPos);
        vec3 ro = vWorldPos - uPlanetCenter;
        float proj = dot(ro, L);
        float eclipse = 1.0;
        if (proj < 0.0) {
          float dPerp = length(ro - L * proj);
          eclipse = smoothstep(uPlanetRadius * 0.975, uPlanetRadius * 1.032, dPerp);
        }

        // Ice-crystal phase-angle opposition surge & forward scattering
        vec3 V = normalize(cameraPosition - vWorldPos);
        float cosPhase = dot(-V, L);
        float backScatter = 0.82 + 0.34 * pow(max(0.0, -cosPhase), 2.5);
        float forwardScatter = 0.58 * pow(max(0.0, cosPhase), 4.0);

        vec3 lit = tex.rgb * fineBand * (backScatter + forwardScatter) * (0.02 + 0.98 * eclipse);
        gl_FragColor = vec4(lit, clamp(tex.a * uOpacity, 0.0, 0.98));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: true,
  });

  return { material, uniforms };
}

/**
 * Injects infinite-resolution 3D procedural micro-detail, analytical cloud & ring shadows,
 * dark night-side IBL attenuation, Earth city lights & aurora, dynamic cooling lava craters,
 * and Voronoi tectonic crack fissures into a PBR planet surface material.
 */
export function enhancePlanetSurfaceMaterial(
  material: THREE.MeshStandardMaterial,
  opts: {
    planetRadius: number;
    atmoHex?: string;
    atmoIntensity?: number;
    isWaterWorld: boolean;
    isGasGiant: boolean;
    cloudMap?: THREE.Texture | null;
    cityLightsMap?: THREE.Texture | null;
    ringTex?: THREE.Texture | null;
    ringInner?: number;
    ringOuter?: number;
    ringOpacity?: number;
    damageMap?: THREE.Texture | null;
  }
): PlanetSurfaceShaderUniforms {
  const baseAtmo = new THREE.Color(opts.atmoHex ?? '#38bdf8');
  const sunsetCol = baseAtmo.clone().lerp(new THREE.Color('#ff7a33'), 0.72);

  const uniforms: PlanetSurfaceShaderUniforms = {
    uTime: { value: 0 },
    uPlanetCenter: { value: new THREE.Vector3() },
    uPlanetRadius: { value: Math.max(0.1, opts.planetRadius) },
    uAtmoColor: { value: baseAtmo },
    uSunsetColor: { value: sunsetCol },
    uAtmoStrength: { value: opts.atmoHex ? (opts.atmoIntensity ?? 0.65) : 0 },
    uIsWaterWorld: { value: opts.isWaterWorld ? 1 : 0 },
    uIsGasGiant: { value: opts.isGasGiant ? 1 : 0 },
    uHasClouds: { value: opts.cloudMap ? 1 : 0 },
    uCloudMap: { value: opts.cloudMap ?? null },
    uCloudRotDelta: { value: 0 },
    uHasCityLights: { value: opts.cityLightsMap ? 1 : 0 },
    uCityLightsMap: { value: opts.cityLightsMap ?? null },
    uHasRings: { value: opts.ringTex ? 1 : 0 },
    uRingInner: { value: opts.ringInner ?? 0 },
    uRingOuter: { value: opts.ringOuter ?? 0 },
    uRingNormal: { value: new THREE.Vector3(0, 1, 0) },
    uRingTex: { value: opts.ringTex ?? null },
    uRingOpacity: { value: opts.ringOpacity ?? 0.85 },
    uCrackLevel: { value: 0 },
    uDamageMap: { value: opts.damageMap ?? null },
    uHasDamageMap: { value: opts.damageMap ? 1 : 0 },
  };

  material.customProgramCacheKey = () =>
    `orrery-planet-v3-${opts.isWaterWorld ? 'w' : 'd'}-${opts.isGasGiant ? 'g' : 'r'}-${opts.atmoHex ? 'a' : 'v'}-${opts.cloudMap ? 'c' : 'n'}-${opts.cityLightsMap ? 'l' : 'n'}-${opts.ringTex ? 'k' : 'n'}`;

  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uPlanetRadius;
        uniform vec3 uPlanetCenter;
        varying vec3 vObjDir;
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        varying vec3 vOrreryViewPos;
        varying vec3 vLocalSunDir;
        varying vec2 vPlanetUv;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vObjDir = position / max(0.01, uPlanetRadius);
        vPlanetUv = uv;
        vec4 oWorldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = oWorldPos.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        vOrreryViewPos = (modelViewMatrix * vec4(position, 1.0)).xyz;
        vec3 oSunWorld = length(uPlanetCenter) > 0.01 ? normalize(-uPlanetCenter) : vec3(0.0, 0.0, 1.0);
        vLocalSunDir = normalize(oSunWorld * mat3(modelMatrix));`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        uniform vec3 uPlanetCenter;
        uniform float uPlanetRadius;
        uniform vec3 uAtmoColor;
        uniform vec3 uSunsetColor;
        uniform float uAtmoStrength;
        uniform float uIsWaterWorld;
        uniform float uIsGasGiant;
        uniform float uHasClouds;
        uniform sampler2D uCloudMap;
        uniform float uCloudRotDelta;
        uniform float uHasCityLights;
        uniform sampler2D uCityLightsMap;
        uniform float uHasRings;
        uniform float uRingInner;
        uniform float uRingOuter;
        uniform vec3 uRingNormal;
        uniform sampler2D uRingTex;
        uniform float uRingOpacity;
        uniform float uCrackLevel;
        uniform sampler2D uDamageMap;
        uniform float uHasDamageMap;
        varying vec3 vObjDir;
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        varying vec3 vOrreryViewPos;
        varying vec3 vLocalSunDir;
        varying vec2 vPlanetUv;
        ${GLSL_NOISE_3D}`
      )
      .replace(
        '#include <map_fragment>',
        `float oCamAlt = length(cameraPosition - uPlanetCenter) / max(0.01, uPlanetRadius);
        float oSurfMed = 0.5;
        float oSurfFine = 0.5;
        vec4 oDamSample = uHasDamageMap > 0.5 ? texture2D(uDamageMap, vPlanetUv) : vec4(0.0);
        float oDamScorch = oDamSample.r;
        float oDamHeat = oDamSample.g;
        float oDamFrost = oDamSample.b;
        float oDamRim = oDamSample.a;
        #ifdef USE_MAP
          vec2 oUvJitter = vec2(0.0);
          if (oCamAlt < 3.2 && uIsGasGiant < 0.5) {
            float oWarpAmt = smoothstep(3.2, 1.04, oCamAlt) * 0.0026;
            oUvJitter = vec2(
              oNoise3(vObjDir * 85.0) - 0.5,
              oNoise3(vObjDir * 85.0 + vec3(5.2, 1.3, 8.7)) - 0.5
            ) * oWarpAmt;
          }
          vec4 sampledDiffuseColor = texture2D( map, vMapUv + oUvJitter );
          #ifdef DECODE_VIDEO_TEXTURE
            sampledDiffuseColor = sRGBTransferEOTF( sampledDiffuseColor );
          #endif
          diffuseColor *= sampledDiffuseColor;
        #endif`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float oNearDetail = smoothstep(2.6, 1.03, oCamAlt);
        vec3 oSampleP = uIsGasGiant > 0.5
          ? vec3(vObjDir.x * 0.55 + uTime * 0.008, vObjDir.y * 2.4, vObjDir.z * 0.55)
          : vObjDir;

        if (uIsWaterWorld > 0.5 && abs(vObjDir.y) > 0.76) {
          float oPoleLat = abs(vObjDir.y) + (oNoise3(vObjDir * 16.0) - 0.5) * 0.09;
          float oPolarCap = smoothstep(0.88, 0.96, oPoleLat);
          vec3 oIceCol = mix(vec3(0.84, 0.91, 0.97), vec3(0.96, 0.98, 1.0), oNoise3(vObjDir * 42.0));
          diffuseColor.rgb = mix(diffuseColor.rgb, oIceCol, oPolarCap);
        }

        float oMicro = oFbm2(oSampleP * 28.0);
        float oGrit = (oMicro - 0.5) * 0.24;
        if (oCamAlt < 2.65) {
          oSurfMed = oNoise3(oSampleP * 130.0);
          oSurfFine = oNoise3(oSampleP * 380.0);
          oGrit += (oSurfMed - 0.5) * 0.30 * oNearDetail + (oSurfFine - 0.5) * 0.24 * oNearDetail;
        }
        diffuseColor.rgb = clamp(diffuseColor.rgb * (1.0 + oGrit), 0.0, 1.32);

        // Apply crisp fragment-level damage mask (charred obsidian craters, ejecta rims, frost coastlines)
        if (uHasDamageMap > 0.5) {
          if (oDamScorch > 0.01) {
            float oCharMask = smoothstep(0.05, 0.75, oDamScorch + (oMicro - 0.5) * 0.14);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.045, 0.038, 0.035), oCharMask * 0.88);
          }
          if (oDamRim > 0.02) {
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.39, 0.36), clamp(oDamRim * 0.45, 0.0, 0.45));
          }
          if (oDamFrost > 0.01) {
            float oFrostMask = smoothstep(0.24, 0.72, oDamFrost + (oMicro - 0.5) * 0.24);
            vec3 oGlacial = mix(vec3(0.72, 0.91, 0.99), vec3(0.94, 0.98, 1.0), oMicro);
            diffuseColor.rgb = mix(diffuseColor.rgb, oGlacial, oFrostMask * 0.92);
          }
        }`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        float oIsOcean = smoothstep(0.62, 0.36, roughnessFactor) * uIsWaterWorld;
        if (oCamAlt < 2.65) {
          float oWaveNear = smoothstep(2.6, 1.04, oCamAlt);
          float oRipple = oIsOcean > 0.05
            ? oNoise3(vObjDir * 95.0 + vec3(uTime * 0.16, 0.0, -uTime * 0.11))
            : 0.5;
          roughnessFactor = clamp(
            roughnessFactor + (1.0 - oIsOcean) * (oSurfMed - 0.5) * 0.14 * oWaveNear - oIsOcean * (0.08 - oRipple * 0.06),
            0.14,
            0.98
          );
        }
        if (uHasDamageMap > 0.5) {
          roughnessFactor = mix(roughnessFactor, 0.96, smoothstep(0.1, 0.65, oDamScorch));
          roughnessFactor = mix(roughnessFactor, 0.24, smoothstep(0.25, 0.75, oDamFrost));
        }`
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        if (oCamAlt < 2.65 && uIsGasGiant < 0.5) {
          float oNearNorm = smoothstep(2.6, 1.03, oCamAlt);
          float oDetailAmp = mix(0.018, 0.24, oNearNorm);
          float oOc = smoothstep(0.62, 0.36, roughnessFactor) * uIsWaterWorld;
          float oH = mix(
            oSurfMed * 0.56 + oSurfFine * 0.44,
            oNoise3(vObjDir * 52.0 + vec3(uTime * 0.14, 0.0, -uTime * 0.10)) * 0.42,
            oOc
          );
          vec3 dPosX = dFdx(vOrreryViewPos);
          vec3 dPosY = dFdy(vOrreryViewPos);
          float dHX = dFdx(oH);
          float dHY = dFdy(oH);
          float det = max(1e-7, dot(cross(dPosX, dPosY), cross(dPosX, dPosY)));
          vec3 surfGrad = (dHX * cross(normal, dPosY) + dHY * cross(dPosX, normal)) * inversesqrt(det);
          normal = normalize(normal - surfGrad * clamp(oDetailAmp * 1.4, 0.0, 0.32));
        }`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        vec3 oSurfWNorm = normalize(vWorldNormal);
        vec3 oSurfSun = normalize(-vWorldPos);
        float oSurfNdotL = dot(oSurfWNorm, oSurfSun);

        // Earth night-side city lights & faint polar auroral shimmer
        if (uHasCityLights > 0.5) {
          float oCityNight = smoothstep(0.05, -0.18, oSurfNdotL);
          if (oCityNight > 0.005) {
            vec3 oCityCol = texture2D(uCityLightsMap, vPlanetUv).rgb;
            float oDamageMask = (1.0 - smoothstep(0.15, 0.65, oDamScorch)) * (1.0 - smoothstep(0.25, 0.7, oDamFrost));
            float oTwinkle = 0.88 + 0.12 * oNoise3(vObjDir * 44.0 + vec3(uTime * 0.15, 0.0, 0.0));
            totalEmissiveRadiance += oCityCol * oCityNight * oDamageMask * oTwinkle * 1.65;
          }
          float oLatAbs = abs(vObjDir.y);
          if (oLatAbs > 0.76 && oLatAbs < 0.95) {
            float oAuroraBand = exp(-pow((oLatAbs - 0.845) / 0.045, 2.0));
            float oCurtain = oNoise3(vec3(vObjDir.x * 11.0 + uTime * 0.25, vObjDir.y * 8.0, vObjDir.z * 11.0 - uTime * 0.2));
            float oAurNight = smoothstep(0.12, -0.24, oSurfNdotL);
            vec3 oAurCol = mix(vec3(0.12, 0.92, 0.45), vec3(0.45, 0.25, 0.92), smoothstep(0.55, 0.85, oCurtain));
            totalEmissiveRadiance += oAurCol * oAuroraBand * smoothstep(0.45, 0.85, oCurtain) * oAurNight * 0.34;
          }
        }

        // Dynamic cooling lava thermal emission (blazing white-yellow -> orange -> cherry red -> obsidian)
        if (uHasDamageMap > 0.5 && oDamHeat > 0.01) {
          float oCrustFracture = smoothstep(0.30, 0.72, oNoise3(vObjDir * 44.0) * 0.65 + oDamHeat * 0.55);
          float oHeatVal = clamp(oDamHeat * (0.55 + 0.65 * oCrustFracture), 0.0, 1.0);
          totalEmissiveRadiance += oBlackbodyHeat(oHeatVal);
        }

        // Shader-driven Voronoi tectonic fissure crack network under critical structural damage
        if (uCrackLevel > 0.005) {
          vec3 oCrackWarp = vObjDir * 5.4 + vec3(oNoise3(vObjDir * 13.0) - 0.5) * 0.34;
          float oVEdge = oVoronoiEdge(oCrackWarp);
          float oCrackWidth = mix(0.018, 0.135, clamp(uCrackLevel, 0.0, 1.0));
          float oFissure = smoothstep(oCrackWidth, 0.0, oVEdge);
          float oDeepCore = smoothstep(oCrackWidth * 0.42, 0.0, oVEdge);
          vec3 oFissureCol = mix(vec3(1.45, 0.28, 0.03), vec3(3.2, 2.15, 0.85), oDeepCore);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.04, 0.03, 0.03), smoothstep(oCrackWidth * 1.4, oCrackWidth * 0.5, oVEdge) * 0.8);
          totalEmissiveRadiance += oFissureCol * oFissure * (0.45 + 0.85 * uCrackLevel);
        }`
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        {
          // Attenuate omnidirectional RoomEnvironment IBL on planet night side -> crisp space black
          float oNightAtten = smoothstep(-0.22, 0.24, oSurfNdotL);
          reflectedLight.indirectDiffuse *= (0.012 + 0.988 * oNightAtten);
          reflectedLight.indirectSpecular *= (0.025 + 0.975 * oNightAtten);

          // Analytical sun-offset cloud shadow projection onto surface below
          float oDirectShadow = 1.0;
          if (uHasClouds > 0.5 && oSurfNdotL > -0.04) {
            vec3 oP = normalize(vObjDir);
            vec3 oTangSun = vLocalSunDir - oP * dot(vLocalSunDir, oP);
            float oStepScale = min(0.022, 0.0085 / max(0.24, dot(oP, vLocalSunDir)));
            vec3 oPCloud = normalize(oP + oTangSun * oStepScale);
            float cCos = cos(-uCloudRotDelta);
            float cSin = sin(-uCloudRotDelta);
            vec3 oPRot = vec3(
              oPCloud.x * cCos - oPCloud.z * cSin,
              oPCloud.y,
              oPCloud.x * cSin + oPCloud.z * cCos
            );
            float cU = fract(atan(oPRot.z, -oPRot.x) / 6.28318530718);
            float cV = asin(clamp(oPRot.y, -1.0, 1.0)) / 3.14159265359 + 0.5;
            float cAlpha = texture2D(uCloudMap, vec2(cU, cV)).a;
            oDirectShadow *= (1.0 - cAlpha * 0.34 * smoothstep(-0.02, 0.22, oSurfNdotL));
          }

          // Analytical planetary ring shadow projection onto Saturn/Uranus cloud tops
          if (uHasRings > 0.5 && oSurfNdotL > -0.08) {
            float rDenom = dot(oSurfSun, uRingNormal);
            if (abs(rDenom) > 1e-4) {
              float rT = dot(uPlanetCenter - vWorldPos, uRingNormal) / rDenom;
              if (rT > 0.0) {
                vec3 rHit = (vWorldPos + oSurfSun * rT) - uPlanetCenter;
                float rDist = length(rHit);
                float rU = (rDist - uRingInner) / max(0.001, uRingOuter - uRingInner);
                if (rU > 0.0 && rU < 1.0) {
                  float rOcc = texture2D(uRingTex, vec2(rU, 0.5)).a * uRingOpacity * 1.15;
                  oDirectShadow *= (1.0 - clamp(rOcc, 0.0, 0.86));
                }
              }
            }
          }

          // Warm amber-red Rayleigh/Mie twilight filtering along terminator
          if (uAtmoStrength > 0.001) {
            float oTermFilter = exp(-pow((oSurfNdotL - 0.02) * 4.5, 2.0)) * uAtmoStrength;
            vec3 oTermTint = mix(vec3(1.0), vec3(1.22, 0.62, 0.32), clamp(oTermFilter * 0.62, 0.0, 0.78));
            reflectedLight.directDiffuse *= oTermTint;
          }

          reflectedLight.directDiffuse *= oDirectShadow;
          reflectedLight.directSpecular *= oDirectShadow;
        }`
      )
      .replace(
        '#include <tonemapping_fragment>',
        `if (uAtmoStrength > 0.001 || uIsWaterWorld > 0.5) {
          vec3 oWNorm = normalize(vWorldNormal);
          vec3 oView = normalize(cameraPosition - vWorldPos);
          vec3 oSun = normalize(-vWorldPos);
          float oNdotV = max(0.0, dot(oWNorm, oView));
          float oNdotL = dot(oWNorm, oSun);
          float oNear = oCamAlt < 2.8 ? smoothstep(2.8, 1.05, oCamAlt) : 0.0;

          if (uIsWaterWorld > 0.5) {
            float oWaterAmt = smoothstep(0.62, 0.36, roughnessFactor) * (1.0 - smoothstep(0.15, 0.6, oDamFrost));
            if (oWaterAmt > 0.01) {
              vec3 oHalf = normalize(oSun + oView);
              float oSpec = pow(max(0.0, dot(oWNorm, oHalf)), mix(36.0, 82.0, oNear));
              float oWaveMask = (oCamAlt < 2.65)
                ? mix(0.82, 0.55 + 0.45 * oNoise3(vObjDir * 125.0 + vec3(uTime * 0.15, 0.0, 0.0)), oNear)
                : 0.82;
              gl_FragColor.rgb += vec3(1.0, 0.94, 0.82) * oSpec * oWaveMask * oWaterAmt * 0.58 * smoothstep(-0.06, 0.35, oNdotL);
            }
          }

          if (uAtmoStrength > 0.001) {
            float oLimb = pow(1.0 - oNdotV, mix(2.6, 1.65, oNear));
            float oDay = smoothstep(-0.18, 0.46, oNdotL);
            float oTerm = exp(-pow((oNdotL + 0.04) * 4.0, 2.0));
            vec3 oHazeCol = mix(uAtmoColor, uSunsetColor, clamp(oTerm * 0.82, 0.0, 0.92));
            float oHazeAmt = clamp(oLimb * (0.86 * oDay + oTerm * 0.42) * uAtmoStrength * (0.42 + 0.58 * oNear), 0.0, 0.82);
            gl_FragColor.rgb = mix(gl_FragColor.rgb, oHazeCol * 1.18, oHazeAmt);
          }
        }
        #include <tonemapping_fragment>`
      );
  };

  return uniforms;
}

/**
 * Enhances cloud strata materials with high-frequency 3D GPU fractal wisp detail,
 * crisp dark-side falloff (zero glowing night clouds!), and warm twilight terminator tint.
 */
export function enhanceCloudLayerMaterial(
  material: THREE.MeshStandardMaterial,
  planetRadius: number,
  layerTag: string
): PlanetCloudShaderUniforms {
  const uniforms: PlanetCloudShaderUniforms = {
    uTime: { value: 0 },
    uPlanetCenter: { value: new THREE.Vector3() },
    uPlanetRadius: { value: Math.max(0.1, planetRadius) },
    uApproach: { value: 0 },
  };

  material.customProgramCacheKey = () => `orrery-cloud-billow-v2-${layerTag}`;

  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uPlanetRadius;
        varying vec3 vCloudObjDir;
        varying vec3 vCloudWorldPos;
        varying vec3 vCloudWorldNorm;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vCloudObjDir = position / max(0.01, uPlanetRadius);
        vec4 cwPos = modelMatrix * vec4(position, 1.0);
        vCloudWorldPos = cwPos.xyz;
        vCloudWorldNorm = normalize(mat3(modelMatrix) * normal);`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        uniform vec3 uPlanetCenter;
        uniform float uPlanetRadius;
        uniform float uApproach;
        varying vec3 vCloudObjDir;
        varying vec3 vCloudWorldPos;
        varying vec3 vCloudWorldNorm;
        ${GLSL_NOISE_3D}`
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        float oCloudNdotL = 1.0;
        {
          float cAlt = length(cameraPosition - uPlanetCenter) / max(0.01, uPlanetRadius);
          float cNear = cAlt < 2.2 ? smoothstep(2.2, 1.015, cAlt) : 0.0;
          vec3 cP = vCloudObjDir * 28.0 + vec3(uTime * 0.025, 0.0, -uTime * 0.015);
          float billow = oFbm2(cP);
          float fineWisp = cAlt < 2.2 ? oNoise3(cP * 11.5 + vec3(0.0, uTime * 0.02, 0.0)) * cNear : 0.0;
          float cloudDensity = billow * 0.66 + fineWisp * 0.24 + diffuseColor.a * 0.38;
          float carvedAlpha = smoothstep(0.54, 0.86, cloudDensity);
          float diveBoost = cAlt < 1.02 ? mix(1.0, 1.48, smoothstep(1.0085, 1.0055, cAlt)) : 1.0;
          vec3 cV = normalize(cameraPosition - vCloudWorldPos);
          vec3 cN = normalize(vCloudWorldNorm);
          float limbFeather = cAlt < 2.2 ? mix(1.0, smoothstep(0.05, 0.30, max(0.0, dot(cN, cV))), cNear) : 1.0;
          diffuseColor.a = clamp(carvedAlpha * (0.45 + 0.55 * diffuseColor.a) * diveBoost * limbFeather, 0.0, 0.92);

          vec3 cL = normalize(-vCloudWorldPos);
          oCloudNdotL = dot(cN, cL);
          float dayCrest = smoothstep(-0.14, 0.44, oCloudNdotL);
          float cTerm = exp(-pow((oCloudNdotL + 0.02) * 4.2, 2.0));
          float silver = pow(max(0.0, dot(cV, -cL)), 3.0) * 0.42 * smoothstep(-0.18, 0.25, oCloudNdotL);
          vec3 cloudTint = mix(vec3(0.95, 0.97, 1.0), vec3(1.0, 0.56, 0.26), cTerm * 0.72);
          diffuseColor.rgb = mix(diffuseColor.rgb * cloudTint, cloudTint, clamp(billow * dayCrest * 0.55, 0.0, 1.0))
            + vec3(1.0, 0.85, 0.68) * silver;
        }`
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        {
          float cNightAtten = smoothstep(-0.16, 0.26, oCloudNdotL);
          reflectedLight.indirectDiffuse *= (0.008 + 0.992 * cNightAtten);
          reflectedLight.indirectSpecular *= (0.015 + 0.985 * cNightAtten);
        }`
      );
  };

  return uniforms;
}

/**
 * Custom circular soft-disc starfield material with subtle proximity glare dimming.
 */
export function createStarfieldMaterial(): {
  material: THREE.ShaderMaterial;
  uniforms: { uBrightGlare: { value: number } };
} {
  const uniforms = {
    uBrightGlare: { value: 0 },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: `
      attribute vec3 aColor;
      attribute float aSize;
      varying vec3 vColor;

      void main() {
        vColor = aColor;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = clamp(aSize * (6200.0 / max(100.0, -mvPosition.z)), 1.25, 11.5);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: `
      uniform float uBrightGlare;
      varying vec3 vColor;

      void main() {
        vec2 c = gl_PointCoord - vec2(0.5);
        float r2 = dot(c, c) * 4.0;
        if (r2 > 1.0) discard;
        float airyCore = exp(-r2 * 7.2);
        float halo = exp(-r2 * 2.2) * 0.24;
        float alpha = clamp((airyCore + halo) * (1.0 - uBrightGlare * 0.68), 0.0, 1.0);
        gl_FragColor = vec4(vColor * (1.0 + airyCore * 0.8), alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: true,
    fog: false,
  });

  return { material, uniforms };
}

/**
 * Faint procedural Milky Way galactic plane band & dark dust rifts rendered behind the starfield.
 */
export function createMilkyWayMaterial(): {
  material: THREE.ShaderMaterial;
  uniforms: { uBrightGlare: { value: number } };
} {
  const uniforms = {
    uBrightGlare: { value: 0 },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uBrightGlare;
      varying vec3 vDir;
      ${GLSL_NOISE_3D}

      void main() {
        // Inclined galactic plane (~60 deg to ecliptic)
        vec3 gNorm = normalize(vec3(0.42, 0.56, -0.71));
        vec3 gCore = normalize(cross(gNorm, vec3(0.0, 1.0, 0.0)));
        float galLat = dot(vDir, gNorm);
        float band = exp(-pow(galLat * 4.6, 2.0));

        float n1 = oFbm3(vDir * 3.8);
        float n2 = oFbm2(vDir * 9.5 + vec3(n1 * 0.7));
        // Dark Great Rift dust lanes bisecting the galactic plane
        float dustRift = exp(-pow(galLat * 14.0 + (n1 - 0.5) * 0.8, 2.0)) * smoothstep(0.32, 0.68, n2);
        float bulge = pow(max(0.0, dot(vDir, gCore)), 3.0) * 0.65;

        vec3 outerGlow = vec3(0.08, 0.11, 0.19);
        vec3 coreGlow = vec3(0.24, 0.19, 0.16);
        vec3 col = mix(outerGlow, coreGlow, clamp(bulge + n2 * 0.35, 0.0, 1.0));
        float intensity = band * (0.42 + 0.58 * n1 + bulge) * (1.0 - dustRift * 0.78);
        float glareFade = 1.0 - uBrightGlare * 0.78;
        gl_FragColor = vec4(col * intensity * 0.44 * glareFade, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    side: THREE.BackSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    transparent: true,
    toneMapped: true,
    fog: false,
  });

  return { material, uniforms };
}

/**
 * Translucent annular shader for the conservative/optimistic Habitable Zone band.
 */
export function createHabitableZoneMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uInnerColor: { value: new THREE.Color('#10b981') },
      uOuterColor: { value: new THREE.Color('#06b6d4') },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uInnerColor;
      uniform vec3 uOuterColor;
      varying vec2 vUv;

      void main() {
        float r = vUv.x;
        float softBand = sin(r * 3.14159265);
        float edgeLines = smoothstep(0.04, 0.0, r) + smoothstep(0.96, 1.0, r);
        vec3 col = mix(uInnerColor, uOuterColor, r);
        float alpha = softBand * 0.14 + edgeLines * 0.24;
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

