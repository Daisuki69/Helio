import { useEffect, useRef, useState } from 'react';
import {
  Anchor,
  ArrowUp,
  Asterisk,
  Biohazard,
  Bomb,
  Bug,
  ChevronLeft,
  ChevronRight,
  CircleDot,
  CloudLightning,
  Crosshair,
  Flame,
  Hand,
  Moon,
  Orbit,
  Radiation,
  Rocket,
  RotateCcw,
  Shield,
  Snowflake,
  Sparkles,
  Sun,
  Target,
  Wind,
  Zap,
} from 'lucide-react';
import type {
  OrbitalWeaponId,
  SurfaceWeaponId,
} from '../orrery/weaponsAndRagdoll';

export interface WeaponSidebarItem {
  id: string;
  label: string;
  accentHex: string;
  description: string;
}

export interface WeaponSidebarCategory {
  id: string;
  label: string;
  accentHex: string;
}

interface WeaponSidebarProps {
  mode: 'orbital' | 'surface';
  items: readonly WeaponSidebarItem[];
  activeWeaponId: string | null;
  isMobile: boolean;
  hidden?: boolean;
  onSelectWeapon: (id: string | null) => void;
  categories?: readonly WeaponSidebarCategory[];
  activeCategoryId?: string;
  onSelectCategory?: (id: string) => void;
  utilityAction?: {
    label: string;
    title: string;
    badgeCount?: number;
    onClick: () => void;
  };
  arsenalToggle?: {
    mode: 'ground' | 'cosmic';
    onToggle: () => void;
  };
}

function renderCategoryIcon(id: string) {
  switch (id) {
    case 'energy':
      return <Zap className="w-3.5 h-3.5 shrink-0" />;
    case 'cosmic':
    case 'physics':
      return <Orbit className="w-3.5 h-3.5 shrink-0" />;
    case 'warfare':
      return <Rocket className="w-3.5 h-3.5 shrink-0" />;
    case 'exotic':
      return <Shield className="w-3.5 h-3.5 shrink-0" />;
    case 'guns':
      return <Crosshair className="w-3.5 h-3.5 shrink-0" />;
    case 'heavy':
      return <Target className="w-3.5 h-3.5 shrink-0" />;
    case 'chaos':
      return <Flame className="w-3.5 h-3.5 shrink-0" />;
    case 'special':
      return <Sparkles className="w-3.5 h-3.5 shrink-0" />;
    default:
      return <Zap className="w-3.5 h-3.5 shrink-0" />;
  }
}

function renderWeaponIcon(id: string) {
  switch (id as OrbitalWeaponId | SurfaceWeaponId) {
    case 'solar-lance':
    case 'pulse-blaster':
      return <Zap className="w-3.5 h-3.5 shrink-0" />;
    case 'railgun':
      return <Crosshair className="w-3.5 h-3.5 shrink-0" />;
    case 'sniper-rifle':
      return <Target className="w-3.5 h-3.5 shrink-0" />;
    case 'rotary-minigun':
      return <Asterisk className="w-3.5 h-3.5 shrink-0" />;
    case 'grenade-launcher':
      return <Bomb className="w-3.5 h-3.5 shrink-0" />;
    case 'orbital-strike':
      return <Sun className="w-3.5 h-3.5 shrink-0" />;
    case 'death-beam':
      return <Sun className="w-3.5 h-3.5 shrink-0" />;
    case 'invasion-fleet':
      return <Rocket className="w-3.5 h-3.5 shrink-0" />;
    case 'mirv-nukes':
    case 'mini-nuke':
      return <Radiation className="w-3.5 h-3.5 shrink-0" />;
    case 'scatter-shot':
      return <Asterisk className="w-3.5 h-3.5 shrink-0" />;
    case 'bounce-cannon':
    case 'wormhole-rift':
      return <CircleDot className="w-3.5 h-3.5 shrink-0" />;
    case 'grapple-hook':
      return <Anchor className="w-3.5 h-3.5 shrink-0" />;
    case 'anti-grav':
      return <ArrowUp className="w-3.5 h-3.5 shrink-0" />;
    case 'meteor-barrage':
    case 'flamethrower':
    case 'solar-flare':
      return <Flame className="w-3.5 h-3.5 shrink-0" />;
    case 'moon-throw':
      return <Moon className="w-3.5 h-3.5 shrink-0" />;
    case 'nova-bomb':
    case 'sticky-c4':
      return <Bomb className="w-3.5 h-3.5 shrink-0" />;
    case 'black-hole':
    case 'vortex-gun':
      return <Orbit className="w-3.5 h-3.5 shrink-0" />;
    case 'terra-shield':
      return <Shield className="w-3.5 h-3.5 shrink-0" />;
    case 'space-worm':
      return <Bug className="w-3.5 h-3.5 shrink-0" />;
    case 'grey-goo':
      return <Biohazard className="w-3.5 h-3.5 shrink-0" />;
    case 'lightning-storm':
    case 'arc-taser':
      return <CloudLightning className="w-3.5 h-3.5 shrink-0" />;
    case 'force-shove':
      return <Wind className="w-3.5 h-3.5 shrink-0" />;
    case 'cryo-beam':
    case 'cryo-ray':
      return <Snowflake className="w-3.5 h-3.5 shrink-0" />;
    case 'hand-cannon':
      return <Target className="w-3.5 h-3.5 shrink-0" />;
    case 'lightning-rail':
      return <CloudLightning className="w-3.5 h-3.5 shrink-0" />;
    case 'photon-ray':
      return <Sparkles className="w-3.5 h-3.5 shrink-0" />;
    case 'sawed-off':
      return <Asterisk className="w-3.5 h-3.5 shrink-0" />;
    default:
      return <Crosshair className="w-3.5 h-3.5 shrink-0" />;
  }
}

export function WeaponSidebar({
  mode,
  items,
  activeWeaponId,
  isMobile,
  hidden = false,
  onSelectWeapon,
  categories,
  activeCategoryId,
  onSelectCategory,
  utilityAction,
  arsenalToggle,
}: WeaponSidebarProps) {
  const [isCompact, setIsCompact] = useState<boolean>(isMobile);

  useEffect(() => {
    setIsCompact(isMobile);
  }, [isMobile]);

  const showLabels = !isCompact;

  if (categories && categories.length > 0 && activeCategoryId && onSelectCategory) {
    const activeCat = categories.find((c) => c.id === activeCategoryId) ?? categories[0];
    const cycleHint = mode === 'orbital' ? 'Tab' : 'C';
    return (
      <aside
        aria-label={mode === 'orbital' ? 'Orbital weapons' : 'Surface weapons'}
        className={`fixed z-40 flex items-stretch gap-1 transition-all duration-500 ease-out ${
          isMobile
            ? 'left-2 top-[54px]'
            : 'left-3 sm:left-4 top-1/2 -translate-y-1/2'
        } ${hidden ? '-translate-x-56 opacity-0 pointer-events-none' : 'translate-x-0 opacity-100 pointer-events-auto'}`}
      >
        <div className="flex flex-col bg-[#090d16]/94 border border-slate-800/90 rounded-lg p-1 gap-0.5 w-[40px]">
          {arsenalToggle && (
            <>
              <button
                type="button"
                onClick={arsenalToggle.onToggle}
                title={arsenalToggle.mode === 'ground' ? 'Cosmic (X)' : 'Ground (X)'}
                aria-label={
                  arsenalToggle.mode === 'ground'
                    ? 'Switch to Cosmic weapons'
                    : 'Switch to Ground weapons'
                }
                aria-pressed={arsenalToggle.mode === 'cosmic'}
                className={`min-h-[30px] flex items-center justify-center rounded-md border transition-colors focus-visible:outline-2 focus-visible:outline-amber-400 ${
                  arsenalToggle.mode === 'cosmic'
                    ? 'bg-amber-500/20 text-amber-300 border-amber-400/70'
                    : 'bg-sky-500/15 text-sky-300 border-sky-500/40 hover:bg-sky-500/25'
                }`}
              >
                {arsenalToggle.mode === 'cosmic' ? (
                  <Orbit className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <Crosshair className="w-3.5 h-3.5 shrink-0" />
                )}
              </button>
              <div aria-hidden="true" className="h-px bg-slate-800/80 my-0.5" />
            </>
          )}
          <button
            type="button"
            onClick={() => onSelectWeapon(null)}
            title="Free camera (0)"
            aria-label="Free camera"
            aria-pressed={activeWeaponId === null}
            className={`min-h-[30px] flex items-center justify-center rounded-md border transition-colors focus-visible:outline-2 focus-visible:outline-amber-400 ${
              activeWeaponId === null
                ? 'bg-slate-800/95 text-white border-slate-600'
                : 'text-slate-400 border-transparent hover:text-slate-100 hover:bg-slate-800/60'
            }`}
          >
            <Hand className="w-3.5 h-3.5 shrink-0 text-slate-300" />
          </button>

          <div aria-hidden="true" className="h-px bg-slate-800/80 my-0.5" />

          {categories.map((cat) => {
            const isSelected = cat.id === activeCategoryId;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => onSelectCategory(cat.id)}
                title={`${cat.label} category (${cycleHint})`}
                aria-label={`${cat.label} weapons`}
                aria-pressed={isSelected}
                className={`relative min-h-[32px] flex items-center justify-center rounded-md border transition-colors focus-visible:outline-2 focus-visible:outline-amber-400 ${
                  isSelected
                    ? 'bg-slate-800 text-white border-slate-500'
                    : 'text-slate-400 border-transparent hover:text-white hover:bg-slate-800/60'
                }`}
              >
                {isSelected && (
                  <span
                    aria-hidden="true"
                    className="absolute left-0 top-1 bottom-1 w-0.5 rounded-full"
                    style={{ backgroundColor: cat.accentHex }}
                  />
                )}
                <span style={{ color: isSelected ? cat.accentHex : undefined }}>
                  {renderCategoryIcon(cat.id)}
                </span>
              </button>
            );
          })}

          {utilityAction && (
            <>
              <div aria-hidden="true" className="h-px bg-slate-800/80 my-0.5" />
              <button
                type="button"
                onClick={utilityAction.onClick}
                title={utilityAction.title}
                aria-label={utilityAction.title}
                className="relative min-h-[30px] flex items-center justify-center rounded-md border border-slate-700/80 bg-slate-900/90 hover:bg-slate-800 text-amber-300 hover:text-amber-200 transition-colors focus-visible:outline-2 focus-visible:outline-amber-400"
              >
                <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                {utilityAction.badgeCount && utilityAction.badgeCount > 0 ? (
                  <span className="absolute -top-1 -right-1 min-w-[14px] h-[14px] px-0.5 rounded-full bg-amber-400 text-[#090d16] text-[9px] font-bold flex items-center justify-center leading-none">
                    {utilityAction.badgeCount}
                  </span>
                ) : null}
              </button>
            </>
          )}
        </div>

        <div
          className={`flex flex-col bg-[#090d16]/94 border border-slate-800/90 rounded-lg p-1 gap-0.5 self-start ${
            showLabels ? 'w-[126px]' : 'w-[40px]'
          }`}
        >
          <div className={`flex items-center gap-1 ${showLabels ? 'justify-between px-1' : 'justify-center'}`}>
            {showLabels && (
              <span
                className="text-[10px] font-semibold uppercase tracking-wider truncate"
                style={{ color: activeCat.accentHex }}
              >
                {activeCat.label}
              </span>
            )}
            <button
              type="button"
              onClick={() => setIsCompact((v) => !v)}
              title={showLabels ? 'Compact tray' : 'Expand tray'}
              aria-label={showLabels ? 'Compact weapon tray' : 'Expand weapon tray'}
              className="min-h-[26px] p-1 text-slate-400 hover:text-white hover:bg-slate-800/80 rounded-md transition-colors focus-visible:outline-2 focus-visible:outline-amber-400 shrink-0"
            >
              {showLabels ? (
                <ChevronLeft className="w-3.5 h-3.5" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5" />
              )}
            </button>
          </div>

          <div aria-hidden="true" className="h-px bg-slate-800/80 my-0.5" />

          <div className="flex flex-col gap-0.5">
            {items.map((item, idx) => {
              const isActive = activeWeaponId === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectWeapon(isActive ? null : item.id)}
                  title={isMobile ? item.label : `${item.label} (${idx + 1})`}
                  aria-label={item.label}
                  aria-pressed={isActive}
                  className={`relative min-h-[32px] flex items-center gap-2 rounded-md border transition-colors focus-visible:outline-2 focus-visible:outline-amber-400 ${
                    showLabels ? 'px-2 py-1 text-left' : 'justify-center py-1'
                  } ${
                    isActive
                      ? 'bg-slate-800 text-white border-slate-500'
                      : 'text-slate-300 border-transparent hover:text-white hover:bg-slate-800/65'
                  }`}
                >
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute left-0 top-1 bottom-1 w-0.5 rounded-full"
                      style={{ backgroundColor: item.accentHex }}
                    />
                  )}
                  <span style={{ color: item.accentHex }}>{renderWeaponIcon(item.id)}</span>
                  {showLabels && (
                    <>
                      <span className="text-[11px] font-medium truncate flex-1">{item.label}</span>
                      {!isMobile && (
                        <span className="text-[10px] font-mono text-slate-500">{idx + 1}</span>
                      )}
                    </>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </aside>
    );
  }

  return (
    <aside
      aria-label={mode === 'orbital' ? 'Orbital weapons' : 'Surface weapons'}
      className={`fixed z-40 flex flex-col bg-[#090d16]/94 border border-slate-800/90 rounded-lg p-1 gap-0.5 transition-all duration-500 ease-out ${
        isMobile
          ? 'left-2 top-[54px]'
          : 'left-3 sm:left-4 top-1/2 -translate-y-1/2'
      } ${showLabels ? 'w-[114px]' : 'w-[42px]'} ${
        hidden ? '-translate-x-56 opacity-0 pointer-events-none' : 'translate-x-0 opacity-100 pointer-events-auto'
      }`}
    >
      {/* Top Row: Unarmed Cam + Compact/Expand Toggle */}
      <div className={`flex items-center gap-0.5 ${showLabels ? 'justify-between' : 'flex-col'}`}>
        <button
          type="button"
          onClick={() => onSelectWeapon(null)}
          title="Free camera"
          aria-label="Free camera"
          aria-pressed={activeWeaponId === null}
          className={`flex-1 min-h-[30px] flex items-center gap-1.5 rounded-md border transition-colors focus-visible:outline-2 focus-visible:outline-amber-400 ${
            showLabels ? 'px-2 py-1 text-left' : 'w-full justify-center py-1'
          } ${
            activeWeaponId === null
              ? 'bg-slate-800/95 text-white border-slate-600'
              : 'text-slate-400 border-transparent hover:text-slate-100 hover:bg-slate-800/60'
          }`}
        >
          <Hand className="w-3.5 h-3.5 shrink-0 text-slate-300" />
          {showLabels && <span className="text-[11px] font-medium truncate">Cam</span>}
        </button>

        <button
          type="button"
          onClick={() => setIsCompact((v) => !v)}
          title={showLabels ? 'Compact rail' : 'Expand rail'}
          aria-label={showLabels ? 'Compact weapon rail' : 'Expand weapon rail'}
          className="min-h-[30px] p-1 text-slate-400 hover:text-white hover:bg-slate-800/80 rounded-md transition-colors focus-visible:outline-2 focus-visible:outline-amber-400 shrink-0"
        >
          {showLabels ? (
            <ChevronLeft className="w-3.5 h-3.5" />
          ) : (
            <ChevronRight className="w-3.5 h-3.5" />
          )}
        </button>
      </div>

      <div aria-hidden="true" className="h-px bg-slate-800/80 my-0.5" />

      {/* Vertical 8-Weapon Arsenal */}
      <div className="flex flex-col gap-0.5">
        {items.map((item, idx) => {
          const isActive = activeWeaponId === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectWeapon(isActive ? null : item.id)}
              title={isMobile ? item.label : `${item.label} (${idx + 1})`}
              aria-label={item.label}
              aria-pressed={isActive}
              className={`relative min-h-[30px] flex items-center gap-2 rounded-md border transition-colors focus-visible:outline-2 focus-visible:outline-amber-400 ${
                showLabels ? 'px-2 py-1 text-left' : 'justify-center py-1'
              } ${
                isActive
                  ? 'bg-slate-800 text-white border-slate-500'
                  : 'text-slate-300 border-transparent hover:text-white hover:bg-slate-800/65'
              }`}
            >
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute left-0 top-1 bottom-1 w-0.5 rounded-full"
                  style={{ backgroundColor: item.accentHex }}
                />
              )}
              <span style={{ color: item.accentHex }}>{renderWeaponIcon(item.id)}</span>
              {showLabels && (
                <>
                  <span className="text-[11px] font-medium truncate flex-1">{item.label}</span>
                  {!isMobile && (
                    <span className="text-[10px] font-mono text-slate-500">{idx + 1}</span>
                  )}
                </>
              )}
            </button>
          );
        })}
      </div>

      {/* Optional Utility Action (Restore / Reset) */}
      {utilityAction && (
        <>
          <div aria-hidden="true" className="h-px bg-slate-800/80 my-0.5" />
          <button
            type="button"
            onClick={utilityAction.onClick}
            title={utilityAction.title}
            aria-label={utilityAction.title}
            className={`min-h-[30px] flex items-center gap-1.5 rounded-md border border-slate-700/80 bg-slate-900/90 hover:bg-slate-800 text-amber-300 hover:text-amber-200 transition-colors focus-visible:outline-2 focus-visible:outline-amber-400 ${
              showLabels ? 'px-2 py-1 text-left' : 'justify-center py-1'
            }`}
          >
            <RotateCcw className="w-3.5 h-3.5 shrink-0" />
            {showLabels && (
              <span className="text-[11px] font-medium truncate">
                {utilityAction.label}
                {utilityAction.badgeCount && utilityAction.badgeCount > 0
                  ? ` (${utilityAction.badgeCount})`
                  : ''}
              </span>
            )}
          </button>
        </>
      )}
    </aside>
  );
}

interface MobileFireButtonProps {
  accentHex: string;
  weaponLabel: string;
  bottomClass: string;
  onFireHeld: (held: boolean) => void;
}

export function MobileFireButton({
  accentHex,
  weaponLabel,
  bottomClass,
  onFireHeld,
}: MobileFireButtonProps) {
  const [isPressed, setIsPressed] = useState(false);
  const pointerIdRef = useRef<number | null>(null);

  useEffect(() => {
    const release = () => {
      if (pointerIdRef.current !== null) {
        pointerIdRef.current = null;
        setIsPressed(false);
        onFireHeld(false);
      }
    };
    window.addEventListener('blur', release);
    return () => {
      window.removeEventListener('blur', release);
      release();
    };
  }, [onFireHeld]);

  const handleDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore if capture unavailable
    }
    pointerIdRef.current = e.pointerId;
    setIsPressed(true);
    onFireHeld(true);
  };

  const handleUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (pointerIdRef.current === e.pointerId || pointerIdRef.current !== null) {
      pointerIdRef.current = null;
      setIsPressed(false);
      onFireHeld(false);
    }
  };

  return (
    <div
      onContextMenu={(e) => e.preventDefault()}
      className={`fixed right-3 z-40 pointer-events-auto touch-none select-none ${bottomClass}`}
    >
      <button
        type="button"
        aria-label={`Fire ${weaponLabel}`}
        onPointerDown={handleDown}
        onPointerUp={handleUp}
        onPointerCancel={handleUp}
        onLostPointerCapture={handleUp}
        style={{
          borderColor: isPressed ? '#ffffff' : accentHex,
          backgroundColor: isPressed ? accentHex : 'rgba(15, 23, 42, 0.92)',
        }}
        className="w-14 h-14 rounded-full border-2 flex items-center justify-center text-white transition-transform active:scale-95 touch-none select-none focus-visible:outline-2 focus-visible:outline-white"
      >
        <Flame className="w-6 h-6" />
      </button>
    </div>
  );
}
