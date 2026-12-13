import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  computeAdaptivePixelRatio,
  computeDualKawaseSizes,
  createAdaptiveDprState,
} from './dualKawaseBloom';

describe('dualKawaseBloom pyramid sizing and adaptive DRS controller', () => {
  it('computes safe half/quarter/eighth Dual-Kawase render target dimensions with lower floor', () => {
    const sizes = computeDualKawaseSizes(1920, 1080, 1.5);
    assert.equal(sizes.fullW, 2880);
    assert.equal(sizes.fullH, 1620);
    assert.equal(sizes.halfW, 1440);
    assert.equal(sizes.halfH, 810);
    assert.equal(sizes.quarterW, 720);
    assert.equal(sizes.quarterH, 405);
    assert.equal(sizes.eighthW, 360);
    assert.equal(sizes.eighthH, 203);

    const tiny = computeDualKawaseSizes(4, 2, 1);
    assert.ok(tiny.eighthW >= 1 && tiny.eighthH >= 1);
  });

  it('preserves native DPR on fast frames, lowers gently on sustained slow frames, and recovers cleanly', () => {
    const drs = createAdaptiveDprState(1.5);
    assert.equal(drs.currentDpr, 1.5);

    for (let i = 0; i < 40; i++) {
      computeAdaptivePixelRatio(drs, 14.5, 0.85, 1.5);
    }
    assert.equal(drs.currentDpr, 1.5);

    for (let i = 0; i < 45; i++) {
      computeAdaptivePixelRatio(drs, 28.0, 0.85, 1.5);
    }
    assert.ok(drs.currentDpr < 1.5 && drs.currentDpr >= 0.85);
    const lowered = drs.currentDpr;

    for (let i = 0; i < 90; i++) {
      computeAdaptivePixelRatio(drs, 11.0, 0.85, 1.5);
    }
    assert.ok(drs.currentDpr > lowered);
    assert.ok(drs.currentDpr <= 1.5);
  });
});
