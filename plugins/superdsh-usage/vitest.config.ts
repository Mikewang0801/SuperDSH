import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'
import { defineConfig } from 'vitest/config'

const uiRequire = createRequire(resolve(__dirname, '../../packages/client/ui-renderer/package.json'))

export default defineConfig({
  resolve: {
    alias: {
      'react-dom': dirname(uiRequire.resolve('react-dom/package.json')),
    },
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.spec.{ts,tsx}'],
  },
})
