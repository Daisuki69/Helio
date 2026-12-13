import { useEffect, useState } from 'react';

export function detectMobileDevice(): boolean {
  if (typeof window === 'undefined') return false;
  const coarsePointer =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches;
  const noHover =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(hover: none)').matches;
  const touchCapable =
    'ontouchstart' in window || (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0);
  const mobileUa =
    typeof navigator !== 'undefined' &&
    /Android|iPhone|iPad|iPod|Mobile|webOS|BlackBerry|IEMobile|Opera Mini/i.test(
      navigator.userAgent
    );
  return Boolean(mobileUa || coarsePointer || (noHover && touchCapable));
}

export function useIsMobile(): boolean {
  const [isMobile, setIsMobile] = useState<boolean>(() => detectMobileDevice());

  useEffect(() => {
    const update = () => setIsMobile(detectMobileDevice());
    const mqCoarse =
      typeof window.matchMedia === 'function' ? window.matchMedia('(pointer: coarse)') : null;
    const mqHover =
      typeof window.matchMedia === 'function' ? window.matchMedia('(hover: none)') : null;

    window.addEventListener('resize', update);
    mqCoarse?.addEventListener?.('change', update);
    mqHover?.addEventListener?.('change', update);
    return () => {
      window.removeEventListener('resize', update);
      mqCoarse?.removeEventListener?.('change', update);
      mqHover?.removeEventListener?.('change', update);
    };
  }, []);

  return isMobile;
}
