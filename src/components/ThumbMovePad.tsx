import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpFromLine,
  ChevronUp,
  ChevronsDown,
  ChevronsUp,
  EyeOff,
  Move,
} from 'lucide-react';

type MoveKey = 'forward' | 'back' | 'left' | 'right' | 'up' | 'down';

interface ThumbMovePadProps {
  mode: 'orbital' | 'surface';
  isCollapsed?: boolean;
  onToggleCollapse?: () => void;
  onMoveChange: (forward: number, right: number, vertical: number) => void;
  onJump?: () => void;
}

export function ThumbMovePad({
  mode,
  isCollapsed: controlledCollapsed,
  onToggleCollapse,
  onMoveChange,
  onJump,
}: ThumbMovePadProps) {
  const activePointersRef = useRef<Map<number, MoveKey>>(new Map());
  const [internalCollapsed, setInternalCollapsed] = useState(false);
  const isCollapsed = controlledCollapsed ?? internalCollapsed;

  const [activeKeys, setActiveKeys] = useState<Record<MoveKey, boolean>>({
    forward: false,
    back: false,
    left: false,
    right: false,
    up: false,
    down: false,
  });

  const onMoveChangeRef = useRef(onMoveChange);
  onMoveChangeRef.current = onMoveChange;

  const syncAxes = useCallback(() => {
    const map = activePointersRef.current;
    const next: Record<MoveKey, boolean> = {
      forward: false,
      back: false,
      left: false,
      right: false,
      up: false,
      down: false,
    };
    for (const key of map.values()) {
      next[key] = true;
    }
    setActiveKeys(next);

    const forward = (next.forward ? 1 : 0) - (next.back ? 1 : 0);
    const right = (next.right ? 1 : 0) - (next.left ? 1 : 0);
    const vertical = (next.up ? 1 : 0) - (next.down ? 1 : 0);
    onMoveChangeRef.current(forward, right, vertical);
  }, []);

  const resetAllInputs = useCallback(() => {
    if (activePointersRef.current.size > 0) {
      activePointersRef.current.clear();
      syncAxes();
    }
  }, [syncAxes]);

  useEffect(() => {
    if (isCollapsed) {
      resetAllInputs();
    }
  }, [isCollapsed, resetAllInputs]);

  useEffect(() => {
    window.addEventListener('blur', resetAllInputs);
    return () => {
      window.removeEventListener('blur', resetAllInputs);
      resetAllInputs();
    };
  }, [resetAllInputs]);

  const handleToggleCollapse = useCallback(() => {
    if (onToggleCollapse) {
      onToggleCollapse();
    } else {
      setInternalCollapsed((prev) => !prev);
    }
  }, [onToggleCollapse]);

  const handleKeyDown = (key: MoveKey) => (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore if capture is unavailable
    }
    activePointersRef.current.set(e.pointerId, key);
    syncAxes();
  };

  const handleKeyUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (activePointersRef.current.delete(e.pointerId)) {
      syncAxes();
    }
  };

  const btnClass = (isActive: boolean) =>
    `w-11 h-11 flex items-center justify-center rounded-md border transition-colors touch-none select-none focus-visible:outline-2 focus-visible:outline-amber-400 ${
      isActive
        ? 'bg-amber-500/25 border-amber-400 text-amber-300'
        : 'bg-[#090d16]/90 border-slate-700/80 text-slate-200 hover:text-white hover:border-slate-500 active:bg-amber-500/20'
    }`;

  if (isCollapsed) {
    return (
      <div
        onContextMenu={(e) => e.preventDefault()}
        className="fixed bottom-3 left-3 sm:bottom-4 sm:left-4 z-30 pointer-events-auto touch-none select-none"
      >
        <button
          type="button"
          onClick={handleToggleCollapse}
          aria-expanded={false}
          aria-label="Show movement pads"
          className="min-h-[44px] flex items-center gap-1.5 px-3 py-2 rounded-md bg-[#090d16]/94 border border-slate-700/90 text-xs font-medium text-slate-100 hover:text-white hover:border-slate-500 transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-amber-400"
        >
          <Move className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span>Pads</span>
          <ChevronUp className="w-3.5 h-3.5 shrink-0" />
        </button>
      </div>
    );
  }

  return (
    <>
      {/* Left Thumb: Simplified 4-Way Directional D-Pad + Integrated Hide Toggle */}
      <div
        aria-label="Directional movement pad"
        onContextMenu={(e) => e.preventDefault()}
        className="fixed bottom-3 left-3 sm:bottom-4 sm:left-4 z-30 touch-none select-none pointer-events-auto"
      >
        <div className="grid grid-cols-3 gap-1 p-1.5 rounded-lg bg-[#070a12]/88 border border-slate-800/85">
          <button
            type="button"
            onClick={handleToggleCollapse}
            title="Hide movement pads"
            aria-label="Hide movement pads"
            className="w-11 h-11 flex items-center justify-center rounded-md border border-transparent text-slate-500 hover:text-slate-200 hover:bg-slate-800/70 transition-colors focus-visible:outline-2 focus-visible:outline-amber-400"
          >
            <EyeOff className="w-4 h-4" />
          </button>

          <button
            type="button"
            aria-label="Move forward"
            onPointerDown={handleKeyDown('forward')}
            onPointerUp={handleKeyUp}
            onPointerCancel={handleKeyUp}
            onLostPointerCapture={handleKeyUp}
            className={btnClass(activeKeys.forward)}
          >
            <ArrowUp className="w-5 h-5" />
          </button>

          <div />

          <button
            type="button"
            aria-label="Move left"
            onPointerDown={handleKeyDown('left')}
            onPointerUp={handleKeyUp}
            onPointerCancel={handleKeyUp}
            onLostPointerCapture={handleKeyUp}
            className={btnClass(activeKeys.left)}
          >
            <ArrowLeft className="w-5 h-5" />
          </button>

          <button
            type="button"
            aria-label="Move backward"
            onPointerDown={handleKeyDown('back')}
            onPointerUp={handleKeyUp}
            onPointerCancel={handleKeyUp}
            onLostPointerCapture={handleKeyUp}
            className={btnClass(activeKeys.back)}
          >
            <ArrowDown className="w-5 h-5" />
          </button>

          <button
            type="button"
            aria-label="Move right"
            onPointerDown={handleKeyDown('right')}
            onPointerUp={handleKeyUp}
            onPointerCancel={handleKeyUp}
            onLostPointerCapture={handleKeyUp}
            className={btnClass(activeKeys.right)}
          >
            <ArrowRight className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Right Thumb: Ascend/Descend (Orbital) or Jump (Surface) */}
      <div
        aria-label={mode === 'orbital' ? 'Elevation controls' : 'Jump control'}
        onContextMenu={(e) => e.preventDefault()}
        className="fixed bottom-3 right-3 sm:bottom-4 sm:right-4 z-30 touch-none select-none pointer-events-auto"
      >
        {mode === 'orbital' ? (
          <div className="flex flex-col gap-1 p-1.5 rounded-lg bg-[#070a12]/88 border border-slate-800/85">
            <button
              type="button"
              aria-label="Move up"
              title="Move up"
              onPointerDown={handleKeyDown('up')}
              onPointerUp={handleKeyUp}
              onPointerCancel={handleKeyUp}
              onLostPointerCapture={handleKeyUp}
              className={btnClass(activeKeys.up)}
            >
              <ChevronsUp className="w-5 h-5" />
            </button>
            <button
              type="button"
              aria-label="Move down"
              title="Move down"
              onPointerDown={handleKeyDown('down')}
              onPointerUp={handleKeyUp}
              onPointerCancel={handleKeyUp}
              onLostPointerCapture={handleKeyUp}
              className={btnClass(activeKeys.down)}
            >
              <ChevronsDown className="w-5 h-5" />
            </button>
          </div>
        ) : (
          onJump && (
            <div className="p-1.5 rounded-lg bg-[#070a12]/88 border border-slate-800/85">
              <button
                type="button"
                aria-label="Jump"
                title="Jump"
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onJump();
                }}
                className="w-12 h-12 flex items-center justify-center rounded-md border bg-[#090d16]/90 border-slate-700/80 text-slate-200 hover:text-white hover:border-amber-400 active:bg-amber-500/25 active:text-amber-300 transition-colors touch-none select-none focus-visible:outline-2 focus-visible:outline-amber-400"
              >
                <ArrowUpFromLine className="w-5 h-5" />
              </button>
            </div>
          )
        )}
      </div>
    </>
  );
}
