import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { FxPool } from './fxPool';

describe('FxPool zero-allocation object pooling', () => {
  it('prewarms slots, reuses released items without extra allocations, and grows on demand', () => {
    let createdCount = 0;
    let disposedCount = 0;
    const pool = new FxPool(
      () => ({ id: ++createdCount, active: false, value: 0 }),
      3,
      {
        onAcquire: (item) => {
          item.active = true;
          item.value = 0;
        },
        onRelease: (item) => {
          item.active = false;
        },
        onDispose: () => {
          disposedCount++;
        },
      }
    );

    assert.equal(createdCount, 3);
    assert.equal(pool.totalCount, 3);
    assert.equal(pool.freeCount, 3);

    const a = pool.acquire();
    const b = pool.acquire();
    const c = pool.acquire();
    assert.equal(createdCount, 3);
    assert.equal(pool.freeCount, 0);
    assert.equal(a.active, true);
    a.value = 42;

    pool.release(b);
    assert.equal(b.active, false);
    assert.equal(pool.freeCount, 1);

    const reused = pool.acquire();
    assert.strictEqual(reused, b);
    assert.equal(createdCount, 3);
    assert.equal(reused.active, true);

    // Overflow allocates cleanly and joins the pool on release
    const d = pool.acquire();
    assert.equal(createdCount, 4);
    assert.equal(pool.totalCount, 4);

    pool.release(a);
    pool.release(c);
    pool.release(d);
    pool.release(reused);
    assert.equal(pool.freeCount, 4);

    pool.disposeAll();
    assert.equal(disposedCount, 4);
    assert.equal(pool.totalCount, 0);
    assert.equal(pool.freeCount, 0);
  });
});
