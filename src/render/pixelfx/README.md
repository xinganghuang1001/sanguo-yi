# pixelfx 内置特效模块

- 来源：https://github.com/patch-gg/pixelfx
- 固定提交：`5294518ce7c72e48b6100a744596e0acf57f2826`
- 授权：MIT（见同目录 `LICENSE`、`NOTICE.md`，保留原作者 Patch、Hugo Duprez 及 Hollow Crown 的声明）
- 说明：仅复制本项目战斗回放使用的核心运行时与 10 个特效模块；未复制字体、示例图、导出工具或未使用特效。
- 核心入口 `core/index.js` 为裁剪后的导出集合，移除了未使用的角色绑定、场景与导出工具入口。

## 选用特效

| 游戏内键 | pixelfx 模块 | 用途 |
|---|---|---|
| `slash` | `melee/sword-slash` | 猛将默认普攻起手 |
| `thrust` | `melee/thrust` | 张飞 / 张辽 / 吕布普攻起手 |
| `whip` | `melee/whip-crack` | 黄盖普攻起手 |
| `heavyCleave` | `melee/heavy-cleave` | 关羽 / 吕布关键技能 |
| `hitSpark` | `impacts/hit-spark` | 普攻命中 |
| `critHit` | `impacts/crit-hit` | 暴击命中 |
| `arrow` | `projectiles/arrow` | 弓弩普攻飞行 |
| `fireball` | `fire/fireball` | 军师普攻法球（按阵营换色） |
| `fireRing` | `fire/fire-ring` | 周瑜 / 陆逊 / 黄盖火焰技能 |
| `zapHit` | `lightning/zap-hit` | 张角雷电技能 / 命中 |
