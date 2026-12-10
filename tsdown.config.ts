/**
 * Host half: ESM with declarations. Browser half: lib/client.js wrapped for the
 * dsh client-plugin loader, with React, Cordis, and platform modules taken from
 * the shell's module table and everything else, including the embedded card
 * renderer, bundled inline.
 */
import type { UserConfig } from 'tsdown'

const PLUGIN_ID = '@zengwenliang416/dsh-iui'
const PLATFORM_MODULES = [
  'react', 'react/jsx-runtime', 'react-dom', 'react-dom/client', '@deepseek-ai/cordis',
  '@deepseek-ai/dsh-client-ui-slots', '@deepseek-ai/dsh-client-runtime/client',
]

export default [
  {
    entry: { index: 'src/index.ts' },
    outDir: 'lib',
    format: ['esm'],
    platform: 'node',
    target: 'es2024',
    fixedExtension: false,
    dts: true,
    clean: true,
    deps: { neverBundle: ['@deepseek-ai/schemastery', '@deepseek-ai/cordis'] },
  },
  {
    entry: { client: 'src/client/index.tsx' },
    outDir: 'lib',
    format: 'cjs',
    platform: 'browser',
    inputOptions: { platform: 'browser' },
    checks: { legacyCjs: false },
    dts: false,
    clean: false,
    deps: { neverBundle: PLATFORM_MODULES },
    define: { 'process.env.NODE_ENV': JSON.stringify('production') },
    outputOptions: {
      entryFileNames: 'client.js',
      banner: `window.__ModuleLoader__.load({ id: ${JSON.stringify(PLUGIN_ID)}, factory: (require) => {`,
      footer: 'return module.exports; } });',
      intro: 'var module = { exports: {} }; var exports = module.exports;',
    },
  },
] satisfies UserConfig[]
