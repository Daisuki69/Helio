import { Volume2, VolumeX } from 'lucide-react';

interface TopBarProps {
  isAudioMuted: boolean;
  onToggleAudioMute: () => void;
  isHudCollapsed: boolean;
}

export function TopBar({
  isAudioMuted,
  onToggleAudioMute,
  isHudCollapsed,
}: TopBarProps) {
  return (
    <header
      className={`fixed top-0 left-0 right-0 z-20 h-11 px-3 sm:px-5 flex items-center justify-between gap-3 bg-[#070a12]/92 border-b border-slate-800/80 transition-transform duration-300 ease-out ${
        isHudCollapsed ? '-translate-y-full pointer-events-none' : 'translate-y-0'
      }`}
    >
      <span className="font-display text-sm sm:text-base font-semibold tracking-tight text-slate-100 whitespace-nowrap shrink-0">
        Solar System
      </span>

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
    </header>
  );
}
