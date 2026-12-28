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

// ---------- 典故羁绊（人物关系） ----------

export interface StoryBondDef {
  id: string;
  name: string;
  /** 对应《三国演义》典故简介 */
  story: string;
  /** 需要同时上阵的不同武将 id（全部满足时激活，同名武将只计 1 次） */
  unitIds: string[];
  /** 效果描述（展示用，包含数值与触发条件） */
  desc: string;
  /** 效果参数，由 storyBonds.ts 的效果处理器读取 */
  params: Record<string, number | string | boolean>;
  /** 典故羁绊立绘资源键；立绘未到位时 artStatus 为 pending */
  artKey: string;
  artStatus: 'pending' | 'ready';
  tags?: string[];
}

export interface AiDef {
  id: string;
  name: string;
  template: TemplateId;
}

// ---------- 装备与专属武器 ----------

export type WeaponRarity = 'common' | 'fine' | 'rare' | 'epic' | 'legendary';

export type WeaponStatKey = 'atk' | 'armor' | 'mr' | 'hp' | 'as';

export type WeaponBaseStats = Partial<Record<WeaponStatKey, number>>;

export interface WeaponEffectTrigger {
  /** 触发事件：onShieldGain / onSkillCast / onSkillCastEnd / onSkillHit / onKill */
  event: string;
  /** 关联的技能 id；缺省表示任意技能 */
  skillId?: string;
  /** 可读的触发条件说明 */
  condition?: string;
}

export interface WeaponEffectDef {
  id: string;
  name: string;
  trigger: WeaponEffectTrigger;
  desc: string;
  params: Record<string, number | string | boolean>;
}

export interface WeaponDef {
  id: string;
  name: string;
  type: string;
  rarity: WeaponRarity;
  /** 对应武将费用 1–5，同时决定稀有度档位与排序 */
  tier: number;
  /** 商店售价（金），按稀有度：普通 2 / 精良 3 / 稀有 4 / 史诗 5 / 传说 6 */
  price: number;
  baseStats: WeaponBaseStats;
  /** 专属角色 id；只有该角色装备时才触发专属效果 */
  exclusiveUnitId: string;
  exclusiveEffect: WeaponEffectDef;
  description: string;
  lore?: string;
  /** 立绘资源键，约定与 id 一致 */
  artKey: string;
  /** 立绘状态：pending 占位；ready 表示素材已就位 */
  artStatus: 'pending' | 'ready';
  tags?: string[];
}

// ---------- 棋盘与玩家状态 ----------

export interface UnitInstance {
  uid: number;
  defId: string;
  star: 1 | 2 | 3;
  /** 已装备武器 id；运行时只保存引用，属性与效果在战斗构建时解析 */
  weaponId?: string | null;
}

export interface ShopState {
  /** 槽位内容：普通武将 id、`weapon:<weaponId>`（装备槽），或 null（已售） */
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
  /** 已购买的武器 id（装备背包）；初始为空，每件武器只能购买 1 次 */
  ownedWeapons: string[];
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
  /** 是否为普通攻击造成的伤害（用于回放同步起手/命中特效） */
  attack?: boolean;
  /** 持续伤害 / 灼烧 / 额外伤害标记，用于回放过滤重复命中特效 */
  dot?: boolean;
  burn?: boolean;
  extra?: boolean;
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
  /** 已装备武器 id；任意角色可装备任意武器，专属判定在战斗初始化时完成 */
  weaponId?: string | null;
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
  | 'critMod'
  | 'fear'
  | 'silenceVuln';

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
  /** 已装备武器 id（战斗初始化时由装备配置解析） */
  weaponId: string | null;
  /** 当前装备是否为专属角色装备自己的专属武器 */
  exclusiveWeapon: boolean;
  /** 专属效果 id；非专属时为 null */
  weaponEffectId: string | null;
  /** 护盾存在期间护甲加成（曹仁专属） */
  shieldArmorPct: number;
  /** 当前生效的典故羁绊 id（该单位作为成员参与） */
  storyBonds: string[];
  /** 典故羁绊的一次性触发标记（按羁绊 id 记录，每场战斗重置） */
  bondFlags: Record<string, boolean>;
  shields: ShieldEntry[];
  effects: EffectEntry[];
  burn: BurnState | null;
  dots: DotState[];
  nextAttackAt: number;
  nextMoveAt: number;
  alive: boolean;
}

/** 一次技能施放的上下文（供武器专属性效果记录命中目标） */
export interface WeaponCastInfo {
  casterUid: number;
  skillId: string;
  params: Record<string, number>;
  /** 本次施放命中的目标 uid 列表（按命中顺序） */
  hits: number[];
  /** 本次施放第一个命中的目标 uid */
  firstTargetUid?: number;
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
