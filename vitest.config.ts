import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

const dshShim = fileURLToPath(new URL('tests/dsh-shim.ts', import.meta.url))

export default defineConfig({
  test: {
    include: ['tests/**/*.spec.ts', 'tests/**/*.spec.tsx'],
    alias: { '@deepseek-ai/dsh-client-store': dshShim, '@deepseek-ai/dsh-util-values': dshShim },
  },
})
