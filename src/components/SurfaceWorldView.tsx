import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Bomb, Building2, Crosshair, Flame, Rocket, Skull, User, Volume2, VolumeX, X } from 'lucide-react';
import type { PlanetData, StarData } from '../data/systems';
import { playWeaponSfx } from '../orrery/sfx';
import type { SurfaceArrivalState } from '../orrery/step4Mechanics';
import {
  SurfaceWorldEngine,
  type SurfaceColonyStats,
  type SurfacePersonInfo,
} from '../orrery/SurfaceWorldEngine';
import {
  getSurfaceWeapon,
  getSurfaceWeaponsByCategory,
  SURFACE_WEAPON_CATEGORIES,
  type SurfaceWeaponCategoryId,
  type SurfaceWeaponId,
} from '../orrery/weaponsAndRagdoll';
import { ThumbMovePad } from './ThumbMovePad';
import { MobileFireButton, WeaponSidebar } from './WeaponSidebar';

interface SurfaceWorldViewProps {
  planet: PlanetData;
  star: StarData;
  arrival?: SurfaceArrivalState | null;
  isMobile: boolean;
  isPadCollapsed: boolean;
  isAudioMuted: boolean;
  onToggleAudioMute: () => void;
  onTogglePadCollapse: () => void;
  onLaunchToOrbit: () => void;
  onSurfaceReady?: () => void;
}

export function SurfaceWorldView({
  planet,
  star,
  arrival,
  isMobile,
  isPadCollapsed,
  isAudioMuted,
  onToggleAudioMute,
  onTogglePadCollapse,
  onLaunchToOrbit,
  onSurfaceReady,
}: SurfaceWorldViewProps) {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<SurfaceWorldEngine | null>(null);
  const [selectedPerson, setSelectedPerson] = useState<SurfacePersonInfo | null>(null);
  const [webglStatus, setWebglStatus] = useState<'ready' | 'lost' | 'unsupported'>('ready');
  const [activeCategory, setActiveCategory] = useState<SurfaceWeaponCategoryId>('guns');
  const [surfaceWeapon, setSurfaceWeapon] = useState<SurfaceWeaponId>('none');
  const [isPointerLocked, setIsPointerLocked] = useState(false);
  const [hitFeedback, setHitFeedback] = useState<'body' | 'headshot' | 'kill' | null>(null);
  const [repulsorCharge, setRepulsorCharge] = useState(0);
  const [jetpackFuel, setJetpackFuel] = useState(1);
  const [jetpackActive, setJetpackActive] = useState(false);
  const [colonyStats, setColonyStats] = useState<SurfaceColonyStats>({
    alive: 12,
    total: 12,
    intactStructures: 5,
    totalStructures: 5,
    plantedC4: 0,
  });
  const hitTimerRef = useRef<number | null>(null);

  const planetRef = useRef(planet);
  const starRef = useRef(star);
  const arrivalRef = useRef(arrival);
  const onSurfaceReadyRef = useRef(onSurfaceReady);
  planetRef.current = planet;
  starRef.current = star;
  arrivalRef.current = arrival;
  onSurfaceReadyRef.current = onSurfaceReady;

  const handleSelectWeapon = useCallback((id: string | null) => {
    const next = (id ?? 'none') as SurfaceWeaponId;
    setSurfaceWeapon(next);
    if (next !== 'none') {
      const spec = getSurfaceWeapon(next);
      if (spec) setActiveCategory(spec.category);
      setSelectedPerson(null);
      playWeaponSfx('ui-weapon-equip');
    } else {
      playWeaponSfx('ui-weapon-holster');
    }
    engineRef.current?.setSurfaceWeapon(next);
  }, []);

  const handleSelectCategory = useCallback((id: string) => {
    const nextCat = id as SurfaceWeaponCategoryId;
    playWeaponSfx('ui-click');
    setActiveCategory(nextCat);
    engineRef.current?.setSurfaceCategory(nextCat);
  }, []);

  useEffect(() => {
    const container = canvasMountRef.current;
    if (!container) return;

    setSelectedPerson(null);
    setWebglStatus('ready');
    setSurfaceWeapon('none');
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
        onWeaponSelect: (weaponId) => handleSelectWeapon(weaponId),
        onCategorySelect: (catId) => setActiveCategory(catId),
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
      },
      arrivalRef.current
    );

    engineRef.current = engine;

    return () => {
      if (hitTimerRef.current !== null) {
        window.clearTimeout(hitTimerRef.current);
        hitTimerRef.current = null;
      }
      engineRef.current = null;
      engine.dispose();
    };
  }, [handleSelectWeapon, planet.id, star.id]);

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

  const categoryItems = useMemo(
    () =>
      SURFACE_WEAPON_CATEGORIES.map((c) => ({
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

  const activeSpec = getSurfaceWeapon(surfaceWeapon);
  const showCenterCrosshair = isPointerLocked || (isMobile && Boolean(activeSpec));

  return (
    <div className="fixed inset-0 z-30 w-screen h-screen overflow-hidden bg-[#05070C]">
      {/* Dedicated isolated WebGL canvas container */}
      <div
        ref={canvasMountRef}
        className={`w-full h-full ${
          isPointerLocked
            ? 'cursor-none'
            : surfaceWeapon === 'none'
              ? 'cursor-grab active:cursor-grabbing'
              : 'cursor-crosshair'
        }`}
      />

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
            onClick={onLaunchToOrbit}
            aria-label="Launch to orbit"
            className="min-h-[38px] sm:min-h-0 flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-950 bg-amber-500 hover:bg-amber-400 active:bg-amber-300 rounded-md whitespace-nowrap shrink-0 transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-amber-300"
          >
            <Rocket className="w-3.5 h-3.5 shrink-0" />
            <span>Orbit</span>
          </button>
        </div>
      </header>

      {activeSpec && (
        <div
          aria-live="polite"
          className="fixed top-14 left-1/2 -translate-x-1/2 z-30 pointer-events-none flex flex-col items-center gap-1.5 max-w-[90vw]"
        >
          <div className="flex items-center gap-2 px-3 py-1 rounded-full bg-[#090d16]/88 border border-slate-700/80 text-[11px] text-slate-200">
            <span
              aria-hidden="true"
              className="w-2 h-2 rounded-full shrink-0"
              style={{ backgroundColor: activeSpec.accentHex }}
            />
            <span className="font-semibold text-white whitespace-nowrap">{activeSpec.name}</span>
            {!isMobile && (
              <span className="text-slate-400 truncate max-w-[290px]">
                {activeSpec.description}
              </span>
            )}
          </div>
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

      {!isMobile && (
        <div
          aria-label="Jetpack fuel"
          className="fixed bottom-4 left-4 z-30 pointer-events-none flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#090d16]/88 border border-slate-700/80 text-[11px]"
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
          <span className="font-mono text-[10px] text-slate-300 whitespace-nowrap">
            {jetpackActive ? 'THRUST' : 'JET [SPACE]'}
          </span>
        </div>
      )}

      {!isMobile && colonyStats.plantedC4 > 0 && (
        <button
          type="button"
          onClick={handleDetonateC4}
          aria-label={`Detonate ${colonyStats.plantedC4} C4 charges`}
          className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 flex items-center gap-2 px-3.5 py-2 rounded-full bg-red-600 hover:bg-red-500 active:bg-red-400 border border-red-300/70 text-xs font-semibold text-white shadow-lg animate-pulse focus-visible:outline-2 focus-visible:outline-white"
        >
          <Bomb className="w-3.5 h-3.5 shrink-0" />
          <span>Detonate C4 ({colonyStats.plantedC4})</span>
          <span className="text-[10px] font-mono text-red-100/90">[RMB / G]</span>
        </button>
      )}

      <WeaponSidebar
        mode="surface"
        categories={categoryItems}
        activeCategoryId={activeCategory}
        onSelectCategory={handleSelectCategory}
        items={weaponItems}
        activeWeaponId={surfaceWeapon === 'none' ? null : surfaceWeapon}
        isMobile={isMobile}
        onSelectWeapon={handleSelectWeapon}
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
