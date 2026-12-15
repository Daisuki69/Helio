import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Play, Shield, Users } from 'lucide-react';
import { ControlDock } from './components/ControlDock';
import {
  OrreryViewport,
  type OrbitalWeaponActions,
  type SurfaceOrbitalBridge,
} from './components/OrreryViewport';
import { PerfOverlay } from './components/PerfOverlay';
import { ThumbMovePad } from './components/ThumbMovePad';
import { TopBar } from './components/TopBar';
import { MobileFireButton, WeaponSidebar } from './components/WeaponSidebar';
import { STAR_SYSTEMS, type PlanetData } from './data/systems';
import type {
  OrreryOptions,
  ProximityApproach,
} from './orrery/OrreryEngine';
import type { PlanetPopulationSnapshot } from './orrery/orbitalCivilization';
import { audioEngine } from './orrery/audioEngine';
import type { SoundtrackPreset } from './orrery/audioTheory';
import { preloadAllHelioAssets } from './orrery/preloadAssets';
import { playWeaponSfx } from './orrery/sfx';
import type { SurfaceArrivalState } from './orrery/step4Mechanics';
import {
  getOrbitalWeapon,
  getOrbitalWeaponsByCategory,
  ORBITAL_WEAPON_CATEGORIES,
  type OrbitalWeaponCategoryId,
  type OrbitalWeaponId,
  type PlanetIntegrityState,
} from './orrery/weaponsAndRagdoll';
import {
  isFullscreenActive,
  subscribeFullscreenChange,
  toggleFullscreen,
} from './utils/fullscreen';
import { useIsMobile } from './utils/useIsMobile';
import { loadUserPrefs, saveUserPrefs } from './utils/userPrefs';

const SurfaceWorldView = lazy(() =>
  import('./components/SurfaceWorldView').then((m) => ({ default: m.SurfaceWorldView }))
);

export default function App() {
  const isMobile = useIsMobile();
  const solarSystem = STAR_SYSTEMS[0];

  const initialPrefs = useMemo(
    () =>
      loadUserPrefs(typeof window !== 'undefined' ? window.localStorage : null, {
        showOrbits: true,
        showHabitableZone: true,
        showEclipticGrid: true,
        showLabels: true,
        isPlaying: true,
        timeScaleDaysPerSec: solarSystem.defaultTimeScaleDaysPerSec,
        isAudioMuted: audioEngine.isMuted(),
        isHudCollapsed: typeof window !== 'undefined' ? window.innerWidth < 640 : false,
      }),
    [solarSystem.defaultTimeScaleDaysPerSec]
  );

  const [focusedBodyId, setFocusedBodyId] = useState<string | null>(null);
  const [isHudCollapsed, setIsHudCollapsed] = useState(() => initialPrefs.isHudCollapsed);
  const [isPadCollapsed, setIsPadCollapsed] = useState(false);
  const [epochResetToken, setEpochResetToken] = useState(0);

  const [activeOrbitalCategory, setActiveOrbitalCategory] =
    useState<OrbitalWeaponCategoryId>('energy');
  const [armedOrbitalWeapon, setArmedOrbitalWeapon] = useState<OrbitalWeaponId | null>(null);
  const [weaponCharge, setWeaponCharge] = useState(0);
  const [planetIntegrity, setPlanetIntegrity] = useState<Record<string, PlanetIntegrityState>>({});
  const [planetPopulations, setPlanetPopulations] = useState<Record<string, PlanetPopulationSnapshot>>({});
  const [isAudioMuted, setIsAudioMuted] = useState(() => initialPrefs.isAudioMuted);
  const [soundtrackPreset, setSoundtrackPreset] = useState<SoundtrackPreset>(
    () => audioEngine.getSnapshot().soundtrackPreset
  );
  const [trackName, setTrackName] = useState(() => audioEngine.getSnapshot().trackName);
  const [isFullscreen, setIsFullscreen] = useState(() => isFullscreenActive());

  const [viewMode, setViewMode] = useState<'orbital' | 'surface'>('orbital');
  const [appPhase, setAppPhase] = useState<'splash' | 'menu' | 'playing'>('splash');
  const [preloadRatio, setPreloadRatio] = useState(0);
  const [surfacePlanet, setSurfacePlanet] = useState<PlanetData | null>(null);
  const [surfaceArrival, setSurfaceArrival] = useState<SurfaceArrivalState | null>(null);
  const [returnedPlanetId, setReturnedPlanetId] = useState<string | null>(null);
  const [proximityApproach, setProximityApproach] = useState<ProximityApproach | null>(null);
  const [entryFlashOpacity, setEntryFlashOpacity] = useState(0);
  const [showPerfOverlay, setShowPerfOverlay] = useState(false);

  const reentryTimerRef = useRef<number | null>(null);
  const movePadHandlerRef = useRef<((f: number, r: number, v?: number) => void) | null>(null);
  const weaponActionsRef = useRef<OrbitalWeaponActions | null>(null);
  const surfaceOrbitalBridgeRef = useRef<SurfaceOrbitalBridge | null>(null);

  const [options, setOptions] = useState<OrreryOptions>({
    showOrbits: initialPrefs.showOrbits,
    showHabitableZone: initialPrefs.showHabitableZone,
    showEclipticGrid: initialPrefs.showEclipticGrid,
    showLabels: initialPrefs.showLabels,
    isPlaying: initialPrefs.isPlaying,
    timeScaleDaysPerSec: initialPrefs.timeScaleDaysPerSec,
  });

  useEffect(() => {
    saveUserPrefs(typeof window !== 'undefined' ? window.localStorage : null, {
      showOrbits: options.showOrbits,
      showHabitableZone: options.showHabitableZone,
      showEclipticGrid: options.showEclipticGrid,
      showLabels: options.showLabels,
      isPlaying: options.isPlaying,
      timeScaleDaysPerSec: options.timeScaleDaysPerSec,
      isAudioMuted,
      isHudCollapsed,
    });
  }, [
    options.showOrbits,
    options.showHabitableZone,
    options.showEclipticGrid,
    options.showLabels,
    options.isPlaying,
    options.timeScaleDaysPerSec,
    isAudioMuted,
    isHudCollapsed,
  ]);

  // Sync armed orbital weapon to Three.js engine
  useEffect(() => {
    const active = viewMode === 'orbital' ? armedOrbitalWeapon : null;
    weaponActionsRef.current?.setArmedWeapon(active);
  }, [armedOrbitalWeapon, viewMode]);

  useEffect(() => {
    const preventContextMenu = (e: MouseEvent) => {
      e.preventDefault();
    };
    window.addEventListener('contextmenu', preventContextMenu);
    return () => {
      window.removeEventListener('contextmenu', preventContextMenu);
    };
  }, []);

  useEffect(() => {
    if (audioEngine.isMuted() !== initialPrefs.isAudioMuted) {
      audioEngine.setMuted(initialPrefs.isAudioMuted);
    }
    audioEngine.bindAutoUnlock();
    return audioEngine.subscribe((snap) => {
      setIsAudioMuted(snap.muted);
      setSoundtrackPreset(snap.soundtrackPreset);
      setTrackName(snap.trackName);
    });
  }, [initialPrefs.isAudioMuted]);

  useEffect(() => {
    setIsFullscreen(isFullscreenActive());
    return subscribeFullscreenChange(setIsFullscreen);
  }, []);

  useEffect(() => {
    audioEngine.setMusicScene(viewMode, surfacePlanet?.surfaceStyle);
  }, [viewMode, surfacePlanet]);

  useEffect(() => {
    let cancelled = false;
    void preloadAllHelioAssets(solarSystem, (p) => {
      if (!cancelled) setPreloadRatio(p.ratio);
    }).then(() => {
      if (cancelled) return;
      window.setTimeout(() => {
        if (!cancelled) setAppPhase((prev) => (prev === 'splash' ? 'menu' : prev));
      }, 220);
    });
    return () => {
      cancelled = true;
    };
  }, [solarSystem]);

  const handleStartPlaying = useCallback(() => {
    playWeaponSfx('ui-click');
    setAppPhase('playing');
  }, []);

  const handleToggleAudioMute = useCallback(() => {
    const nextMuted = audioEngine.toggleMute();
    if (!nextMuted) {
      playWeaponSfx('ui-click');
    }
  }, []);

  const handleCycleSoundtrackPreset = useCallback(() => {
    audioEngine.cycleSoundtrackPreset();
    playWeaponSfx('ui-click');
  }, []);

  const handleToggleFullscreen = useCallback(() => {
    playWeaponSfx('ui-click');
    void toggleFullscreen().then((active) => setIsFullscreen(active));
  }, []);

  const handleSelectBody = useCallback((bodyId: string | null) => {
    playWeaponSfx(bodyId ? 'planet-focus' : 'ui-click');
    setFocusedBodyId(bodyId);
    if (bodyId !== null) {
      setIsHudCollapsed(false);
    }
  }, []);

  const handleUpdateOptions = useCallback((partial: Partial<OrreryOptions>) => {
    setOptions((prev) => ({ ...prev, ...partial }));
  }, []);

  const handleStepBody = useCallback(
    (direction: -1 | 1) => {
      const ids = [solarSystem.star.id, ...solarSystem.planets.map((p) => p.id)];
      const idx = focusedBodyId ? ids.indexOf(focusedBodyId) : -1;
      const nextIdx =
        idx === -1
          ? direction > 0
            ? 1
            : ids.length - 1
          : (idx + direction + ids.length) % ids.length;
      playWeaponSfx('planet-focus');
      setFocusedBodyId(ids[nextIdx]);
    },
    [focusedBodyId, solarSystem]
  );

  const handleResetEpoch = useCallback(() => {
    playWeaponSfx('ui-click');
    setEpochResetToken((t) => t + 1);
  }, []);

  const handleSelectOrbitalWeapon = useCallback((id: string | null) => {
    playWeaponSfx(id ? 'ui-weapon-equip' : 'ui-weapon-holster');
    setArmedOrbitalWeapon(id as OrbitalWeaponId | null);
    if (id) {
      setActiveOrbitalCategory(getOrbitalWeapon(id as OrbitalWeaponId).category);
    }
  }, []);

  const handleSelectOrbitalCategory = useCallback((catId: string) => {
    playWeaponSfx('ui-click');
    setActiveOrbitalCategory(catId as OrbitalWeaponCategoryId);
  }, []);

  const handleOrbitalFireHeld = useCallback((held: boolean) => {
    weaponActionsRef.current?.setFireHeld(held);
  }, []);

  const handleRestoreAllPlanets = useCallback(() => {
    weaponActionsRef.current?.restoreAll();
  }, []);

  const clearReentryTimer = useCallback(() => {
    if (reentryTimerRef.current !== null) {
      window.clearTimeout(reentryTimerRef.current);
      reentryTimerRef.current = null;
    }
  }, []);

  useEffect(() => () => clearReentryTimer(), [clearReentryTimer]);

  const handleSurfaceReady = useCallback(() => {
    clearReentryTimer();
    setEntryFlashOpacity(0);
  }, [clearReentryTimer]);

  const handleEnterPlanetSurface = useCallback(
    (planet: PlanetData, arrival?: SurfaceArrivalState) => {
      if (planetIntegrity[planet.id]?.destroyed) return;
      clearReentryTimer();
      playWeaponSfx('reentry-whoosh');
      playWeaponSfx('enter-atmosphere');
      setProximityApproach(null);
      setArmedOrbitalWeapon(null);
      setFocusedBodyId(planet.id);
      setEntryFlashOpacity(0.96);
      setSurfaceArrival(arrival ?? null);
      setSurfacePlanet(planet);
      setViewMode('surface');
      reentryTimerRef.current = window.setTimeout(() => {
        setEntryFlashOpacity(0);
        reentryTimerRef.current = null;
      }, 2400);
    },
    [clearReentryTimer, planetIntegrity]
  );

  const handleLaunchToOrbit = useCallback(() => {
    clearReentryTimer();
    playWeaponSfx('launch-orbit');
    if (surfacePlanet) {
      setReturnedPlanetId(surfacePlanet.id);
      setFocusedBodyId(surfacePlanet.id);
    }
    setEntryFlashOpacity(0.76);
    setViewMode('orbital');
    setSurfacePlanet(null);
    setSurfaceArrival(null);
    reentryTimerRef.current = window.setTimeout(() => {
      setEntryFlashOpacity(0);
      reentryTimerRef.current = null;
    }, 110);
  }, [clearReentryTimer, surfacePlanet]);

  const handleOrbitalMovePad = useCallback((forward: number, right: number, vertical: number) => {
    movePadHandlerRef.current?.(forward, right, vertical);
  }, []);

  // Keyboard shortcuts: Space (Play/Pause), 1-8 (Weapons), 0/` (Cam), H (Hide HUD), Esc (Disarm/Launch/Overview), [ / ] (Cycle Bodies)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      ) {
        return;
      }
      if (e.key === 'm' || e.key === 'M') {
        handleToggleAudioMute();
        return;
      }
      if (e.key === 'p' || e.key === 'P') {
        setShowPerfOverlay((prev) => !prev);
        return;
      }
      if (viewMode === 'surface') {
        if (e.key === 'Escape' && !document.pointerLockElement) {
          handleLaunchToOrbit();
        } else if (e.key === 't' || e.key === 'T') {
          setOptions((prev) => ({ ...prev, isPlaying: !prev.isPlaying }));
        } else if (e.key === ']') {
          setOptions((prev) => {
            const sign = prev.timeScaleDaysPerSec < 0 ? -1 : 1;
            const nextAbs = Math.min(365, Math.max(0.05, Math.abs(prev.timeScaleDaysPerSec) * 2.5));
            return { ...prev, isPlaying: true, timeScaleDaysPerSec: nextAbs * sign };
          });
        } else if (e.key === '[') {
          setOptions((prev) => {
            const sign = prev.timeScaleDaysPerSec < 0 ? -1 : 1;
            const nextAbs = Math.min(365, Math.max(0.05, Math.abs(prev.timeScaleDaysPerSec) / 2.5));
            return { ...prev, timeScaleDaysPerSec: nextAbs * sign };
          });
        }
        return;
      }

      if (e.key === 'Tab') {
        e.preventDefault();
        const curIdx = ORBITAL_WEAPON_CATEGORIES.findIndex(
          (c) => c.id === activeOrbitalCategory
        );
        const step = e.shiftKey ? -1 : 1;
        const nextCat =
          ORBITAL_WEAPON_CATEGORIES[
            (curIdx + step + ORBITAL_WEAPON_CATEGORIES.length) %
              ORBITAL_WEAPON_CATEGORIES.length
          ];
        if (nextCat) {
          handleSelectOrbitalCategory(nextCat.id);
        }
        return;
      }

      if (e.key >= '1' && e.key <= '4') {
        const idx = Number(e.key) - 1;
        const weapon = getOrbitalWeaponsByCategory(activeOrbitalCategory)[idx];
        if (weapon) {
          handleSelectOrbitalWeapon(weapon.id);
        }
        return;
      }
      if (e.key === '0' || e.key === '`') {
        handleSelectOrbitalWeapon(null);
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        setOptions((prev) => ({ ...prev, isPlaying: !prev.isPlaying }));
      } else if ((e.key === 'f' || e.key === 'F') && armedOrbitalWeapon) {
        e.preventDefault();
        weaponActionsRef.current?.setFireHeld(true);
      } else if (e.key === 'h' || e.key === 'H') {
        setIsHudCollapsed((prev) => !prev);
      } else if (e.key === 'Escape') {
        if (armedOrbitalWeapon !== null) {
          setArmedOrbitalWeapon(null);
        } else if (focusedBodyId !== null) {
          setFocusedBodyId(null);
        }
      } else if (e.key === ']' && focusedBodyId !== null) {
        handleStepBody(1);
      } else if (e.key === '[' && focusedBodyId !== null) {
        handleStepBody(-1);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'f' || e.key === 'F') {
        weaponActionsRef.current?.setFireHeld(false);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [
    activeOrbitalCategory,
    armedOrbitalWeapon,
    focusedBodyId,
    handleLaunchToOrbit,
    handleSelectOrbitalCategory,
    handleSelectOrbitalWeapon,
    handleStepBody,
    handleToggleAudioMute,
    viewMode,
  ]);

  const orbitalCategoryItems = useMemo(
    () =>
      ORBITAL_WEAPON_CATEGORIES.map((c) => ({
        id: c.id,
        label: c.label,
        accentHex: c.accentHex,
      })),
    []
  );

  const orbitalWeaponItems = useMemo(
    () =>
      getOrbitalWeaponsByCategory(activeOrbitalCategory).map((w) => ({
        id: w.id,
        label: w.shortLabel,
        accentHex: w.accentHex,
        description: w.description,
      })),
    [activeOrbitalCategory]
  );

  const affectedPlanetsCount = useMemo(
    () =>
      Object.values(planetIntegrity).filter(
        (st) => Boolean(st && (st.destroyed || st.scarCount > 0))
      ).length,
    [planetIntegrity]
  );

  const armedOrbitalSpec = armedOrbitalWeapon ? getOrbitalWeapon(armedOrbitalWeapon) : null;
  const focusedPlanetObj = useMemo(
    () => (focusedBodyId ? solarSystem.planets.find((p) => p.id === focusedBodyId) ?? null : null),
    [focusedBodyId, solarSystem.planets]
  );
  const focusedPopulation = focusedBodyId ? planetPopulations[focusedBodyId] ?? null : null;
  const activeVeilOpacity = Math.max(
    viewMode === 'orbital' ? (proximityApproach?.cloudVeilOpacity ?? 0) : 0,
    entryFlashOpacity
  );
  const veilTint =
    proximityApproach?.planet.atmosphereColor ??
    surfacePlanet?.atmosphereColor ??
    '#cbd5e1';

  const isPlayingUi = appPhase === 'playing';
  const effectiveOptions = useMemo(
    () => (isPlayingUi ? options : { ...options, showLabels: false }),
    [isPlayingUi, options]
  );

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-[#05070C]">
      <OrreryViewport
        system={solarSystem}
        focusedBodyId={isPlayingUi ? focusedBodyId : null}
        options={effectiveOptions}
        epochResetToken={epochResetToken}
        isPausedForSurface={viewMode === 'surface'}
        returnedPlanetId={returnedPlanetId}
        isWeaponArmed={isPlayingUi && viewMode === 'orbital' && armedOrbitalWeapon !== null}
        planetIntegrity={planetIntegrity}
        moveInputHandlerRef={movePadHandlerRef}
        weaponActionsRef={weaponActionsRef}
        surfaceOrbitalBridgeRef={surfaceOrbitalBridgeRef}
        onSelectBody={handleSelectBody}
        onTelemetryTick={() => {}}
        onProximityChange={setProximityApproach}
        onEnterPlanetSurface={handleEnterPlanetSurface}
        onPlanetIntegrityChange={setPlanetIntegrity}
        onWeaponChargeChange={setWeaponCharge}
        onPopulationChange={setPlanetPopulations}
      />

      <div
        aria-hidden={appPhase !== 'splash'}
        className={`fixed inset-0 z-[70] flex flex-col items-center justify-center bg-[#05070C] transition-opacity duration-500 ease-out ${
          appPhase === 'splash' ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
      >
        <div className="flex flex-col items-center gap-5">
          <div className="font-display text-4xl sm:text-5xl font-bold tracking-[0.28em] text-white pl-[0.28em]">
            HELIO
          </div>
          <div className="w-56 h-1 rounded-full bg-slate-800/90 overflow-hidden">
            <div
              className="h-full bg-amber-400 transition-[width] duration-150 ease-out"
              style={{ width: `${Math.round(preloadRatio * 100)}%` }}
            />
          </div>
          <span className="font-mono text-[11px] text-slate-400 tabular-nums">
            {Math.round(preloadRatio * 100)}%
          </span>
        </div>
      </div>

      <div
        aria-hidden={appPhase !== 'menu'}
        className={`fixed inset-0 z-[60] flex flex-col items-center justify-center transition-all duration-500 ease-out ${
          appPhase === 'menu'
            ? 'opacity-100 translate-y-0 pointer-events-auto'
            : appPhase === 'playing'
              ? 'opacity-0 -translate-y-12 pointer-events-none'
              : 'opacity-0 translate-y-4 pointer-events-none'
        }`}
      >
        <div className="flex flex-col items-center gap-7">
          <h1 className="font-display text-5xl sm:text-6xl font-bold tracking-[0.28em] text-white pl-[0.28em] drop-shadow-[0_4px_24px_rgba(0,0,0,0.85)]">
            HELIO
          </h1>
          <button
            type="button"
            onClick={handleStartPlaying}
            className="flex items-center gap-2.5 px-9 py-3 rounded-full bg-amber-500 hover:bg-amber-400 active:scale-95 text-slate-950 font-semibold text-sm tracking-widest uppercase shadow-[0_0_32px_rgba(245,158,11,0.45)] transition-all duration-200 focus-visible:outline-2 focus-visible:outline-amber-300"
          >
            <Play className="w-4 h-4 fill-slate-950" />
            <span>Play</span>
          </button>
        </div>
      </div>

      {viewMode === 'orbital' && (
        <>
          <TopBar
            isAudioMuted={isAudioMuted}
            onToggleAudioMute={handleToggleAudioMute}
            soundtrackPreset={soundtrackPreset}
            trackName={trackName}
            onCycleSoundtrackPreset={handleCycleSoundtrackPreset}
            isFullscreen={isFullscreen}
            onToggleFullscreen={handleToggleFullscreen}
            isMobile={isMobile}
            isHudCollapsed={!isPlayingUi || isHudCollapsed}
          />

          {isPlayingUi && focusedPlanetObj && focusedPopulation && (
            <div
              aria-label="Planetary population and orbital defenses"
              className="fixed top-14 right-3 sm:right-4 z-30 pointer-events-none flex items-center gap-2.5 px-3 py-1.5 rounded-lg bg-[#090d16]/90 border border-slate-700/80 text-[11px] font-mono shadow-lg"
            >
              <span
                aria-hidden="true"
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: focusedPlanetObj.swatchColor }}
              />
              <span className="font-sans font-semibold text-white truncate max-w-[105px]">
                {focusedPlanetObj.name}
              </span>
              <span className="flex items-center gap-1 text-slate-200">
                <Users className="w-3 h-3 text-sky-400 shrink-0" />
                <span>{focusedPopulation.formatted}</span>
              </span>
              <span className="flex items-center gap-1 text-slate-300">
                <Shield className="w-3 h-3 text-cyan-400 shrink-0" />
                <span>
                  {focusedPopulation.defenseSatsAlive}/{focusedPopulation.defenseSatsMax}
                </span>
              </span>
              <span
                className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider ${
                  focusedPopulation.status === 'extinct'
                    ? 'bg-red-950/90 text-red-400 border border-red-500/60'
                    : focusedPopulation.status === 'evacuating'
                      ? 'bg-amber-950/90 text-amber-300 border border-amber-500/60 animate-pulse'
                      : focusedPopulation.status === 'alert'
                        ? 'bg-amber-950/70 text-amber-200 border border-amber-600/50'
                        : 'bg-emerald-950/80 text-emerald-300 border border-emerald-600/50'
                }`}
              >
                {focusedPopulation.status}
              </span>
            </div>
          )}

          {/* Mobile Center Crosshair when Orbital Weapon is Equipped */}
          {isMobile && armedOrbitalSpec && (
            <div
              aria-hidden="true"
              className="fixed inset-0 z-20 pointer-events-none flex items-center justify-center"
            >
              <div className="relative w-5 h-5">
                <span className="absolute left-1/2 top-0 -translate-x-1/2 w-px h-1.5 bg-white/85" />
                <span className="absolute left-1/2 bottom-0 -translate-x-1/2 w-px h-1.5 bg-white/85" />
                <span className="absolute top-1/2 left-0 -translate-y-1/2 h-px w-1.5 bg-white/85" />
                <span className="absolute top-1/2 right-0 -translate-y-1/2 h-px w-1.5 bg-white/85" />
                <span
                  className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-1 h-1 rounded-full"
                  style={{ backgroundColor: armedOrbitalSpec.accentHex }}
                />
              </div>
            </div>
          )}

          {armedOrbitalSpec && (
            <div
              aria-live="polite"
              className="fixed top-14 left-1/2 -translate-x-1/2 z-30 pointer-events-none flex flex-col items-center gap-1"
            >
              <div className="flex items-center gap-2 px-3 py-1 rounded-full bg-[#090d16]/88 border border-slate-700/80 text-[11px] text-slate-200 max-w-[90vw]">
                <span
                  aria-hidden="true"
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: armedOrbitalSpec.accentHex }}
                />
                <span className="font-semibold text-white whitespace-nowrap">
                  {armedOrbitalSpec.name}
                </span>
              </div>
              {armedOrbitalSpec.id === 'railgun' && (
                <div className="w-40 h-1.5 rounded-full bg-slate-900/90 border border-slate-700/80 overflow-hidden">
                  <div
                    className="h-full transition-[width] duration-75"
                    style={{
                      width: `${Math.round(weaponCharge * 100)}%`,
                      backgroundColor:
                        weaponCharge >= 0.92 ? '#fde047' : armedOrbitalSpec.accentHex,
                    }}
                  />
                </div>
              )}
            </div>
          )}

          <WeaponSidebar
            mode="orbital"
            categories={orbitalCategoryItems}
            activeCategoryId={activeOrbitalCategory}
            onSelectCategory={handleSelectOrbitalCategory}
            items={orbitalWeaponItems}
            activeWeaponId={armedOrbitalWeapon}
            isMobile={isMobile}
            hidden={!isPlayingUi}
            onSelectWeapon={handleSelectOrbitalWeapon}
            utilityAction={
              affectedPlanetsCount > 0
                ? {
                    label: 'Restore',
                    title: 'Restore damaged or frozen planets',
                    badgeCount: affectedPlanetsCount,
                    onClick: handleRestoreAllPlanets,
                  }
                : undefined
            }
          />

          {isPlayingUi && isMobile && (
            <>
              <ThumbMovePad
                mode="orbital"
                isCollapsed={isPadCollapsed}
                onToggleCollapse={() => setIsPadCollapsed((v) => !v)}
                onMoveChange={handleOrbitalMovePad}
              />
              {armedOrbitalSpec && (
                <MobileFireButton
                  accentHex={armedOrbitalSpec.accentHex}
                  weaponLabel={armedOrbitalSpec.shortLabel}
                  bottomClass={isPadCollapsed ? 'bottom-4' : 'bottom-[128px]'}
                  onFireHeld={handleOrbitalFireHeld}
                />
              )}
            </>
          )}

          <ControlDock
            system={solarSystem}
            focusedBodyId={focusedBodyId}
            options={options}
            isCollapsed={isHudCollapsed}
            hidden={!isPlayingUi}
            isMobile={isMobile}
            isPadCollapsed={isPadCollapsed}
            planetIntegrity={planetIntegrity}
            onToggleCollapse={() => setIsHudCollapsed((prev) => !prev)}
            onSelectBody={handleSelectBody}
            onUpdateOptions={handleUpdateOptions}
            onResetEpoch={handleResetEpoch}
          />
        </>
      )}

      {viewMode === 'surface' && surfacePlanet && (
        <Suspense fallback={null}>
          <SurfaceWorldView
            planet={surfacePlanet}
            star={solarSystem.star}
            arrival={surfaceArrival}
            options={options}
            orbitalBridgeRef={surfaceOrbitalBridgeRef}
            isMobile={isMobile}
            isPadCollapsed={isPadCollapsed}
            isAudioMuted={isAudioMuted}
            soundtrackPreset={soundtrackPreset}
            trackName={trackName}
            isFullscreen={isFullscreen}
            onUpdateOptions={handleUpdateOptions}
            onToggleAudioMute={handleToggleAudioMute}
            onCycleSoundtrackPreset={handleCycleSoundtrackPreset}
            onToggleFullscreen={handleToggleFullscreen}
            onTogglePadCollapse={() => setIsPadCollapsed((v) => !v)}
            onLaunchToOrbit={handleLaunchToOrbit}
            onSurfaceReady={handleSurfaceReady}
          />
        </Suspense>
      )}

      {showPerfOverlay && <PerfOverlay />}

      {activeVeilOpacity > 0.005 && (
        <div
          aria-hidden="true"
          className="fixed inset-0 z-50 pointer-events-none overflow-hidden transition-opacity duration-300 ease-out"
          style={{
            opacity: activeVeilOpacity,
          }}
        >
          <div
            className="absolute inset-[-8%] animate-reentry-turbulence"
            style={{
              backgroundImage: [
                'radial-gradient(ellipse 68% 54% at 24% 38%, rgba(255,255,255,0.96) 0%, rgba(248,250,252,0.72) 52%, transparent 82%)',
                'radial-gradient(ellipse 74% 58% at 74% 46%, rgba(255,255,255,0.95) 0%, rgba(241,245,249,0.76) 48%, transparent 80%)',
                'radial-gradient(ellipse 88% 66% at 50% 72%, rgba(255,255,255,0.98) 0%, rgba(248,250,252,0.88) 54%, transparent 86%)',
                `linear-gradient(180deg, ${veilTint}55 0%, rgba(248,250,252,0.90) 68%, rgba(255,255,255,0.96) 100%)`,
              ].join(', '),
            }}
          />
          <div
            className="absolute inset-[-12%] animate-reentry-rush"
            style={{
              backgroundImage: [
                `radial-gradient(circle at 50% 50%, transparent 18%, ${veilTint}44 68%, rgba(255,255,255,0.68) 100%)`,
                'repeating-linear-gradient(108deg, rgba(255,255,255,0.0) 0px, rgba(255,255,255,0.0) 34px, rgba(255,255,255,0.22) 48px, rgba(255,255,255,0.0) 64px)',
                'repeating-linear-gradient(72deg, rgba(255,255,255,0.0) 0px, rgba(255,255,255,0.0) 42px, rgba(255,255,255,0.18) 56px, rgba(255,255,255,0.0) 76px)',
              ].join(', '),
            }}
          />
        </div>
      )}
    </main>
  );
}
