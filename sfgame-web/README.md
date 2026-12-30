# Shaofeng web package · 烧风网页端

[Run and deploy](../README.md) · [运行与部署](../README.zh-CN.md) · [Contributing](../CONTRIBUTING.md)

| Directory | Responsibility | 职责 |
| --- | --- | --- |
| `moon/`, `app/wasm/` | Numerical kernels, fixed memory and JS bindings | 流体与示踪内核、静态内存与加载 |
| `app/core/` | Frame clock, quality, motion, sound, locale, storage and URL codecs | 时钟、画质、运动、声音、语言、存储与链接 |
| `app/sim/` | Field views, terrain, bodies, clouds and trails | 场数据、地形、物体、云与尾迹 |
| `app/game/`, `levels/` | Validation, simulation, level text, stars, ghosts and records | 校验、模拟、关卡文案、星级、影子与成绩 |
| `app/worker/` | Fixed steps, message epochs and texture buffers | 固定步进、换关隔离与纹理缓冲 |
| `app/render/` | Three.js scene, interpolation, glass and postprocessing | 场景、插值、玻璃与后处理 |
| `app/ui/`, `app/app.ts` | Lit screens, input, language switching and app composition | 界面、输入、语言切换与应用组装 |
| `app/dev/` | Local tools and clipboard editor | 开发工具与剪贴板编辑器 |
| `app/toy/` | Optional platform adapter, progress sync and boards | 可选平台接入、云档与排名 |
| `scripts/`, `tests/` | Build checks, workshop and regressions | 构建检查、关卡工坊与回归测试 |

The worker owns simulation time. A new level invalidates previous messages. Render playback interpolates snapshots. Input sends world coordinates, and the simulation snaps them to URL precision before storing a source. Translation affects display text only.

模拟时间由 Worker 管理，换关时丢弃上一关的消息。渲染层在快照间插值。输入层传世界坐标，模拟按链接精度钉住落点。语言只影响展示。

[Kernel](moon/README.md) · [Level guide](public/skills/level-design/GUIDE.en.md) · [关卡指南](public/skills/level-design/SKILL.md) · [避坑手册](../.agents/skills/pitfalls/SKILL.md)
