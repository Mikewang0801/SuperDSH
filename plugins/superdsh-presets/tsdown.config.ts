import { defineConfig } from 'tsdown'

export default defineConfig({
  entry: { index: 'src/index.ts' },
  platform: 'node',
  format: 'esm',
  outDir: 'lib',
  clean: true,
  dts: false,
  deps: { neverBundle: ['@deepseek-ai/cordis', '@deepseek-ai/dsh-agent-preset-registry'] },
  outputOptions: { entryFileNames: 'index.js' },
})
