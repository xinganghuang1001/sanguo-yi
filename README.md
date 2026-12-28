# 三国·弈（sanguo-yi）

> **当前版本：1.2.3（`v1.2.3`）**
> 版本号以 `package.json` 的 `version` 为准并与本处保持同步；以后每次更新功能，都必须同步更新 `package.json` 的 `version` 和本处版本号，并在 GitHub 打对应版本 tag / Release。

单人 PvE 自走棋：用 20 名三国武将组一套阵容，与 7 名 AI 棋手同场竞技，活到最后「吃鸡」。纯前端、纯本地，无需后端。

## 特性

- **20 名武将**：魏 / 蜀 / 吴 / 群 4 阵营 × 猛将 / 军师 / 弓弩 3 职业，1–5 费；3 张同名合成升星（1★ → 2★ → 3★，数值 ×1.8 / ×3.24）；上阵人数 = 玩家等级（等级上限 8，即最多 8 人上阵）
- **装备与专属武器**：20 件武器与 20 张武器立绘；任意角色可装备任意武器，基础属性对所有装备者生效，专属角色装备自己的专属武器时触发专属效果；玩家与 AI 初始均不装备，装备按概率在商店占用武将槽刷新（普通 2 / 精良 3 / 稀有 4 / 史诗 5 / 传说 6 金），每件限购 1 次并进入左侧「装备背包」；同一件武器同时只能由一名角色装备，可在装备弹窗手动分配或点「智能穿戴」自动分配
- **8 人吃鸡 PvE**：玩家 + 7 名 AI 棋手，5 档难度（新手 / 简单 / 普通 / 困难 / 噩梦），每档同时影响 AI 成长节奏与玩家经济预设；主菜单「数值设置」可自定义玩家初始金币、每回合基础金币增量、每回合经验增量（详见下文「难度与数值设置」）
- **经济与商店**：基础收入、利息（上限 5，可被强化提到 7）、连胜/连败奖励；刷新、买经验、锁定商店、卡池概率随等级变化
- **羁绊**：4 阵营羁绊（军阵 / 桃园 / 火攻 / 乱世）+ 3 职业羁绊（铁壁 / 运筹 / 连珠），各有 2/4/5 或 2/4/6 档位
- **奇谋 / 奇遇**：15 个强化三选一（第 2 / 6 / 10 回合）、5 个奇遇事件三选一（每 5 回合），另有开局「起手三选一」
- **自动战斗回放**：进场移动、普攻、技能施放、暴击与伤害飘字，支持 1x / 2x / 跳过
- **战斗攻击特效**：内置 `patch-gg/pixelfx`（MIT）的 10 个像素特效——猛将斩击/突刺/鞭击、弓弩箭矢、军师法球按职业与角色选择；普攻命中与暴击分级表现，关羽/吕布/张角/周瑜/陆逊/黄盖/黄忠等关键技能追加专属特效；起手与命中按前冲动画峰值同步，2x/暂停/跳过与自动清理均已适配
- **新手教程**：主菜单「新手教程」入口，分步引导核心玩法与操作；按当前界面高亮对应按钮并自动衔接下一步，可上一步 / 跳过 / 完成，桌面端与移动端一致
- **图鉴与战绩**：首次购买解锁图鉴（每解锁 5 名武将，每局起始金币 +1，最多 +4）；图鉴含「武将 / 羁绊效果 / 奇遇效果 / 装备图鉴」四个页签；已解锁武将可点击头像查看全身立绘与专属装备立绘及效果；装备图鉴展示全部 20 件装备的立绘、属性、专属效果与演义依据；本地保留最近 20 条战绩；支持每日挑战（固定随机种子）
- **像素美术**：16-bit 像素风头像、全身立绘、场景背景、徽记、卡面配图与结算横幅
- **零外部素材依赖**：音效由 WebAudio 合成；存档写 localStorage

## 技术栈

Vite 5 + TypeScript 5 + Canvas 2D + 原生 DOM/CSS，测试用 Vitest。
运行环境：Node.js 18+（仅构建与测试需要，游戏本身是静态前端）。

## 快速开始

> **首次克隆后必须先解压素材包**：GitHub 单文件限制 100MB，美术素材以压缩包形式随仓库放在 `assets-pack/`，需手动解压后才能正常显示图片（详见下文「素材解压」）。

```bash
# 1) 解压素材包（只需一次）
node scripts/unpack-assets.mjs
#    或 Windows 双击 start-game.bat（会自动执行解压）

# 2) 安装依赖并启动
npm install
npm run dev        # 开发服务器（默认 http://localhost:5173）
npm run build      # tsc --noEmit && vite build → dist/
npm run preview    # 预览构建产物（默认 http://localhost:4173）
npm run test       # vitest run（核心逻辑单元测试）
npm run validate   # 数据合法性校验（scripts/validate-data.ts）
npm run sim        # 批量模拟对局（scripts/simulate.ts，默认 200 局 普通难度）
npm run start      # 一键启动（自动安装依赖 + 选端口 + 打开浏览器）
```

模拟脚本支持参数，例如：`npm run sim -- --games 500 --difficulty hard`（`--difficulty` 可选 `novice|easy|normal|hard|nightmare`）。

## 素材解压（重要）

仓库中**不直接包含** `public/assets/pixel/` 的图片文件，它们被打包在 `assets-pack/` 下，按类型分为 7 个 zip：

| 压缩包 | 内容 |
|---|---|
| `assets-pack/avatars.zip` | 20 张武将头像 |
| `assets-pack/portraits.zip` | 20 张全身立绘 |
| `assets-pack/scenes.zip` | 3 张场景背景（战斗 / 棋盘 / 标题） |
| `assets-pack/emblems.zip` | 7 张羁绊徽记（阵营 4 + 职业 3） |
| `assets-pack/cards.zip` | 20 张奇谋 / 奇遇卡面配图 |
| `assets-pack/result.zip` | 2 张结算横幅（胜利 / 失败） |
| `assets-pack/weapons.zip` | 20 张武器立绘（512×512 重采样版） |

**解压方式（任选其一，解压到 `public/assets/pixel/`）：**

```bash
# 方式一（推荐，跨平台）：一键解压并校验
node scripts/unpack-assets.mjs

# 方式二：Windows 双击 start-game.bat，会自动解压后再启动游戏

# 方式三：手动解压（Windows PowerShell）
#   右键每个 zip → 全部解压缩，目标目录选 public/assets/pixel/
#   或命令行：
#   Expand-Archive assets-pack/avatars.zip  -DestinationPath public/assets/pixel/
#   Expand-Archive assets-pack/portraits.zip -DestinationPath public/assets/pixel/
#   ...（其余 4 个同理）

# 方式三：手动解压（macOS / Linux）
#   unzip 'assets-pack/*.zip' -d public/assets/pixel/
```

**解压后目录结构必须是：**

```
public/assets/pixel/
  avatars/     *.jpg（caocao.png 为例外）
  portraits/   *.png
  scenes/      battle-bg.jpg  board-bg.png  title-bg.png
  emblems/     *.jpg
  cards/       *.jpg
  result/      victory.png  defeat.png
  weapons/     20 张武器立绘（weapon_角色id.png）
```

- 解压后刷新页面即可，**无需改代码**；`unpack-assets.mjs` 会校验 7 个目录的文件数量并给出结果
- 素材为**重采样后的压缩版**（头像 512px、立绘 1024px、场景 1920px、结算 1280px、徽记 256px、武器 512px），与 `src/render/assets.ts` 的路径约定一致，游戏运行与显示不受影响
- 若图片缺失，游戏不会崩溃：头像/背景/立绘会回退到程序化占位（文字块、纯色底、占位卡），武器立绘回退为文字占位卡，直到解压完成

## 玩法与操作

- **对局流程**：准备阶段（默认 1 分 30 秒 / 90 秒，设置中可调 10–180 秒）→ 自动战斗回放 → 结算 → 第 2/6/10 回合奇谋三选一、每 5 回合奇遇三选一 → 下一回合，直到 HP 归 0 出局或活到最后（第 1 名「天下归一」）
- **新手教程**：主菜单点击「新手教程」打开分步引导（可跳过、可重看）；会依次高亮难度选择、开始游戏、起手三选一、棋盘、商店、操作按钮、羁绊、准备完毕、战斗速度条、结算弹窗等位置，直接点高亮按钮即可推进
- **图鉴**（主菜单入口）：武将页签展示已解锁武将的数值与技能，点击头像可查看全身立绘、技能与专属装备立绘及效果；「羁绊效果」页签列出 4 阵营 + 3 职业共 7 条羁绊的各档位说明；「奇遇效果」页签列出 5 个奇遇事件的说明与配图；「装备图鉴」页签列出全部 20 件装备的立绘、属性、专属效果与触发条件
- **棋盘操作**：点击棋子选中 → 点目标格移动 / 交换；也支持拖拽（拖到商店栏可直接出售）；「一键上阵」按单位战力择优上阵，并按职业与坦度分配最优站位（猛将前排居中、远程后排居中）
- **快捷键**：
  - `空格`：准备完毕 / 继续 / 跳过结算
  - `D`：刷新商店　`F`：买经验（可长按）　`S`：出售选中　`1–5`：购买对应商店卡
- **设置**（标题页或对局内按钮）：战斗速度 1x/2x、伤害数字开关、音效与 BGM 音量/静音、战败基础扣血 2–20（决定对局总时长）、准备阶段时长 10–180 秒

## 项目结构

```
src/
  core/          游戏核心逻辑（纯 TS，无 DOM 依赖，可单测）
    content.ts      静态数据表入口、常量（费用/星级倍数/概率/回合节奏/武器展示与范围等）
    difficulty.ts   难度预设（5 档：AI 成长偏移 + 玩家经济数值）
    types.ts        类型定义
    equipment.ts    装备/卸下校验、已购装备背包、商店购买、智能穿戴、基础属性展示与战斗属性应用
    weaponEffects.ts 专属武器效果处理器注册表与战斗钩子分派
    game.ts         对局状态机（开局、准备、战斗、结算、奇谋、奇遇、起手）
    combat.ts       自动战斗模拟与事件流
    skills.ts       技能效果实现（SKILL_HANDLERS）
    traits.ts       羁绊计算
    economy.ts      收入、利息、经验、连胜/连败奖励、自定义数值范围与钳制
    events.ts       奇遇事件定义
    augments.ts     奇谋（强化）效果
    shop.ts         商店刷新、购买、出售、锁定、合成、自动上阵
    ai.ts           AI 棋手行为
    effects.ts      状态效果
    rng.ts          可复现随机数
  data/          JSON 数据：units / weapons / traits / augments / ai / aiTemplates / shopOdds
  render/        渲染与交互
    board.ts        准备棋盘与战斗回放（Canvas 2D）
    battleFx.ts     战斗特效管理器（pixelfx 播放、并发上限、缓存与自动清理）
    battleFxRules.ts 攻击/技能特效选择规则与同步时间常量
    pixelfx/        内置的 pixelfx 核心与选定特效（MIT，含 LICENSE / NOTICE）
    ui.ts           页面片段：商店卡、图鉴（武将 / 羁绊 / 奇遇）、羁绊、弹窗、结算、立绘展示页
    input.ts        棋盘点击 / 拖拽输入
    audio.ts        WebAudio 合成音效
    assets.ts       像素素材路径映射与图片缓存
  save/storage.ts 本地存档（localStorage）
  main.ts         页面渲染与流程控制、键盘快捷键、新手教程引导、设置与存档
  tutorial.ts     新手教程步骤定义（界面阶段、高亮目标与文案）
  style.css       全站样式（暗棕 + 玄金主题）
tests/core/       单元测试（combat / equipment / battleFx / game / storage / difficulty / rng / data）
scripts/          validate-data.ts 数据校验、simulate.ts 批量模拟、launch.mjs 一键启动、unpack-assets.mjs 素材解压
assets-pack/      美术素材压缩包（7 个 zip，解压到 public/assets/pixel/）
public/audio/     4 首 BGM（Kevin MacLeod，CC BY 4.0，见 CREDITS.md）
public/fonts/     像素字体说明（字体由 npm 包 @fontsource/fusion-pixel-12px-proportional-sc 提供）
```

## 数据扩展

- 武将 / 武器 / 羁绊 / 奇谋（强化） / 奇遇均为 JSON 驱动：直接改 `src/data/units.json`、`weapons.json`、`traits.json`、`augments.json`，奇遇事件在 `src/core/events.ts`
- 新增技能类型需要在 `src/core/skills.ts` 的 `SKILL_HANDLERS` 中实现对应 handler；新增武器专属效果需要在 `src/core/weaponEffects.ts` 的 `WEAPON_EFFECT_HANDLERS` 注册处理器
- 改完数据后运行 `npm run validate`（检查武将数量、id 唯一、费用/阵营/职业合法、武器数量/专属覆盖/属性范围/效果处理器、技能参数等）与 `npm run test`

## 美术素材

全部素材为 16-bit 像素风，**解压后**位于 `public/assets/pixel/`，由 `src/render/assets.ts` 统一映射路径：

| 目录 | 内容 | 约定 |
|---|---|---|
| `avatars/` | 20 张武将头像（棋盘 / 备战席 / 商店卡 / 图鉴 / 阵容格） | 1:1，文件名 `<defId>.jpg`（`caocao.png` 为例外），阵营色像素点阵背景：魏蓝紫、蜀红、吴绿、群灰 |
| `portraits/` | 20 张全身立绘 | `<defId>.png`，3:4 竖图；对局结束的「胜利 / 失败立绘展示界面」自动读取，缺图回退占位卡（详见 `portraits/README.md`） |
| `scenes/` | 场景背景 | `battle-bg.jpg`（战斗 16:9）、`board-bg.png`（棋盘 4:5）、`title-bg.png`（标题页 21:9） |
| `emblems/` | 羁绊徽记 | 阵营 `wei/shu/wu/qun` + 职业 `vanguard/strategist/archer`，带底板方形图标 |
| `cards/` | 奇谋 / 奇遇卡面配图 | 文件名 = 强化 / 奇遇 id（如 `hubaoqi.jpg`、`gold_rain.jpg`） |
| `weapons/` | 20 张武器立绘（装备弹窗 / 棋子信息卡展示） | `weapon_角色id.png`，1:1，发布包为 512×512 重采样版；配置 `artStatus: "ready"` |
| `result/` | 结算横幅 | `victory.png`、`defeat.png`（16:9） |

- 游戏内文字（标题、将名、费用、星级等）由 HTML / Canvas 字体渲染，不依赖图片内的文字；缺图时渲染层会回退到程序化绘制
- 素材包为缩短下载时间做过重采样（尺寸见上节），图片内保留 AI 生成内容标识元数据（AIGC 标识，不包含个人信息）
- 战斗特效来自 MIT 协议的 [patch-gg/pixelfx](https://github.com/patch-gg/pixelfx)（固定提交 `5294518`），已内置到 `src/render/pixelfx/` 并保留 `LICENSE`、`NOTICE.md`；仅选用 10 个特效模块，不包含其字体与示例资源
- 线上（`*.github.io`）素材通过 jsDelivr 固定素材标签 `@v1.2.3-assets` + `?v=1.2.3` 版本参数加载，避免分支缓存导致手机端看到旧立绘；本地开发使用 `./assets/pixel`

## 存档与设置

- 存档键：`localStorage['sanguo-chess:profile:v1']`（版本 1；数据损坏或版本不符时自动回退默认值）
- 内容：战绩历史（最近 20 条）、图鉴解锁进度、各武将统计、最佳名次、设置项
- 重置存档：浏览器控制台执行 `localStorage.removeItem('sanguo-chess:profile:v1')` 后刷新页面

## 难度与数值设置

### 难度预设（5 档）

开局前在标题页选择难度，预设同时决定 AI 成长节奏与玩家经济基准：

| 难度 | AI 成长节奏 | 玩家初始金币 | 每回合基础金币增量 | 每回合经验增量 |
|---|---|---|---|---|
| 新手 | 延后 4 回合（AI 偏移 −4） | 12 | +7 | +4 |
| 简单 | 延后 2 回合（−2） | 11 | +6 | +3 |
| 普通（默认） | 标准（0） | 10 | +5 | +2 |
| 困难 | 提前 2 回合（+2） | 9 | +4 | +2 |
| 噩梦 | 提前 4 回合（+4） | 8 | +3 | +1 |

- AI 成长节奏：AI 的等级时刻表与成长计划表整体平移（`src/core/ai.ts` 的 `aiLevel` / `aiEventRound`）
- 普通档数值与旧版完全一致；图鉴奖励（每解锁 5 名武将每局起始金币 +1，最多 +4）在最终初始金币上额外叠加

### 数值设置面板（主菜单 →「数值设置」）

可在开始新游戏前调整玩家侧 3 项核心数值：

| 项目 | 合法范围 | 默认值（普通档预设） |
|---|---|---|
| 玩家初始金币 | 0–100 | 10 |
| 每回合基础金币增量 | 0–50 | 5 |
| 每回合经验增量 | 0–50 | 2 |

- **输入校验**：必须为整数且落在范围内；不合法时「保存并应用」被拒绝并给出明确错误提示（如「玩家初始金币需在 0–100 之间（当前 150）」）
- **恢复默认值**：将输入框恢复为当前难度预设值，并关闭自定义开关（点击「保存并应用」后生效）
- **保存并应用**：写入存档设置（`save.settings.difficulty / customNumbersEnabled / customInitialGold / customIncomePerRound / customXpPerRound`），从下一次「开始游戏 / 每日挑战」的新开局生效

### 覆盖 / 叠加规则

1. **难度预设是基准**：未开启自定义时，玩家与 AI 都使用当前难度预设
2. **自定义逐项覆盖预设（仅玩家）**：开启「启用自定义数值」后，自定义的 3 项数值覆盖当前难度预设的对应项；未开启则完全使用预设
3. **AI 不受自定义影响**：AI 棋手始终使用玩家所选难度的预设数值（初始金币、成长节奏）
4. **不改动已有存档数据**：自定义与难度设置只作用于新开局，不会修改已有的图鉴解锁、战绩历史与统计；旧存档缺少新字段时自动按默认值补齐
5. **结算口径**：每回合玩家金币 = 基础金币增量（自定义或预设）+ 利息 + 连胜/连败奖励 + 胜利奖励 + 额外收入；经验 = 每回合经验增量（自定义或预设）
6. 难度选择、自定义开关、3 项自定义数值与其余设置均保存在同一份本地存档（`sanguo-chess:profile:v1`）中，互不覆盖

## 测试

```bash
npm run test
```

`tests/core/` 下覆盖战斗、装备与战斗特效规则、对局流程、商店 / 经济 / 羁绊 / 强化、存档读写、RNG 与数据完整性（Vitest，node 环境、串行执行）。

## 更新记录

- **v1.2.3**：图鉴新增「装备图鉴」页签（20 件装备立绘、属性、专属效果与演义依据）；已解锁武将点击头像可查看全身立绘与专属装备立绘及效果详情弹窗；优化图鉴页签、卡片与详情弹窗的桌面端与手机端交互；素材版本参数升级至 `1.2.3`
- **v1.2.2**：修复手机端线上立绘缓存问题（固定素材标签 + `?v=` 版本参数）；装备系统改为商店刷新购买（占武将槽、按稀有度定价、限购 1 次、独立装备背包、武器唯一归属，玩家与 AI 初始均不装备）；新增左侧装备背包与智能穿戴；优化一键上阵为按战力择优并按职业与坦度站位；优化桌面端与手机端装备相关 UI 与操作
- **v1.2.1**：同步新版 20 张武将头像与 20 张全身立绘；发布包头像重采样为 512×512、立绘为 768×1024，更新 `assets-pack` 与线上素材
- **v1.2.0**：新增战斗攻击视觉特效——从 `patch-gg/pixelfx`（MIT）选取并内置 10 个像素特效；普攻按职业/角色选择斩击、突刺、鞭击、箭矢或法球；命中与暴击分级表现；关羽、吕布、张角、周瑜、陆逊、黄盖、黄忠等关键技能追加专属特效；起手/命中按攻击前冲峰值同步，支持 2x、暂停、跳过与自动清理，并补充特效规则与生命周期测试
- **v1.1.0**：**武器系统加入**——20 件专属武器与 20 张武器立绘接入，任意角色可装备武器，基础属性与专属效果在战斗中生效；玩家与 AI 默认装备专属武器并可在准备阶段更换；新增装备弹窗、棋子信息卡立绘、自动装备与合成继承；完成多难度平衡模拟与调优，补充装备回归测试
- **v1.0.1**：新增主菜单「新手教程」分步引导（高亮对应按钮，桌面 / 移动端适配，可跳过与重看）；图鉴新增「羁绊效果」「奇遇效果」页签；源码脱敏（CDN 仓库属主改为按页面域名推断，不再硬编码账号）
- **v1.0.0**：首个正式版本（手机端战斗速度条不再遮挡棋盘；README 标注版本号规范）
