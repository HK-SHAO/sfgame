<p align="center">
  <img src="sfgame-web/public/icon.png" width="128" alt="烧风">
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

- 在底部选热源或冷源，点一下就放；长按放另一种<br>
  <i>Pick hot or cold at the bottom and tap to place it; long-press places the other kind.</i>
- 空气遇热上升、遇冷下沉，冷暖之间的压力差就是风<br>
  <i>Warm air rises, cool air sinks — the pressure between them becomes wind.</i>
- 风托起纸飞机，越过山谷、绕过山峰，抵达旗帜即通关<br>
  <i>Your wind lifts the paper plane over valleys and ridges to the flag.</i>
- 点击已放置的源可随时移除<br>
  <i>Tap a placed source to remove it.</i>
- 每关三颗星：抵达、在标准时间内抵达、集齐光羽，可以分几次飞<br>
  <i>Three stars per level: arrive, beat the par time, gather every feather — across as many flights as you like.</i>
- 没有敌人，没有倒计时——只有风，和你想去的方向<br>
  <i>No enemies, no countdown — just wind, and wherever you want to go.</i>

## 30 段旅程 · 30 Journeys

六个篇章，六种风光：长风的晨野、焚风的赤原、烈风的霜原、罡风的夜空浮屿、彩风的糖果丘陵、星风的极光之海。
<i>Six chapters, six skies: dawn meadows, ember mesas, frostlands, floating isles by night, candy hills, and an aurora sea among the stars.</i>

篝火、滑落山坡的冷气、摇头的风扇、起伏的潮汐、叩开门扉的气球、把你弹向远方的风环——风不是魔法，而是温度的翻译，每一关都是一场可以亲手摆弄的物理小实验。
<i>Campfires, cold air spilling downhill, swaying fans, breathing tides, balloons that guard the gate, rings that fling you onward. Wind is not magic; it is temperature, translated.</i>

## 氛围 · Atmosphere

折纸般的立体世界，安静的钢琴与风铃。草叶、旗帜、热浪都随真实模拟的气流而动，界面是一层会折射风景的玻璃。手机、平板、桌面浏览器皆可游玩。
<i>A papercraft world with gentle piano and wind chimes, where grass, flags and heat haze all move with the simulated air, seen through an interface of refracting glass. Playable in any modern browser on phone, tablet, or desktop.</i>

## 技术栈 · Tech Stack

TypeScript · Three.js · Lit · WASM 数值内核（MoonBit）· Vite+ · pnpm

## MoonBit

数值核心（[`sfgame-web/moon/`](sfgame-web/moon/)，包名 `HK-SHAO/sfengine`）用 **MoonBit** 编写，编译为单个 WASM 模块：欧拉流体（浮力、MacCormack 平流、GS 投影 + SIMD）与示踪粒子。依赖经 **Mooncakes** 管理，仅含标准库 `moonbitlang/core`；`scripts/build-wasm.ts` 在构建时自动产出 `app/wasm/sfengine.wasm`。

详见 [内核 README](sfgame-web/moon/README.md) 与 [Mooncakes 包页](https://mooncakes.io/docs/HK-SHAO/sfengine)。

## 运行 · Run

需要 Node 26 以上与 [MoonBit](https://www.moonbitlang.com) 工具链。
<i>Requires Node 26+ and the MoonBit toolchain.</i>

```sh
pnpm install
pnpm dev
```
