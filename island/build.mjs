// Bundle the isolated renderer into one script and one stylesheet for the card iframe, bundle the same block
// views as a Node module for the host's render check, and write the license notices of every third-party
// package the two bundles contain to ../THIRD_PARTY_NOTICES.md.
import { existsSync, readdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { build } from 'esbuild'

const shared = {
  outdir: 'dist', bundle: true, minify: true, jsx: 'automatic', legalComments: 'none', metafile: true,
  define: { 'process.env.NODE_ENV': '"production"' }, logLevel: 'warning',
}
const renderer = await build({
  ...shared,
  entryPoints: { island: 'src/main.tsx' },
  format: 'iife',
  platform: 'browser',
  target: 'es2022',
  loader: { '.woff2': 'dataurl', '.woff': 'dataurl', '.svg': 'dataurl' },
})
const check = await build({
  ...shared,
  entryPoints: { 'render-check': 'src/render-check.tsx' },
  outExtension: { '.js': '.mjs' },
  format: 'esm',
  platform: 'node',
  target: 'node24',
  loader: { '.css': 'empty', '.woff2': 'empty', '.woff': 'empty', '.svg': 'empty' },
  // Bundled CommonJS dependencies require Node built-ins, which an ES module can reach only through createRequire.
  banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" },
})
writeFileSync('dist/render-check.d.mts', "export declare const findUnshownBlocks: import('../../src/catalog/spec.ts').FindUnshownBlocks\n")

/** Nearest package.json directory at or above a bundled file. */
function packageRoot(file) {
  for (let dir = dirname(realpathSync(file)); dir !== dirname(dir); dir = dirname(dir)) {
    const manifest = join(dir, 'package.json')
    if (existsSync(manifest) && JSON.parse(readFileSync(manifest, 'utf8')).name !== undefined) return dir
  }
  throw new Error(`no package.json above ${file}`)
}

const inputs = [renderer, check].flatMap(result => Object.keys(result.metafile.inputs))
const roots = new Set(inputs.filter(input => input.includes('node_modules/')).map(packageRoot))
const notices = [...roots].map((root) => {
  const { name, version, license, repository } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
  const file = readdirSync(root).find(entry => /^(license|licence|copying)(\.|$)/i.test(entry))
  const source = typeof repository === 'string' ? repository : repository?.url
  // Some published packages declare a license without shipping its text; point to the source instead.
  const text = file === undefined
    ? `The published package ships no license file. It declares the ${String(license)} license; see ${String(source)}.`
    : readFileSync(join(root, file), 'utf8').trim()
  return { name, version, license, text }
}).sort((a, b) => a.name.localeCompare(b.name))
writeFileSync('../THIRD_PARTY_NOTICES.md', [
  '# Third-party notices',
  '',
  'The card renderer in `lib/client.js` and the render check that `render_ui` loads from `lib/` bundle the following packages.',
  ...notices.flatMap(({ name, version, license, text }) => ['', `## ${name}@${version} (${license})`, '', '```text', text, '```']),
  '',
].join('\n'))
