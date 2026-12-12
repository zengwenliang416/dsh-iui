// Pages that show decided cards through the production card frame, src/client/CardFrame.tsx, for tests and screenshots.
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'tsdown'

/**
 * Bundle scripts/card-host.tsx with the shell-side React, so a page runs the same frame, CSP, and height cap as Chat.
 * @returns The host script.
 */
export async function cardHostScript() {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-iui-card-host-'))
  try {
    await build({
      config: false, entry: { host: fileURLToPath(new URL('card-host.tsx', import.meta.url)) }, outDir: dir, format: 'iife', platform: 'browser',
      dts: false, deps: { alwaysBundle: [/./] }, define: { 'process.env.NODE_ENV': '"production"' }, logLevel: 'warn',
    })
    return await readFile(join(dir, 'host.iife.js'), 'utf8')
  } finally {
    await rm(dir, { recursive: true })
  }
}

/**
 * HTML of a page holding one card frame per card, stacked like replies in Chat.
 * @param hostScript - Script from {@link cardHostScript}.
 * @param cards - `{ spec, placements }` values as stored in render_ui results.
 * @param mode - `light` or `dark`.
 * @param width - Width of the column the frames fill, in CSS pixels.
 * @param language - Page language tag, which the frame passes to the card as the host UI language.
 * @returns The page HTML, on the page background of DeepSeek Harness Chat.
 */
export function cardPage(hostScript, cards, mode, width = 760, language = 'en') {
  return [
    `<!doctype html><html lang="${language}"><head><meta charset="utf-8"></head><body data-mode="${mode}" style="margin:0;padding:24px;background:${mode === 'dark' ? 'rgb(21,21,23)' : 'rgb(255,255,255)'}">`,
    `<div id="host" style="width:${String(width)}px;display:grid;gap:12px"></div>`,
    `<script type="application/json" id="cards">${JSON.stringify(cards).replaceAll('<', '\\u003c')}</script>`,
    `<script>${hostScript.replaceAll('</script', '<\\/script')}</script>`,
    '</body></html>',
  ].join('')
}

/**
 * Launch Playwright Chromium (`npx playwright install chromium` once).
 * @returns The browser.
 */
export async function launchBrowser() {
  const require = createRequire(import.meta.url)
  return require('playwright').chromium.launch()
}
