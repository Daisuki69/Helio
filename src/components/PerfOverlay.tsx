import { useEffect, useState } from 'react';
import { getSharedRendererStats, type SharedRendererStats } from '../orrery/sharedRenderer';

interface PerfSnapshot {
  fps: number;
  frameMs: number;
  stats: SharedRendererStats;
}

function formatTriangles(tris: number): string {
  if (tris >= 1_000_000) return `${(tris / 1_000_000).toFixed(2)}M`;
  if (tris >= 1000) return `${(tris / 1000).toFixed(1)}k`;
  return String(tris);
}

export function PerfOverlay() {
  const [snap, setSnap] = useState<PerfSnapshot>(() => ({
    fps: 0,
    frameMs: 0,
    stats: getSharedRendererStats(),
  }));

  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();
    let lastUiUpdate = lastTime;
    let frameCount = 0;
    let accumMs = 0;

    const sample = (now: number) => {
      const dt = now - lastTime;
      lastTime = now;
      if (dt > 0 && dt < 500) {
        accumMs += dt;
        frameCount++;
      }

      if (now - lastUiUpdate >= 220) {
        const avgMs = frameCount > 0 ? accumMs / frameCount : 0;
        const fps = avgMs > 0 ? Math.round(1000 / avgMs) : 0;
        setSnap({
          fps,
          frameMs: avgMs,
          stats: getSharedRendererStats(),
        });
        accumMs = 0;
        frameCount = 0;
        lastUiUpdate = now;
      }

      rafId = requestAnimationFrame(sample);
    };

    rafId = requestAnimationFrame(sample);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const isOrbital = snap.stats.mode === 'Orbital';

  return (
    <aside
      aria-label="Renderer diagnostics"
      data-testid="perf-overlay"
      className="fixed top-14 right-3 z-40 pointer-events-none select-none rounded-md border border-slate-700/75 bg-[#070a12]/88 px-2.5 py-1.5 font-mono text-[11px] leading-relaxed text-slate-200 shadow-lg backdrop-blur-sm"
    >
      <div className="flex items-center justify-between gap-4 border-b border-slate-800/90 pb-1 mb-1">
        <span
          className={`font-semibold tracking-wide ${
            isOrbital ? 'text-amber-400' : 'text-sky-400'
          }`}
        >
          {snap.stats.mode}
        </span>
        <span className="tabular-nums text-slate-100">
          {snap.fps} FPS · {snap.frameMs.toFixed(1)} ms
        </span>
      </div>

      <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 text-[10px] text-slate-300 tabular-nums">
        <span>Calls: {snap.stats.calls}</span>
        <span>Tris: {formatTriangles(snap.stats.triangles)}</span>
        <span>Geo: {snap.stats.geometries}</span>
        <span>Tex: {snap.stats.textures}</span>
        <span className="col-span-2 text-slate-400">Programs: {snap.stats.programs}</span>
      </div>
    </aside>
  );
}
