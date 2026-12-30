import { defineConfig } from 'vite-plus'

export default defineConfig({
  fmt: {
    singleQuote: true,
    semi: false,
    printWidth: 120,
    ignorePatterns: ['**/*.md', '**/toy-sdk.d.ts', '**/levels/*.json', '.agents/**', 'skills-lock.json', '**/moon/**'],
  },
  lint: {
    plugins: ['typescript', 'unicorn', 'oxc', 'import'],
    categories: { correctness: 'error' },
    rules: {
      'typescript/unbound-method': 'off',
    },
    options: { typeAware: true, typeCheck: true },
    ignorePatterns: ['**/toy-sdk.d.ts', '**/dist/**'],
  },
})
