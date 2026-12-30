import type { InHand } from '../../shared/cards'

// Each sign is one side of a mirrored line drawing. It only appears for the
// person seeing the face. The opponent's draw cue contains no card identity.
const marks: Record<InHand, string> = {
  defuse: 'M63 -27L87 -3M93 3l13 13a7 7 0 1 1-10 10l-10-10M62 26l43-46m-7 1 7-1-1 7',
  vision: 'M60 0Q83 -29 109 0Q84 28 60 0ZM84 -9Q75 0 84 9Q93 0 84-9ZM84 -19v-8M99-15l5-6M69-15l-5-6',
  shuffle: 'M64 15Q89 33 102 9Q111-15 88-20Q68-24 66-6Q64 10 79 11Q92 12 92 1Q92-7 84-5M66-13l-1 8 8-4',
  skip: 'M62 -16L79 0 62 16M81-22L103 0 81 22M109-15v30',
  attack: 'M66 13L80-28M74 24L96-30M89 28L104-11',
  hook: 'M63-34Q100-37 100-12V8Q100 29 82 24Q68 21 71 5L79 12M94-14h12',
  veto: 'M98-14A19 19 0 1 0 98 14M105-21L63 21M102-7Q107 1 102 8',
  candle: 'M85 26Q58 15 74-9L76 0Q86-16 80-29Q115 4 91 22Q93 6 84 1Q75 10 85 26Z',
  moon: 'M92-23A25 25 0 0 0 92 23Q66 0 92-23ZM93-4L97 0 93 4 89 0ZM103-14v7m-4-3h8',
  bell: 'M67 9Q76 4 75-9Q83-25 93-9Q93 4 101 9ZM80 14q4 9 8 0M65-17Q59-11 61-3M102-18Q110-13 108-2',
  raven: 'M65 22Q76-10 104-28L100-8 90-3 98-3Q88 15 71 16M62 29L94-13',
  mirror: 'M83-29L102 0 83 29 64 0ZM83-15L93 0 83 15 73 0ZM83-15v30',
}

export function DrawMark({ card }: { card: InHand }) {
  return (
    <svg
      className="draw-mark"
      viewBox="-125 -90 250 180"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path pathLength={1} d={marks[card]} />
      <path pathLength={1} d={marks[card]} transform="scale(-1 1)" />
    </svg>
  )
}
