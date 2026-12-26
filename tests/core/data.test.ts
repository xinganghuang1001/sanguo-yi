import { describe, it, expect } from 'vitest';
import { validateData } from '../../scripts/validate-data';

describe('数据文件校验', () => {
  it('全部 JSON 数据合法（武将/羁绊/强化/概率/AI/模板/技能注册表）', () => {
    expect(validateData()).toEqual([]);
  });
});
