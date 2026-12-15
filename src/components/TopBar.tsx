import { Maximize2, Minimize2, Music, Volume2, VolumeX } from 'lucide-react';
import { SOUNDTRACK_PRESETS, type SoundtrackPreset } from '../orrery/audioTheory';

interface TopBarProps {
  isAudioMuted: boolean;
  onToggleAudioMute: () => void;
  soundtrackPreset: SoundtrackPreset;
  trackName: string;
  onCycleSoundtrackPreset: () => void;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  isMobile: boolean;
  isHudCollapsed: boolean;
}

export function TopBar({
  isAudioMuted,
  onToggleAudioMute,
  soundtrackPreset,
  trackName,
  onCycleSoundtrackPreset,
  isFullscreen,
  onToggleFullscreen,
  isMobile,
  isHudCollapsed,
}: TopBarProps) {
  const presetLabel =
    SOUNDTRACK_PRESETS.find((p) => p.id === soundtrackPreset)?.label ?? 'Auto';

  return (
    <header
      className={`fixed top-0 left-0 right-0 z-20 h-11 px-3 sm:px-5 flex items-center justify-between gap-3 bg-[#070a12]/92 border-b border-slate-800/80 transition-transform duration-300 ease-out ${
        isHudCollapsed ? '-translate-y-full pointer-events-none' : 'translate-y-0'
      }`}
    >
      <span className="font-display text-sm sm:text-base font-semibold tracking-tight text-slate-100 whitespace-nowrap shrink-0">
        Solar System
      </span>

      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={onCycleSoundtrackPreset}
          aria-label={`Soundtrack mode: ${presetLabel}`}
          title={`Soundtrack: ${presetLabel} — ${trackName}`}
          className="min-h-[38px] min-w-[38px] sm:min-h-0 sm:min-w-0 px-2 py-1.5 flex items-center justify-center gap-1.5 rounded-md border text-xs font-medium text-sky-300 bg-slate-800/90 hover:text-white hover:bg-slate-700 border-slate-700/80 transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-amber-400"
        >
          <Music className="w-3.5 h-3.5 shrink-0" />
          {!isMobile && <span className="text-[11px] font-mono">{presetLabel}</span>}
        </button>

        <button
          type="button"
          onClick={onToggleAudioMute}
          aria-label={isAudioMuted ? 'Unmute audio' : 'Mute audio'}
          aria-pressed={!isAudioMuted}
          title={isAudioMuted ? 'Unmute (M)' : 'Mute (M)'}
          className={`min-h-[38px] min-w-[38px] sm:min-h-0 sm:min-w-0 p-1.5 flex items-center justify-center rounded-md border transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-amber-400 ${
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
          className={`min-h-[38px] min-w-[38px] sm:min-h-0 sm:min-w-0 p-1.5 flex items-center justify-center rounded-md border transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-amber-400 ${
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
      </div>
    </header>
  );
}
