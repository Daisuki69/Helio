import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ControlDock } from './components/ControlDock';
import { OrreryViewport, type OrbitalWeaponActions } from './components/OrreryViewport';
import { PerfOverlay } from './components/PerfOverlay';
import { ThumbMovePad } from './components/ThumbMovePad';
import { TopBar } from './components/TopBar';
import { MobileFireButton, WeaponSidebar } from './components/WeaponSidebar';
import { STAR_SYSTEMS, type PlanetData } from './data/systems';
import type {
  OrreryOptions,
  ProximityApproach,
} from './orrery/OrreryEngine';
import { audioEngine } from './orrery/audioEngine';
import { playWeaponSfx } from './orrery/sfx';
import {
  getOrbitalWeapon,
  ORBITAL_WEAPONS,
  type OrbitalWeaponId,
  type PlanetIntegrityState,
} from './orrery/weaponsAndRagdoll';
import { useIsMobile } from './utils/useIsMobile';

const SurfaceWorldView = lazy(() =>
  import('./components/SurfaceWorldView').then((m) => ({ default: m.SurfaceWorldView }))
);

export default function App() {
  const isMobile = useIsMobile();
  const solarSystem = STAR_SYSTEMS[0];

  const [focusedBodyId, setFocusedBodyId] = useState<string | null>(null);
  const [isHudCollapsed, setIsHudCollapsed] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 640 : false
  );
  const [isPadCollapsed, setIsPadCollapsed] = useState(false);
  const [epochResetToken, setEpochResetToken] = useState(0);

  // Free-aim armed orbital weapon (null = Free Cam) & planetary integrity state
  const [armedOrbitalWeapon, setArmedOrbitalWeapon] = useState<OrbitalWeaponId | null>(null);
  const [planetIntegrity, setPlanetIntegrity] = useState<Record<string, PlanetIntegrityState>>({});
  const [isAudioMuted, setIsAudioMuted] = useState(() => audioEngine.isMuted());

  // Orbital <-> Surface World state & atmospheric cloud dive veil
  const [viewMode, setViewMode] = useState<'orbital' | 'surface'>('orbital');
  const [surfacePlanet, setSurfacePlanet] = useState<PlanetData | null>(null);
  const [returnedPlanetId, setReturnedPlanetId] = useState<string | null>(null);
  const [proximityApproach, setProximityApproach] = useState<ProximityApproach | null>(null);
  const [entryFlashOpacity, setEntryFlashOpacity] = useState(0);
  const [showPerfOverlay, setShowPerfOverlay] = useState(false);

  const movePadHandlerRef = useRef<((f: number, r: number, v?: number) => void) | null>(null);
  const weaponActionsRef = useRef<OrbitalWeaponActions | null>(null);

  const [options, setOptions] = useState<OrreryOptions>({
    showOrbits: true,
    showHabitableZone: true,
    showEclipticGrid: true,
    showLabels: true,
    isPlaying: true,
    timeScaleDaysPerSec: solarSystem.defaultTimeScaleDaysPerSec,
  });

  // Sync armed orbital weapon to Three.js engine
  useEffect(() => {
    const active = viewMode === 'orbital' ? armedOrbitalWeapon : null;
    weaponActionsRef.current?.setArmedWeapon(active);
  }, [armedOrbitalWeapon, viewMode]);

  // Bind passive first-gesture audio unlock & keep mute state synchronized
  useEffect(() => {
    audioEngine.bindAutoUnlock();
    return audioEngine.subscribe((snap) => {
      setIsAudioMuted(snap.muted);
    });
  }, []);

  // Seamlessly adapt background soundtrack & wind bed between Orbital Space and Planetary Surfaces
  useEffect(() => {
    audioEngine.setMusicScene(viewMode, surfacePlanet?.surfaceStyle);
  }, [viewMode, surfacePlanet]);

  const handleToggleAudioMute = useCallback(() => {
    const nextMuted = audioEngine.toggleMute();
    if (!nextMuted) {
      playWeaponSfx('ui-click');
    }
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
  }, []);

  const handleOrbitalFireHeld = useCallback((held: boolean) => {
    weaponActionsRef.current?.setFireHeld(held);
  }, []);

  const handleRestoreAllPlanets = useCallback(() => {
    weaponActionsRef.current?.restoreAll();
  }, []);

  const handleEnterPlanetSurface = useCallback(
    (planet: PlanetData) => {
      if (planetIntegrity[planet.id]?.destroyed) return;
      playWeaponSfx('enter-atmosphere');
      setProximityApproach(null);
      setArmedOrbitalWeapon(null);
      setFocusedBodyId(planet.id);
      setEntryFlashOpacity(0.92);
      setSurfacePlanet(planet);
      setViewMode('surface');
      window.setTimeout(() => setEntryFlashOpacity(0), 120);
    },
    [planetIntegrity]
  );

  const handleLaunchToOrbit = useCallback(() => {
    playWeaponSfx('launch-orbit');
    if (surfacePlanet) {
      setReturnedPlanetId(surfacePlanet.id);
      setFocusedBodyId(surfacePlanet.id);
    }
    setViewMode('orbital');
    setSurfacePlanet(null);
  }, [surfacePlanet]);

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
        }
        return;
      }

      if (e.key >= '1' && e.key <= '8') {
        const idx = Number(e.key) - 1;
        const weapon = ORBITAL_WEAPONS[idx];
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
    armedOrbitalWeapon,
    focusedBodyId,
    handleLaunchToOrbit,
    handleSelectOrbitalWeapon,
    handleStepBody,
    handleToggleAudioMute,
    viewMode,
  ]);

  const orbitalWeaponItems = useMemo(
    () =>
      ORBITAL_WEAPONS.map((w) => ({
        id: w.id,
        label: w.shortLabel,
        accentHex: w.accentHex,
        description: w.description,
      })),
    []
  );

  const affectedPlanetsCount = useMemo(
    () =>
      solarSystem.planets.filter((p) => {
        const st = planetIntegrity[p.id];
        return Boolean(st && (st.destroyed || st.scarCount > 0));
      }).length,
    [planetIntegrity, solarSystem.planets]
  );

  const armedOrbitalSpec = armedOrbitalWeapon ? getOrbitalWeapon(armedOrbitalWeapon) : null;
  const activeVeilOpacity = Math.max(
    viewMode === 'orbital' ? (proximityApproach?.cloudVeilOpacity ?? 0) : 0,
    entryFlashOpacity
  );
  const veilTint =
    proximityApproach?.planet.atmosphereColor ??
    surfacePlanet?.atmosphereColor ??
    '#cbd5e1';

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-[#05070C]">
      {/* Full-bleed 3D Solar System Canvas */}
      <OrreryViewport
        system={solarSystem}
        focusedBodyId={focusedBodyId}
        options={options}
        epochResetToken={epochResetToken}
        isPausedForSurface={viewMode === 'surface'}
        returnedPlanetId={returnedPlanetId}
        isWeaponArmed={viewMode === 'orbital' && armedOrbitalWeapon !== null}
        planetIntegrity={planetIntegrity}
        moveInputHandlerRef={movePadHandlerRef}
        weaponActionsRef={weaponActionsRef}
        onSelectBody={handleSelectBody}
        onTelemetryTick={() => {}}
        onProximityChange={setProximityApproach}
        onEnterPlanetSurface={handleEnterPlanetSurface}
        onPlanetIntegrityChange={setPlanetIntegrity}
      />

      {viewMode === 'orbital' && (
        <>
          <TopBar
            isAudioMuted={isAudioMuted}
            onToggleAudioMute={handleToggleAudioMute}
            isHudCollapsed={isHudCollapsed}
          />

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

          {/* Vertical Left-Side Orbital Weapon Sidebar */}
          <WeaponSidebar
            mode="orbital"
            items={orbitalWeaponItems}
            activeWeaponId={armedOrbitalWeapon}
            isMobile={isMobile}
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

          {/* Mobile-Only Movement Pads & Hold-to-Fire Icon Trigger */}
          {isMobile && (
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

          {/* Lean Collapsible Bottom Control Dock */}
          <ControlDock
            system={solarSystem}
            focusedBodyId={focusedBodyId}
            options={options}
            isCollapsed={isHudCollapsed}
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

      {/* Dedicated Biome-Matched 3D Planet Surface World (lazy-loaded on landing) */}
      {viewMode === 'surface' && surfacePlanet && (
        <Suspense fallback={null}>
          <SurfaceWorldView
            planet={surfacePlanet}
            star={solarSystem.star}
            isMobile={isMobile}
            isPadCollapsed={isPadCollapsed}
            isAudioMuted={isAudioMuted}
            onToggleAudioMute={handleToggleAudioMute}
            onTogglePadCollapse={() => setIsPadCollapsed((v) => !v)}
            onLaunchToOrbit={handleLaunchToOrbit}
          />
        </Suspense>
      )}

      {/* Toggleable Renderer Performance Overlay (P key) */}
      {showPerfOverlay && <PerfOverlay />}

      {/* Luminous Volumetric Cloud Mist Veil + Rushing Reentry Streaks during Atmospheric Descent */}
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
