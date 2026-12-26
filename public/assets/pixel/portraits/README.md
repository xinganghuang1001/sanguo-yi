# 角色立绘目录（portraits）

对局结束的「胜利 / 失败」展示界面会读取本目录的立绘，展示对局终局时玩家棋盘上上场的角色。

## 文件命名

```
public/assets/pixel/portraits/<defId>.png
```

- 格式：PNG（透明或不透明均可，界面会按封面裁切 `object-fit: cover`）。
- 建议尺寸：3:4 竖图，例如 **384×512** 或 **768×1024**。
- 图片不存在或加载失败时，界面自动回退为程序化占位卡（阵营色底 + 角色名首字 + 星级 + 费用），补图后刷新即生效，无需改代码。

## 20 个武将的 defId 对照

| defId | 武将 | defId | 武将 |
|---|---|---|---|
| `caoren` | 曹仁 | `ganning` | 甘宁 |
| `yuejin` | 乐进 | `sunshangxiang` | 孙尚香 |
| `zhanghe` | 张郃 | `huanggai` | 黄盖 |
| `zhangliao` | 张辽 | `zhouyu` | 周瑜 |
| `caocao` | 曹操 | `luxun` | 陆逊 |
| `zhangfei` | 张飞 | `gongsunzan` | 公孙瓒 |
| `liubei` | 刘备 | `dongzhuo` | 董卓 |
| `huangzhong` | 黄忠 | `diaochan` | 貂蝉 |
| `guanyu` | 关羽 | `zhangjiao` | 张角 |
| `zhugeliang` | 诸葛亮 | `lvbu` | 吕布 |

## 示例

```
public/assets/pixel/portraits/lvbu.png
public/assets/pixel/portraits/zhugeliang.png
public/assets/pixel/portraits/caocao.png
```

路径映射在 `src/render/assets.ts` 的 `portraitUrl(defId)`，展示逻辑在 `src/render/ui.ts` 的 `portraitScreenHtml()`。
