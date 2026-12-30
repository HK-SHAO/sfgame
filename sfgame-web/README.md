# 烧风（sfgame-web）

用温度差创造风：放置热源与冷源，让纸飞机乘风抵达旗帜。
Three.js 场景 + Lit 界面 + MoonBit 编译的 WASM 流体内核（运行在 worker），用 vite-plus 与 pnpm 构建。

```sh
pnpm install
pnpm dev       # 开发：自动编译 wasm，监视 moon/ 变更
pnpm verify    # 格式、规范、类型、构建、全部测试
pnpm build     # 产物到 dist/，任意静态托管可部署
```

需先安装 Node 26 以上与 [MoonBit](https://www.moonbitlang.com) 工具链。运行环境要求 WebGL2 与 WebAssembly，不支持时明示原因。

```
app/core      循环、运动曲线、画质治理、声音、URL 状态
app/game      关卡协议、模拟、星级、影子、进度
app/sim       流体门面、纸飞机、示踪、worker
app/render    Three.js 场景：地形、植被、天幕、风、特效、后处理、液态玻璃
app/ui        界面与控制器
app/dev       ?dev=1 开发者工具
app/toy       B站 Toy 平台适配
moon          数值内核
levels        关卡 JSON 与 schema
scripts       关卡工坊、构建
tests         vitest
```

- 仓库约定与不变量：[`../AGENTS.md`](../AGENTS.md)
- 关卡创作：[`public/skills/level-design/SKILL.md`](public/skills/level-design/SKILL.md)
- 避坑手册：[`../.agents/skills/pitfalls/SKILL.md`](../.agents/skills/pitfalls/SKILL.md)
