import { describe, it, expect } from 'vitest';
import {
  STORAGE_KEY,
  defaultSave,
  loadSave,
  recordBattleResult,
  recordPurchase,
  recordUnitStar,
  saveSave,
} from '../../src/save/storage';
import type { StorageLike } from '../../src/save/storage';

function memStorage(): StorageLike & { dump: () => Record<string, string> } {
  const data: Record<string, string> = {};
  return {
    getItem: (k: string) => (k in data ? data[k] : null),
    setItem: (k: string, v: string) => {
      data[k] = v;
    },
    dump: () => data,
  };
}

describe('存档 localStorage 读写', () => {
  it('空存储返回默认存档', () => {
    const s = loadSave(memStorage());
    expect(s.version).toBe(1);
    expect(s.profile.gamesPlayed).toBe(0);
    expect(s.profile.bestRank).toBe(8);
    expect(s.profile.unlockedUnitIds).toEqual([]);
    expect(s.profile.history).toEqual([]);
    expect(s.settings).toEqual({
      speed: 1,
      damageNumbers: true,
      lossBase: 10,
      sound: true,
      prepareSeconds: 90,
      sfxVolume: 70,
      bgmVolume: 50,
      bgmMuted: false,
      difficulty: 'normal',
      customNumbersEnabled: false,
      customInitialGold: 10,
      customIncomePerRound: 5,
      customXpPerRound: 2,
    });
  });

  it('准备时长与音量设置：越界/非法值被修正，旧存档缺省补默认值', () => {
    const st = memStorage();
    // 旧存档（无新增字段）自动补默认
    st.setItem(
      STORAGE_KEY,
      JSON.stringify({ version: 1, profile: {}, settings: { speed: 2, damageNumbers: false } })
    );
    let s = loadSave(st);
    expect(s.settings.speed).toBe(2);
    expect(s.settings.prepareSeconds).toBe(90);
    expect(s.settings.sfxVolume).toBe(70);
    expect(s.settings.bgmVolume).toBe(50);
    expect(s.settings.bgmMuted).toBe(false);

    // prepareSeconds 越界与取整
    st.setItem(STORAGE_KEY, JSON.stringify({ version: 1, profile: {}, settings: { prepareSeconds: 5 } }));
    expect(loadSave(st).settings.prepareSeconds).toBe(10);
    st.setItem(STORAGE_KEY, JSON.stringify({ version: 1, profile: {}, settings: { prepareSeconds: 999 } }));
    expect(loadSave(st).settings.prepareSeconds).toBe(180);
    st.setItem(STORAGE_KEY, JSON.stringify({ version: 1, profile: {}, settings: { prepareSeconds: 22.6 } }));
    expect(loadSave(st).settings.prepareSeconds).toBe(23);
    st.setItem(STORAGE_KEY, JSON.stringify({ version: 1, profile: {}, settings: { prepareSeconds: 'x' } }));
    expect(loadSave(st).settings.prepareSeconds).toBe(90);

    // 音量 0–100
    st.setItem(
      STORAGE_KEY,
      JSON.stringify({ version: 1, profile: {}, settings: { sfxVolume: -10, bgmVolume: 150, bgmMuted: true } })
    );
    s = loadSave(st);
    expect(s.settings.sfxVolume).toBe(0);
    expect(s.settings.bgmVolume).toBe(100);
    expect(s.settings.bgmMuted).toBe(true);
    st.setItem(
      STORAGE_KEY,
      JSON.stringify({ version: 1, profile: {}, settings: { sfxVolume: 'loud', bgmVolume: null } })
    );
    s = loadSave(st);
    expect(s.settings.sfxVolume).toBe(70);
    expect(s.settings.bgmVolume).toBe(50);
  });

  it('新增设置项保存后可重新读出（重启后生效）', () => {
    const st = memStorage();
    const save = defaultSave();
    save.settings.prepareSeconds = 18;
    save.settings.sfxVolume = 35;
    save.settings.bgmVolume = 80;
    save.settings.bgmMuted = true;
    saveSave(save, st);
    const loaded = loadSave(st);
    expect(loaded.settings.prepareSeconds).toBe(18);
    expect(loaded.settings.sfxVolume).toBe(35);
    expect(loaded.settings.bgmVolume).toBe(80);
    expect(loaded.settings.bgmMuted).toBe(true);
  });

  it('sound 开关：缺省为开，显式 false 会被保留', () => {
    const st = memStorage();
    st.setItem(STORAGE_KEY, JSON.stringify({ version: 1, profile: {}, settings: { sound: false } }));
    expect(loadSave(st).settings.sound).toBe(false);
    st.setItem(STORAGE_KEY, JSON.stringify({ version: 1, profile: {}, settings: {} }));
    expect(loadSave(st).settings.sound).toBe(true);
  });

  it('lossBase：越界/非法值被修正到 2–20，缺省补默认 10', () => {
    const st = memStorage();
    st.setItem(STORAGE_KEY, JSON.stringify({ version: 1, profile: {}, settings: { lossBase: 999 } }));
    expect(loadSave(st).settings.lossBase).toBe(20);
    st.setItem(STORAGE_KEY, JSON.stringify({ version: 1, profile: {}, settings: { lossBase: 0 } }));
    expect(loadSave(st).settings.lossBase).toBe(2);
    st.setItem(STORAGE_KEY, JSON.stringify({ version: 1, profile: {}, settings: { lossBase: 'abc' } }));
    expect(loadSave(st).settings.lossBase).toBe(10);
    st.setItem(STORAGE_KEY, JSON.stringify({ version: 1, profile: {}, settings: { speed: 2 } }));
    expect(loadSave(st).settings.lossBase).toBe(10);
    st.setItem(STORAGE_KEY, JSON.stringify({ version: 1, profile: {}, settings: { lossBase: 6.4 } }));
    expect(loadSave(st).settings.lossBase).toBe(6);
  });

  it('保存后可重新读出（刷新页面档案保留）', () => {
    const st = memStorage();
    const save = defaultSave();
    recordPurchase(save, 'caoren');
    recordPurchase(save, 'caoren');
    recordUnitStar(save, 'caoren', 2);
    recordBattleResult(save, {
      difficulty: 'normal',
      rank: 1,
      rounds: 18,
      comp: ['caoren', 'yuejin'],
      date: '2026-12-26T13:00:00Z',
    });
    saveSave(save, st);
    expect(st.dump()[STORAGE_KEY]).toBeTruthy();

    const loaded = loadSave(st);
    expect(loaded.profile.gamesPlayed).toBe(1);
    expect(loaded.profile.bestRank).toBe(1);
    expect(loaded.profile.unlockedUnitIds).toEqual(['caoren']);
    expect(loaded.profile.statsByUnit.caoren).toEqual({ purchases: 2, maxStar: 2 });
    expect(loaded.profile.history.length).toBe(1);
    expect(loaded.profile.history[0].comp).toEqual(['caoren', 'yuejin']);
  });

  it('损坏数据、版本不符时回退默认存档', () => {
    const st = memStorage();
    st.setItem(STORAGE_KEY, '{bad json');
    expect(loadSave(st).profile.gamesPlayed).toBe(0);
    st.setItem(STORAGE_KEY, JSON.stringify({ version: 99, profile: {}, settings: {} }));
    expect(loadSave(st).profile.gamesPlayed).toBe(0);
    st.setItem(STORAGE_KEY, 'null');
    expect(loadSave(st).profile.gamesPlayed).toBe(0);
  });

  it('数值设置字段：合法值保留、越界取边界、非法值回退默认，旧存档缺省自动补齐', () => {
    const st = memStorage();
    // 旧存档（无新字段）自动补默认
    st.setItem(
      STORAGE_KEY,
      JSON.stringify({ version: 1, profile: {}, settings: { difficulty: 'nightmare' } })
    );
    let s = loadSave(st);
    expect(s.settings.difficulty).toBe('nightmare');
    expect(s.settings.customNumbersEnabled).toBe(false);
    expect(s.settings.customInitialGold).toBe(10);
    expect(s.settings.customIncomePerRound).toBe(5);
    expect(s.settings.customXpPerRound).toBe(2);

    // 非法难度回退普通
    st.setItem(STORAGE_KEY, JSON.stringify({ version: 1, profile: {}, settings: { difficulty: 'impossible' } }));
    expect(loadSave(st).settings.difficulty).toBe('normal');
    st.setItem(STORAGE_KEY, JSON.stringify({ version: 1, profile: {}, settings: { difficulty: 'novice' } }));
    expect(loadSave(st).settings.difficulty).toBe('novice');

    // 越界与取整
    st.setItem(
      STORAGE_KEY,
      JSON.stringify({
        version: 1,
        profile: {},
        settings: {
          customNumbersEnabled: true,
          customInitialGold: 999,
          customIncomePerRound: -3,
          customXpPerRound: 88.6,
        },
      })
    );
    s = loadSave(st);
    expect(s.settings.customNumbersEnabled).toBe(true);
    expect(s.settings.customInitialGold).toBe(100);
    expect(s.settings.customIncomePerRound).toBe(0);
    expect(s.settings.customXpPerRound).toBe(50);

    // 非法值回退默认
    st.setItem(
      STORAGE_KEY,
      JSON.stringify({
        version: 1,
        profile: {},
        settings: {
          customNumbersEnabled: 'yes',
          customInitialGold: 'abc',
          customIncomePerRound: null,
          customXpPerRound: NaN,
        },
      })
    );
    s = loadSave(st);
    expect(s.settings.customNumbersEnabled).toBe(false);
    expect(s.settings.customInitialGold).toBe(10);
    expect(s.settings.customIncomePerRound).toBe(5);
    expect(s.settings.customXpPerRound).toBe(2);

    // 合法值保存并重新读出
    const save2 = defaultSave();
    save2.settings.difficulty = 'hard';
    save2.settings.customNumbersEnabled = true;
    save2.settings.customInitialGold = 33;
    save2.settings.customIncomePerRound = 12;
    save2.settings.customXpPerRound = 7;
    saveSave(save2, st);
    const loaded2 = loadSave(st);
    expect(loaded2.settings.difficulty).toBe('hard');
    expect(loaded2.settings.customNumbersEnabled).toBe(true);
    expect(loaded2.settings.customInitialGold).toBe(33);
    expect(loaded2.settings.customIncomePerRound).toBe(12);
    expect(loaded2.settings.customXpPerRound).toBe(7);
  });

  it('战绩只保留最近 20 条，bestRank 取最好名次', () => {
    const save = defaultSave();
    for (let i = 0; i < 25; i++) {
      recordBattleResult(save, {
        difficulty: 'normal',
        rank: i === 3 ? 2 : 5,
        rounds: 15 + i,
        comp: [],
        date: `2026-01-${String((i % 28) + 1).padStart(2, '0')}T00:00:00Z`,
      });
    }
    expect(save.profile.history.length).toBe(20);
    expect(save.profile.gamesPlayed).toBe(25);
    expect(save.profile.bestRank).toBe(2);
    // 保留的是最后 20 条（最早的 5 条被丢弃）
    expect(save.profile.history[0].rounds).toBe(20);
    expect(save.profile.history[19].rounds).toBe(39);
  });
});
