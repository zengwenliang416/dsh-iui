import { createRoot } from 'react-dom/client'
import type { ResolvedCard } from '../../src/catalog/spec.ts'
import { CardFrame } from '../../src/client/CardFrame.tsx'

const card = JSON.parse(document.getElementById('card')!.textContent!) as ResolvedCard
createRoot(document.getElementById('host')!).render(<CardFrame card={card} theme={{ mode: 'light' }} storageKey="card" />)
