import { defineConfig } from 'vitest/config'
import { mdUtf8 } from './scripts/vite-plugins/md-utf8.ts'
import { wasmRebuild } from './scripts/vite-plugins/wasm-rebuild.ts'

export default defineConfig({
  // 相对路径部署：Toy 页面恒跑在 /toy/<slug>/ 子路径，HTML/CSS/JS 资源引用全部相对化
  base: './',
  plugins: [wasmRebuild(), mdUtf8()],
  build: {
    minify: true,
    // dist 直接作 Toy 包：清空旧产物，绝不把已删文件带进发布包
    emptyOutDir: true,
    // Safari 不消费 modulepreload 缓存并误报 "preloaded but not used"，禁用注入
    modulePreload: false,
    rollupOptions: {
      output: {
        // 应用代码总量不大（~150KB），全部内联单 bundle：零碎片零请求开销，
        // 无需分包/提前加载（dev/storage 等低频页也随包，成本可忽略）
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
