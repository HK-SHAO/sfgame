<p align="center"><img src="sfgame-web/public/icon.png" alt="Shaofeng" width="112"></p>

# Shaofeng · 烧风

**English** · [简体中文](README.zh-CN.md) · [Play on Bilibili](https://www.bilibili.com/toy/sf/index.html) · [Watch the game](https://www.bilibili.com/video/BV1RMgW6nE72/)

Guide a paper plane to the flag by shaping the wind. Warm air rises and cold air sinks. A fluid simulation moves the plane, stirs the grass and bends the flags across 30 puzzles in six landscapes.

## Play

Choose **Heat** or **Cold** and tap the landscape. Tap an existing source to remove it. Hold or right-click to place the other kind. Pause to experiment. If you drift out of bounds, the plane takes off again with your layout intact.

Earn one star for reaching every flag, one for meeting the time target and one for collecting all the feathers. Stars accumulate across flights. Your score is flight time plus four seconds per source on the field and one extra second per second skimming the ground.

| Controls | Action |
| --- | --- |
| `1` / `2` | Place heat / cold at the pointer |
| Space or `P` | Pause or resume |
| `R` | Fly again |
| `[` / `]` | Change speed |
| `M` | Toggle sound |
| Ctrl or ⌘ + Z / Shift + Z | Undo / redo a layout change |
| Esc | Close a sheet or return home |

Use the globe on the home screen to switch between English and Simplified Chinese. The game remembers your choice locally. On first visit it follows the first supported browser language and falls back to English. Custom levels retain their author's text.

## Run locally

Use Node.js 26 or newer, pnpm 12.31.0 and the [MoonBit toolchain](https://www.moonbitlang.com/) with `moon` on PATH. From the repository root run

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open the local URL printed by Vite+. No platform account, API key or environment file is required. Use a recent browser with JavaScript, WebGL 2, Web Workers and WebAssembly SIMD.

| Command from the root | Purpose |
| --- | --- |
| `pnpm verify` | Check formatting, lint, types, build, package contents and tests |
| `pnpm --dir sfgame-web levels check` | Check idle flights, recorded routes, time targets and placement tolerance after building |
| `pnpm build` | Compile the MoonBit engine and build the web package |
| `pnpm --dir sfgame-web preview` | Serve the local production build |
| `pnpm --dir sfgame-web toy:doctor` | Inspect the built files locally with Python 3 |

The physics tests run on V8 and, when available on macOS, JavaScriptCore. Set `REQUIRE_JSC=1` to fail if the latter is missing. The Toy publishing commands are separate and can update the live game.

## Host your own copy

Serve the contents of `sfgame-web/dist/` over HTTP or HTTPS. Keep its relative paths and serve WASM as `application/wasm`. Use HTTPS for clipboard features outside localhost. Revalidate the HTML and stable filenames on each deployment. Only fingerprinted files under `assets/` should get long immutable caching.

A standalone deployment stores progress, ghost paths, preferences and unlocks in the browser. A shared URL contains a level ID or encoded custom JSON and may include source positions. Anyone with that link can read them. The game loads the Bilibili SDK on paths containing `/toy/` or with the `?toy` flag. Avoid those on standalone sites. Platform features include cloud progress, leaderboards, engagement checks and QR sharing. Profile display requires a player action.

## Mobile and Toy

The game accounts for cutouts, gesture bars, browser controls and Toy overlays. Rotation updates the camera and touch coordinates together. On [supported hosts](https://www.bilibili.com/opus/1241171666570051585), open **More** to toggle full screen or lock landscape orientation. Choose **Auto-rotate** to release the lock. The music fades out while a host video plays with sound.

Boards 1–4 track levels cleared, time for the first 10 levels, time for the first 20 and total stars, respectively. Cloud saves cover built-in levels only. Sharing and saving a QR code require a tap. If clipboard access fails, select the link in the dialog.

For full releases, put FFmpeg with an AAC encoder on PATH. The build generates a roughly 2.1 MB AAC copy for devices without Ogg/Opus playback. The same music terms apply to both formats. Without FFmpeg the build includes only the original track. Source archives omit both.

## Explore the code

[Lit](https://lit.dev/) renders the interface. Three.js draws the scene and glass. A worker advances the [MoonBit engine](sfgame-web/moon/README.md) in fixed 1/60-second steps. Speed and visual quality do not change the physics step.

- [Module map](sfgame-web/README.md) · [Create levels](sfgame-web/public/skills/level-design/GUIDE.en.md)
- [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · [Release review](REVIEW.md)

## License and assets

The project code is licensed under [Apache-2.0](LICENSE). See [NOTICE](NOTICE) and [third-party notices](sfgame-web/public/licenses.txt) for the engine library, Lit, Three.js, adapted glass shaders and subset font. Preserve these files when distributing builds. The optional Toy tooling under `.agents/skills/toy/` comes from [bilibili/toy](https://github.com/bilibili/toy) and identifies its license as MIT. Its revision is recorded in [skills-lock.json](skills-lock.json).

The background recording **《风息》** may be distributed with Shaofeng only. It is excluded from Apache-2.0 and has no standalone open-source license. Full builds include it when present. Git source archives omit it and still build with sound effects. See [distribution notes](CONTRIBUTING.md#distribution) before publishing a fork.
