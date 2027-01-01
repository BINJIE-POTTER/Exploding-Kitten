import { useState } from 'react'
import { ChevronDown, Minus, Plus } from 'lucide-react'
import {
  ACTIONS,
  CARDS,
  CATS,
  MAX_COPIES,
  PLAYER_COUNT,
  TITLES,
  configError,
  deckCapacity,
  initialConfig,
  maximum,
  minimum,
  startingStock,
  totalCards,
  type Card,
  type Config,
} from '../shared/cards'
import { CardImage } from './art'
import { Action, Modal } from './ui'

type Key = Card | 'hand'
type Draft = Record<Key, number>
function edit(config: Config): Draft {
  return { hand: config.hand, ...config.counts }
}
interface SettingsProps {
  config: Config
  onClose: () => void
  onSave?: (config: Config) => void
  label?: string
}

function Count({
  name,
  min,
  max,
  atCapacity,
  values,
  onSet,
  move,
}: {
  name: string
  min: number
  max: number
  atCapacity: boolean
  values: number[]
  onSet: (v: number) => void
  move: (by: number) => void
}) {
  const mixed = values.some((n) => !Object.is(n, values[0]))
  return (
    <div className="step">
      <button
        type="button"
        disabled={values.every((n) => n <= min)}
        aria-label={'减少' + name}
        onClick={() => move(-1)}
      >
        <Minus size={17} />
      </button>
      <input
        aria-label={name + '张数'}
        aria-description={`${min} 至 ${max} 张`}
        aria-invalid={values.some((n) => !Number.isInteger(n) || n < min || n > max)}
        type="text"
        autoComplete="off"
        inputMode="numeric"
        placeholder={mixed ? '不同' : ''}
        value={mixed || Number.isNaN(values[0]) ? '' : values[0]}
        onFocus={(e) => e.target.select()}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
          if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault()
            if (e.key === 'ArrowDown' || !atCapacity) move(e.key === 'ArrowUp' ? 1 : -1)
          }
        }}
        onChange={(e) => {
          const value = e.target.value
            .trim()
            .replace(/[０-９]/g, (s) => String.fromCharCode(s.charCodeAt(0) - 65248))
          if (/^\d{0,4}$/.test(value)) onSet(value ? Number(value) : NaN)
        }}
      />
      <button
        type="button"
        disabled={atCapacity || values.every((n) => n >= max)}
        aria-label={'增加' + name}
        onClick={() => move(1)}
      >
        <Plus size={17} />
      </button>
    </div>
  )
}

export function Settings({ config, onClose, onSave, label = '保存设置' }: SettingsProps) {
  const [draft, set] = useState(() => edit(config))
  const [open, setOpen] = useState<string[]>([])
  const valuesToShow = onSave ? draft : edit(config)
  const { hand, ...counts } = valuesToShow
  const next = { hand, counts }
  const error = configError(next)
  const absent = CATS.some((c) => counts[c] === 0)
  const total = totalCards(next)
  const limit = deckCapacity()
  const toggle = (name: string) =>
    setOpen((a) => (a.includes(name) ? a.filter((s) => s !== name) : [...a, name]))

  function row(ids: readonly Key[], name: string, note?: string) {
    const multi = ids.length > 1
    const isOpen = open.includes(name)
    const values = ids.map((key) => valuesToShow[key])
    const change = (fn: (v: number) => number) => {
      const updated = { ...draft }
      for (const id of ids) updated[id] = fn(draft[id])
      set(updated)
    }
    const min = minimum(ids[0])
    const max = maximum(ids[0])
    const added = ids.filter((key) => key !== 'hand' && valuesToShow[key] < max).length
    const text = (
      <>
        <span className="mini-pack">
          {ids.slice(0, 2).map((key) => (
            <CardImage key={key} id={key === 'hand' ? 'back' : key} />
          ))}
        </span>
        <span>
          <b>
            {name}
            {multi && <ChevronDown className={isOpen ? 'rotate' : ''} size={15} />}
          </b>
          {note && <small>{note}</small>}
        </span>
      </>
    )
    return (
      <div className="count-row" key={name}>
        {multi ? (
          <button
            className="row-name"
            type="button"
            onClick={(e) => {
              const row = e.currentTarget.parentElement
              toggle(name)
              if (!isOpen) requestAnimationFrame(() => row?.scrollIntoView({ block: 'start' }))
            }}
            aria-expanded={isOpen}
          >
            {text}
          </button>
        ) : (
          <div className="row-name">{text}</div>
        )}
        {onSave ? (
          <Count
            name={name}
            min={min}
            max={max}
            atCapacity={added > 0 && total + added > limit}
            values={values}
            onSet={(v) => change(() => v)}
            move={(delta) =>
              change((n) => (!Number.isInteger(n) ? min : Math.min(max, Math.max(min, n + delta))))
            }
          />
        ) : (
          <strong className="readonly-count">
            {values.every((n) => n === values[0]) ? values[0] + ' 张' : '不同'}
          </strong>
        )}
        {multi && isOpen && (
          <div className="sub-counts">
            {ids.map((key) => (key === 'hand' ? null : row([key], TITLES[key])))}
          </div>
        )}
      </div>
    )
  }
  return (
    <Modal
      title={onSave ? '房间设置' : '本局牌组'}
      onClose={onClose}
      variant="settings"
      accessory={
        onSave && (
          <button className="text-btn" onClick={() => set(edit(initialConfig()))}>
            恢复默认
          </button>
        )
      }
    >
      <div className="scroll-panel">
        <section>
          {row(['hand'], '每人起手', `${minimum('hand')}–${maximum('hand')} 张，含拆解`)}
        </section>
        <h4 className="section-line">特殊牌</h4>
        <section>
          {row(['bomb'], '炸弹', `${minimum('bomb')}–${maximum('bomb')} 张`)}
          {row(['defuse'], '拆解', `${minimum('defuse')}–${maximum('defuse')} 张，各发 1 张`)}
        </section>
        <h4 className="section-line">其余牌组</h4>
        <section>
          {row(ACTIONS, '功能牌', `${ACTIONS.length} 种 · 各 0–${MAX_COPIES} 张`)}
          {row(CATS, '猫牌', `${CATS.length} 种 · 各 0–${MAX_COPIES} 张`)}
        </section>
        <p className="fine">点击牌组名称可{onSave ? '单独调整' : '查看'}每种牌。</p>
      </div>
      <footer className="settings-foot">
        {(error || absent) && (
          <p role="status" className={error ? 'error' : 'fine'}>
            {error || '缺少猫牌种类，本局无法凑齐五猫。'}
          </p>
        )}
        <div className="totals" aria-live="polite">
          <span>
            总牌数 <strong>{Number.isInteger(total) ? total : '—'}</strong> / {limit}
          </span>
          <span>
            发出 <strong>{Number.isInteger(hand) ? hand * PLAYER_COUNT : '—'}</strong>
          </span>
          <span>
            摸牌堆剩 <strong>{!error ? startingStock(next) : '—'}</strong>
          </span>
        </div>
        {onSave && (
          <Action disabled={!!error} onClick={() => onSave(next)}>
            {label}
          </Action>
        )}
      </footer>
    </Modal>
  )
}

export function DeckSummary({ config }: { config: Config }) {
  const standard = initialConfig()
  const modified =
    config.hand !== standard.hand || CARDS.some((c) => standard.counts[c] !== config.counts[c])
  return (
    <>
      {modified ? '自定' : '默认'}牌组 · {totalCards(config)} 张 · 起手 {config.hand} 张
    </>
  )
}
