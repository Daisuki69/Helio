import { useEffect, useRef } from 'react';
import { EARTH_CITY_ROAD_CENTERS } from '../orrery/earthCityGenerator';
import type { SurfaceMinimapSnapshot } from '../orrery/SurfaceWorldEngine';

interface SurfaceMinimapProps {
  getSnapshot: (out: SurfaceMinimapSnapshot) => boolean;
  isMobile: boolean;
}

const RADAR_SIZE = 132;
const RADAR_RANGE = 145;

export function SurfaceMinimap({ getSnapshot, isMobile }: SurfaceMinimapProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const size = isMobile ? 96 : RADAR_SIZE;
    canvas.width = Math.round(size * dpr);
    canvas.height = Math.round(size * dpr);
    canvas.style.width = `${size}px`;
    canvas.style.height = `${size}px`;

    const snap: SurfaceMinimapSnapshot = {
      playerX: 0,
      playerZ: 0,
      playerYaw: 0,
      driving: false,
      isEarthCity: false,
      buildings: [],
      vehicles: [],
      npcs: [],
      threats: [],
    };

    const draw = () => {
      if (!getSnapshot(snap)) return;
      ctx.save();
      ctx.scale(dpr, dpr);
      const half = size * 0.5;
      const rad = half - 3;
      const scale = rad / RADAR_RANGE;

      ctx.clearRect(0, 0, size, size);
      ctx.beginPath();
      ctx.arc(half, half, rad, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(7, 11, 20, 0.86)';
      ctx.fill();
      ctx.clip();

      const cosY = Math.cos(snap.playerYaw);
      const sinY = Math.sin(snap.playerYaw);
      const toRadar = (wx: number, wz: number): [number, number] => {
        const dx = wx - snap.playerX;
        const dz = wz - snap.playerZ;
        const rx = dx * cosY - dz * sinY;
        const rz = dx * sinY + dz * cosY;
        return [half + rx * scale, half + rz * scale];
      };

      if (snap.isEarthCity) {
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.24)';
        ctx.lineWidth = Math.max(1.5, 10 * scale);
        for (let i = 0; i < EARTH_CITY_ROAD_CENTERS.length; i++) {
          const r = EARTH_CITY_ROAD_CENTERS[i];
          const [x1, y1] = toRadar(r, -120);
          const [x2, y2] = toRadar(r, 120);
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.stroke();

          const [hx1, hy1] = toRadar(-120, r);
          const [hx2, hy2] = toRadar(120, r);
          ctx.beginPath();
          ctx.moveTo(hx1, hy1);
          ctx.lineTo(hx2, hy2);
          ctx.stroke();
        }
      }

      ctx.strokeStyle = 'rgba(56, 189, 248, 0.16)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(half, half, rad * 0.5, 0, Math.PI * 2);
      ctx.stroke();

      for (let i = 0; i < snap.buildings.length; i++) {
        const b = snap.buildings[i];
        if (!b.intact) continue;
        const [bx, by] = toRadar(b.x, b.z);
        if (Math.hypot(bx - half, by - half) > rad + 4) continue;
        const bs = Math.max(2.5, b.r * scale * 1.4);
        ctx.fillStyle = 'rgba(148, 163, 184, 0.55)';
        ctx.fillRect(bx - bs * 0.5, by - bs * 0.5, bs, bs);
      }

      for (let i = 0; i < snap.vehicles.length; i++) {
        const v = snap.vehicles[i];
        const [vx, vy] = toRadar(v.x, v.z);
        if (Math.hypot(vx - half, vy - half) > rad) continue;
        ctx.fillStyle = v.driving ? '#34d399' : '#fbbf24';
        ctx.beginPath();
        ctx.arc(vx, vy, v.driving ? 3.2 : 2.3, 0, Math.PI * 2);
        ctx.fill();
      }

      for (let i = 0; i < snap.npcs.length; i++) {
        const n = snap.npcs[i];
        const [nx, ny] = toRadar(n.x, n.z);
        if (Math.hypot(nx - half, ny - half) > rad) continue;
        ctx.fillStyle = n.hostile ? '#f43f5e' : '#38bdf8';
        ctx.beginPath();
        ctx.arc(nx, ny, n.hostile ? 2.4 : 1.7, 0, Math.PI * 2);
        ctx.fill();
      }

      const pulse = 0.65 + 0.35 * Math.sin(performance.now() * 0.01);
      for (let i = 0; i < snap.threats.length; i++) {
        const th = snap.threats[i];
        const [tx, ty] = toRadar(th.x, th.z);
        const dx = tx - half;
        const dy = ty - half;
        const d = Math.hypot(dx, dy);
        const clamped = Math.min(rad - 6, d);
        const px = d > 0.1 ? half + (dx / d) * clamped : half;
        const py = d > 0.1 ? half + (dy / d) * clamped : half;
        ctx.strokeStyle =
          th.kind === 'black-hole'
            ? '#c084fc'
            : th.kind === 'leviathan'
              ? '#a3e635'
              : th.kind === 'armada'
                ? '#60a5fa'
                : '#fb923c';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(px, py, 3.8 + pulse * 2.2, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.fillStyle = snap.driving ? '#34d399' : '#f8fafc';
      ctx.beginPath();
      ctx.moveTo(half, half - 5.5);
      ctx.lineTo(half + 3.8, half + 4.2);
      ctx.lineTo(half, half + 2.0);
      ctx.lineTo(half - 3.8, half + 4.2);
      ctx.closePath();
      ctx.fill();

      ctx.restore();

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.42)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(half, half, rad, 0, Math.PI * 2);
      ctx.stroke();

      const nAng = -snap.playerYaw - Math.PI * 0.5;
      const nx = half + Math.cos(nAng) * (rad - 6);
      const ny = half + Math.sin(nAng) * (rad - 6);
      ctx.fillStyle = '#fbbf24';
      ctx.font = 'bold 9px ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('N', nx, ny);
      ctx.restore();
    };

    draw();
    const id = window.setInterval(draw, 66);
    return () => window.clearInterval(id);
  }, [getSnapshot, isMobile]);

  return (
    <div
      aria-label="Tactical radar minimap"
      className={`fixed z-30 pointer-events-none rounded-full shadow-xl ${
        isMobile ? 'top-[54px] right-2' : 'bottom-4 right-4'
      }`}
    >
      <canvas ref={canvasRef} className="block rounded-full" />
    </div>
  );
}
