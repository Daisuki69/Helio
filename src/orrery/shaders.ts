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

        // Subtle cooler magnetic sunspots
        float spotMask = smoothstep(0.24, 0.36, n1);

        // Limb darkening & bright hot core
        float ndotv = clamp(dot(normalize(vNormal), normalize(vViewDir)), 0.0, 1.0);
        float limb = pow(ndotv, 0.45);
        float rimGlow = pow(1.0 - ndotv, 2.4);

        vec3 col = mix(uCoronaColor, uSurfaceColor, granulation);
        col = mix(col, uCoreColor, smoothstep(0.52, 0.92, granulation) * (0.45 + 0.55 * limb));
        col *= (0.68 + 0.32 * spotMask);
        col += uCoronaColor * rimGlow * 0.85;

        gl_FragColor = vec4(col * 1.18, 1.0);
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
        gl_FragColor = vec4(uColor * 1.35, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.FrontSide,
  });
}

/**
 * Physical BackSide Rayleigh + Mie atmospheric sky-dome & curved horizon scattering shell.
 * Fades exponentially from the planetary horizon to zero at the outer edge (no hard circle rim!),
 * and transitions from orbital rim glow into a luminous sunlit sky dome during cloud descent.
 */
export function createAtmosphereMaterial(
  atmoHex: string,
  intensity = 0.7,
  planetRadius = 50.0,
  atmoRadius = 54.25
): PlanetAtmosphereHandle {
  const baseCol = new THREE.Color(atmoHex);
  // Warm Mie forward-scattering sunset hue blended gently from Rayleigh sky tint
  const sunsetCol = baseCol.clone().lerp(new THREE.Color('#ff9d5c'), 0.68);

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
        // Closest distance of camera view ray to planet center -> smooth radial scale-height fade
        float b = length(cross(ro, rd));
        float span = max(0.01, uAtmoRadius - uPlanetRadius);
        float h = clamp((b - uPlanetRadius) / span, 0.0, 1.0);
        float camDist = length(ro);
        float insideAtmo = smoothstep(uAtmoRadius * 1.18, uPlanetRadius * 1.012, camDist);

        // Crisp exponential Rayleigh horizon glow hugging the limb + soft upper sky tint during descent
        float zenithFade = mix(0.32, 1.0, pow(clamp(b / max(0.01, uPlanetRadius), 0.0, 1.0), 2.0));
        float limbFalloff = exp(-h * 4.4) * pow(1.0 - h, 1.55) * zenithFade;
        float skyDomeFill = insideAtmo * zenithFade * pow(1.0 - h, 1.05) * 0.68;

        // Sun direction (star sits at world origin)
        vec3 sampleDir = normalize(vWorldPos - uPlanetCenter);
        vec3 L = normalize(-uPlanetCenter - rd * 0.001);
        if (length(uPlanetCenter) > 0.01) {
          L = normalize(-uPlanetCenter);
        }

        float sunDot = dot(sampleDir, L);
        float daySide = smoothstep(-0.34, 0.52, sunDot);
        // Warm amber-coral Mie terminator & backlit horizon forward scattering
        float terminator = exp(-pow((sunDot + 0.06) * 3.4, 2.0));
        float miePhase = pow(max(0.0, dot(rd, L)), 5.0);

        vec3 rayleighCol = mix(uColor, uColor * 1.38, 1.0 - h);
        vec3 scatterCol = mix(rayleighCol, uSunsetColor * 1.38, clamp(terminator * 0.72 + miePhase * 0.62, 0.0, 0.92));

        float alpha = (limbFalloff * (0.24 + 0.98 * daySide + terminator * 0.42) + skyDomeFill * (0.38 + 0.62 * daySide))
          * uIntensity * (0.98 + 0.48 * uApproach);
        alpha = clamp(alpha, 0.0, 0.95);

        gl_FragColor = vec4(scatterCol * (1.16 + 0.35 * miePhase), alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.BackSide,
  });

  return { material, uniforms };
}

/**
 * Injects infinite-resolution 3D procedural micro-detail, derivative rock/wave bump shading,
 * sunlit ocean specular glints, and curved horizon aerial perspective into a PBR planet surface material.
 */
export function enhancePlanetSurfaceMaterial(
  material: THREE.MeshStandardMaterial,
  opts: {
    planetRadius: number;
    atmoHex?: string;
    atmoIntensity?: number;
    isWaterWorld: boolean;
    isGasGiant: boolean;
  }
): PlanetSurfaceShaderUniforms {
  const baseAtmo = new THREE.Color(opts.atmoHex ?? '#38bdf8');
  const sunsetCol = baseAtmo.clone().lerp(new THREE.Color('#ff9d5c'), 0.65);

  const uniforms: PlanetSurfaceShaderUniforms = {
    uTime: { value: 0 },
    uPlanetCenter: { value: new THREE.Vector3() },
    uPlanetRadius: { value: Math.max(0.1, opts.planetRadius) },
    uAtmoColor: { value: baseAtmo },
    uSunsetColor: { value: sunsetCol },
    uAtmoStrength: { value: opts.atmoHex ? (opts.atmoIntensity ?? 0.65) : 0 },
    uIsWaterWorld: { value: opts.isWaterWorld ? 1 : 0 },
    uIsGasGiant: { value: opts.isGasGiant ? 1 : 0 },
  };

  material.customProgramCacheKey = () =>
    `orrery-planet-pbr-${opts.isWaterWorld ? 'w' : 'd'}-${opts.isGasGiant ? 'g' : 'r'}-${opts.atmoHex ? 'a' : 'v'}`;

  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uPlanetRadius;
        varying vec3 vObjDir;
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        varying vec3 vOrreryViewPos;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vObjDir = position / max(0.01, uPlanetRadius);
        vec4 oWorldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = oWorldPos.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        vOrreryViewPos = (modelViewMatrix * vec4(position, 1.0)).xyz;`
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
        varying vec3 vObjDir;
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        varying vec3 vOrreryViewPos;
        ${GLSL_NOISE_3D}
        float oPlanetMicroH(vec3 p) {
          float n1 = oFbm3(p * 26.0);
          float n2 = oNoise3(p * 96.0);
          return n1 * 0.65 + n2 * 0.35;
        }`
      )
      .replace(
        '#include <map_fragment>',
        `#ifdef USE_MAP
          float oMapAlt = length(cameraPosition - uPlanetCenter) / max(0.01, uPlanetRadius);
          float oWarpAmt = smoothstep(3.2, 1.04, oMapAlt) * (1.0 - uIsGasGiant * 0.85) * 0.0034;
          vec2 oUvJitter = vec2(
            oFbm3(vObjDir * 85.0) - 0.5,
            oFbm3(vObjDir * 85.0 + vec3(5.2, 1.3, 8.7)) - 0.5
          ) * oWarpAmt;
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
        float oCamAlt = length(cameraPosition - uPlanetCenter) / max(0.01, uPlanetRadius);
        float oNearDetail = smoothstep(2.6, 1.03, oCamAlt);
        vec3 oSampleP = uIsGasGiant > 0.5
          ? vec3(vObjDir.x * 0.55 + uTime * 0.008, vObjDir.y * 2.4, vObjDir.z * 0.55)
          : vObjDir;

        // Smooth out equirectangular pole stretching only right at Arctic/Antarctic latitudes (>63 deg)
        if (uIsWaterWorld > 0.5) {
          float oPoleLat = abs(vObjDir.y) + (oFbm3(vObjDir * 16.0) - 0.5) * 0.09;
          float oPolarCap = smoothstep(0.88, 0.96, oPoleLat);
          vec3 oIceCol = mix(vec3(0.84, 0.91, 0.97), vec3(0.96, 0.98, 1.0), oFbm3(vObjDir * 42.0));
          diffuseColor.rgb = mix(diffuseColor.rgb, oIceCol, oPolarCap);
        }

        float oMicro = oFbm3(oSampleP * 28.0);
        float oMicroMed = oNoise3(oSampleP * 130.0);
        float oMicroFine = oNoise3(oSampleP * 380.0);
        float oMicroUltra = oNoise3(oSampleP * 920.0);
        float oGrit = (oMicro - 0.5) * 0.28
          + (oMicroMed - 0.5) * 0.32 * oNearDetail
          + (oMicroFine - 0.5) * 0.26 * oNearDetail
          + (oMicroUltra - 0.5) * 0.18 * oNearDetail;
        diffuseColor.rgb = clamp(diffuseColor.rgb * (1.0 + oGrit), 0.0, 1.38);`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        float oIsOcean = smoothstep(0.62, 0.36, roughnessFactor) * uIsWaterWorld;
        float oWaveAlt = length(cameraPosition - uPlanetCenter) / max(0.01, uPlanetRadius);
        float oWaveNear = smoothstep(2.6, 1.04, oWaveAlt);
        float oWaveTime = uTime * 0.16;
        float oRipple = mix(
          0.5,
          oNoise3(vObjDir * 95.0 + vec3(oWaveTime, 0.0, -oWaveTime * 0.7)),
          0.25 + 0.75 * oWaveNear
        );
        roughnessFactor = clamp(
          roughnessFactor + (1.0 - oIsOcean) * (oNoise3(vObjDir * 64.0) - 0.5) * 0.14 * (0.35 + 0.65 * oWaveNear) - oIsOcean * (0.08 - oRipple * 0.06),
          0.14,
          0.98
        );`
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        {
          float oDistR = length(cameraPosition - uPlanetCenter) / max(0.01, uPlanetRadius);
          float oNearNorm = smoothstep(2.6, 1.03, oDistR);
          float oDetailAmp = mix(0.014, 0.24, oNearNorm) * (1.0 - uIsGasGiant * 0.78);
          float oOc = smoothstep(0.62, 0.36, roughnessFactor) * uIsWaterWorld;
          float oH = mix(
            oFbm3(vObjDir * 44.0) * 0.48 + oNoise3(vObjDir * 155.0) * 0.26 * oNearNorm + oNoise3(vObjDir * 460.0) * 0.18 * oNearNorm + oNoise3(vObjDir * 960.0) * 0.08 * oNearNorm,
            (oNoise3(vObjDir * 46.0 + vec3(uTime * 0.14, 0.0, -uTime * 0.10)) * 0.55 + oNoise3(vObjDir * 210.0 - vec3(uTime * 0.12)) * 0.45 * oNearNorm) * 0.42,
            oOc
          );
          vec3 dPosX = dFdx(vOrreryViewPos);
          vec3 dPosY = dFdy(vOrreryViewPos);
          float dHX = dFdx(oH);
          float dHY = dFdy(oH);
          float det = max(1e-7, dot(cross(dPosX, dPosY), cross(dPosX, dPosY)));
          vec3 surfGrad = (dHX * cross(normal, dPosY) + dHY * cross(dPosX, normal)) * inversesqrt(det);
          normal = normalize(normal - surfGrad * clamp(oDetailAmp * 1.45, 0.0, 0.32));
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
          float oAlt = length(cameraPosition - uPlanetCenter) / max(0.01, uPlanetRadius);
          float oNear = smoothstep(2.8, 1.05, oAlt);

          // Sunlit ocean specular glints on water regions
          if (uIsWaterWorld > 0.5) {
            float oWaterAmt = smoothstep(0.62, 0.36, roughnessFactor);
            if (oWaterAmt > 0.01) {
              vec3 oHalf = normalize(oSun + oView);
              float oSpec = pow(max(0.0, dot(oWNorm, oHalf)), mix(36.0, 82.0, oNear));
              float oWaveMask = mix(0.82, 0.55 + 0.45 * oNoise3(vObjDir * 125.0 + vec3(uTime * 0.15, 0.0, 0.0)), oNear);
              gl_FragColor.rgb += vec3(1.0, 0.94, 0.82) * oSpec * oWaveMask * oWaterAmt * 0.62 * smoothstep(-0.08, 0.35, oNdotL);
            }
          }

          // Physical Rayleigh/Mie curved-horizon haze & aerial perspective across distant terrain
          if (uAtmoStrength > 0.001) {
            float oLimb = pow(1.0 - oNdotV, mix(2.6, 1.65, oNear));
            float oDay = smoothstep(-0.26, 0.52, oNdotL);
            float oTerm = exp(-pow((oNdotL + 0.05) * 3.6, 2.0));
            vec3 oHazeCol = mix(uAtmoColor, uSunsetColor, oTerm * 0.72);
            float oHazeAmt = clamp(oLimb * (0.28 + 0.78 * oDay + oTerm * 0.30) * uAtmoStrength * (0.45 + 0.55 * oNear), 0.0, 0.84);
            gl_FragColor.rgb = mix(gl_FragColor.rgb, oHazeCol * 1.22, oHazeAmt);
          }
        }
        #include <tonemapping_fragment>`
      );
  };

  return uniforms;
}

/**
 * Enhances cloud strata materials with high-frequency 3D GPU fractal wisp detail,
 * gentle turbulent billowing drift, and sunlit silver-lining scatter as you dive in.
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

  material.customProgramCacheKey = () => `orrery-cloud-billow-${layerTag}`;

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
        {
          float cAlt = length(cameraPosition - uPlanetCenter) / max(0.01, uPlanetRadius);
          float cNear = smoothstep(2.2, 1.015, cAlt);
          vec3 cP = vCloudObjDir * 28.0 + vec3(uTime * 0.025, 0.0, -uTime * 0.015);
          float billow = oFbm3(cP);
          float wisp = oNoise3(cP * 4.6 - vec3(uTime * 0.04, 0.0, 0.0));
          float fineWisp = oNoise3(cP * 13.5 + vec3(0.0, uTime * 0.02, 0.0)) * cNear;
          float microEdge = oNoise3(cP * 34.0) * cNear;
          float cloudDensity = billow * 0.46 + wisp * 0.28 + fineWisp * 0.16 + microEdge * 0.10 + diffuseColor.a * 0.36;
          float carvedAlpha = smoothstep(0.56, 0.88, cloudDensity);
          float diveBoost = mix(1.0, 1.48, smoothstep(1.0085, 1.0055, cAlt));
          vec3 cV = normalize(cameraPosition - vCloudWorldPos);
          vec3 cN = normalize(vCloudWorldNorm);
          // Fade out grazing horizon edge so clouds melt smoothly into Rayleigh sky haze without a hard shelf line
          float limbFeather = mix(1.0, smoothstep(0.05, 0.30, max(0.0, dot(cN, cV))), smoothstep(2.2, 1.04, cAlt));
          diffuseColor.a = clamp(carvedAlpha * (0.42 + 0.58 * diffuseColor.a) * diveBoost * limbFeather, 0.0, 0.92);

          // Crisp sunlit cumulus crests & luminous backlit silver lining
          vec3 cL = normalize(-vCloudWorldPos);
          float silver = pow(max(0.0, dot(cV, -cL)), 3.0) * 0.45;
          float dayCrest = smoothstep(-0.22, 0.48, dot(cN, cL));
          diffuseColor.rgb = mix(vec3(0.90, 0.95, 1.0), vec3(1.0), clamp(billow * dayCrest + uApproach * 0.25, 0.0, 1.0))
            + vec3(1.0, 0.98, 0.94) * silver;
        }`
      );
  };

  return uniforms;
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
        // Radial UV in RingGeometry mapped from 0 (inner) to 1 (outer)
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
