import { createRoot } from 'react-dom/client'
import type { ResolvedCard } from '../src/catalog/spec.ts'
import { CardFrame } from '../src/client/CardFrame.tsx'

const cards = JSON.parse(document.getElementById('cards')!.textContent!) as ResolvedCard[]
const mode = document.body.dataset.mode === 'dark' ? 'dark' : 'light'
const root = createRoot(document.getElementById('host')!)

function showCards(shown: readonly ResolvedCard[]): void {
  root.render(shown.map((card, index) => (
    <CardFrame key={index} card={card} theme={{ mode }} storageKey={`card-${String(index)}`} />
  )))
}

showCards(cards)
Object.assign(window, { showCards })
