import { Check, ChevronRight, Hourglass, QrCode, UserPlus } from 'lucide-react'
import { other, type Seat } from '../shared/cards'
import type { RoomView } from '../shared/protocol'
import { DeckSummary } from './Settings'
import { Action } from './ui'
import { session } from './session'
import { CardImage } from './art'
import { imageSource } from './assets'

function SeatName({ room, seat }: { room: RoomView; seat: Seat }) {
  const p = room.players[seat]
  return (
    <div className={'seat ' + (p?.ready ? 'ready' : '')}>
      <span className="seat-icon">
        {p ? <img {...imageSource('/mark.svg')} alt="" /> : <CardImage className="vacant" id="back" />}
      </span>
      <span className="seat-label">{p?.name ?? '空位'}</span>
      <small>
        {p && seat === room.me ? '我 · ' : ''}
        {p
          ? p.bot
            ? '陪练'
            : !p.online
              ? '离线'
              : p.ready
                ? '已准备'
                : seat === room.host
                  ? '房主'
                  : '未准备'
          : '等待入座'}
      </small>
    </div>
  )
}

export function Lobby({
  room,
  busy,
  invite,
  settings,
  leave,
}: {
  room: RoomView
  busy: boolean
  invite: () => void
  settings: () => void
  leave: () => void
}) {
  const me = room.players[room.me]!
  const rival = room.players[other(room.me)]
  const end = room.game?.phase.kind === 'over' ? room.game.phase : null
  const won = end?.winner === room.me
  let result = ''
  if (end)
    result =
      (won ? '对手' : '你') +
      (end.reason === 'explosion' ? '没能拆掉炸弹' : end.reason === 'disconnect' ? '已掉线' : '认输了')
  return (
    <main className={'lobby stage-enter ' + (end ? 'finished' : '')}>
      <div className="lobby-panel">
        {end ? (
          <div className={'result ' + (won ? 'won' : 'lost')}>
            <h1>{won ? '胜局' : '败局'}</h1>
            <p className="subtitle">{result}</p>
          </div>
        ) : (
          <div className="lobby-title">
            <p className="subtitle">房间码</p>
            <button className="room-code" onClick={invite} aria-label={'邀请朋友，房间码 ' + room.code}>
              <b>{room.code}</b>
              <QrCode size={20} />
            </button>
          </div>
        )}
        <section className="seats">
          <SeatName room={room} seat={room.me} />
          <SeatName room={room} seat={other(room.me)} />
        </section>
        <button
          className="deck-summary"
          onClick={settings}
          disabled={busy}
          aria-label={room.host === room.me ? '房间设置' : '本局牌组'}
        >
          <span>
            <DeckSummary config={room.config} />
          </span>
          <ChevronRight size={16} />
        </button>
        {!rival ? (
          <Action onClick={invite}>
            <UserPlus />
            邀请朋友
          </Action>
        ) : (
          <Action
            tone={me.ready ? 'ink' : 'gold'}
            disabled={busy || !rival.online}
            onClick={() => session.send({ type: 'ready', ready: !me.ready })}
          >
            {!rival.online ? (
              <>
                <Hourglass />
                等待重连
              </>
            ) : me.ready ? (
              <>
                <Check />
                取消准备
              </>
            ) : end ? (
              '再来一局'
            ) : (
              '准备'
            )}
          </Action>
        )}
        <button className="practice quit" disabled={busy} onClick={leave}>
          离开房间
        </button>
      </div>
    </main>
  )
}
