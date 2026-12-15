import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import type { PlanetData, StarSystemData } from '../data/systems';
import {
  OrreryEngine,
  type LabelProjection,
  type OrreryOptions,
  type ProximityApproach,
  type SurfaceCosmicStrikeResult,
  type TelemetrySnapshot,
} from '../orrery/OrreryEngine';
import type { PlanetPopulationSnapshot } from '../orrery/orbitalCivilization';
import type { SurfaceArrivalState } from '../orrery/step4Mechanics';
import type { SurfaceOrbitalLiveSnapshot } from '../orrery/surfaceOrbitalSync';
import { prewarmPlanetSurface } from '../orrery/surfacePrewarm';
import type { OrbitalWeaponId, PlanetIntegrityState } from '../orrery/weaponsAndRagdoll';

export interface OrbitalWeaponActions {
  setArmedWeapon: (weaponId: OrbitalWeaponId | null) => void;
  setFireHeld: (held: boolean) => void;
  restorePlanet: (planetId: string) => void;
  restoreAll: () => void;
}

export interface SurfaceOrbitalBridge {
  stepForSurface: (
    deltaSec: number,
    planetId: string,
    surfaceSimDaysDelta: number
  ) => SurfaceOrbitalLiveSnapshot | null;
  getSimDays: () => number;
  strikeCosmicTarget?: (
    planetId: string,
    targetKind: 'sun' | 'moon' | 'space' | 'planet',
    moonId: string | null,
    weaponId: OrbitalWeaponId,
    damage: number,
    accentHex: string,
    dirX?: number,
    dirY?: number,
    dirZ?: number
  ) => SurfaceCosmicStrikeResult;
  damagePlanetShield?: (
    planetId: string,
    damage: number,
    dirX: number,
    dirY: number,
    dirZ: number
  ) => { active: boolean; hpRatio: number; broke: boolean };
}

interface OrreryViewportProps {
  system: StarSystemData;
  focusedBodyId: string | null;
  options: OrreryOptions;
  epochResetToken: number;
  isPausedForSurface: boolean;
  returnedPlanetId: string | null;
  isWeaponArmed?: boolean;
  planetIntegrity?: Record<string, PlanetIntegrityState>;
  moveInputHandlerRef?: MutableRefObject<((f: number, r: number, v?: number) => void) | null>;
  weaponActionsRef?: MutableRefObject<OrbitalWeaponActions | null>;
  surfaceOrbitalBridgeRef?: MutableRefObject<SurfaceOrbitalBridge | null>;
  onSelectBody: (bodyId: string | null) => void;
  onTelemetryTick: (snapshot: TelemetrySnapshot) => void;
  onProximityChange: (approach: ProximityApproach | null) => void;
  onEnterPlanetSurface: (planet: PlanetData, arrival?: SurfaceArrivalState) => void;
  onPlanetIntegrityChange?: (integrity: Record<string, PlanetIntegrityState>) => void;
  onPopulationChange?: (populations: Record<string, PlanetPopulationSnapshot>) => void;
  onWeaponChargeChange?: (charge: number) => void;
}

export function OrreryViewport({
  system,
  focusedBodyId,
  options,
  epochResetToken,
  isPausedForSurface,
  returnedPlanetId,
  isWeaponArmed = false,
  planetIntegrity,
  moveInputHandlerRef,
  weaponActionsRef,
  surfaceOrbitalBridgeRef,
  onSelectBody,
  onTelemetryTick,
  onProximityChange,
  onEnterPlanetSurface,
  onPlanetIntegrityChange,
  onPopulationChange,
  onWeaponChargeChange,
}: OrreryViewportProps) {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<OrreryEngine | null>(null);
  const labelElsRef = useRef<Record<string, HTMLButtonElement | null>>({});
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [webglStatus, setWebglStatus] = useState<'ready' | 'lost' | 'unsupported'>('ready');

  const isWeaponArmedRef = useRef(isWeaponArmed);
  isWeaponArmedRef.current = isWeaponArmed;

  const callbacksRef = useRef({
    onSelectBody,
    onTelemetryTick,
    onProximityChange,
    onEnterPlanetSurface,
    onPlanetIntegrityChange,
    onPopulationChange,
    onWeaponChargeChange,
  });
  callbacksRef.current = {
    onSelectBody,
    onTelemetryTick,
    onProximityChange,
    onEnterPlanetSurface,
    onPlanetIntegrityChange,
    onPopulationChange,
    onWeaponChargeChange,
  };

  const initialSystemRef = useRef(system);
  const initialOptionsRef = useRef(options);

  useEffect(() => {
    const container = canvasMountRef.current;
    if (!container) return;

    const engine = new OrreryEngine(
      container,
      initialSystemRef.current,
      initialOptionsRef.current,
      {
        onSelectBody: (id) => callbacksRef.current.onSelectBody(id),
        onHoverBody: (id) => setHoveredId(id),
        onTelemetryTick: (snap) => callbacksRef.current.onTelemetryTick(snap),
        onProximityChange: (approach) => callbacksRef.current.onProximityChange(approach),
        onEnterPlanetSurface: (planet, arrival) =>
          callbacksRef.current.onEnterPlanetSurface(planet, arrival),
        onPrewarmPlanet: (planet) => prewarmPlanetSurface(planet),
        onPlanetIntegrityChange: (integrity) =>
          callbacksRef.current.onPlanetIntegrityChange?.(integrity),
        onPopulationChange: (populations) =>
          callbacksRef.current.onPopulationChange?.(populations),
        onWeaponChargeChange: (charge) =>
          callbacksRef.current.onWeaponChargeChange?.(charge),
        onLabelsProject: (projections: LabelProjection[]) => {
          const allowPointer = !isWeaponArmedRef.current;
          for (let i = 0; i < projections.length; i++) {
            const proj = projections[i];
            const el = labelElsRef.current[proj.id];
            if (!el) continue;
            if (proj.visible) {
              el.style.opacity = '1';
              el.style.pointerEvents = allowPointer ? 'auto' : 'none';
              el.style.transform = `translate3d(${proj.x.toFixed(1)}px, ${proj.y.toFixed(1)}px, 0) translate(-50%, -100%)`;
            } else {
              el.style.opacity = '0';
              el.style.pointerEvents = 'none';
            }
          }
        },
        onWebGLStatusChange: (status) => setWebglStatus(status),
      }
    );

    engineRef.current = engine;
    if (moveInputHandlerRef) {
      moveInputHandlerRef.current = (f, r, v = 0) => engine.setMovePadInput(f, r, v);
    }
    if (weaponActionsRef) {
      weaponActionsRef.current = {
        setArmedWeapon: (weaponId) => engine.setArmedOrbitalWeapon(weaponId),
        setFireHeld: (held) => engine.setOrbitalFireHeld(held),
        restorePlanet: (planetId) => engine.restorePlanet(planetId),
        restoreAll: () => engine.restoreAllPlanets(),
      };
    }
    if (surfaceOrbitalBridgeRef) {
      surfaceOrbitalBridgeRef.current = {
        stepForSurface: (deltaSec, planetId, simDaysDelta) =>
          engine.stepHeadlessForSurface(deltaSec, planetId, simDaysDelta),
        getSimDays: () => engine.getCurrentSimDays(),
        strikeCosmicTarget: (
          planetId,
          targetKind,
          moonId,
          weaponId,
          damage,
          accentHex,
          dirX,
          dirY,
          dirZ
        ) =>
          engine.strikeCosmicTargetFromSurface(
            planetId,
            targetKind,
            moonId,
            weaponId,
            damage,
            accentHex,
            dirX,
            dirY,
            dirZ
          ),
        damagePlanetShield: (planetId, damage, dirX, dirY, dirZ) =>
          engine.damagePlanetShieldFromSurface(planetId, damage, dirX, dirY, dirZ),
      };
    }
    return () => {
      if (moveInputHandlerRef) {
        moveInputHandlerRef.current = null;
      }
      if (weaponActionsRef) {
        weaponActionsRef.current = null;
      }
      if (surfaceOrbitalBridgeRef) {
        surfaceOrbitalBridgeRef.current = null;
      }
      engine.dispose();
      engineRef.current = null;
    };
  }, [moveInputHandlerRef, surfaceOrbitalBridgeRef, weaponActionsRef]);

  const prevPausedRef = useRef(isPausedForSurface);
  useEffect(() => {
    if (prevPausedRef.current !== isPausedForSurface) {
      prevPausedRef.current = isPausedForSurface;
      engineRef.current?.setPausedForSurface(
        isPausedForSurface,
        returnedPlanetId ?? undefined
      );
    }
  }, [isPausedForSurface, returnedPlanetId]);

  const mountedSystemIdRef = useRef(system.id);
  useEffect(() => {
    if (mountedSystemIdRef.current !== system.id) {
      mountedSystemIdRef.current = system.id;
      engineRef.current?.loadSystem(system, false);
    }
  }, [system]);

  useEffect(() => {
    engineRef.current?.focusBody(focusedBodyId);
  }, [focusedBodyId]);

  useEffect(() => {
    engineRef.current?.updateOptions(options);
  }, [
    options.showOrbits,
    options.showHabitableZone,
    options.showEclipticGrid,
    options.showLabels,
    options.isPlaying,
    options.timeScaleDaysPerSec,
  ]);

  useEffect(() => {
    if (epochResetToken > 0) {
      engineRef.current?.resetEpoch();
    }
  }, [epochResetToken]);

  const allBodies = [
    {
      id: system.star.id,
      name: system.star.name.split(' (')[0],
      swatch: system.star.surfaceColor,
      isStar: true,
    },
    ...system.planets.map((p) => ({
      id: p.id,
      name: p.name.split(' (')[0],
      swatch: p.swatchColor,
      isStar: false,
    })),
  ];

  return (
    <div className="fixed inset-0 w-screen h-screen overflow-hidden bg-[#05070C]">
      {/* Dedicated isolated WebGL canvas mount */}
      <div
        ref={canvasMountRef}
        className={`w-full h-full ${
          isWeaponArmed ? 'cursor-crosshair' : 'cursor-grab active:cursor-grabbing'
        }`}
      />

      {/* Projected 3D world-space semantic labels */}
      {options.showLabels && webglStatus === 'ready' && !isPausedForSurface && (
        <div className="pointer-events-none fixed inset-0 z-10 overflow-hidden">
          {allBodies.map((body) => {
            const isFocused = focusedBodyId === body.id;
            const isHovered = hoveredId === body.id;
            const isDestroyed = !body.isStar && Boolean(planetIntegrity?.[body.id]?.destroyed);
            return (
              <button
                key={body.id}
                ref={(el) => {
                  labelElsRef.current[body.id] = el;
                }}
                type="button"
                onClick={() => onSelectBody(body.id)}
                style={{ opacity: 0, willChange: 'transform' }}
                className={`fixed top-0 left-0 flex items-center gap-1.5 px-2.5 py-1 sm:px-2 sm:py-0.5 rounded text-[11px] font-medium tracking-wide whitespace-nowrap transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-amber-400 ${
                  isDestroyed
                    ? 'bg-[#070a12]/70 text-rose-300/75 border border-rose-500/35 line-through'
                    : isFocused
                      ? 'bg-[#0b101c]/95 text-amber-300 border border-amber-400/50'
                      : isHovered
                        ? 'bg-[#0b101c]/90 text-slate-100 border border-slate-400/40'
                        : 'bg-[#070a12]/78 text-slate-300 border border-slate-700/40 hover:text-white hover:border-slate-500/60'
                }`}
              >
                <span
                  aria-hidden="true"
                  className="w-1.5 h-1.5 rounded-full shrink-0"
                  style={{ backgroundColor: isDestroyed ? '#fb7185' : body.swatch }}
                />
                <span>{body.name}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* WebGL unavailable / context lost fallback */}
      {webglStatus !== 'ready' && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#05070C] p-6">
          <div className="max-w-md border border-slate-800 bg-[#0b0f19] p-6 rounded-lg text-center">
            <h2 className="font-display text-lg font-semibold text-slate-100">
              {webglStatus === 'lost' ? '3D Viewport Paused' : 'WebGL Required'}
            </h2>
            <p className="mt-2 text-sm text-slate-400 leading-relaxed">
              {webglStatus === 'lost'
                ? 'The graphics context was interrupted while rendering the 3D scene.'
                : 'Your browser could not initialize a WebGL context for the 3D Orrery.'}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
