export type Faction = 'wei' | 'shu' | 'wu' | 'qun';
export type UnitClass = 'vanguard' | 'strategist' | 'archer';
export type Difficulty = 'novice' | 'easy' | 'normal' | 'hard' | 'nightmare';
export type TemplateId = 'T1' | 'T2' | 'T3' | 'T4';
export type GamePhase = 'prepare' | 'battle' | 'settle' | 'augment' | 'event' | 'over';
export type DmgType = 'physical' | 'magic' | 'true';
export type AugmentHook = 'combatStart' | 'static' | 'economy';
export type AugmentRarity = 'common' | 'rare';

export interface SkillDef {
  id: string;
  name: string;
  type: string;
  desc: string;
  params: Record<string, number>;
  fixed: string[];
}

export interface UnitDef {
  id: string;
  name: string;
  cost: number;
  faction: Faction;
  class: UnitClass;
  hp: number;
  atk: number;
  as: number;
  armor: number;
  mr: number;
  range: number;
  manaStart: number;
  manaMax: number;
  skill: SkillDef;
}

export interface TraitDef {
  id: Faction | UnitClass;
  kind: 'faction' | 'class';
  name: string;
  thresholds: number[];
  desc: string[];
  params: Record<string, number>[];
}

export interface AugmentDef {
  id: string;
  name: string;
  desc: string;
  rarity: AugmentRarity;
  hook: AugmentHook;
  params: Record<string, number | string>;
}

export interface AiDef {
  id: string;
  name: string;
  template: TemplateId;
}

// ---------- 棋盘与玩家状态 ----------

export interface UnitInstance {
  uid: number;
  defId: string;
  star: 1 | 2 | 3;
}

export interface ShopState {
  slots: (string | null)[];
  /** 锁定商店：下回合保留当前卡牌并自动解锁（锁定花费 1 金） */
  locked?: boolean;
}

export interface AiUnitState {
  defId: string;
  star: number; // 0 = 未上阵
}

export interface PlayerState {
  id: number;
  name: string;
  isHuman: boolean;
  hp: number;
  gold: number;
  level: number;
  xp: number;
  streak: number;
  augments: string[];
  xpBuyCost: number;
  extraIncome: number;
  /** 奇遇事件带来的本局永久增益（战鼓等），进战斗时应用到己方全体 */
  eventBuffs: { atkPct: number; asPct: number };
  board: (UnitInstance | null)[]; // 16 格, index = r * 4 + c
  bench: (UnitInstance | null)[]; // 8 格
  template?: TemplateId;
  aiUnits?: AiUnitState[];
  aiDone?: boolean[];
  eliminated: boolean;
  placement: number | null;
}

// ---------- 战斗结果 ----------

export interface BattleEvent {
  t: number;
  type: 'move' | 'attack' | 'cast' | 'damage' | 'heal' | 'shield' | 'effect' | 'death' | 'tickEnd';
  srcUid?: number;
  dstUid?: number;
  skillId?: string;
  value?: number;
  dmgType?: DmgType;
  text?: string;
  crit?: boolean;
  hpAfter?: number;
  shieldAfter?: number;
  manaAfter?: number;
  from?: [number, number];
  to?: [number, number];
}

export interface UnitSnapshot {
  uid: number;
  defId: string;
  star: number;
  team: 0 | 1;
  r: number;
  c: number;
  hp: number;
  maxHp: number;
  mana: number;
  maxMana: number;
  shield: number;
  alive: boolean;
}

export interface BattleResult {
  winnerTeam: 0 | 1;
  survivorsA: UnitSnapshot[];
  survivorsB: UnitSnapshot[];
  events: BattleEvent[];
  initial: UnitSnapshot[];
  tickCount: number;
  timedOut: boolean;
  doubleKo: boolean;
}

export interface CombatTeamUnit {
  defId: string;
  star: number;
  row: number;
  col: number;
}

export interface CombatTeamInput {
  units: CombatTeamUnit[];
  augments?: string[];
  /** 事件增益（仅玩家方生效） */
  bonuses?: { atkPct?: number; asPct?: number };
}

export interface OpeningChoice {
  kind: 'unit' | 'augment';
  id: string;
}

// ---------- 战斗内部单位类型 ----------

export interface ShieldEntry {
  amount: number;
  expiresAt: number; // 秒，Infinity = 永久
  leech?: number;
  thorns?: number;
  skillId?: string;
}

export type EffectType =
  | 'stun'
  | 'taunt'
  | 'slow'
  | 'asMod'
  | 'sunder'
  | 'vulnerable'
  | 'silence'
  | 'atkMod'
  | 'dmgReduce'
  | 'dmgUp'
  | 'critMod';

export interface EffectEntry {
  type: EffectType;
  expiresAt: number;
  percent?: number;
  chance?: number;
  damage?: number;
  sourceUid?: number;
  skillId?: string;
}

export interface BurnState {
  dps: number;
  expiresAt: number;
  sourceUid: number;
  spread: boolean;
  spreadCount: number;
}

export interface DotState {
  value: number; // 每次结算的基础伤害（已含星级与技能强度）
  srcUid: number;
  skillId: string;
  nextAt: number;
  remaining: number;
  interval: number;
}

export interface CombatUnit {
  uid: number;
  defId: string;
  name: string;
  star: number;
  team: 0 | 1;
  cls: UnitClass;
  faction: Faction;
  r: number;
  c: number;
  maxHp: number;
  hp: number;
  atk: number;
  as: number;
  armor: number;
  mr: number;
  range: number;
  mana: number;
  maxMana: number;
  manaStart: number;
  critChance: number;
  critDamage: number;
  lifesteal: number;
  skillPower: number;
  dmgReduce: number;
  ccResist: number;
  moveSpeed: number;
  atkBonus: number;
  skill: { id: string; name: string; params: Record<string, number> };
  traitBurnDps: number;
  traitBurnDuration: number;
  xuezhan: { per10: number; max: number } | null;
  xinghuoTrue: number;
  shields: ShieldEntry[];
  effects: EffectEntry[];
  burn: BurnState | null;
  dots: DotState[];
  nextAttackAt: number;
  nextMoveAt: number;
  alive: boolean;
}

// ---------- 对局状态 ----------

export interface SettleSummary {
  playerGoldBefore: number;
  baseIncome: number;
  interest: number;
  streakBonus: number;
  winBonus: number;
  extraIncome: number;
  totalIncome: number;
  goldAfter: number;
  xpGained: number;
  xpAfter: number;
  levelBefore: number;
  levelAfter: number;
  eliminatedIds: number[];
  eliminatedNames: string[];
  playerEliminated: boolean;
  playerHpAfter: number;
  playerDamageTaken: number;
}

export interface PairReport {
  aId: number;
  bId: number;
  bye: boolean;
  winnerId: number;
  loserId: number | null;
  damage: number;
  winnerSurvivorCount: number;
  loserSurvivorCount: number;
  battle?: BattleResult;
}

export interface RoundReport {
  round: number;
  pairs: PairReport[];
  playerPairIndex: number;
  playerResult: 'win' | 'lose' | 'bye';
  playerOpponentId: number | null;
  playerOpponentName: string | null;
  playerBattle: BattleResult | null;
  settle: SettleSummary;
  nextPhase: 'augment' | 'event' | 'next-round' | 'over';
}

export interface GameState {
  seed: string;
  difficulty: Difficulty;
  /** 战败基础扣血（决定对局时长，2–20，默认 10） */
  lossBase: number;
  /** 玩家本局初始金币（难度预设或自定义覆盖后的结果） */
  playerInitialGold: number;
  /** 玩家每回合基础金币增量（难度预设或自定义覆盖后的结果） */
  playerIncomePerRound: number;
  /** 玩家每回合经验增量（难度预设或自定义覆盖后的结果） */
  playerXpPerRound: number;
  round: number;
  phase: GamePhase;
  players: PlayerState[];
  shop: ShopState;
  pool: Record<string, number>;
  shopRng: import('./rng').Rng;
  matchRng: import('./rng').Rng;
  augRng: import('./rng').Rng;
  nextUid: number;
  report: RoundReport | null;
  augmentChoices: string[] | null;
  eventChoices: string[] | null;
  openingChoices: OpeningChoice[] | null;
  /** 本轮配对预告（准备阶段生成，finishPrepare 使用同一份） */
  upcomingPairs: { a: number; b: number }[] | null;
  /** 商店刷新费用（默认 2，可被议价 / 事件降低） */
  refreshCost: number;
  finalRank: number | null;
  finalRound: number | null;
}

// ---------- 存档 ----------

export interface HistoryEntry {
  date: string;
  rank: number;
  rounds: number;
  difficulty: Difficulty;
  comp: string[];
}

export interface UnitStat {
  purchases: number;
  maxStar: number;
}

export interface Profile {
  gamesPlayed: number;
  bestRank: number;
  unlockedUnitIds: string[];
  statsByUnit: Record<string, UnitStat>;
  history: HistoryEntry[];
}

export interface Settings {
  speed: 1 | 2;
  damageNumbers: boolean;
  /** 战败基础扣血，可在设置中修改以决定对局时长 */
  lossBase: number;
  /** 合成音效开关 */
  sound: boolean;
  /** 准备阶段时长（秒，10–180，默认 30） */
  prepareSeconds: number;
  /** 音效音量（0–100） */
  sfxVolume: number;
  /** BGM 音量（0–100） */
  bgmVolume: number;
  /** BGM 静音 */
  bgmMuted: boolean;
  /** 主菜单选中的难度档位（新开局生效） */
  difficulty: Difficulty;
  /** 数值设置：是否启用自定义数值（否则使用难度预设） */
  customNumbersEnabled: boolean;
  /** 数值设置：玩家初始金币（0–100） */
  customInitialGold: number;
  /** 数值设置：玩家每回合基础金币增量（0–50） */
  customIncomePerRound: number;
  /** 数值设置：玩家每回合经验增量（0–50） */
  customXpPerRound: number;
}

export interface SaveData {
  version: 1;
  profile: Profile;
  settings: Settings;
}
