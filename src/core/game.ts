import {
  AI_DEFS,
  AI_TEMPLATES,
  AUGMENT_LIST,
  AUGMENT_MAP,
  AUGMENT_ROUNDS,
  BENCH_SIZE,
  BOARD_CELLS,
  MAX_ROUND,
  UNIT_LIST,
  UNIT_MAP,
} from './content';
import { AI_PLAN, applyAiRound, initAiUnits } from './ai';
import { getAugmentEconomyGrant } from './augments';
import { simulateBattle } from './combat';
import {
  DIFFICULTY_PRESETS,
  normalizeDifficulty,
  type DifficultyPreset,
} from './difficulty';
import {
  BASE_INCOME,
  DEFAULT_LOSS_BASE,
  ROUND_XP_GAIN,
  XP_BUY_COST_DEFAULT,
  applyXp,
  clampLossBase,
  interestFor,
  lossDamage,
  resolvePlayerNumbers,
  streakBonusFor,
  updateStreak,
  type CustomNumbers,
} from './economy';
import { EVENT_DEFS } from './events';
import { Rng } from './rng';
import { drawShopSlots, initPool, mergeUnits, returnAllShop } from './shop';
import type {
  BattleResult,
  CombatTeamInput,
  CombatTeamUnit,
  Difficulty,
  GameState,
  OpeningChoice,
  PairReport,
  PlayerState,
  RoundReport,
  SettleSummary,
  TemplateId,
  UnitInstance,
} from './types';

function makeHuman(): PlayerState {
  return {
    id: 0,
    name: '你',
    isHuman: true,
    hp: 100,
    gold: 10,
    level: 3,
    xp: 0,
    streak: 0,
    augments: [],
    xpBuyCost: XP_BUY_COST_DEFAULT,
    extraIncome: 0,
    eventBuffs: { atkPct: 0, asPct: 0 },
    ownedWeapons: [],
    board: new Array(BOARD_CELLS).fill(null),
    bench: new Array(BENCH_SIZE).fill(null),
    eliminated: false,
    placement: null,
  };
}

function makeAi(id: number, name: string, template: TemplateId): PlayerState {
  const ai: PlayerState = {
    id,
    name,
    isHuman: false,
    hp: 100,
    gold: 10,
    level: 3,
    xp: 0,
    streak: 0,
    augments: [],
    xpBuyCost: XP_BUY_COST_DEFAULT,
    extraIncome: 0,
    eventBuffs: { atkPct: 0, asPct: 0 },
    ownedWeapons: [],
    board: new Array(BOARD_CELLS).fill(null),
    bench: new Array(BENCH_SIZE).fill(null),
    template,
    eliminated: false,
    placement: null,
  };
  initAiUnits(ai);
  return ai;
}

/** 给玩家一张 1★ 卡（进备战席空位、扣 1 张卡池、自动检查合成）；备战席满时返回 false */
function giveUnitToPlayer(state: GameState, defId: string): boolean {
  const player = state.players[0];
  const idx = player.bench.findIndex((u) => u === null);
  if (idx < 0) return false;
  const def = UNIT_MAP[defId];
  if (!def) return false;
  if ((state.pool[defId] ?? 0) > 0) state.pool[defId] = (state.pool[defId] ?? 0) - 1;
  // 初始不携带任何武器；装备需从商店购买后手动装备
  const unit: UnitInstance = { uid: state.nextUid++, defId, star: 1 };
  player.bench[idx] = unit;
  mergeUnits(state, player, defId);
  return true;
}

function drawOpeningChoices(state: GameState): OpeningChoice[] {
  const twoCost = UNIT_LIST.filter((u) => u.cost === 2).map((u) => u.id);
  const unitIds = state.augRng.shuffle(twoCost).slice(0, 2);
  // 起手时还没有任何武将，「复制之策」不会生效，从起手池排除
  const augPool = AUGMENT_LIST.filter((a) => a.id !== 'clone_unit').map((a) => a.id);
  const augIds = state.augRng.shuffle(augPool).slice(0, 1);
  const choices: OpeningChoice[] = unitIds.map((id) => ({ kind: 'unit' as const, id }));
  for (const id of augIds) choices.push({ kind: 'augment' as const, id });
  return state.augRng.shuffle(choices);
}

export function createGame(
  seed: string,
  difficulty: Difficulty = 'normal',
  lossBase: number = DEFAULT_LOSS_BASE,
  bonusGold: number = 0,
  /** 玩家本局数值（难度预设 + 可选自定义覆盖，仅玩家生效；AI 始终用难度预设） */
  playerNumbers?: Partial<CustomNumbers> | null
): GameState {
  const diff = normalizeDifficulty(difficulty);
  const preset: DifficultyPreset = DIFFICULTY_PRESETS[diff];
  // 传入 playerNumbers 即视为自定义覆盖（逐项覆盖预设，缺省项回退预设）
  const numbers = resolvePlayerNumbers(preset, playerNumbers ? { enabled: true, ...playerNumbers } : null);
  const human = makeHuman();
  human.gold = Math.max(0, numbers.initialGold + Math.floor(bonusGold));
  const players: PlayerState[] = [human];
  AI_DEFS.forEach((ai, idx) => {
    const aiPlayer = makeAi(1 + idx, ai.name, ai.template);
    // AI 使用玩家所选难度的预设数值，不受自定义影响
    aiPlayer.gold = preset.initialGold;
    players.push(aiPlayer);
  });
  const state: GameState = {
    seed,
    difficulty: diff,
    lossBase: clampLossBase(lossBase),
    playerInitialGold: numbers.initialGold,
    playerIncomePerRound: numbers.incomePerRound,
    playerXpPerRound: numbers.xpPerRound,
    round: 1,
    phase: 'prepare',
    players,
    shop: { slots: [null, null, null, null, null], locked: false },
    pool: initPool(),
    shopRng: new Rng(`${seed}:shop`),
    matchRng: new Rng(`${seed}:match`),
    augRng: new Rng(`${seed}:aug`),
    nextUid: 1,
    report: null,
    augmentChoices: null,
    eventChoices: null,
    openingChoices: null,
    upcomingPairs: null,
    refreshCost: 2,
    finalRank: null,
    finalRound: null,
  };
  state.shop.slots = drawShopSlots(state.pool, state.players[0].level, state.shopRng, state.players[0]);
  for (const p of state.players) {
    if (!p.isHuman) applyAiRound(p, 1, diff);
  }
  generateUpcomingPairs(state);
  state.openingChoices = drawOpeningChoices(state);
  return state;
}

/** 全 AI 模拟用：0 号位也用模板 AI（不参与商店/强化/起手选择） */
export function createSimGame(
  seed: string,
  difficulty: Difficulty,
  slot0Template: TemplateId,
  lossBase: number = DEFAULT_LOSS_BASE
): GameState {
  const state = createGame(seed, difficulty, lossBase);
  const p = state.players[0];
  p.isHuman = false;
  p.name = '弈者';
  p.template = slot0Template;
  p.gold = DIFFICULTY_PRESETS[state.difficulty].initialGold;
  initAiUnits(p);
  applyAiRound(p, 1, state.difficulty);
  state.openingChoices = null;
  return state;
}

export function buildCombatTeam(p: PlayerState): CombatTeamInput {
  const units: CombatTeamUnit[] = [];
  for (let i = 0; i < BOARD_CELLS; i++) {
    const u = p.board[i];
    if (!u) continue;
    units.push({
      defId: u.defId,
      star: u.star,
      row: Math.floor(i / 4),
      col: i % 4,
      weaponId: u.weaponId ?? null,
    });
  }
  if (!p.isHuman) return { units };
  const bonuses: { atkPct?: number; asPct?: number } = {};
  if (p.eventBuffs.atkPct) bonuses.atkPct = p.eventBuffs.atkPct;
  if (p.eventBuffs.asPct) bonuses.asPct = p.eventBuffs.asPct;
  return { units, augments: p.augments, bonuses };
}

/** 生成本轮配对（玩家所在 pair 的 a 恒为 0）；准备阶段即生成并用于预告 */
export function generateUpcomingPairs(state: GameState): void {
  const alive = state.players.filter((p) => !p.eliminated);
  const shuffled = state.matchRng.shuffle(alive.map((p) => p.id));
  const pairs: { a: number; b: number }[] = [];
  for (let i = 0; i < shuffled.length; i += 2) {
    if (i + 1 < shuffled.length) {
      const a = shuffled[i];
      const b = shuffled[i + 1];
      if (b === 0) pairs.push({ a: 0, b: a });
      else pairs.push({ a, b });
    } else {
      pairs.push({ a: shuffled[i], b: -1 });
    }
  }
  state.upcomingPairs = pairs;
}

function aliveKey(ids: number[]): string {
  return [...ids].sort((x, y) => x - y).join(',');
}

function drawAugments(state: GameState): string[] {
  const human = state.players[0];
  const available = AUGMENT_LIST.filter((a) => !human.augments.includes(a.id)).map((a) => a.id);
  const shuffled = state.augRng.shuffle(available);
  return shuffled.slice(0, 3);
}

/** 起手三选一：选择一张 2 费武将或一个强化 */
export function pickOpening(state: GameState, index: number): boolean {
  const choices = state.openingChoices;
  if (!choices || index < 0 || index >= choices.length) return false;
  const choice = choices[index];
  if (choice.kind === 'unit') {
    giveUnitToPlayer(state, choice.id);
  } else {
    applyAugmentToPlayer(state, choice.id);
  }
  state.openingChoices = null;
  return true;
}

/** 应用强化并执行即时效果（选择强化 / 起手强化共用） */
export function applyAugmentToPlayer(state: GameState, augmentId: string): boolean {
  const human = state.players[0];
  const def = AUGMENT_MAP[augmentId];
  if (!def) return false;
  if (!human.augments.includes(augmentId)) human.augments.push(augmentId);
  if (def.hook !== 'economy') return true;
  const grant = getAugmentEconomyGrant(def);
  if (grant.gold > 0) human.gold += grant.gold;
  if (grant.extraIncome > 0) human.extraIncome += grant.extraIncome;
  if (grant.xpBuyCost !== null) human.xpBuyCost = grant.xpBuyCost;
  if (grant.xp > 0) {
    const res = applyXp(human.level, human.xp, grant.xp);
    human.level = res.level;
    human.xp = res.xp;
  }
  const costDelta = Number(def.params.refreshCostDelta ?? 0);
  if (costDelta !== 0) {
    state.refreshCost = Math.max(0, state.refreshCost + costDelta);
  }
  if (Number(def.params.freeRefresh ?? 0) > 0) {
    state.shop.locked = false;
    returnAllShop(state);
    state.shop.slots = drawShopSlots(state.pool, human.level, state.shopRng, human);
  }
  if (Number(def.params.copyOwned ?? 0) > 0) {
    const owned = [...human.board, ...human.bench]
      .filter((u): u is UnitInstance => !!u)
      .map((u) => u.defId);
    const unique = [...new Set(owned)];
    if (unique.length > 0) {
      const pick = state.augRng.pick(unique);
      giveUnitToPlayer(state, pick);
    }
  }
  return true;
}

export function finishPrepare(state: GameState): RoundReport {
  if (state.phase !== 'prepare') {
    throw new Error(`当前阶段(${state.phase})不能结束准备`);
  }
  const round = state.round;
  const human = state.players[0];
  const currentAlive = state.players.filter((p) => !p.eliminated).map((p) => p.id);
  // 使用准备阶段预告的配对；若存活集合变化则重新生成，保证含玩家 pair 的 a 为 0
  let validPairs = false;
  if (state.upcomingPairs) {
    const ids: number[] = [];
    for (const p of state.upcomingPairs) {
      ids.push(p.a);
      if (p.b !== -1) ids.push(p.b);
    }
    validPairs = aliveKey(ids) === aliveKey(currentAlive);
  }
  if (!validPairs) generateUpcomingPairs(state);
  const orderedPairs = state.upcomingPairs ?? [];

  const pairs: PairReport[] = [];
  let playerPairIndex = -1;
  const winners = new Set<number>();
  let playerDamageTaken = 0;

  for (const p of orderedPairs) {
    if (p.b === -1) {
      winners.add(p.a);
      pairs.push({
        aId: p.a,
        bId: -1,
        bye: true,
        winnerId: p.a,
        loserId: null,
        damage: 0,
        winnerSurvivorCount: 0,
        loserSurvivorCount: 0,
      });
      if (p.a === 0) playerPairIndex = pairs.length - 1;
      continue;
    }
    const pa = state.players[p.a];
    const pb = state.players[p.b];
    const battle = simulateBattle(
      buildCombatTeam(pa),
      buildCombatTeam(pb),
      `${state.seed}:r${round}:${p.a}-${p.b}`
    );
    const aWon = battle.winnerTeam === 0;
    const winner = aWon ? pa : pb;
    const loser = aWon ? pb : pa;
    const winnersSurvivors = aWon ? battle.survivorsA : battle.survivorsB;
    const losersSurvivors = aWon ? battle.survivorsB : battle.survivorsA;
    const damage = lossDamage(winnersSurvivors, state.lossBase);
    loser.hp = Math.max(0, loser.hp - damage);
    winners.add(winner.id);
    pairs.push({
      aId: p.a,
      bId: p.b,
      bye: false,
      winnerId: winner.id,
      loserId: loser.id,
      damage,
      winnerSurvivorCount: winnersSurvivors.length,
      loserSurvivorCount: losersSurvivors.length,
      battle,
    });
    if (p.a === 0 || p.b === 0) {
      playerPairIndex = pairs.length - 1;
      if (loser.id === 0) playerDamageTaken = damage;
    }
  }

  // 连胜/连败更新
  for (const rep of pairs) {
    const w = state.players[rep.winnerId];
    w.streak = updateStreak(w.streak, true);
    if (rep.loserId !== null) {
      const l = state.players[rep.loserId];
      l.streak = updateStreak(l.streak, false);
    }
  }

  // 收入与经验
  const playerGoldBefore = human.gold;
  const playerLevelBefore = human.level;
  let baseIncome = 0;
  let interest = 0;
  let streakBonus = 0;
  let winBonus = 0;
  let extraIncome = 0;
  let totalIncome = 0;
  let xpGained = 0;

  for (const p of state.players) {
    if (p.eliminated) continue;
    const oldGold = p.gold;
    const interestCap = p.isHuman && p.augments.includes('compound') ? 7 : 5;
    const pInterest = interestFor(oldGold, interestCap);
    const pStreakBonus = streakBonusFor(p.streak);
    const pWinBonus = winners.has(p.id) ? 1 : 0;
    const pExtra = p.extraIncome;
    // 玩家：基础金币增量取本局解析后的数值；AI：始终用难度预设
    const baseIncomeForP = p.isHuman ? state.playerIncomePerRound : BASE_INCOME;
    const total = baseIncomeForP + pInterest + pStreakBonus + pWinBonus + pExtra;
    p.gold = oldGold + total;
    if (p.isHuman) {
      baseIncome = baseIncomeForP;
      interest = pInterest;
      streakBonus = pStreakBonus;
      winBonus = pWinBonus;
      extraIncome = pExtra;
      totalIncome = total;
      const xpGain = state.playerXpPerRound;
      const xpRes = applyXp(p.level, p.xp, xpGain);
      p.level = xpRes.level;
      p.xp = xpRes.xp;
      xpGained = xpGain;
    }
  }

  // 淘汰（血量 ≤ 0）
  const eliminatedIds: number[] = [];
  const eliminatedNames: string[] = [];
  const byId = [...state.players].sort((a, b) => a.id - b.id);
  for (const p of byId) {
    if (!p.eliminated && p.hp <= 0) {
      const aliveCount = state.players.filter((x) => !x.eliminated).length;
      p.placement = aliveCount;
      p.eliminated = true;
      eliminatedIds.push(p.id);
      eliminatedNames.push(p.name);
    }
  }

  // 胜负判定
  const alivePlayers = state.players.filter((p) => !p.eliminated);
  const playerControlled = human.isHuman;
  let gameOver = false;
  if (alivePlayers.length === 1) {
    alivePlayers[0].placement = 1;
    gameOver = true;
  }
  if (playerControlled && human.eliminated) gameOver = true;
  if (!gameOver && round >= MAX_ROUND) {
    const sorted = [...alivePlayers].sort((x, y) => {
      if (x.hp !== y.hp) return y.hp - x.hp;
      if (x.isHuman !== y.isHuman) return x.isHuman ? -1 : 1;
      return x.id - y.id;
    });
    sorted.forEach((p, idx) => {
      p.placement = idx + 1;
    });
    gameOver = true;
  }
  if (gameOver) {
    if (human.placement === null) {
      // 兜底：不应发生
      human.placement = alivePlayers.length + 1;
    }
    state.finalRank = human.placement;
    state.finalRound = round;
  }

  let nextPhase: 'augment' | 'event' | 'next-round' | 'over';
  if (gameOver) nextPhase = 'over';
  else if (AUGMENT_ROUNDS.includes(round)) nextPhase = 'augment';
  else if (round % 5 === 0) nextPhase = 'event';
  else nextPhase = 'next-round';

  // 玩家本回合结果
  let playerResult: 'win' | 'lose' | 'bye' = 'lose';
  let playerBattle: BattleResult | null = null;
  let playerOpponentId: number | null = null;
  let playerOpponentName: string | null = null;
  if (playerPairIndex >= 0) {
    const pr = pairs[playerPairIndex];
    if (pr.bye) {
      playerResult = 'bye';
    } else {
      const won = pr.winnerId === 0;
      playerResult = won ? 'win' : 'lose';
      playerBattle = pr.battle ?? null;
      playerOpponentId = pr.aId === 0 ? pr.bId : pr.aId;
      playerOpponentName =
        playerOpponentId >= 0 ? state.players[playerOpponentId]?.name ?? null : null;
    }
  }

  const settle: SettleSummary = {
    playerGoldBefore,
    baseIncome,
    interest,
    streakBonus,
    winBonus,
    extraIncome,
    totalIncome,
    goldAfter: human.gold,
    xpGained,
    xpAfter: human.xp,
    levelBefore: playerLevelBefore,
    levelAfter: human.level,
    eliminatedIds,
    eliminatedNames,
    playerEliminated: human.eliminated,
    playerHpAfter: human.hp,
    playerDamageTaken,
  };

  const report: RoundReport = {
    round,
    pairs,
    playerPairIndex,
    playerResult,
    playerOpponentId,
    playerOpponentName,
    playerBattle,
    settle,
    nextPhase,
  };
  state.report = report;
  state.phase = 'battle';
  return report;
}

export function nextRound(state: GameState): void {
  const human = state.players[0];
  state.round += 1;
  state.report = null;
  state.augmentChoices = null;
  state.eventChoices = null;
  if (state.shop.locked) {
    // 锁定的商店保留到本回合，并自动解锁
    state.shop.locked = false;
  } else {
    returnAllShop(state);
    state.shop.slots = drawShopSlots(state.pool, human.level, state.shopRng, human);
  }
  for (const p of state.players) {
    if (!p.eliminated && !p.isHuman) applyAiRound(p, state.round, state.difficulty);
  }
  generateUpcomingPairs(state);
  state.phase = 'prepare';
}

export function continueAfterSettle(state: GameState): void {
  const report = state.report;
  if (!report) return;
  if (report.nextPhase === 'over') {
    state.phase = 'over';
    return;
  }
  if (report.nextPhase === 'augment') {
    const choices = drawAugments(state);
    if (choices.length > 0) {
      state.augmentChoices = choices;
      state.phase = 'augment';
      return;
    }
  }
  if (report.nextPhase === 'event') {
    state.eventChoices = state.augRng.shuffle(EVENT_DEFS.map((e) => e.id)).slice(0, 3);
    state.phase = 'event';
    return;
  }
  nextRound(state);
}

export function pickAugment(state: GameState, augmentId: string): boolean {
  if (state.phase !== 'augment' || !state.augmentChoices?.includes(augmentId)) return false;
  if (!applyAugmentToPlayer(state, augmentId)) return false;
  state.augmentChoices = null;
  nextRound(state);
  return true;
}

/** 奇遇事件三选一 */
export function pickEvent(state: GameState, eventId: string): boolean {
  if (state.phase !== 'event' || !state.eventChoices?.includes(eventId)) return false;
  const human = state.players[0];
  switch (eventId) {
    case 'gold_rain':
      human.gold += 8;
      break;
    case 'trade_route':
      state.refreshCost = Math.max(0, state.refreshCost - 1);
      human.gold += 4;
      break;
    case 'war_drums':
      human.eventBuffs.atkPct += 0.04;
      human.eventBuffs.asPct += 0.04;
      break;
    case 'study': {
      const res = applyXp(human.level, human.xp, 6);
      human.level = res.level;
      human.xp = res.xp;
      break;
    }
    case 'rest':
      human.hp = Math.min(100, human.hp + 8);
      human.gold += 3;
      break;
    default:
      return false;
  }
  state.eventChoices = null;
  nextRound(state);
  return true;
}

/** 供模拟脚本/测试使用：整局自动推进直到结束，最多 maxSteps 步 */
export function runGameToEnd(state: GameState, maxSteps = 200): boolean {
  let steps = 0;
  while (state.phase !== 'over' && steps++ < maxSteps) {
    if (state.phase === 'prepare') {
      finishPrepare(state);
    } else if (state.phase === 'battle' || state.phase === 'settle') {
      continueAfterSettle(state);
    } else if (state.phase === 'augment') {
      const choices = state.augmentChoices ?? [];
      if (choices.length === 0 || !pickAugment(state, choices[0])) {
        // 兜底：直接进入下一回合
        nextRound(state);
      }
    } else if (state.phase === 'event') {
      const choices = state.eventChoices ?? [];
      if (choices.length === 0 || !pickEvent(state, choices[0])) {
        nextRound(state);
      }
    } else {
      break;
    }
  }
  return state.phase === 'over';
}

export { AI_PLAN, AI_TEMPLATES };
