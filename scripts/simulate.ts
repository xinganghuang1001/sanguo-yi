import { UNIT_MAP } from '../src/core/content';
import { DIFFICULTY_ORDER, isDifficulty } from '../src/core/difficulty';
import {
  continueAfterSettle,
  createSimGame,
  finishPrepare,
  nextRound,
  pickAugment,
  pickEvent,
} from '../src/core/game';
import type { Difficulty, TemplateId } from '../src/core/types';

interface Args {
  games: number;
  difficulty: Difficulty;
}

function parseArgs(): Args {
  const argv = process.argv.slice(2);
  let games = 200;
  let difficulty: Difficulty = 'normal';
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--games' && argv[i + 1]) {
      games = Math.max(1, parseInt(argv[i + 1], 10) || 200);
      i++;
    } else if (a === '--difficulty' && argv[i + 1]) {
      const d = argv[i + 1];
      if (isDifficulty(d)) difficulty = d;
      else if (d === 'pve') difficulty = 'normal';
      i++;
    }
    if (a === '--help') {
      console.log(`用法：npm run sim -- [--games N] [--difficulty <${DIFFICULTY_ORDER.join('|')}>]`);
      process.exit(0);
    }
  }
  return { games, difficulty };
}

const TEMPLATES: TemplateId[] = ['T1', 'T2', 'T3', 'T4'];

function main(): void {
  const { games, difficulty } = parseArgs();
  const templateNames = ['T1', 'T2', 'T3', 'T4', '玩家'] as const;

  interface TplStat {
    entries: number;
    wins: number;
    rankSum: number;
  }
  const tplStats: Record<string, TplStat> = {};
  const ensure = (k: string) => (tplStats[k] ??= { entries: 0, wins: 0, rankSum: 0 });

  let roundsSum = 0;
  let battleCount = 0;
  let timeouts = 0;
  let doubleKo = 0;
  let forcedRound30 = 0;
  let notEnded = 0;
  let exceptions = 0;
  let totalDamage = 0;
  let damageSamples = 0;
  let ticksSum = 0;
  let ticksSumTimeout = 0;
  let timeoutBattles = 0;
  const costAppear: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  let unitAppear = 0;
  const firstError: string[] = [];

  const t0 = Date.now();
  for (let i = 0; i < games; i++) {
    const slot0 = TEMPLATES[i % TEMPLATES.length];
    const seed = `sim:${difficulty}:${i}`;
    try {
      const state = createSimGame(seed, difficulty, slot0);
      let steps = 0;
      while (state.phase !== 'over' && steps++ < 400) {
        if (state.phase === 'prepare') {
          const report = finishPrepare(state);
          for (const p of report.pairs) {
            if (p.bye) continue;
            if (p.battle) {
              battleCount++;
              if (p.battle.timedOut) timeouts++;
              if (p.battle.doubleKo) doubleKo++;
              ticksSum += p.battle.tickCount;
              if (p.battle.timedOut) {
                ticksSumTimeout += p.battle.tickCount;
                timeoutBattles++;
              }
            }
            totalDamage += p.damage;
            damageSamples++;
          }
        } else if (state.phase === 'battle' || state.phase === 'settle') {
          continueAfterSettle(state);
        } else if (state.phase === 'augment') {
          const choices = state.augmentChoices ?? [];
          if (choices.length === 0 || !pickAugment(state, choices[0])) nextRound(state);
        } else if (state.phase === 'event') {
          const choices = state.eventChoices ?? [];
          if (choices.length === 0 || !pickEvent(state, choices[0])) nextRound(state);
        } else {
          break;
        }
      }
      if (state.phase !== 'over') {
        notEnded++;
        continue;
      }
      const rounds = state.finalRound ?? state.round;
      roundsSum += rounds;
      if (rounds >= 30) forcedRound30++;
      const winner = state.players.find((p) => p.placement === 1);
      for (const p of state.players) {
        const key = p.id === 0 ? '玩家' : p.template ?? '?';
        const stat = ensure(key);
        stat.entries++;
        stat.rankSum += p.placement ?? 8;
        if (p === winner) stat.wins++;
        for (const u of p.board) {
          if (!u) continue;
          const c = UNIT_MAP[u.defId]?.cost ?? 0;
          costAppear[c] = (costAppear[c] ?? 0) + 1;
          unitAppear++;
        }
      }
    } catch (err) {
      exceptions++;
      if (firstError.length < 3) firstError.push(String(err instanceof Error ? err.stack ?? err.message : err));
    }
  }
  const elapsed = ((Date.now() - t0) / 1000).toFixed(1);

  console.log(`\n==== 《三国·弈》自动模拟 ====`);
  console.log(`局数 ${games} · 难度 ${difficulty} · 耗时 ${elapsed}s`);
  console.log(`平均回合数：${(roundsSum / Math.max(1, games - notEnded)).toFixed(1)}`);
  console.log(`平均单场扣血：${(totalDamage / Math.max(1, damageSamples)).toFixed(2)}`);
  console.log(`\n各模板战绩（吃鸡率 / 平均名次 / 样本）：`);
  const keys = ['T1', 'T2', 'T3', 'T4', '玩家'].filter((k) => tplStats[k]);
  for (const t of keys) {
    const stat = tplStats[t];
    console.log(
      `  ${t.padEnd(4)} 吃鸡率 ${((stat.wins / stat.entries) * 100).toFixed(1).padStart(5)}%  平均名次 ${(
        stat.rankSum / stat.entries
      ).toFixed(2)}  样本 ${stat.entries}`
    );
  }
  console.log(`\n终局阵容费用登场率：`);
  for (let c = 1; c <= 5; c++) {
    console.log(`  ${c} 费：${((costAppear[c] / Math.max(1, unitAppear)) * 100).toFixed(1)}%`);
  }
  console.log(
    `\n战斗场次 ${battleCount} · 超时 ${timeouts}（${((timeouts / Math.max(1, battleCount)) * 100).toFixed(1)}%）· 平均时长 ${(ticksSum / 10 / Math.max(1, battleCount)).toFixed(1)}s · 同 tick 全灭 ${doubleKo} · 30 回合强制结束 ${forcedRound30}`
  );
  console.log(`异常：未结束 ${notEnded} · 抛错 ${exceptions}`);
  if (firstError.length) console.log('首个错误：\n' + firstError.join('\n---\n'));
  if (exceptions > 0 || notEnded > 0) process.exitCode = 1;
}

main();
