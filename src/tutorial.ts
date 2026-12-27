/**
 * 新手教程步骤定义。
 * 每一步对应一个界面阶段（phases）与可选的高亮目标（targets，CSS 选择器）：
 * - 教程只在该阶段的界面上展示对应步骤（卡片 + 高亮框不拦截点击，玩家可以直接操作真实按钮）；
 * - 玩家操作导致界面阶段变化时，教程会自动推进到下一个匹配当前阶段的步骤；
 * - 任意步骤都可以「跳过教程」，结束页可「完成教程」。
 */
export type TutorialPhase =
  | 'title'
  | 'opening'
  | 'prepare'
  | 'battle'
  | 'settle'
  | 'augment'
  | 'event'
  | 'any';

export interface TutorialStep {
  /** 该步骤适用的界面阶段；多个阶段用数组；'any' 表示任意阶段（仅由玩家手动点到最后一步时展示） */
  phases: TutorialPhase | TutorialPhase[];
  title: string;
  /** 支持简单内联标签（<b> 等），为静态文案 */
  body: string;
  /** 需要高亮的目标元素选择器 */
  targets?: string[];
}

export const TUTORIAL_STEPS: TutorialStep[] = [
  {
    phases: 'title',
    title: '欢迎来到三国·弈',
    body:
      '这是一个<b>单人 PvE 自走棋</b>：你与 7 名 AI 棋手同场竞技，各自 100 点生命。每回合按「准备 → 自动战斗 → 结算」推进，生命归零即出局，活到最后就能吃鸡（第 1 名「天下归一」）。',
  },
  {
    phases: 'title',
    title: '选择难度',
    body:
      '主菜单可以切换 5 档难度：难度越高，AI 成型越快、你的经济越紧。也可以在「数值设置」里自定义初始金币、每回合金币与每回合经验。',
    targets: ['.diff-row'],
  },
  {
    phases: 'title',
    title: '图鉴、战绩与设置',
    body:
      '「图鉴」可以查看武将数值与技能，并新增了<b>羁绊效果</b>与<b>奇遇效果</b>两个页签，随时查阅；「战绩」保留最近 20 场记录；「设置」可调音量、战斗速度与准备时长。',
    targets: ['.title-links'],
  },
  {
    phases: 'title',
    title: '开始第一局',
    body:
      '点击高亮的「开始游戏」即可开局（「每日挑战」使用固定随机种子，所有人同一起跑线）。开局先来一次「起手三选一」，随后进入准备阶段，教程会在对局中继续引导你。',
    targets: ['#btnStart'],
  },
  {
    phases: 'opening',
    title: '起手三选一',
    body: '任选一张作为开局：一张 2 费武将直接进入备战席，或者一个强化效果。点击任意卡片即可完成选择。',
    targets: ['#overlay .augment-cards'],
  },
  {
    phases: 'prepare',
    title: '棋盘与棋子操作',
    body:
      '点选棋子，再点目标格即可<b>移动 / 交换</b>；也可以按住棋子<b>拖拽</b>，拖到下方商店栏可以直接出售。准备阶段默认 90 秒，倒计时结束会自动开战。',
    targets: ['#boardWrap'],
  },
  {
    phases: 'prepare',
    title: '商店买卡与升星',
    body:
      '每回合提供 5 张随机武将，点击卡片就能花金币购买并送往备战席。<b>3 张同名武将</b>会自动合成升星（2★ 数值 ×1.8、3★ ×3.24）；同名武将上阵只计 1 次羁绊。',
    targets: ['#shopCards'],
  },
  {
    phases: 'prepare',
    title: '刷新、经验与上阵',
    body:
      '「刷新」换一批商店卡（默认 2 金）；「买经验」升级，等级决定上阵人数（上限 8）；「锁定」花 1 金保留当前商店到下一回合；「一键上阵」自动按近战前排 / 远程后排布阵；「出售选中」回收金币。每持有 10 金额外 +1 金利息（上限 5），连胜或连败也有奖励。',
    targets: ['.shop-actions'],
  },
  {
    phases: 'prepare',
    title: '羁绊加成',
    body:
      '上阵武将按<b>阵营</b>（魏 / 蜀 / 吴 / 群）与<b>职业</b>（猛将 / 军师 / 弓弩）触发羁绊，共 7 条；人数达到门槛即激活对应档位。右栏实时显示当前羁绊进度，图鉴里也能随时查阅全部羁绊效果。',
    targets: ['#traitsPanel'],
  },
  {
    phases: 'prepare',
    title: '准备完毕，进入战斗',
    body: '点击「准备完毕」（或按空格）立即开始自动战斗；准备倒计时结束也会自动开战。',
    targets: ['#btnReady'],
  },
  {
    phases: 'battle',
    title: '自动战斗回放',
    body: '战斗全自动进行：可以在上方切换 <b>1x / 2x</b> 战斗速度，或点击「跳过」直接结算。',
    targets: ['#battleHud'],
  },
  {
    phases: ['settle', 'augment', 'event'],
    title: '结算与轮次奖励',
    body:
      '战斗结算后会按胜负扣除生命。第 2 / 6 / 10 回合会出现<b>奇谋三选一</b>（强化），每 5 回合会出现<b>奇遇三选一</b>（金雨、商路、战鼓等）；选好后即可进入下一回合。',
    targets: ['#overlay .modal'],
  },
  {
    phases: 'any',
    title: '教程完成',
    body:
      '核心玩法就这些：<b>买将 → 升星 → 凑羁绊 → 一键上阵 → 准备完毕自动战斗 → 拿强化</b>，活到最后！之后可以在主菜单点「新手教程」重看，图鉴里可随时查阅羁绊与奇遇效果。',
  },
];
