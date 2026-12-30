# Contributing to Shaofeng

[English README](README.md) · [中文说明](README.zh-CN.md) · [中文工程约定](AGENTS.md)

Small fixes, translations, accessible layouts and reproducible level designs are welcome. For game behavior changes, describe what a player sees, the browser and device, and a minimal layout that demonstrates it. Remove account information and private custom levels from screenshots and links.

## Development

Use Node 26+, the pnpm version in the root manifest and MoonBit. Starting from a clean checkout, run `pnpm install --frozen-lockfile`, then `pnpm dev`. Use `pnpm --dir sfgame-web preview` after building to inspect production assets. Keep secrets and local configuration out of source control.

- Use English identifiers, CLI output and new test names. Keep project-specific explanatory comments in Chinese, consistent with [AGENTS.md](AGENTS.md). Keep UI files free of comments.
- Keep layers acyclic. Only rendering imports Three.js. Simulation and game rules stay independent of the DOM. Explain any change to the dependency allowlist.
- Add paired UI messages in [messages.ts](sfgame-web/app/ui/messages.ts). Keep full sentences together so each language controls word order. Include labels for screen readers, loading and failure states. Add both languages to release notes.
- Add built-in English names, hints and win text in [level-copy.ts](sfgame-web/app/game/level-copy.ts). The original JSON defines Chinese text and level identity. Never translate saved keys or user-authored content. Register new fixed Chinese title glyphs in `scripts/title-glyphs.ts` and regenerate the subset with `pnpm font <ttf>` from the web package.
- For levels, follow the [English guide](sfgame-web/public/skills/level-design/GUIDE.en.md) or [中文指南](sfgame-web/public/skills/level-design/SKILL.md). Register a unique slug in the chapter list. Keep reference solutions in `scripts/solutions.ts` only.
- Keep deterministic math changes separate. Explain any physical change before updating a golden value. Preserve the fixed time step, URL coordinate precision, star masks and the first-10 and first-20 leaderboard ranges.

## Before opening a pull request

1. Run `pnpm verify`. Use a macOS run with `REQUIRE_JSC=1` for changes touching simulation or WASM. Run `moon fmt --check` and `moon info` in `sfgame-web/moon` and review any changes to the generated interface.
2. Run `pnpm --dir sfgame-web levels check` after the build. Check the console for invalid layouts, idle wins and fragile routes.
3. For visual changes, inspect both languages in portrait and landscape, in light and dark chapters. Use actual pointer events to place and remove sources. Check keyboard focus, reduced motion, long names and safe areas.
4. Include the reason for the change, relevant tests and any remaining risks in the pull request. Contribute only material you have permission to share. Identify third-party sources and license terms in the same change.

## Distribution

The code license is [Apache-2.0](LICENSE). Retain [NOTICE](NOTICE) and [third-party notices](sfgame-web/public/licenses.txt). The web build checks these files and preserves their names for static hosting. Refresh notices when upgrading dependencies, the font or MoonBit core. The host SDK is loaded by the platform adapter. The declarations in this repository describe only the subset used by the game.

**Music exception.** The recording 《风息》 in `sfgame-web/assets/bgm-main.ogg` may be distributed with the Shaofeng game. Its inclusion grants no standalone open-source music license. Git source archives exclude the recording via `.gitattributes`. A checkout that contains it produces the full game. An archive without it builds with sound effects only. Do not assume that excluding a file from an archive removes it from repository history.

```sh
git archive --format=tar.gz --prefix=shaofeng/ -o shaofeng-source.tar.gz HEAD
```

This command exports the committed revision. Verify the extracted archive with a fresh install before release. For a web release, package the contents of `sfgame-web/dist/` with `index.html` at the archive root. Run `pnpm --dir sfgame-web toy:doctor` before a Toy release. The Toy preview and update commands contact the platform and must be run only by an authorized maintainer intending to publish.

## 中文速查

提交前请阅读 [AGENTS.md](AGENTS.md)，运行 `pnpm verify` 与 `pnpm --dir sfgame-web levels check`。新增文案同时补中文、英文及无障碍标签。改画面时亲测横竖屏、明暗主题与真实点击。关卡解法只放在离线脚本里。请说明改动目的、验证方法与尚未验证的部分。

分发时保留项目及第三方声明。《风息》只允许随《烧风》分发，不能作为开源音乐单独发布。上面的 Git 归档命令只导出已提交版本，自动排除录音。网页发布包从 `dist/` 内部打包，确保首页位于包根目录。
