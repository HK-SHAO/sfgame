# Release review · 发布审查

Reviewed the web and MoonBit changes through `02d64b6` and the subsequent mobile and Toy integration on main. This report describes local evidence and outstanding release checks. The review did not publish a Toy update or contact live player accounts.

## Findings and changes

| Area | Finding and resolution | Evidence |
| --- | --- | --- |
| Progress and developer mode | A developer win could be recorded before the platform guard. Developer sessions now have no save key. Changing mode reloads the worker budget. Inline levels cannot use a matching built-in ID for the next-level button, official sharing or score submission. | `levels-resolve.test.ts`, normal and developer wins in Chrome |
| Sharing, undo and placement | A second terrain projection could move an already snapped source by 0.01. Restore valid coordinates without another projection and restore source order after undo. Reject non-finite positions, out-of-world placements and oversized query lists. | `placement.test.ts`, `sources.test.ts`, `state.test.ts`, layout round trips for both routes per built-in level |
| Terrain and physics | The numeric validator accepted doubles that overflowed the float field. Validate the stored float and reject inherited function names. Solver changes preserve the timing constants and reference hashes. | SDF and WASM regressions, MoonBit tests, V8 and JavaScriptCore golden checks |
| Worker, rendering and sound | Late errors could terminate a later level. Match errors by epoch. Cancel held pointers on transitions, release the worker, frame loop, observers and renderer on teardown, and surface fatal failures. Include the theme when deciding if a scene can be reused. Refresh media metadata after a language change. | Loop tests, chapter traversal, simulated WASM load failure and browser smoke checks |
| Cloud records and unlocks | Whole-save writes could overtake startup reads. Read both keys together at startup. Serialize writes and merge each key before saving. Preserve local precision on rounded echoes, remove stale ghosts on faster records and reject invalid star masks. Update route buttons after cloud changes. | `progress.test.ts`, `toy-cloud.test.ts`, `toy-sync.test.ts`, `toy-engage.test.ts` |
| Rankings and host | Short and sparse score lists could qualify for speed boards. Require complete finite segments. Bound read time, retry a rate-limited read once and keep writes free of automatic retries. The platform adapter declares only the APIs it consumes. | `toy-rank.test.ts`, `toy-sdk.test.ts`, simulated host views |
| UI and localization | English and Simplified Chinese include all built-in levels, hints, results, accessible labels, secondary pages, diagnostics, editing controls and release notes. Save IDs and custom text stay stable. Limit the migration notice to the original site. | `localization.test.ts`, title glyph check, portrait and landscape screenshots, pointer placement and removal |
| Responsive layout | The page host added its padding to a full viewport height. At 1024×544, the bottom edge extended about 15 CSS pixels past the viewport. Include hosts in border-box sizing, share the safe frame and scroll region, and keep sheet actions outside that region. Use two columns for wide About pages and short results. Reserve space for the HUD menu and developer panel. Apply the new framing on rotation while keeping camera motion relative to it. | Chrome pointer checks, expanded disclosures, short windows, portrait and landscape, simulated display insets |
| Build and open source | Add runtime notices to distributions, check output shape and text-control restrictions, separate the music terms, and exclude the recording from source archives. CI covers Linux and macOS with explicit Node and pnpm setup. | `scripts/check-dist.ts`, architecture tests, Toy local doctor, frozen-lockfile installation |

## Performance and interaction · 性能与交互

The baseline is the local production build immediately before this optimization pass. Tests ran on an Apple M4. Results describe this machine and these scenes. The simulator still advances in fixed 1/60 s steps.

### Active fluid solver

To compare builds, save the earlier `sfgame-web/app/wasm/sfengine.wasm` outside the checkout. In `sfgame-web`, build the new kernel with `node scripts/build-wasm.ts --force` and run `node scripts/compare-kernels.ts /path/to/baseline.wasm`. The harness compares both velocity components and temperature byte for byte after each step, then alternates execution order over nine batches of 90 steps. Each scene includes terrain, wind, ambient heat, two opposing temperature sources and a fan. All 880 checked steps matched. Times below are median batch costs per step in Node, excluding comparisons and rendering.

| Grid | Earlier | Current | Reduction |
| --- | ---: | ---: | ---: |
| 96 × 66 | 0.406 ms | 0.374 ms | 7.8% |
| 127 × 80 | 0.665 ms | 0.557 ms | 16.2% |
| 256 × 160 | 2.424 ms | 2.017 ms | 16.8% |
| 73 × 53 | 0.253 ms | 0.229 ms | 9.4% |

Velocity and temperature now share advection coordinates. The solver plans SIMD pairs when terrain changes. The first disturbance ends the idle shortcut until reset, so removing a source preserves residual flow. The idle path still samples ambient wind.

### Display and controls

- For a 96 × 66 field, each worker frame carries 108,544 bytes of field and tracer textures, down from 191,744 bytes (−43.4%). This count excludes snapshots and commands. The 400 tracers keep their full simulation state. Only the displayed trail coordinates are rounded, with at most 1/32768 world unit of error per axis.
- Glass uses a quarter-size blur surface on each axis and seven filtered samples per direction. This changes the frost sampling, with the same nominal 10 CSS pixel radius. Geometry shares repeated vertices. The HUD updates its clock separately from the action buttons.
- A level with a placement hint displays it immediately, removing the 2.8 s title delay. Help reflects the available sources and explains the time cost. A completed chapter offers a replay within that chapter. Pointer checks covered placement, removal, pause, sound, help and rotation in light and dark scenes. Both missing WebGL and failed WASM loads reached the fallback screen.

### Browser measurements

In Chrome on macOS (Metal), one page ran each production worker against the same first level. Each worker received one step per message and the previous buffers back. Timings include the round trip, physics, snapshot and texture packing. After one warm-up batch, the two workers alternated order across eight batches of 240 steps each. The table shows median milliseconds per round trip without a renderer.

| First level | Earlier | Current | Reduction |
| --- | ---: | ---: | ---: |
| No sources yet | 0.615 | 0.099 | 84% |
| One heat source at (53, 34) | 0.652 | 0.496 | 24% |

For the full game, separate Chrome runs alternated versions in ABBA order. At 1024 × 544 with one source, all four runs had a median frame interval of 16.7 ms. On the 1920 × 1080 title screen at device scale factor 2, two runs per version recorded 61 and 23 frame intervals above 24 ms respectively across 100 measured frames per version. Each run discarded the first 45 frames. An earlier series on the same display settings had no long frames in either version. Device load varied substantially. Treat these as short observations. They establish neither a universal frame rate gain nor a phone battery life gain.

With a warm cache and a single Chrome session, six navigations per version to the first level showed median time to the first default-framebuffer draw call of 182.5 ms and 177.5 ms. This measures submission to WebGL. It excludes display latency. Pointer-up to worker acknowledgement remained around 3 ms at the median in a separate placement and removal check. Cold starts and individual interactions were more variable.

同一台 M4 上，首关尚未放源时，模拟线程单步往返中位耗时降低约 84%。有一个热源时降低约 24%。两项都包含纹理打包与消息往返，不含绘制。四组有扰动的内核测试逐步对照了速度和温度，880 步完全一致。轨迹定点量化只影响显示。高分屏长帧次数受机器负载影响明显，手机持续运行的帧率、发热和耗电还需实测。

## Local verification

- Node 26.15.1, pnpm 12.31.0 and MoonBit 0.1.20260920 on macOS. Forced a fresh WASM build. The public MoonBit interface did not change.
- `pnpm verify` covers TypeScript, formatting, lint, production packaging, 12 MoonBit tests, 200 Vitest tests and 5 JavaScriptCore golden comparisons.
- `pnpm --dir sfgame-web levels check` covered 30 levels. The lowest measured route tolerance was 75%, the existing acceptance threshold. The workshop uses finite flight windows.
- Desktop Chrome exercised language changes and persistence, chapter changes, a locked level, pause, help, placement and removal, a complete flight and a developer win. Viewports included 320×568, 360×760, 568×320, 740×360 and 980×600. Additional checks used reduced motion, a mock Toy host and a failed WASM request.
- The production dependency audit reported no known vulnerabilities at review time. A local pattern scan of tracked files checked for common credential formats. Neither check guarantees the absence of issues.

## Mobile and Toy checks · 移动端与宿主

The [Toy FAQ](https://www.bilibili.com/opus/1241171666570051585) and [runtime SDK](https://s1.hdslb.com/bfs/seed/toy/app/sdk/toy-sdk.js) informed the adapter. The game observes container and player state. It never changes video playback, requests recording permissions or submits developer scores. Calls to save images, share and switch display modes follow a player action. Unsupported methods leave the browser controls and local progress available.

| Check | Local evidence |
| --- | --- |
| Rotation and safe areas | Browser runs with injected Toy responses and asymmetric insets at 320×568, 568×320, 740×360, 844×390, 1024×544 and 390×844. Checked the menu, help, flight controls, sharing, leaderboard and About page. Camera projection tests cover three rotations. With simulated system and host insets at 1024×544, About fits without scrolling in Chinese Chrome and English WebKit. |
| iOS Simulator | On an iPhone 17 Pro simulator running iOS 27.2, checked Safari’s landscape About page and a local WKWebView displaying level 26 in both orientations. Insets measured 62 and 34 CSS pixels at the top and bottom in portrait, and 62 pixels on each side with 20 at the bottom in landscape. The first cold launch showed a blank view during startup. Subsequent launches rendered the scene. The web page now displays a launch screen until the first draw and offers reload after 12 seconds. This cannot cover the native wait before the HTML loads. Simulator timings do not predict device performance. |
| Input timing | Firefox received a pause tap before the first snapshot. Queuing the toggle on the worker preserves the tap. Chrome and WebKit checks held back WASM, paused at zero, toggled twice and resumed. |
| Interrupted rendering | Chrome and WebKit ran with floating-point render-target extensions disabled. Simulated page hiding and WebGL context loss stopped the game clock. Rendering resumed after restoration and rotation. The first draw waits for integer tracer data. |
| Sound and sharing | Simulated missing Ogg support selected the AAC track. Mocked video events covered mute changes and a late initial response. Mocked album and share calls used a placeholder QR image. Blocked sharing and clipboard access exposed a selectable link. |
| Platform data | Tests cover stale container reads, subscriber cleanup, bounded rate-limit retries, album support detection, malformed rank rows, list caching and serialized submissions. Board 4 counts stars. Boards 1–3 retain their scoring rules. |

## Before public release

1. Run the hosted CI jobs on the intended revision. The upstream MoonBit installer is not pinned, and the compiler warns that its SIMD API is experimental. Review toolchain changes against the existing goldens.
2. Exercise real iOS Safari and Android WebViews, especially audio interruptions, touch holds, rotation, thermal throttling and context loss. Desktop viewport emulation and JavaScriptCore checks cover only part of this.
3. Check cloud reads, authorization, offline recovery, account changes, ranking submission and sharing inside an authorized Toy environment. Verify board 4, QR scanning, album permission prompts and the player audio handoff. The client serializes writes per session. Concurrent devices can still overwrite a whole cloud value. Local scores remain client-controlled.
4. Keep stable public filenames for documentation and attribution. The Toy doctor flags these names for cache review. Configure revalidation. Retain the music exception in complete game builds.

## 中文结论

本机完成了分层、构建、物理基线、关卡、存档与平台适配检查。修复了开发局污染正式成绩、斜坡布源二次投影、撤销后注热顺序变化、云档回读精度丢失、速通区段缺项、换关后旧线程错误和主题缓存等问题。中文、英文都使用同一份关卡数据与存档协议。

安全区按每一侧的最大遮挡计算，旋转后相机和触点共用新视窗。已用模拟宿主验证横竖屏、榜单、分享、后台暂停与图形上下文恢复。另在 iPhone 17 Pro 模拟器检查了 Safari 横屏页面和 WKWebView 的横竖屏游戏。首次冷启动出现过白屏等待，后续正常显示。网页现已增加首帧前的启动提示，超过 12 秒可重新加载。宿主尚未加载网页时不受此提示覆盖。真实相册权限、扫码结果和站内视频音频切换仍需在客户端确认。

发布前仍需在实际托管的 CI、手机浏览器及获授权的 Toy 环境中验收。特别关注触摸与音频中断、跨设备并发写入、授权与上榜。当前审查没有线上发布，也没有重写历史成绩或物理基线。
