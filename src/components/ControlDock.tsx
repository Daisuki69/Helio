import {
  ChevronDown,
  ChevronUp,
  Compass,
  Eye,
  Orbit,
  Pause,
  Play,
  RotateCcw,
  Rewind,
  Tag,
} from 'lucide-react';
import type { StarSystemData } from '../data/systems';
import type { OrreryOptions } from '../orrery/OrreryEngine';
import { formatTimeScale, sliderToSpeed, speedToSlider } from '../orrery/shared';
import type { PlanetIntegrityState } from '../orrery/weaponsAndRagdoll';

interface ControlDockProps {
  system: StarSystemData;
  focusedBodyId: string | null;
  options: OrreryOptions;
  isCollapsed: boolean;
  hidden?: boolean;
  isMobile: boolean;
  isPadCollapsed: boolean;
  planetIntegrity: Record<string, PlanetIntegrityState>;
  onToggleCollapse: () => void;
  onSelectBody: (bodyId: string | null) => void;
  onUpdateOptions: (partial: Partial<OrreryOptions>) => void;
  onResetEpoch: () => void;
}

export function ControlDock({
  system,
  focusedBodyId,
  options,
  isCollapsed,
  hidden = false,
  isMobile,
  isPadCollapsed,
  planetIntegrity,
  onToggleCollapse,
  onSelectBody,
  onUpdateOptions,
  onResetEpoch,
}: ControlDockProps) {
  const direction = options.timeScaleDaysPerSec < 0 ? -1 : 1;
  const absSpeed = Math.abs(options.timeScaleDaysPerSec);
  const sliderValue = speedToSlider(absSpeed);
  const reservePadSpace = isMobile && !isPadCollapsed;

  if (isCollapsed) {
    return (
      <div
        className={`fixed bottom-3 sm:bottom-4 z-20 flex items-center gap-1.5 transition-all duration-500 ease-out ${
          reservePadSpace
            ? 'right-[76px] md:left-1/2 md:-translate-x-1/2 md:right-auto'
            : 'right-3 md:left-1/2 md:-translate-x-1/2 md:right-auto'
        } ${hidden ? 'translate-y-32 opacity-0 pointer-events-none' : 'translate-y-0 opacity-100 pointer-events-auto'}`}
      >
        <button
          type="button"
          onClick={() => onUpdateOptions({ isPlaying: !options.isPlaying })}
          aria-label={options.isPlaying ? 'Pause simulation' : 'Play simulation'}
          className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 flex items-center justify-center px-2.5 py-2 text-xs font-medium text-slate-950 bg-amber-500 hover:bg-amber-400 rounded-md transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-amber-300"
        >
          {options.isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
        </button>

        <button
          type="button"
          onClick={onToggleCollapse}
          aria-expanded={false}
          aria-label="Show controls"
          title="Show controls"
          className="min-h-[40px] min-w-[40px] sm:min-h-0 sm:min-w-0 flex items-center justify-center p-2 text-slate-100 hover:text-white bg-[#090d16]/94 border border-slate-700/90 hover:border-slate-500 rounded-md transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-amber-400"
        >
          <ChevronUp className="w-4 h-4 text-amber-400" />
        </button>
      </div>
    );
  }

  return (
    <div
      className={`fixed z-20 flex flex-col items-center pointer-events-none transition-all duration-500 ease-out ${
        reservePadSpace
          ? 'bottom-[124px] left-3 right-3 lg:bottom-4 lg:left-1/2 lg:-translate-x-1/2 lg:right-auto lg:w-[min(840px,calc(100vw-280px))]'
          : 'bottom-3 left-3 right-3 lg:bottom-4 lg:left-1/2 lg:-translate-x-1/2 lg:right-auto lg:w-[min(840px,calc(100vw-260px))]'
      } ${hidden ? 'translate-y-44 opacity-0' : 'translate-y-0 opacity-100'}`}
    >
      {/* Compact Collapse Chevron */}
      <div className="mb-1 flex items-center shrink-0 pointer-events-auto">
        <button
          type="button"
          onClick={onToggleCollapse}
          aria-expanded={true}
          aria-label="Hide controls"
          title="Hide controls"
          className="min-h-[32px] min-w-[36px] sm:min-h-0 flex items-center justify-center px-2.5 py-0.5 text-slate-300 hover:text-white bg-[#090d16]/94 border border-slate-700/90 hover:border-amber-400/60 rounded-md transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-amber-400"
        >
          <ChevronDown className="w-3.5 h-3.5 text-amber-400" />
        </button>
      </div>

      {/* Essential Control Dock Only (Planet Buttons, Pause/Rewind/Reset, Speedup, Layer Toggles) */}
      <div className="w-full bg-[#090d16]/94 border border-slate-800/90 rounded-lg px-3 py-2 flex flex-col gap-2 pointer-events-auto">
        {/* Row 1: Planet Selector Buttons */}
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => onSelectBody(null)}
            aria-label="System overview"
            title="System overview"
            className={`min-h-[36px] sm:min-h-0 px-2 py-1 text-xs font-medium rounded whitespace-nowrap shrink-0 transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-amber-400 ${
              focusedBodyId === null
                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/70 border border-transparent'
            }`}
          >
            All
          </button>

          <span aria-hidden="true" className="h-3.5 w-px bg-slate-800 shrink-0 mx-0.5" />

          <button
            type="button"
            onClick={() => onSelectBody(system.star.id)}
            className={`min-h-[38px] sm:min-h-0 flex items-center gap-1.5 px-2 py-1 text-xs font-medium rounded whitespace-nowrap shrink-0 transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-amber-400 ${
              focusedBodyId === system.star.id
                ? 'bg-slate-800 text-white border border-slate-600'
                : 'text-slate-300 hover:text-white hover:bg-slate-800/70 border border-transparent'
            }`}
          >
            <span
              aria-hidden="true"
              className="w-2 h-2 rounded-full shrink-0"
              style={{ backgroundColor: system.star.surfaceColor }}
            />
            <span>{system.star.name.split(' (')[0]}</span>
          </button>

          {system.planets.map((p) => {
            const isFocused = focusedBodyId === p.id;
            const isDestroyed = Boolean(planetIntegrity[p.id]?.destroyed);
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => onSelectBody(p.id)}
                className={`min-h-[38px] sm:min-h-0 flex items-center gap-1.5 px-2 py-1 text-xs font-medium rounded whitespace-nowrap shrink-0 transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-amber-400 ${
                  isFocused
                    ? 'bg-slate-800 text-white border border-slate-600'
                    : isDestroyed
                      ? 'text-slate-500 line-through hover:text-slate-300 hover:bg-slate-800/50 border border-transparent'
                      : 'text-slate-300 hover:text-white hover:bg-slate-800/70 border border-transparent'
                }`}
              >
                <span
                  aria-hidden="true"
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: isDestroyed ? '#fb7185' : p.swatchColor }}
                />
                <span>{p.name.split(' (')[0]}</span>
              </button>
            );
          })}
        </div>

        {/* Row 2: Pause/Rewind/Reset, Speedup, Orbit/Habitable Zone/Grid/Labels */}
        <div className="pt-1.5 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onUpdateOptions({ isPlaying: !options.isPlaying })}
              title={options.isPlaying ? 'Pause' : 'Play'}
              aria-label={options.isPlaying ? 'Pause simulation' : 'Play simulation'}
              className="flex items-center justify-center p-1.5 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 transition-colors duration-150 shrink-0 focus-visible:outline-2 focus-visible:outline-amber-300"
            >
              {options.isPlaying ? (
                <Pause className="w-3.5 h-3.5" />
              ) : (
                <Play className="w-3.5 h-3.5" />
              )}
            </button>

            <button
              type="button"
              onClick={() =>
                onUpdateOptions({
                  timeScaleDaysPerSec: -options.timeScaleDaysPerSec,
                })
              }
              title="Rewind"
              aria-label="Reverse orbital direction"
              className={`p-1.5 rounded border text-xs transition-colors focus-visible:outline-2 focus-visible:outline-amber-400 ${
                direction < 0
                  ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                  : 'text-slate-400 hover:text-white bg-slate-900 border-slate-800'
              }`}
            >
              <Rewind className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={onResetEpoch}
              title="Reset"
              aria-label="Reset simulation"
              className="p-1.5 rounded border border-slate-800 bg-slate-900 text-slate-400 hover:text-white transition-colors focus-visible:outline-2 focus-visible:outline-amber-400"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex items-center gap-2">
            <input
              type="range"
              min={0}
              max={100}
              step={0.5}
              value={sliderValue}
              aria-label="Speedup"
              onChange={(e) => {
                const nextAbs = sliderToSpeed(Number(e.target.value));
                onUpdateOptions({
                  timeScaleDaysPerSec: nextAbs * direction,
                });
              }}
              className="orrery-slider w-24 sm:w-28"
            />
            <span className="font-mono tabular-nums text-xs text-amber-300 w-16 text-right whitespace-nowrap">
              {formatTimeScale(options.timeScaleDaysPerSec)}
            </span>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onUpdateOptions({ showOrbits: !options.showOrbits })}
              title="Orbit"
              aria-label="Toggle orbit lines"
              aria-pressed={options.showOrbits}
              className={`p-1.5 rounded border transition-colors focus-visible:outline-2 focus-visible:outline-amber-400 ${
                options.showOrbits
                  ? 'bg-slate-800 text-slate-100 border-slate-700'
                  : 'text-slate-500 border-transparent hover:text-slate-300'
              }`}
            >
              <Orbit className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() =>
                onUpdateOptions({ showHabitableZone: !options.showHabitableZone })
              }
              title="Habitable zone"
              aria-label="Toggle habitable zone"
              aria-pressed={options.showHabitableZone}
              className={`p-1.5 rounded border transition-colors focus-visible:outline-2 focus-visible:outline-amber-400 ${
                options.showHabitableZone
                  ? 'bg-emerald-950/80 text-emerald-300 border-emerald-700/60'
                  : 'text-slate-500 border-transparent hover:text-slate-300'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() =>
                onUpdateOptions({ showEclipticGrid: !options.showEclipticGrid })
              }
              title="Grid"
              aria-label="Toggle ecliptic grid"
              aria-pressed={options.showEclipticGrid}
              className={`p-1.5 rounded border transition-colors focus-visible:outline-2 focus-visible:outline-amber-400 ${
                options.showEclipticGrid
                  ? 'bg-slate-800 text-slate-100 border-slate-700'
                  : 'text-slate-500 border-transparent hover:text-slate-300'
              }`}
            >
              <Compass className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => onUpdateOptions({ showLabels: !options.showLabels })}
              title="Labels"
              aria-label="Toggle planet labels"
              aria-pressed={options.showLabels}
              className={`p-1.5 rounded border transition-colors focus-visible:outline-2 focus-visible:outline-amber-400 ${
                options.showLabels
                  ? 'bg-slate-800 text-slate-100 border-slate-700'
                  : 'text-slate-500 border-transparent hover:text-slate-300'
              }`}
            >
              <Tag className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
