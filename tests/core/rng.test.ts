import { describe, it, expect } from 'vitest';
import { Rng, hashSeed } from '../../src/core/rng';

describe('rng', () => {
  it('同种子序列一致', () => {
    const a = new Rng('seed-1');
    const b = new Rng('seed-1');
    const sa = Array.from({ length: 20 }, () => a.next());
    const sb = Array.from({ length: 20 }, () => b.next());
    expect(sa).toEqual(sb);
  });

  it('不同种子序列不同', () => {
    const a = new Rng('seed-1');
    const b = new Rng('seed-2');
    const sa = Array.from({ length: 10 }, () => a.next());
    const sb = Array.from({ length: 10 }, () => b.next());
    expect(sa).not.toEqual(sb);
  });

  it('数值范围 [0,1)，int 范围正确', () => {
    const r = new Rng(12345);
    for (let i = 0; i < 500; i++) {
      const v = r.next();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
      const n = r.int(5);
      expect(n).toBeGreaterThanOrEqual(0);
      expect(n).toBeLessThan(5);
    }
  });

  it('shuffle 保持元素不变且确定性', () => {
    const arr = [1, 2, 3, 4, 5, 6, 7, 8];
    const s1 = new Rng('abc').shuffle(arr);
    const s2 = new Rng('abc').shuffle(arr);
    expect(s1).toEqual(s2);
    expect([...s1].sort((x, y) => x - y)).toEqual(arr);
    expect(arr).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it('hashSeed 稳定', () => {
    expect(hashSeed('abc')).toBe(hashSeed('abc'));
    expect(hashSeed('abc')).not.toBe(hashSeed('abd'));
  });
});
