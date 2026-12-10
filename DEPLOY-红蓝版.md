# 本地部署说明（红蓝眼镜版）

本项目为 [cjy20040604-hub/eyes-training](https://github.com/cjy20040604-hub/eyes-training)（MIT 许可）的本地副本，
已把默认镜片从「红青 red-cyan」改为「红蓝 red-blue」，并把合成方式改成与印刷红蓝图卡一致的「亮场暗像」。

## 启动

```bash
cd eyes-training
npm run dev        # 开发模式，浏览器打开终端里给出的地址（默认 http://localhost:5173）
```

打包成静态文件后本地预览：

```bash
npm run build
npm run preview
```

依赖已安装完毕，无需重复 `npm install`。若需重装，请把缓存指向非系统盘：

```bash
npm install --cache ../.npm-cache
```

## 第二版改动：合成模型（2026-11-10）

第一版只把通道从红青换成红蓝，RGB 数值已经对（`#FF0000` / `#0000FF`），但**观感仍与参考图卡不一致**。
原因是合成方向不同：参考卡是「品红亮场 + 深色目标」，而原项目是「黑底 + 亮色目标」。

对纯蓝滤片来说这是硬伤：蓝色窄带在显示端的亮度只有红色的零头，黑底亮像时蓝眼画面比红眼暗一个量级，
大脑会直接倾向把暗的那只眼抑制掉。参考卡用满亮度品红场，让两只眼都工作在各自通道的峰值上，
目标则以「同深度黑洞」的形式出现，两眼对比度完全一致。

所以新增了 `polarity`（合成方式），默认 `field`：

| 模式                        | 公式（每眼通道色 C，层亮度 L）        | 观感                   |
| --------------------------- | ------------------------------------- | ---------------------- |
| `field`（默认，对应参考卡） | `out = C_左·(1−L_左) + C_右·(1−L_右)` | 品红底，目标是深色剪影 |
| `additive`（原行为）        | `out = bg + C_左·L_左 + C_右·L_右`    | 黑底，目标是亮色       |

实测输出（真实浏览器，取像素值）：`field` 模式下空场 = `#FF00FF`、左眼层内容 = `#0000FF`、
右眼层内容 = `#FF0000`，与你提供的参考图完全一致；`additive` 模式行为未变。

| 文件                                             | 改动                                                                                              |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| `src/engine/renderer/types.ts`                   | 新增 `Polarity`、`DEFAULT_POLARITY='field'`、`channelRgb()`；`channelColor()` 改为按峰值缩放      |
| `src/engine/renderer/Canvas2dAnaglyphBackend.ts` | 实现 `field` 合成（白场 → `difference` 挖空 → `multiply` 上色 → `lighter` 叠加）                  |
| `src/engine/renderer/WebglAnaglyphBackend.ts`    | 着色器新增 `u_field`、`u_contrastLeft/Right`；`field` 下对比度作用于挖空深度而非场的亮度          |
| `src/data/schema.ts`                             | 校准档案新增 `polarity`（`field` / `additive`，默认 `field`）；旧档案读取时自动补默认值，无需迁移 |
| `src/safety/TrainingCanvas.tsx`                  | 训练渲染传递档案里的 `polarity`                                                                   |
| `src/calibration/stimuli.ts`                     | 新增 `redBlueCheckStimulus()`：按参考卡布局画出「一蓝一红两只帆船」                               |
| `src/calibration/Wizard.tsx`                     | 眼镜步骤新增「配色自检」：合成方式切换、帆船自检画布、以及视野底色 / 目标颜色的十六进制读数       |
| `src/calibration/QuickStart.tsx`                 | 快速校准落盘 `polarity`；A/B 判定画布固定用 `additive`（该题问的是「哪个亮」）                    |

**校准里的诊断画面（A/B、Worth 4 点、偏移、对比度平衡）仍然固定 `additive`**，因为这些问题都是问
「哪个更亮 / 看到几个点 / 什么颜色」，用亮场暗像会改变题意。只有训练会话和「配色自检」用你选的模式。

## 第一版改动：红蓝通道（2026-11-10）

| 文件                                          | 改动                                                                                                                        |
| --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `src/engine/renderer/types.ts`                | 通道类型扩展为 `red / blue / cyan`；默认映射改为 `left=red, right=blue`；新增 `redEyeOf()`、`partnerChannelOf()` 等辅助函数 |
| `src/engine/renderer/WebglAnaglyphBackend.ts` | `unitColor()` 同步支持蓝色通道                                                                                              |
| `src/data/schema.ts`                          | `channelNameSchema` 增加 `'blue'`（保留 `'cyan'` 以兼容旧校准档案，不需要升级数据库版本）                                   |
| `src/calibration/stimuli.ts`                  | 「红片眼 / 另一色通道眼」改为中性命名，不再把青色写死；Worth 4 点判读改用 `redEyeOf()`                                      |
| `src/calibration/QuickStart.tsx`              | 新增「镜片类型」选择（红蓝 / 红青），A/B 判读按所选镜片配对通道                                                             |
| `src/calibration/Wizard.tsx`                  | 同上；测试画布固定 A=红、B=所选配对色，选择 A/B 时画面不再自行翻转                                                          |
| `src/i18n/zh-Hans.json`、`en.json`            | 界面文案「红青」统一改为「红蓝」，新增 `calibration.lens.*` 与 `calibration.palette.*` 文案                                 |

## 关于红蓝与红青

`red-cyan` 的青色滤镜同时透过绿光和蓝光；`red-blue` 的蓝色滤镜只透过蓝光。
两者用同一套通道参数时，会损失亮度或分离度，所以做了区分，而不是简单改名。

若要切回红青：进入「校准」，在眼镜步骤把「镜片类型」改为红青即可，无需改代码。
若想改代码里的默认值，只需修改 `src/engine/renderer/types.ts` 中 `DEFAULT_CHANNEL_MAP` 的 `right.channel`。

合成方式同理：在校准 → 眼镜步骤的「画面合成方式」里随时切换，或改 `DEFAULT_POLARITY`。

## 顺手可调的三个参数

1. **觉得品红场太亮**：眼镜步骤的「右眼通道增益」滑到 0.6–0.8。`field` 模式下增益调的是场的亮度，
   目标仍是纯黑，对比度不变，只是整体不那么刺眼。
2. **有彩色重影**：遮住左眼，若右眼仍能看到左眼的图案，继续降低对应通道的增益，直到它几乎消失。
3. **背景灰度**这一项只在「黑底亮像」下生效；「亮场暗像」的底色由两种镜片色场叠加而来。

## 使用前的三个要点

1. **校准必须认真做**。屏幕像素密度、观看距离、眼镜通道映射与串扰，决定后面棱镜度和立体视阈值是否可信。
2. **显示器设置**：关闭夜间模式、护眼模式、自动亮度与 HDR 动态调节，保持 sRGB。色彩被系统改动后，滤光片分离会失效。
3. **屏幕不小于 10 寸**，不要用手机。单次 15–20 分钟，每天 1–2 次，短而频优于一次长时间。

出现头痛、恶心或复视持续不退时立即停止。

## 免责

本项目自述为「个人与教育用途工具，非医疗器械」，其中的数字不是临床测量。
本副本仅修改了滤光通道、合成方式与界面文案，未改动任何训练算法、安全限幅与光敏防护逻辑。
