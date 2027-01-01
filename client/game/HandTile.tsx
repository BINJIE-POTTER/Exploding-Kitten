import { memo, useState, type CSSProperties } from 'react'
import { TITLES, isCat } from '../../shared/cards'
import { CardImage } from '../art'
import { CardLight } from './CardLight'
import { HandFlight, type Arrival } from './Flight'
import type { RackKind, Slot, Stack } from './select'

type Props = Stack & {
  mode: RackKind
  order: number
  slot: Slot
  next?: Slot
  selected: number
  aimed: boolean
  enabled: boolean
  blocked: boolean
  start: boolean
  incoming?: Arrival
}

// Focus moves on every glide. Only the previous and new target need to
// change; untouched stacks retain their prints, shade and count.
export const HandTile = memo(function HandTile({
  face,
  index,
  copies: amount,
  mode,
  order: i,
  slot,
  next,
  selected: n,
  aimed,
  enabled,
  blocked,
  start,
  incoming,
}: Props) {
  const [landed, setLanded] = useState<number>()
  const { x, y, width: w, angle, row } = slot
  const hand = mode === 'hand'
  const blind = mode === 'blind'
  const chosen = n > 0
  // The flight and its resting face swap in the same render. Until
  // then show the previous count, including on consecutive draws.
  const arriving = !!incoming?.source && landed !== incoming.revision
  const copies = amount - Number(arriving && !chosen)
  const layers = Math.min(3, Math.max(0, copies - n - 1))
  const accessible = blind ? '牌背 ' + (index + 1) : (hand ? '手牌' : '') + TITLES[face]

  // A pending move locks input without changing the light on a card.
  const lit = enabled || chosen
  // Keep the fan in physical order even while lifting a face. Raising
  // z-index mid-gesture would pop the overlapped strip over the next card.
  const overlap = next?.row === row ? Math.max(0, w - (next.x - x)) : 0
  const tuck = Math.max(0, Math.min(overlap, w * 0.12, x - w * 0.59))
  return (
    <button
      type="button"
      data-face={face}
      data-index={index}
      aria-label={accessible}
      aria-description={amount > 1 ? `共 ${amount} 张` + (chosen ? `，已选 ${n} 张` : '') : undefined}
      aria-pressed={chosen}
      aria-disabled={!enabled || blocked}
      className={[
        'tile',
        aimed ? 'aim' : '',
        chosen ? 'chosen' : '',
        lit ? 'playable' : '',
        face !== 'back' && isCat(face) ? 'cat-card' : '',
        lit ? '' : 'muted',
        start ? 'dealing' : '',
        incoming?.source ? 'fx-' + incoming.source.kind : '',
        arriving ? 'arriving' : '',
      ].join(' ')}
      style={
        {
          left: x,
          top: y,
          width: w,
          '--angle': angle + 'deg',
          '--inward': -Math.sign(angle),
          '--delay': Math.min(i * 30, 210) + 'ms',
          '--lift': Math.min(w * 0.22, 20) + 'px',
          '--tuck': tuck + 'px',
          '--edge': Math.min(w * 0.085, 9) + 'px',
          '--count-x': (w - overlap) / 2 + 'px',
          '--count-size': Math.min(19, Math.max(11, w * 0.2)) + 'px',
          zIndex: i,
        } as CSSProperties
      }
    >
      <span
        className={incoming ? 'surface received' : 'surface'}
        style={copies === 0 ? { visibility: 'hidden' } : undefined}
      >
        {hand && <span className="lamp-spill" aria-hidden="true" />}
        {Array.from({ length: layers }, (_, k) => (
          <span className="under" key={layers - k} style={{ '--depth': layers - k } as CSSProperties}>
            <CardImage id={face} small />
          </span>
        ))}
        <CardImage id={face} small className="front" />
        {hand && face !== 'back' && <CardLight face={face} />}
        {copies > 1 && (
          <span className="stack-count" aria-hidden="true">
            {(chosen ? n + '/' : '×') + copies}
          </span>
        )}
      </span>
      {incoming?.source && (
        <HandFlight
          key={incoming.revision}
          revision={incoming.revision}
          face={incoming.face}
          source={incoming.source}
          onLand={() => setLanded(incoming.revision)}
        />
      )}
    </button>
  )
})
