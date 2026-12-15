import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import {
  Bomb,
  Building2,
  Car,
  Crosshair,
  FastForward,
  Flame,
  Heart,
  Maximize2,
  Minimize2,
  Moon,
  Music,
  Orbit,
  Pause,
  Play,
  Rewind,
  Rocket,
  Skull,
  Sun,
  Sunrise,
  Target,
  User,
  Volume2,
  VolumeX,
  Wind,
  X,
} from 'lucide-react';
import type { PlanetData, StarData } from '../data/systems';
import { SOUNDTRACK_PRESETS, type SoundtrackPreset } from '../orrery/audioTheory';
import type { OrreryOptions } from '../orrery/OrreryEngine';
import { playWeaponSfx } from '../orrery/sfx';
import { formatTimeScale, sliderToSpeed, speedToSlider } from '../orrery/shared';
import type { SurfaceArrivalState } from '../orrery/step4Mechanics';
import {
  SurfaceWorldEngine,
  type SniperScopeHudState,
  type SurfaceColonyStats,
  type SurfaceCosmicFeedback,
  type SurfaceMinimapSnapshot,
  type SurfacePersonInfo,
  type SurfacePlayerHudState,
  type SurfaceTimeHudState,
  type SurfaceVehicleHudState,
} from '../orrery/SurfaceWorldEngine';
import {
  getOrbitalWeapon,
  getOrbitalWeaponsByCategory,
  getSurfaceWeapon,
  getSurfaceWeaponsByCategory,
  ORBITAL_WEAPON_CATEGORIES,
  SURFACE_WEAPON_CATEGORIES,
  type OrbitalWeaponCategoryId,
  type OrbitalWeaponId,
  type SurfaceWeaponCategoryId,
  type SurfaceWeaponId,
} from '../orrery/weaponsAndRagdoll';
import type { SurfaceOrbitalBridge } from './OrreryViewport';
import { SurfaceMinimap } from './SurfaceMinimap';
import { ThumbMovePad } from './ThumbMovePad';
import { MobileFireButton, WeaponSidebar } from './WeaponSidebar';

interface SurfaceWorldViewProps {
  planet: PlanetData;
  star: StarData;
  arrival?: SurfaceArrivalState | null;
  options: OrreryOptions;
  orbitalBridgeRef?: MutableRefObject<SurfaceOrbitalBridge | null>;
  isMobile: boolean;
  isPadCollapsed: boolean;
  isAudioMuted: boolean;
  soundtrackPreset: SoundtrackPreset;
  trackName: string;
  isFullscreen: boolean;
  onUpdateOptions: (partial: Partial<OrreryOptions>) => void;
  onToggleAudioMute: () => void;
  onCycleSoundtrackPreset: () => void;
  onToggleFullscreen: () => void;
  onTogglePadCollapse: () => void;
  onLaunchToOrbit: () => void;
  onSurfaceReady?: () => void;
}

export function SurfaceWorldView({
  planet,
  star,
  arrival,
  options,
  orbitalBridgeRef,
  isMobile,
  isPadCollapsed,
  isAudioMuted,
  soundtrackPreset,
  trackName,
  isFullscreen,
  onUpdateOptions,
  onToggleAudioMute,
  onCycleSoundtrackPreset,
  onToggleFullscreen,
  onTogglePadCollapse,
  onLaunchToOrbit,
  onSurfaceReady,
}: SurfaceWorldViewProps) {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<SurfaceWorldEngine | null>(null);
  const [selectedPerson, setSelectedPerson] = useState<SurfacePersonInfo | null>(null);
  const [webglStatus, setWebglStatus] = useState<'ready' | 'lost' | 'unsupported'>('ready');
  const [arsenalMode, setArsenalMode] = useState<'ground' | 'cosmic'>('ground');
  const [activeCategory, setActiveCategory] = useState<SurfaceWeaponCategoryId>('guns');
  const [surfaceWeapon, setSurfaceWeapon] = useState<SurfaceWeaponId>('none');
  const [activeCosmicCategory, setActiveCosmicCategory] =
    useState<OrbitalWeaponCategoryId>('energy');
  const [cosmicWeapon, setCosmicWeapon] = useState<OrbitalWeaponId | null>(null);
  const [cosmicFeedback, setCosmicFeedback] = useState<SurfaceCosmicFeedback | null>(null);
  const [vehicleHud, setVehicleHud] = useState<SurfaceVehicleHudState>({
    driving: false,
    vehicleLabel: '',
    speedKmh: 0,
    boostFuel: 1,
    nearbyLabel: null,
  });
  const [isPointerLocked, setIsPointerLocked] = useState(false);
  const [hitFeedback, setHitFeedback] = useState<'body' | 'headshot' | 'kill' | null>(null);
  const [repulsorCharge, setRepulsorCharge] = useState(0);
  const [jetpackFuel, setJetpackFuel] = useState(1);
  const [jetpackActive, setJetpackActive] = useState(false);
  const [playerSurvival, setPlayerSurvival] = useState<SurfacePlayerHudState>({
    hp: 100,
    maxHp: 100,
    alive: true,
    respawnTimer: 0,
    hitFlash: 0,
    deathCause: '',
  });
  const [sniperScope, setSniperScope] = useState<SniperScopeHudState>({
    active: false,
    zoomLevel: 4,
    rangeMeters: 0,
    gravityG: planet.surfaceGravityG,
    windSpeed: 0,
    windDeg: 0,
    dropMeters: 0,
    driftMeters: 0,
  });
  const [colonyStats, setColonyStats] = useState<SurfaceColonyStats>({
    alive: 24,
    total: 24,
    intactStructures: 12,
    totalStructures: 12,
    plantedC4: 0,
  });
  const [timeHud, setTimeHud] = useState<SurfaceTimeHudState>({
    localClock: '14:10',
    phaseLabel: 'Day',
    dayFactor: 1,
    planetDestroyed: false,
    planetDestroyedCause: '',
  });
  const hitTimerRef = useRef<number | null>(null);
  const cosmicFeedbackTimerRef = useRef<number | null>(null);
  const planetDestroyReturnRef = useRef<number | null>(null);

  const planetRef = useRef(planet);
  const starRef = useRef(star);
  const arrivalRef = useRef(arrival);
  const optionsRef = useRef(options);
  const onSurfaceReadyRef = useRef(onSurfaceReady);
  const onLaunchToOrbitRef = useRef(onLaunchToOrbit);
  planetRef.current = planet;
  starRef.current = star;
  arrivalRef.current = arrival;
  optionsRef.current = options;
  onSurfaceReadyRef.current = onSurfaceReady;
  onLaunchToOrbitRef.current = onLaunchToOrbit;

  const handleSelectGroundWeapon = useCallback((id: SurfaceWeaponId) => {
    setSurfaceWeapon(id);
    if (id !== 'none') {
      setArsenalMode('ground');
      setCosmicWeapon(null);
      const spec = getSurfaceWeapon(id);
      if (spec) setActiveCategory(spec.category);
      setSelectedPerson(null);
      playWeaponSfx('ui-weapon-equip');
    } else {
      playWeaponSfx('ui-weapon-holster');
    }
    engineRef.current?.setSurfaceWeapon(id);
  }, []);

  const handleSelectCosmicWeapon = useCallback((id: OrbitalWeaponId | null) => {
    setCosmicWeapon(id);
    if (id !== null) {
      setArsenalMode('cosmic');
      setSurfaceWeapon('none');
      setActiveCosmicCategory(getOrbitalWeapon(id).category);
      setSelectedPerson(null);
      playWeaponSfx('ui-weapon-equip');
    } else {
      playWeaponSfx('ui-weapon-holster');
    }
    engineRef.current?.setCosmicWeapon(id);
  }, []);

  const handleSelectWeapon = useCallback(
    (id: string | null) => {
      if (id === null) {
        setSurfaceWeapon('none');
        setCosmicWeapon(null);
        playWeaponSfx('ui-weapon-holster');
        engineRef.current?.setSurfaceWeapon('none');
        engineRef.current?.setCosmicWeapon(null);
        return;
      }
      if (arsenalMode === 'cosmic') {
        handleSelectCosmicWeapon(id as OrbitalWeaponId);
      } else {
        handleSelectGroundWeapon(id as SurfaceWeaponId);
      }
    },
    [arsenalMode, handleSelectCosmicWeapon, handleSelectGroundWeapon]
  );

  const handleSelectCategory = useCallback(
    (id: string) => {
      playWeaponSfx('ui-click');
      if (arsenalMode === 'cosmic') {
        const nextCat = id as OrbitalWeaponCategoryId;
        setActiveCosmicCategory(nextCat);
        engineRef.current?.setCosmicCategory(nextCat);
      } else {
        const nextCat = id as SurfaceWeaponCategoryId;
        setActiveCategory(nextCat);
        engineRef.current?.setSurfaceCategory(nextCat);
      }
    },
    [arsenalMode]
  );

  const handleToggleArsenalMode = useCallback(() => {
    playWeaponSfx('ui-click');
    setArsenalMode((prev) => {
      const next = prev === 'ground' ? 'cosmic' : 'ground';
      engineRef.current?.setArsenalMode(next);
      return next;
    });
  }, []);

  useEffect(() => {
    const container = canvasMountRef.current;
    if (!container) return;

    setSelectedPerson(null);
    setWebglStatus('ready');
    setArsenalMode('ground');
    setSurfaceWeapon('none');
    setCosmicWeapon(null);
    setCosmicFeedback(null);
    setIsPointerLocked(false);
    setHitFeedback(null);
    setRepulsorCharge(0);

    const engine = new SurfaceWorldEngine(
      container,
      planetRef.current,
      starRef.current,
      {
        onSelectPerson: (person) => setSelectedPerson(person),
        onWebGLStatusChange: (status) => setWebglStatus(status),
        onPointerLockChange: (locked) => setIsPointerLocked(locked),
        onWeaponSelect: (weaponId) => handleSelectGroundWeapon(weaponId),
        onCategorySelect: (catId) => setActiveCategory(catId),
        onCosmicWeaponSelect: (weaponId) => handleSelectCosmicWeapon(weaponId),
        onCosmicCategorySelect: (catId) => setActiveCosmicCategory(catId),
        onArsenalModeToggle: () => {
          setArsenalMode((prev) => {
            const next = prev === 'ground' ? 'cosmic' : 'ground';
            engineRef.current?.setArsenalMode(next);
            return next;
          });
        },
        onCosmicStrikeFeedback: (fb) => {
          setCosmicFeedback(fb);
          if (cosmicFeedbackTimerRef.current !== null) {
            window.clearTimeout(cosmicFeedbackTimerRef.current);
          }
          cosmicFeedbackTimerRef.current = window.setTimeout(() => {
            setCosmicFeedback(null);
            cosmicFeedbackTimerRef.current = null;
          }, 2600);
        },
        onVehicleHudChange: (vState) => setVehicleHud(vState),
        onHitFeedback: (kind) => {
          setHitFeedback(kind);
          if (hitTimerRef.current !== null) {
            window.clearTimeout(hitTimerRef.current);
          }
          hitTimerRef.current = window.setTimeout(() => {
            setHitFeedback(null);
            hitTimerRef.current = null;
          }, 140);
        },
        onColonyStatsChange: (stats) => setColonyStats(stats),
        onRepulsorChargeChange: (charge) => setRepulsorCharge(charge),
        onSurfaceReady: () => onSurfaceReadyRef.current?.(),
        onJetpackFuelChange: (fuel, active) => {
          setJetpackFuel(fuel);
          setJetpackActive(active);
        },
        onPlayerSurvivalChange: (state) => setPlayerSurvival(state),
        onSniperScopeChange: (scope) => setSniperScope(scope),
        onTimeHudChange: (tState) => setTimeHud(tState),
        onPlanetDestroyed: () => {
          if (planetDestroyReturnRef.current !== null) {
            window.clearTimeout(planetDestroyReturnRef.current);
          }
          planetDestroyReturnRef.current = window.setTimeout(() => {
            planetDestroyReturnRef.current = null;
            onLaunchToOrbitRef.current();
          }, 3400);
        },
      },
      arrivalRef.current,
      {
        isPlaying: optionsRef.current.isPlaying,
        timeScaleDaysPerSec: optionsRef.current.timeScaleDaysPerSec,
      },
      orbitalBridgeRef?.current ?? null
    );

    engineRef.current = engine;

    return () => {
      if (hitTimerRef.current !== null) {
        window.clearTimeout(hitTimerRef.current);
        hitTimerRef.current = null;
      }
      if (cosmicFeedbackTimerRef.current !== null) {
        window.clearTimeout(cosmicFeedbackTimerRef.current);
        cosmicFeedbackTimerRef.current = null;
      }
      if (planetDestroyReturnRef.current !== null) {
        window.clearTimeout(planetDestroyReturnRef.current);
        planetDestroyReturnRef.current = null;
      }
      engineRef.current = null;
      engine.dispose();
    };
  }, [handleSelectCosmicWeapon, handleSelectGroundWeapon, orbitalBridgeRef, planet.id, star.id]);

  useEffect(() => {
    engineRef.current?.setTimeOptions(options.isPlaying, options.timeScaleDaysPerSec);
  }, [options.isPlaying, options.timeScaleDaysPerSec]);

  const handleTogglePointerLock = useCallback(() => {
    engineRef.current?.togglePointerLock();
  }, []);

  const handleFireHeld = useCallback((held: boolean) => {
    engineRef.current?.setFireHeld(held);
  }, []);

  const handleResetColonists = useCallback(() => {
    playWeaponSfx('planet-restore');
    engineRef.current?.resetColonists();
  }, []);

  const handleDetonateC4 = useCallback(() => {
    engineRef.current?.detonateStickyC4();
  }, []);

  const handleMovePad = useCallback((forward: number, right: number) => {
    engineRef.current?.setMovePadInput(forward, right);
  }, []);

  const handleJump = useCallback(() => {
    engineRef.current?.triggerJump();
  }, []);

  const handleJetpackHeld = useCallback((held: boolean) => {
    engineRef.current?.setJetpackHeld(held);
  }, []);

  const handleToggleSniperScope = useCallback(() => {
    engineRef.current?.toggleSniperScope();
  }, []);

  const handleAdjustSniperZoom = useCallback((delta: -1 | 1) => {
    engineRef.current?.adjustSniperZoom(delta);
  }, []);

  const handleToggleDrive = useCallback(() => {
    engineRef.current?.toggleDriveVehicle();
  }, []);

  const handleGetMinimapSnapshot = useCallback((out: SurfaceMinimapSnapshot): boolean => {
    return Boolean(engineRef.current?.fillMinimapSnapshot(out));
  }, []);

  const categoryItems = useMemo(
    () =>
      SURFACE_WEAPON_CATEGORIES.map((c) => ({
        id: c.id,
        label: c.label,
        accentHex: c.accentHex,
      })),
    []
  );

  const cosmicCategoryItems = useMemo(
    () =>
      ORBITAL_WEAPON_CATEGORIES.map((c) => ({
        id: c.id,
        label: c.label,
        accentHex: c.accentHex,
      })),
    []
  );

  const weaponItems = useMemo(
    () =>
      getSurfaceWeaponsByCategory(activeCategory).map((w) => ({
        id: w.id,
        label: w.shortLabel,
        accentHex: w.accentHex,
        description: w.description,
      })),
    [activeCategory]
  );

  const cosmicWeaponItems = useMemo(
    () =>
      getOrbitalWeaponsByCategory(activeCosmicCategory).map((w) => ({
        id: w.id,
        label: w.shortLabel,
        accentHex: w.accentHex,
        description: w.description,
      })),
    [activeCosmicCategory]
  );

  const activeGroundSpec = getSurfaceWeapon(surfaceWeapon);
  const activeCosmicSpec = cosmicWeapon ? getOrbitalWeapon(cosmicWeapon) : null;
  const activeSpec = activeCosmicSpec ?? activeGroundSpec;
  const hasEquippedWeapon = Boolean(activeSpec);
  const presetLabel =
    SOUNDTRACK_PRESETS.find((p) => p.id === soundtrackPreset)?.label ?? 'Auto';
  const showCenterCrosshair =
    !sniperScope.active && (isPointerLocked || (isMobile && hasEquippedWeapon));
  const hpPct = Math.max(0, Math.min(100, Math.round((playerSurvival.hp / Math.max(1, playerSurvival.maxHp)) * 100)));

  return (
    <div className="fixed inset-0 z-30 w-screen h-screen overflow-hidden bg-[#05070C]">
      <div
        ref={canvasMountRef}
        className={`w-full h-full ${
          isPointerLocked || sniperScope.active
            ? 'cursor-none'
            : !hasEquippedWeapon
              ? 'cursor-grab active:cursor-grabbing'
              : 'cursor-crosshair'
        }`}
      />

      {sniperScope.active && playerSurvival.alive && (
        <div
          aria-label="Sniper tactical scope"
          className="fixed inset-0 z-30 pointer-events-none flex items-center justify-center"
          style={{
            background:
              'radial-gradient(circle at center, rgba(14,165,233,0.04) 0%, rgba(14,165,233,0.08) 32%, rgba(2,6,23,0.97) 36%, rgba(2,6,23,0.995) 100%)',
          }}
        >
          <div className="relative w-[min(74vh,74vw)] h-[min(74vh,74vw)] rounded-full border-2 border-cyan-400/55 shadow-[inset_0_0_48px_rgba(0,0,0,0.9)]">
            <span className="absolute left-0 right-0 top-1/2 -translate-y-1/2 h-px bg-cyan-300/65" />
            <span className="absolute top-0 bottom-0 left-1/2 -translate-x-1/2 w-px bg-cyan-300/65" />
            <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-1.5 h-1.5 rounded-full bg-rose-500 shadow-[0_0_8px_#f43f5e]" />
            {[1, 2, 3, 4].map((tick) => (
              <span
                key={`v-${tick}`}
                className="absolute left-1/2 -translate-x-1/2 h-px bg-cyan-200/80"
                style={{
                  top: `${50 + tick * 6.5}%`,
                  width: `${18 - tick * 2}px`,
                }}
              />
            ))}
            {[-2, -1, 1, 2].map((tick) => (
              <span
                key={`h-${tick}`}
                className="absolute top-1/2 -translate-y-1/2 w-px h-2.5 bg-cyan-200/75"
                style={{ left: `${50 + tick * 8}%` }}
              />
            ))}

            <div className="absolute left-4 top-6 sm:left-8 sm:top-10 px-2.5 py-1.5 rounded bg-slate-950/85 border border-cyan-500/40 font-mono text-[10px] sm:text-xs text-cyan-200 space-y-0.5">
              <div className="text-amber-300 font-semibold">
                ZOOM {sniperScope.zoomLevel.toFixed(1)}×
              </div>
              <div>RNG {sniperScope.rangeMeters}m</div>
              <div>GRAV {sniperScope.gravityG.toFixed(2)}G</div>
            </div>

            <div className="absolute right-4 top-6 sm:right-8 sm:top-10 px-2.5 py-1.5 rounded bg-slate-950/85 border border-cyan-500/40 font-mono text-[10px] sm:text-xs text-cyan-200 flex items-center gap-1.5">
              <Wind className="w-3.5 h-3.5 text-sky-300 shrink-0" />
              <span>{sniperScope.windSpeed.toFixed(1)} m/s</span>
              <span
                aria-hidden="true"
                className="inline-block text-amber-300 font-bold"
                style={{ transform: `rotate(${sniperScope.windDeg}deg)` }}
              >
                ↑
              </span>
            </div>

            <div className="absolute bottom-6 left-1/2 -translate-x-1/2 px-3 py-1 rounded bg-slate-950/85 border border-cyan-500/40 font-mono text-[10px] sm:text-[11px] text-cyan-100 whitespace-nowrap">
              DROP -{sniperScope.dropMeters.toFixed(2)}m · DRIFT{' '}
              {sniperScope.driftMeters >= 0 ? '+' : ''}
              {sniperScope.driftMeters.toFixed(2)}m {!isMobile ? '· SCROLL / = - ZOOM' : ''}
            </div>
          </div>
        </div>
      )}

      {playerSurvival.hitFlash > 0.01 && (
        <div
          aria-hidden="true"
          className="fixed inset-0 z-30 pointer-events-none"
          style={{
            opacity: Math.min(0.85, playerSurvival.hitFlash * 0.78),
            background:
              'radial-gradient(circle at center, transparent 42%, rgba(220,38,38,0.85) 100%)',
          }}
        />
      )}

      {!playerSurvival.alive && (
        <div
          role="alert"
          className={`fixed inset-0 z-40 flex items-center justify-center bg-red-950/50 backdrop-blur-[2px] ${
            timeHud.planetDestroyed ? 'pointer-events-auto' : 'pointer-events-none'
          }`}
        >
          <div className="px-6 py-4 rounded-xl bg-[#090d16]/95 border border-red-500/75 text-center shadow-2xl max-w-sm">
            <div className="flex items-center justify-center gap-2 text-red-400 font-display text-lg font-bold tracking-wider uppercase">
              <Skull className="w-5 h-5" />
              <span>{timeHud.planetDestroyed ? 'Planet Destroyed' : 'Killed In Action'}</span>
            </div>
            <p className="mt-1.5 text-xs sm:text-sm text-slate-200 font-medium">
              {timeHud.planetDestroyed
                ? timeHud.planetDestroyedCause || 'Planet Shattered From Orbit'
                : playerSurvival.deathCause || 'Fatal Impact'}
            </p>
            {timeHud.planetDestroyed ? (
              <div className="mt-3 flex flex-col items-center gap-2">
                <p className="font-mono text-[11px] text-amber-300">
                  Returning to orbital debris field...
                </p>
                <button
                  type="button"
                  onClick={onLaunchToOrbit}
                  className="px-3.5 py-1.5 rounded-md bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold"
                >
                  Return to Orbit Now
                </button>
              </div>
            ) : (
              <p className="mt-2 font-mono text-xs text-amber-300">
                Respawning in {Math.max(0, playerSurvival.respawnTimer).toFixed(1)}s...
              </p>
            )}
          </div>
        </div>
      )}

      {showCenterCrosshair && (
        <div
          aria-hidden="true"
          className="fixed inset-0 z-30 pointer-events-none flex items-center justify-center"
        >
          <div className="relative w-5 h-5">
            <span className="absolute left-1/2 top-0 -translate-x-1/2 w-px h-1.5 bg-white/85" />
            <span className="absolute left-1/2 bottom-0 -translate-x-1/2 w-px h-1.5 bg-white/85" />
            <span className="absolute top-1/2 left-0 -translate-y-1/2 h-px w-1.5 bg-white/85" />
            <span className="absolute top-1/2 right-0 -translate-y-1/2 h-px w-1.5 bg-white/85" />
            <span
              className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-1 h-1 rounded-full"
              style={{ backgroundColor: activeSpec?.accentHex ?? '#f8fafc' }}
            />
          </div>
        </div>
      )}

      {hitFeedback && (
        <div
          aria-hidden="true"
          className="fixed inset-0 z-30 pointer-events-none flex items-center justify-center"
        >
          <div className="relative w-7 h-7">
            <span
              className={`absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-5 h-[2px] rotate-45 rounded-full ${
                hitFeedback === 'body' ? 'bg-white' : 'bg-red-500 shadow-[0_0_8px_#ef4444]'
              }`}
            />
            <span
              className={`absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-5 h-[2px] -rotate-45 rounded-full ${
                hitFeedback === 'body' ? 'bg-white' : 'bg-red-500 shadow-[0_0_8px_#ef4444]'
              }`}
            />
          </div>
        </div>
      )}

      <header className="fixed top-0 left-0 right-0 z-40 h-11 px-3 sm:px-5 flex items-center justify-between gap-3 bg-[#070a12]/92 border-b border-slate-800/80">
        <div className="min-w-0 flex items-center gap-2.5">
          <span
            aria-hidden="true"
            className="w-2.5 h-2.5 rounded-full shrink-0"
            style={{ backgroundColor: planet.swatchColor }}
          />
          <h1 className="font-display text-sm sm:text-base font-semibold tracking-tight text-white truncate">
            {planet.name}
          </h1>
          <div
            aria-label="Colony survivors and structures"
            className="flex items-center gap-2 px-2 py-0.5 rounded-md bg-slate-900/90 border border-slate-800 text-[11px] font-mono shrink-0"
          >
            <span
              className={`flex items-center gap-1 ${
                colonyStats.alive === 0
                  ? 'text-red-400'
                  : colonyStats.alive < colonyStats.total
                    ? 'text-amber-300'
                    : 'text-emerald-300'
              }`}
              title="Surviving colonists"
            >
              <Skull className="w-3 h-3 shrink-0" />
              <span>
                {colonyStats.alive}/{colonyStats.total}
              </span>
            </span>
            <span aria-hidden="true" className="text-slate-700">
              |
            </span>
            <span
              className={`flex items-center gap-1 ${
                colonyStats.intactStructures === 0
                  ? 'text-red-400'
                  : colonyStats.intactStructures < colonyStats.totalStructures
                    ? 'text-amber-300'
                    : 'text-sky-300'
              }`}
              title="Intact colony structures"
            >
              <Building2 className="w-3 h-3 shrink-0" />
              <span>
                {colonyStats.intactStructures}/{colonyStats.totalStructures}
              </span>
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-slate-900/90 border border-slate-800 shrink-0">
          <button
            type="button"
            onClick={() => onUpdateOptions({ isPlaying: !options.isPlaying })}
            title={options.isPlaying ? 'Pause Day/Night & Orbits (T)' : 'Resume Day/Night & Orbits (T)'}
            aria-label={options.isPlaying ? 'Pause time' : 'Play time'}
            className="flex items-center justify-center p-1 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 transition-colors"
          >
            {options.isPlaying ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
          </button>
          <button
            type="button"
            onClick={() =>
              onUpdateOptions({
                timeScaleDaysPerSec: -options.timeScaleDaysPerSec,
              })
            }
            title="Reverse time direction"
            aria-label="Reverse time direction"
            className={`p-1 rounded border transition-colors ${
              options.timeScaleDaysPerSec < 0
                ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                : 'text-slate-400 hover:text-white bg-slate-950 border-slate-800'
            }`}
          >
            <Rewind className="w-3 h-3" />
          </button>
          {!isMobile && (
            <input
              type="range"
              min={0}
              max={100}
              step={0.5}
              value={speedToSlider(Math.abs(options.timeScaleDaysPerSec))}
              aria-label="Surface time speed"
              onChange={(e) => {
                const dir = options.timeScaleDaysPerSec < 0 ? -1 : 1;
                onUpdateOptions({
                  timeScaleDaysPerSec: sliderToSpeed(Number(e.target.value)) * dir,
                });
              }}
              className="orrery-slider w-16 sm:w-20"
            />
          )}
          <button
            type="button"
            onClick={() => {
              const dir = options.timeScaleDaysPerSec < 0 ? -1 : 1;
              const abs = Math.abs(options.timeScaleDaysPerSec);
              const next =
                abs < 1 / 24 - 0.005
                  ? 1 / 24
                  : abs < 0.24
                    ? 0.25
                    : abs < 0.95
                      ? 1
                      : abs < 1.95
                        ? 2
                        : abs < 11.5
                          ? 12
                          : 1 / 24;
              onUpdateOptions({ isPlaying: true, timeScaleDaysPerSec: next * dir });
            }}
            title="Fast-forward time speed (])"
            aria-label="Fast-forward time"
            className="flex items-center gap-0.5 px-1.5 py-0.5 rounded border border-slate-700/80 bg-slate-800/80 hover:bg-slate-700 text-[10px] font-mono text-amber-300 whitespace-nowrap"
          >
            <FastForward className="w-3 h-3 shrink-0" />
            <span>{formatTimeScale(options.timeScaleDaysPerSec)}</span>
          </button>
          <span
            title={`Local solar phase: ${timeHud.phaseLabel}`}
            className="hidden sm:flex items-center gap-1 pl-1 border-l border-slate-800 text-[10px] font-mono text-slate-200 whitespace-nowrap"
          >
            {timeHud.phaseLabel === 'Night' ? (
              <Moon className="w-3 h-3 text-indigo-300 shrink-0" />
            ) : timeHud.phaseLabel === 'Sunset' || timeHud.phaseLabel === 'Dawn' ? (
              <Sunrise className="w-3 h-3 text-amber-400 shrink-0" />
            ) : (
              <Sun className="w-3 h-3 text-yellow-300 shrink-0" />
            )}
            <span>{timeHud.localClock}</span>
            <span className="text-slate-400">{timeHud.phaseLabel}</span>
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {!isMobile && (
            <button
              type="button"
              onClick={handleTogglePointerLock}
              aria-label={isPointerLocked ? 'Unlock mouse look' : 'Lock FPS mouse look'}
              aria-pressed={isPointerLocked}
              title={isPointerLocked ? 'Unlock mouse look (Tab)' : 'FPS mouse look (Tab)'}
              className={`p-1.5 flex items-center gap-1 rounded-md border text-xs font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-amber-300 ${
                isPointerLocked
                  ? 'bg-emerald-950/90 text-emerald-300 border-emerald-600/70'
                  : 'text-slate-300 bg-slate-800/90 hover:text-white hover:bg-slate-700 border-slate-700/80'
              }`}
            >
              <Crosshair className="w-3.5 h-3.5" />
              <span>Aim</span>
            </button>
          )}

          <button
            type="button"
            onClick={onCycleSoundtrackPreset}
            aria-label={`Soundtrack mode: ${presetLabel}`}
            title={`Soundtrack: ${presetLabel} — ${trackName}`}
            className="min-h-[38px] min-w-[38px] sm:min-h-0 sm:min-w-0 p-1.5 flex items-center justify-center rounded-md border text-sky-300 bg-slate-800/90 hover:text-white hover:bg-slate-700 border-slate-700/80 transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-amber-300"
          >
            <Music className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={onToggleAudioMute}
            aria-label={isAudioMuted ? 'Unmute audio' : 'Mute audio'}
            aria-pressed={!isAudioMuted}
            title={isAudioMuted ? 'Unmute (M)' : 'Mute (M)'}
            className={`min-h-[38px] min-w-[38px] sm:min-h-0 sm:min-w-0 p-1.5 flex items-center justify-center rounded-md border transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-amber-300 ${
              isAudioMuted
                ? 'text-slate-500 bg-slate-900/90 hover:text-slate-200 border-slate-800'
                : 'text-amber-300 bg-slate-800/90 hover:bg-slate-700 border-slate-700/80'
            }`}
          >
            {isAudioMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={onToggleFullscreen}
            aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
            aria-pressed={isFullscreen}
            title={
              isFullscreen
                ? isMobile
                  ? 'Exit Fullscreen'
                  : 'Exit Fullscreen (F11)'
                : isMobile
                  ? 'Fullscreen'
                  : 'Fullscreen (F11)'
            }
            className={`min-h-[38px] min-w-[38px] sm:min-h-0 sm:min-w-0 p-1.5 flex items-center justify-center rounded-md border transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-amber-300 ${
              isFullscreen
                ? 'text-emerald-300 bg-emerald-950/80 hover:bg-emerald-900/80 border-emerald-600/60'
                : 'text-slate-300 bg-slate-800/90 hover:text-white hover:bg-slate-700 border-slate-700/80'
            }`}
          >
            {isFullscreen ? (
              <Minimize2 className="w-3.5 h-3.5" />
            ) : (
              <Maximize2 className="w-3.5 h-3.5" />
            )}
          </button>

          <button
            type="button"
            onClick={onLaunchToOrbit}
            aria-label="Launch to orbit"
            className="min-h-[38px] sm:min-h-0 flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-950 bg-amber-500 hover:bg-amber-400 active:bg-amber-300 rounded-md whitespace-nowrap shrink-0 transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-amber-300"
          >
            <Rocket className="w-3.5 h-3.5 shrink-0" />
            <span>Orbit</span>
          </button>
        </div>
      </header>

      {(activeSpec || cosmicFeedback) && (
        <div
          aria-live="polite"
          className="fixed top-14 left-1/2 -translate-x-1/2 z-30 pointer-events-none flex flex-col items-center gap-1.5 max-w-[90vw]"
        >
          {activeSpec && (
            <div className="flex items-center gap-2 px-3 py-1 rounded-full bg-[#090d16]/88 border border-slate-700/80 text-[11px] text-slate-200">
              {activeCosmicSpec && (
                <Orbit className="w-3 h-3 text-amber-300 shrink-0" aria-hidden="true" />
              )}
              <span
                aria-hidden="true"
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: activeSpec.accentHex }}
              />
              <span className="font-semibold text-white whitespace-nowrap">{activeSpec.name}</span>
            </div>
          )}
          {cosmicFeedback && (
            <div className="flex items-center gap-2 px-3 py-1 rounded-full bg-[#090d16]/94 border border-amber-400/60 text-[11px] font-mono text-amber-200 shadow-lg">
              <span
                aria-hidden="true"
                className="w-2 h-2 rounded-full shrink-0 animate-pulse"
                style={{ backgroundColor: cosmicFeedback.accentHex }}
              />
              <span className="font-semibold tracking-wide">{cosmicFeedback.label}</span>
              {!cosmicFeedback.destroyed && (
                <div className="w-16 h-1.5 rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className="h-full transition-[width] duration-150"
                    style={{
                      width: `${Math.max(4, Math.round(cosmicFeedback.hpRatio * 100))}%`,
                      backgroundColor: cosmicFeedback.accentHex,
                    }}
                  />
                </div>
              )}
            </div>
          )}
          {surfaceWeapon === 'force-shove' && repulsorCharge > 0.02 && (
            <div className="flex items-center gap-2 px-2.5 py-1 rounded-full bg-[#090d16]/90 border border-rose-500/50 text-[10px] font-mono">
              <div className="w-24 h-1.5 rounded-full bg-slate-800 overflow-hidden">
                <div
                  className={`h-full transition-all duration-75 ${
                    repulsorCharge >= 0.99 ? 'bg-amber-400' : 'bg-rose-500'
                  }`}
                  style={{ width: `${Math.round(repulsorCharge * 100)}%` }}
                />
              </div>
              <span className={repulsorCharge >= 0.99 ? 'text-amber-300 font-semibold' : 'text-rose-300'}>
                {repulsorCharge >= 0.99 ? '360° SLAM' : 'CHARGING'}
              </span>
            </div>
          )}
        </div>
      )}

      <div
        aria-label="Player health"
        className={`fixed z-30 pointer-events-none flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#090d16]/88 border text-[11px] ${
          hpPct <= 30 ? 'border-red-500/75' : 'border-slate-700/80'
        } ${isMobile ? 'top-[52px] right-2' : 'bottom-14 left-4'}`}
      >
        <Heart
          className={`w-3.5 h-3.5 shrink-0 ${
            hpPct <= 30
              ? 'text-red-500 animate-pulse'
              : hpPct <= 60
                ? 'text-amber-400'
                : 'text-emerald-400'
          }`}
        />
        <div className="w-20 h-1.5 rounded-full bg-slate-800 overflow-hidden">
          <div
            className={`h-full transition-[width] duration-100 ${
              hpPct <= 30
                ? 'bg-red-500'
                : hpPct <= 60
                  ? 'bg-amber-400'
                  : 'bg-emerald-400'
            }`}
            style={{ width: `${hpPct}%` }}
          />
        </div>
        <span className="font-mono text-[10px] text-slate-200 tabular-nums whitespace-nowrap">
          {playerSurvival.hp}
        </span>
      </div>

      {!isMobile && (
        <div
          aria-label="Jetpack fuel"
          className="fixed bottom-4 left-4 z-30 pointer-events-none flex items-center gap-2 px-2.5 py-1.5 rounded-full bg-[#090d16]/88 border border-slate-700/80 text-[11px]"
        >
          <Flame
            className={`w-3.5 h-3.5 shrink-0 transition-colors ${
              jetpackActive
                ? 'text-amber-400'
                : jetpackFuel < 0.2
                  ? 'text-rose-400'
                  : 'text-sky-400'
            }`}
          />
          <div className="w-20 h-1.5 rounded-full bg-slate-800 overflow-hidden">
            <div
              className={`h-full transition-[width] duration-75 ${
                jetpackActive
                  ? 'bg-amber-400 shadow-[0_0_8px_#fbbf24]'
                  : jetpackFuel < 0.2
                    ? 'bg-rose-500'
                    : 'bg-sky-400'
              }`}
              style={{ width: `${Math.round(jetpackFuel * 100)}%` }}
            />
          </div>
        </div>
      )}

      {!vehicleHud.driving && vehicleHud.nearbyLabel && playerSurvival.alive && (
        <button
          type="button"
          onClick={handleToggleDrive}
          aria-label={`Drive ${vehicleHud.nearbyLabel}`}
          className="fixed bottom-16 left-1/2 -translate-x-1/2 z-40 pointer-events-auto flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#090d16]/94 border border-amber-400/70 text-xs font-medium text-amber-200 hover:bg-slate-800 shadow-lg"
        >
          <Car className="w-3.5 h-3.5 text-amber-300 shrink-0" />
          <span>{vehicleHud.nearbyLabel}</span>
          {!isMobile && <span className="font-mono text-[10px] text-amber-400">[E]</span>}
        </button>
      )}

      {vehicleHud.driving && playerSurvival.alive && (
        <div
          aria-label="Vehicle dashboard"
          className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 pointer-events-auto flex items-center gap-2.5 px-3.5 py-1.5 rounded-full bg-[#090d16]/92 border border-emerald-500/60 text-xs shadow-xl"
        >
          <Car className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          <span className="font-mono text-sm font-bold text-amber-300 tabular-nums whitespace-nowrap">
            {vehicleHud.speedKmh} km/h
          </span>
          <div className="w-16 h-1.5 rounded-full bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-sky-400 transition-[width] duration-75"
              style={{ width: `${Math.round(vehicleHud.boostFuel * 100)}%` }}
            />
          </div>
          <button
            type="button"
            onClick={handleToggleDrive}
            aria-label="Exit vehicle"
            className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-[10px] font-mono text-slate-200 border border-slate-700"
          >
            {isMobile ? 'Exit' : 'E'}
          </button>
        </div>
      )}

      {playerSurvival.alive && (
        <SurfaceMinimap getSnapshot={handleGetMinimapSnapshot} isMobile={isMobile} />
      )}

      {!isMobile && colonyStats.plantedC4 > 0 && (
        <button
          type="button"
          onClick={handleDetonateC4}
          aria-label={`Detonate ${colonyStats.plantedC4} C4 charges`}
          className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-red-600 hover:bg-red-500 active:bg-red-400 border border-red-300/70 text-xs font-semibold text-white shadow-lg animate-pulse focus-visible:outline-2 focus-visible:outline-white"
        >
          <Bomb className="w-3.5 h-3.5 shrink-0" />
          <span>C4 ({colonyStats.plantedC4})</span>
          <span className="text-[10px] font-mono text-red-100/90">[G]</span>
        </button>
      )}

      <WeaponSidebar
        mode="surface"
        categories={arsenalMode === 'cosmic' ? cosmicCategoryItems : categoryItems}
        activeCategoryId={arsenalMode === 'cosmic' ? activeCosmicCategory : activeCategory}
        onSelectCategory={handleSelectCategory}
        items={arsenalMode === 'cosmic' ? cosmicWeaponItems : weaponItems}
        activeWeaponId={
          arsenalMode === 'cosmic'
            ? cosmicWeapon
            : surfaceWeapon === 'none'
              ? null
              : surfaceWeapon
        }
        isMobile={isMobile}
        onSelectWeapon={handleSelectWeapon}
        arsenalToggle={{
          mode: arsenalMode,
          onToggle: handleToggleArsenalMode,
        }}
        utilityAction={{
          label: 'Reset',
          title: 'Reset Colony (R)',
          onClick: handleResetColonists,
        }}
      />

      {isMobile && (
        <>
          <ThumbMovePad
            mode="surface"
            isCollapsed={isPadCollapsed}
            onToggleCollapse={onTogglePadCollapse}
            onMoveChange={handleMovePad}
            onJump={handleJump}
          />
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              handleJetpackHeld(true);
            }}
            onPointerUp={() => handleJetpackHeld(false)}
            onPointerCancel={() => handleJetpackHeld(false)}
            onPointerLeave={() => handleJetpackHeld(false)}
            aria-label="Hold to engage jetpack"
            className={`fixed left-3 z-40 pointer-events-auto flex items-center gap-1.5 px-3 py-2 rounded-full border text-xs font-semibold transition-colors ${
              jetpackActive
                ? 'bg-amber-500/90 border-amber-200 text-slate-950'
                : 'bg-[#090d16]/88 border-sky-500/60 text-sky-200'
            } ${isPadCollapsed ? 'bottom-[74px]' : 'bottom-[152px]'}`}
          >
            <Flame className="w-3.5 h-3.5 shrink-0" />
            <span>Jet {Math.round(jetpackFuel * 100)}%</span>
          </button>
          {colonyStats.plantedC4 > 0 && (
            <button
              type="button"
              onClick={handleDetonateC4}
              aria-label={`Detonate ${colonyStats.plantedC4} C4 charges`}
              className={`fixed right-3 z-40 pointer-events-auto flex items-center gap-1.5 px-3 py-2 rounded-full bg-red-600 active:bg-red-500 border-2 border-red-300 text-xs font-semibold text-white shadow-lg animate-pulse ${
                isPadCollapsed ? 'bottom-[80px]' : 'bottom-[152px]'
              }`}
            >
              <Bomb className="w-4 h-4 shrink-0" />
              <span>Detonate ({colonyStats.plantedC4})</span>
            </button>
          )}
          {surfaceWeapon === 'sniper-rifle' && (
            <div
              className={`fixed right-3 z-40 pointer-events-auto flex items-center gap-1.5 ${
                isPadCollapsed ? 'bottom-[80px]' : 'bottom-[152px]'
              }`}
            >
              {sniperScope.active && (
                <>
                  <button
                    type="button"
                    onClick={() => handleAdjustSniperZoom(-1)}
                    aria-label="Zoom out sniper scope"
                    className="w-9 h-9 rounded-full bg-[#090d16]/90 border-2 border-cyan-400/70 text-cyan-200 font-bold text-sm shadow-lg"
                  >
                    −
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAdjustSniperZoom(1)}
                    aria-label="Zoom in sniper scope"
                    className="w-9 h-9 rounded-full bg-[#090d16]/90 border-2 border-cyan-400/70 text-cyan-200 font-bold text-sm shadow-lg"
                  >
                    +
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={handleToggleSniperScope}
                aria-label={sniperScope.active ? 'Exit sniper scope' : 'Open sniper scope'}
                aria-pressed={sniperScope.active}
                className={`flex items-center gap-1.5 px-3 py-2 rounded-full border-2 text-xs font-semibold shadow-lg ${
                  sniperScope.active
                    ? 'bg-cyan-500/90 border-cyan-200 text-slate-950'
                    : 'bg-[#090d16]/90 border-cyan-400/70 text-cyan-200'
                }`}
              >
                <Target className="w-4 h-4 shrink-0" />
                <span>{sniperScope.active ? `${sniperScope.zoomLevel}×` : 'Scope'}</span>
              </button>
            </div>
          )}
          {activeSpec && (
            <MobileFireButton
              accentHex={activeSpec.accentHex}
              weaponLabel={activeSpec.shortLabel}
              bottomClass={isPadCollapsed ? 'bottom-4' : 'bottom-[86px]'}
              onFireHeld={handleFireHeld}
            />
          )}
        </>
      )}

      {/* Selected Colonist Dialogue (shown cleanly near bottom center when unarmed & tapped) */}
      {selectedPerson && (
        <section
          aria-label="Colonist dialogue"
          className={`fixed z-40 left-1/2 -translate-x-1/2 w-[min(460px,calc(100vw-24px))] bg-[#090d16]/95 border border-slate-700/90 rounded-lg px-4 py-3 text-slate-100 pointer-events-auto ${
            isMobile && !isPadCollapsed ? 'bottom-[124px]' : 'bottom-4'
          }`}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-full bg-amber-500/15 border border-amber-500/40 flex items-center justify-center shrink-0">
                <User className="w-4 h-4 text-amber-300" />
              </div>
              <div className="min-w-0">
                <div className="font-display text-sm font-semibold text-white truncate">
                  {selectedPerson.name}
                </div>
                <div className="text-[11px] text-amber-300/90 font-medium truncate">
                  {selectedPerson.role}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setSelectedPerson(null)}
              aria-label="Close message"
              className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 flex items-center justify-center p-2 -mr-2 -mt-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded transition-colors focus-visible:outline-2 focus-visible:outline-amber-400"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <p className="mt-2 text-xs sm:text-sm text-slate-200 leading-relaxed">
            &ldquo;{selectedPerson.quote}&rdquo;
          </p>
        </section>
      )}

      {/* WebGL unavailable / context lost fallback */}
      {webglStatus !== 'ready' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#05070C] p-6">
          <div className="max-w-md border border-slate-800 bg-[#0b0f19] p-6 rounded-lg text-center">
            <h2 className="font-display text-lg font-semibold text-slate-100">
              {webglStatus === 'lost' ? 'Surface View Paused' : 'WebGL Required'}
            </h2>
            <p className="mt-2 text-sm text-slate-400 leading-relaxed">
              {webglStatus === 'lost'
                ? 'The graphics context was interrupted while exploring the surface.'
                : 'Your browser could not initialize a 3D surface context.'}
            </p>
            <button
              type="button"
              onClick={onLaunchToOrbit}
              className="mt-4 min-h-[44px] px-4 py-2 text-xs font-medium text-slate-950 bg-amber-500 hover:bg-amber-400 rounded-md"
            >
              Return to Orbit
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
