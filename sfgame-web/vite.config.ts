import { readFileSync } from 'node:fs'
import { defineConfig, lazyPlugins } from 'vite-plus'
import { mdUtf8 } from './scripts/vite-plugins/md-utf8.ts'
import { noTextField } from './scripts/vite-plugins/no-text-field.ts'
import { wasmRebuild } from './scripts/vite-plugins/wasm-rebuild.ts'

export default defineConfig({
  // Toy 页面跑在 /toy/<slug>/ 子路径
  base: './',
  plugins: lazyPlugins(() => [
    wasmRebuild(),
    mdUtf8(),
    noTextField(),
    {
      name: 'distribution-notices',
      apply: 'build',
      generateBundle() {
        for (const name of ['LICENSE', 'NOTICE']) {
          this.emitFile({
            type: 'asset',
            fileName: name + '.txt',
            source: readFileSync(new URL('../' + name, import.meta.url), 'utf8'),
          })
        }
      },
    },
  ]),
  build: {
    minify: true,
    emptyOutDir: true,
    // Safari 不用 modulepreload 缓存且会误报
    modulePreload: false,
    chunkSizeWarningLimit: 1000,
    rollupOptions: {
      output: {
        // Toy 宿主逐文件回源，碎片越多首开越慢
        codeSplitting: false,
      },
    },
  },
  test: {
    include: ['tests/**/*.test.ts'],
    setupFiles: ['tests/setup.ts'],
    // CI runner 算力约为本地 1/17，长循环模拟测试需要更宽裕的时限
    testTimeout: 30000,
  },
})
