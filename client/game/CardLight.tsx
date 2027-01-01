import { memo } from 'react'
import { HAND_CARDS, type InHand } from '../../shared/cards'

// The sheet is baked in HAND_CARDS order by scripts/engrave/glow.mjs.
const columns = 4
const rows = Math.ceil(HAND_CARDS.length / columns)
const ink = new Map(
  HAND_CARDS.map((face, i) => [
    face,
    {
      backgroundSize: `${columns * 100}% ${rows * 100}%`,
      backgroundPosition: `${((i % columns) * 100) / (columns - 1)}% ${(Math.floor(i / columns) * 100) / (rows - 1)}%`,
    },
  ]),
)

export const CardLight = memo(function CardLight({ face }: { face: InHand }) {
  return <span aria-hidden="true" className="card-light" style={ink.get(face)} />
})
