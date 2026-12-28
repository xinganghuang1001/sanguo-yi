import { describe, it, expect } from 'vitest';
import { UNIT_LIST, WEAPON_LIST } from '../../src/core/content';
import { codexHtml, unitDetailModalHtml, weaponsCodexHtml } from '../../src/render/ui';

describe('图鉴：武将立绘与装备图鉴', () => {
  it('已解锁武将卡片有可点击的立绘按钮，未解锁卡片不提供入口', () => {
    const allUnlocked = {
      version: 1 as const,
      profile: {
        gamesPlayed: 1,
        bestRank: 1,
        unlockedUnitIds: UNIT_LIST.map((u) => u.id),
        statsByUnit: {},
        history: [],
      },
      settings: {} as never,
    };
    const html = codexHtml(allUnlocked);
    for (const u of UNIT_LIST) {
      expect(html).toContain(`data-unit-detail="${u.id}"`);
    }
    expect((html.match(/data-unit-detail=/g) ?? []).length).toBe(UNIT_LIST.length);

    const noneUnlocked = {
      ...allUnlocked,
      profile: { ...allUnlocked.profile, unlockedUnitIds: [] },
    };
    expect(codexHtml(noneUnlocked)).not.toContain('data-unit-detail=');
  });

  it('武将详情弹窗包含全身立绘、技能与专属装备立绘和效果', () => {
    for (const unit of UNIT_LIST) {
      const html = unitDetailModalHtml(unit.id);
      expect(html).toContain(`portraits/${unit.id}.png`);
      expect(html).toContain(unit.skill.name);
      expect(html).toContain(`weapons/weapon_${unit.id}.png`);
      const weapon = WEAPON_LIST.find((w) => w.exclusiveUnitId === unit.id)!;
      expect(html).toContain(weapon.name);
      expect(html).toContain(weapon.exclusiveEffect.name);
    }
    expect(unitDetailModalHtml('not-exist')).toBe('');
  });

  it('装备图鉴展示全部 20 件装备的立绘、属性、专属效果与触发条件', () => {
    const html = weaponsCodexHtml();
    for (const w of WEAPON_LIST) {
      expect(html).toContain(`weapons/${w.artKey}.png`);
      expect(html).toContain(w.name);
      expect(html).toContain(w.exclusiveEffect.name);
      expect(html).toContain(w.exclusiveEffect.trigger.condition ?? '');
      expect(html).toContain(w.exclusiveEffect.desc);
    }
  });

  it('装备图鉴说明与商店购买规则一致', () => {
    const html = weaponsCodexHtml();
    expect(html).toContain('每件限购 1 次');
    expect(html).toContain('专属角色');
  });
});
