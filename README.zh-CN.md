<p align="center"><img src="sfgame-web/public/icon.png" alt="烧风" width="112"></p>

# 烧风 · Shaofeng

**简体中文** · [English](README.md) · [在 B 站试玩](https://www.bilibili.com/toy/sf/index.html) · [观看游戏视频](https://www.bilibili.com/video/BV1RMgW6nE72/)

放置热源与冷源，送纸飞机飞到旗帜旁。热空气上升，冷空气下沉。六篇三十关里，托起飞机的气流也吹动草叶和旗帜。

## 怎么玩

在底部选「热源」或「冷源」，点空地放下，点已放的源拿走。长按或右键放另一种。暂停时也能摆放。飞机飞出画面会自动重飞，布源保留。

抵达全部旗帜、在标准时间内到达、集齐光羽各得一星，可以分几次飞。总用时为飞行时间加罚时。场上每个源加 4 秒，每贴地飞行 1 秒再加 1 秒。

| 按键 | 操作 |
| --- | --- |
| `1` / `2` | 在光标处放热源 / 冷源 |
| 空格或 `P` | 暂停或继续 |
| `R` | 重飞 |
| `[` / `]` | 调整速度 |
| `M` | 切换声音 |
| Ctrl 或 ⌘ + Z / Shift + Z | 撤销 / 重做摆放 |
| Esc | 关闭弹窗或回主页 |

点主页的地球图标可在简体中文和英文间切换，本机会记住选择。首次打开时按浏览器偏好选择首个支持的语言，未匹配时使用英文。自制关卡保留作者原文。

## 本地运行

准备 Node.js 26 或更高版本、pnpm 12.31.0 与 [MoonBit 工具链](https://www.moonbitlang.com/)，确保命令行能运行 `moon`。在仓库根目录执行

```sh
pnpm install --frozen-lockfile
pnpm dev
```

打开 Vite+ 打印的本地地址。无需平台账号、密钥或环境文件。浏览器需支持 JavaScript、WebGL 2、Web Worker 和 WebAssembly SIMD。

| 在仓库根目录执行 | 用途 |
| --- | --- |
| `pnpm verify` | 检查格式、规范、类型、构建、产物和测试 |
| `pnpm --dir sfgame-web levels check` | 构建后验证零操作、登记航线、标准时间与落点容差 |
| `pnpm build` | 编译 MoonBit 内核并构建网页 |
| `pnpm --dir sfgame-web preview` | 在本机预览生产包 |
| `pnpm --dir sfgame-web toy:doctor` | 用 Python 3 在本机检查 Toy 包 |

物理基线会在 V8 和装有 JavaScriptCore 的 macOS 上校验。设置 `REQUIRE_JSC=1` 后，缺少 JavaScriptCore 会让检查失败。Toy 发布命令会影响线上游戏，请与本地预览区分。

## 自行部署与数据

用 HTTP 或 HTTPS 托管 `sfgame-web/dist/` 的完整内容，保持相对路径。WASM 的媒体类型应为 `application/wasm`。公网部署使用 HTTPS，便于复制链接。每次部署都应重新验证 HTML 和固定文件名的缓存，只有 `assets/` 下带内容指纹的资源适合长期缓存。

独立部署时，进度、最佳航线、偏好和解锁记录保存在浏览器里。分享链接包含关卡编号或编码后的自制关卡，也可能包含布源坐标，拿到链接的人都能读取。路径包含 `/toy/` 或带 `?toy` 时会加载 B 站 SDK。独立部署请避开这两个条件。平台功能包括云档、排行榜、互动查询和二维码分享。展示玩家资料需本人点击。

## 手机与 Toy

游戏会为刘海、手势条、浏览器工具栏和 Toy 控件预留空间，旋转时同步更新画面和触点。在支持的宿主中，点「更多」可切换全屏或锁定横屏，再点「跟随系统旋转」恢复。功能取决于[宿主版本与能力](https://www.bilibili.com/opus/1241171666570051585)。视频有声播放时，游戏会暂时淡出背景音乐。

过关数、前 10 关速通、前 20 关速通和星星分别使用榜单 1 至 4。云档只包含内置关卡。点分享或保存二维码才会调用对应的系统功能。复制受限时可以手动选中链接。

完整发布构建建议在 PATH 中提供 FFmpeg 和 AAC 编码器。构建脚本会从原录音生成约 2.1 MB 的 AAC 副本，供不支持 Ogg/Opus 的设备使用，授权范围相同。没有 FFmpeg 时只打包原录音。两种录音都不进入源码归档。

## 参与开发

Lit 负责界面，Three.js 绘制场景与玻璃。Worker 以固定 1/60 秒步长驱动 [MoonBit 内核](sfgame-web/moon/README.md)。倍速与画质不会改变模拟步长。

- [模块地图](sfgame-web/README.md) · [关卡创作指南](sfgame-web/public/skills/level-design/SKILL.md) · [工程约定](AGENTS.md)
- [贡献指南](CONTRIBUTING.md) · [安全反馈](SECURITY.md) · [发布审查](REVIEW.md)

## 许可与资源

项目代码沿用 [Apache-2.0](LICENSE)。引擎标准库、Lit、Three.js、玻璃着色器移植与字体子集的署名及许可见 [NOTICE](NOTICE) 和[第三方声明](sfgame-web/public/licenses.txt)。分发构建产物时请保留这些文件。`.agents/skills/toy/` 来自 [bilibili/toy](https://github.com/bilibili/toy)，其说明标注为 MIT，版本见 [skills-lock.json](skills-lock.json)。

背景音乐**《风息》仅可随《烧风》游戏分发**，不适用 Apache-2.0，不单独授予开源许可。完整工程构建会带上音乐，Git 源码归档不含录音，仍可构建并使用游戏音效。公开分发前请阅读[分发说明](CONTRIBUTING.md#distribution)。
