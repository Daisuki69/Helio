import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Crosshair, Rocket, User, Volume2, VolumeX, X } from 'lucide-react';
import type { PlanetData, StarData } from '../data/systems';
import { playWeaponSfx } from '../orrery/sfx';
import {
  SurfaceWorldEngine,
  type SurfacePersonInfo,
} from '../orrery/SurfaceWorldEngine';
import {
  getSurfaceWeapon,
  SURFACE_WEAPONS,
  type SurfaceWeaponId,
} from '../orrery/weaponsAndRagdoll';
import { ThumbMovePad } from './ThumbMovePad';
import { MobileFireButton, WeaponSidebar } from './WeaponSidebar';

interface SurfaceWorldViewProps {
  planet: PlanetData;
  star: StarData;
  isMobile: boolean;
  isPadCollapsed: boolean;
  isAudioMuted: boolean;
  onToggleAudioMute: () => void;
  onTogglePadCollapse: () => void;
  onLaunchToOrbit: () => void;
}

export function SurfaceWorldView({
  planet,
  star,
  isMobile,
  isPadCollapsed,
  isAudioMuted,
  onToggleAudioMute,
  onTogglePadCollapse,
  onLaunchToOrbit,
}: SurfaceWorldViewProps) {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<SurfaceWorldEngine | null>(null);
  const [selectedPerson, setSelectedPerson] = useState<SurfacePersonInfo | null>(null);
  const [webglStatus, setWebglStatus] = useState<'ready' | 'lost' | 'unsupported'>('ready');
  const [surfaceWeapon, setSurfaceWeapon] = useState<SurfaceWeaponId>('none');
  const [isPointerLocked, setIsPointerLocked] = useState(false);

  const planetRef = useRef(planet);
  const starRef = useRef(star);
  planetRef.current = planet;
  starRef.current = star;

  const handleSelectWeapon = useCallback((id: string | null) => {
    const next = (id ?? 'none') as SurfaceWeaponId;
    setSurfaceWeapon(next);
    if (next !== 'none') {
      setSelectedPerson(null);
      playWeaponSfx('ui-weapon-equip');
    } else {
      playWeaponSfx('ui-weapon-holster');
    }
    engineRef.current?.setSurfaceWeapon(next);
  }, []);

  useEffect(() => {
    const container = canvasMountRef.current;
    if (!container) return;

    setSelectedPerson(null);
    setWebglStatus('ready');
    setSurfaceWeapon('none');
    setIsPointerLocked(false);

    const engine = new SurfaceWorldEngine(
      container,
      planetRef.current,
      starRef.current,
      {
        onSelectPerson: (person) => setSelectedPerson(person),
        onWebGLStatusChange: (status) => setWebglStatus(status),
        onPointerLockChange: (locked) => setIsPointerLocked(locked),
        onWeaponSelect: (weaponId) => handleSelectWeapon(weaponId),
      }
    );

    engineRef.current = engine;

    return () => {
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

  const handleMovePad = useCallback((forward: number, right: number) => {
    engineRef.current?.setMovePadInput(forward, right);
  }, []);

  const handleJump = useCallback(() => {
    engineRef.current?.triggerJump();
  }, []);

  const weaponItems = useMemo(
    () =>
      SURFACE_WEAPONS.map((w) => ({
        id: w.id,
        label: w.shortLabel,
        accentHex: w.accentHex,
        description: w.description,
      })),
    []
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

      {/* Center Crosshair for FPS Pointer Lock or Mobile Armed Aim */}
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

      {/* Compact Top Surface Bar */}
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

      {/* Vertical Side Weapon Rail */}
      <WeaponSidebar
        mode="surface"
        items={weaponItems}
        activeWeaponId={surfaceWeapon === 'none' ? null : surfaceWeapon}
        isMobile={isMobile}
        onSelectWeapon={handleSelectWeapon}
        utilityAction={{
          label: 'Reset',
          title: 'Reset NPCs (R)',
          onClick: handleResetColonists,
        }}
      />

      {/* Mobile-Only Thumb Pads & Hold-to-Fire Icon Trigger */}
      {isMobile && (
        <>
          <ThumbMovePad
            mode="surface"
            isCollapsed={isPadCollapsed}
            onToggleCollapse={onTogglePadCollapse}
            onMoveChange={handleMovePad}
            onJump={handleJump}
          />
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
