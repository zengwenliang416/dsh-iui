import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

const dshShim = fileURLToPath(new URL('tests/dsh-shim.ts', import.meta.url))
const fromDshTools = createRequire(createRequire(import.meta.url).resolve('@deepseek-ai/dsh-tools/package.json'))
const dshUtilValues = join(dirname(fromDshTools.resolve('@deepseek-ai/dsh-util-values/package.json')), 'src/index.ts')

export default defineConfig({
  test: {
    include: ['tests/**/*.spec.ts', 'tests/**/*.spec.tsx'],
    alias: {
      '@deepseek-ai/dsh-client-store': dshShim,
      '@deepseek-ai/dsh-token-meter/client': dshShim,
      '@deepseek-ai/dsh-util-values': dshUtilValues,
    },
  },
})
