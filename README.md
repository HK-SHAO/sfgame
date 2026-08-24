<p align="center">
  <img src="sfgame-web/assets/logo-title.webp" width="220" alt="烧风">
</p>

<h1 align="center">烧风 · Shaofeng</h1>

<p align="center">用温度创造风，护送纸飞机抵达远方。</p>
<p align="center"><i>Create wind with temperature, and carry the paper plane home.</i></p>

<p align="center">
  <a href="https://www.bilibili.com/toy/sf/index.html" target="_blank" rel="noopener noreferrer"><b>▶ 立即试玩 · Play Now</b></a>
  &nbsp;·&nbsp;
  <a href="https://www.bilibili.com/video/BV1RMgW6nE72/" target="_blank" rel="noopener noreferrer"><b>观看视频</b></a>
</p>

## 怎么玩 · How to Play

- 轻点地面放热源，长按放冷源<br>
  <i>Tap to place a hot source, long-press for a cold one.</i>
- 空气遇热上升、遇冷下沉，冷暖之间的压力差就是风<br>
  <i>Warm air rises, cool air sinks — the pressure between them becomes wind.</i>
- 风托起纸飞机，越过山谷、绕过山峰，抵达绿色旗帜即通关<br>
  <i>Your wind lifts the paper plane over valleys and ridges to the green flag.</i>
- 点击已放置的源可随时移除<br>
  <i>Tap a placed source to remove it.</i>
- 没有敌人，没有倒计时——只有风，和你想去的方向<br>
  <i>No enemies, no countdown — just wind, and wherever you want to go.</i>

## 25 段旅程 · 25 Journeys

五个篇章：长风、焚风、烈风、罡风、彩风。
<i>Five chapters: Long Wind, Foehn, Gale, Squall, and Colored Wind.</i>

从第一缕风到越过天堑——燃烧的篝火、顺坡滑落的冷气、摇头的风扇、起伏的潮汐，还有初霜与灼原的极端气候，以及彩风篇里摇曳的气球。
<i>From the first breeze to the great divide — crackling fires, cold air spilling downhill, swaying fans, breathing tides, the extremes of frost and scorching heat, and the swaying balloons of the Colored Wind.</i>

风不是魔法，而是温度的翻译。每一关都是一场可以亲手摆弄的物理小实验。
<i>Wind is not magic; it is temperature, translated. Each level is a small physics experiment you can toy with by hand.</i>

## 氛围 · Atmosphere

暖黄手绘世界，安静的钢琴与风铃。手机、平板、桌面浏览器皆可游玩。
<i>A hand-drawn world of warm cream light, with gentle piano and wind chimes. Playable in any browser on phone, tablet, or desktop.</i>

## 技术栈 · Tech Stack

TypeScript · Lit · WebGL · WASM 数值内核（Moonbit）· Vite · Bun

## MoonBit

数值核心（[`sfgame-web/moon/`](sfgame-web/moon/)，包名 `HK-SHAO/sfengine`）用 **MoonBit**（面向 WASM 的系统语言）编写，编译为单个 WASM 模块：欧拉流体（浮力、MacCormack 平流、GS 投影 + SIMD）、SDF 顶点批、示踪粒子。依赖经 **Mooncakes**（MoonBit 官方包注册中心）管理，仅含标准库 `moonbitlang/core`；`scripts/build-wasm.ts` 在构建时自动产出 `app/wasm/sfengine.wasm`。

详见 [内核 README](sfgame-web/moon/README.md) 与 [Mooncakes 包页](https://mooncakes.io/docs/HK-SHAO/sfengine)。

## 运行 · Run

```sh
bun install
bun run dev
```
