import { useEffect, useState } from 'react'
import { Check, Copy, Link2, PencilLine, Share2 } from 'lucide-react'
import { CODE_ALPHABET, ROOM_LENGTH } from '../shared/protocol'
import { cleanName } from './preferences'
import { imageSource } from './assets'
import { Action, Modal } from './ui'

export function Profile({ name, edit }: { name: string; edit: () => void }) {
  return (
    <button type="button" className="profile" onClick={edit} aria-label={'更改昵称，当前为' + name}>
      <img {...imageSource('/mark.svg')} alt="" />
      <span>{name}</span>
      <PencilLine size={13} />
    </button>
  )
}

export function Home({
  create,
  join,
  disabled,
}: {
  create: (practice: boolean) => void
  join: () => void
  disabled: boolean
}) {
  return (
    <main className="home">
      <div className="home-main">
        <div className="wordmark">
          <h1>
            <span className="sr-only">夜局</span>
            <img alt="" {...imageSource('/title.svg')} />
          </h1>
        </div>
        <p className="subtitle">双人暗牌</p>
        <div className="entry-choices">
          <Action onClick={() => create(false)} disabled={disabled}>
            创建房间
          </Action>
          <Action tone="ink" onClick={join} disabled={disabled}>
            加入房间
          </Action>
          <button className="practice" onClick={() => create(true)} disabled={disabled}>
            单人练习
          </button>
        </div>
      </div>
    </main>
  )
}

function roomCode(value: string) {
  const raw = value.match(/[?&]room=([^&#]*)/i)?.[1] ?? value
  return [...raw.normalize('NFKC').toUpperCase()]
    .filter((char) => CODE_ALPHABET.includes(char))
    .slice(0, ROOM_LENGTH)
    .join('')
}

export function EntryForm({
  name,
  code,
  onSave,
  close,
  working,
  error,
  clearError,
}: {
  name: string
  code?: string
  onSave: (name: string, code: string) => void
  close: () => void
  working: boolean
  error?: string
  clearError: () => void
}) {
  const [nick, setNick] = useState(name),
    [room, setRoom] = useState(() => roomCode(code ?? ''))
  const [atEnd, setAtEnd] = useState(true)
  const isJoin = code !== undefined
  const valid = cleanName(nick) !== '' && (!isJoin || room.length === ROOM_LENGTH)
  return (
    <Modal title={isJoin ? '加入房间' : '你的昵称'} onClose={close} variant="entry">
      <form
        className={'scroll-panel ' + (isJoin ? 'join-form' : 'profile-form')}
        onInput={error ? clearError : undefined}
        onSubmit={(e) => {
          e.preventDefault()
          if (valid && !working) onSave(cleanName(nick), room)
        }}
      >
        {isJoin && (
          <label className="room-field">
            <span className="field-label">房间码</span>
            <span className="code-line-input">
              <input
                className="code-field"
                autoComplete="off"
                autoCapitalize="characters"
                autoCorrect="off"
                spellCheck={false}
                data-initial-focus={room.length < ROOM_LENGTH || undefined}
                aria-description="输入六位房间码，也可以粘贴邀请链接"
                aria-invalid={!!error}
                value={room}
                onSelect={({ currentTarget: input }) => {
                  setAtEnd(input.selectionStart === input.value.length)
                }}
                onPaste={(e) => {
                  // A complete invitation replaces an old code, even if it wasn't selected.
                  const pasted = roomCode(e.clipboardData.getData('text/plain'))
                  if (pasted.length !== ROOM_LENGTH) return
                  e.preventDefault()
                  setRoom(pasted)
                  setAtEnd(true)
                  if (error) clearError()
                }}
                onChange={({ currentTarget: input }) => {
                  const raw = input.value
                  const next = roomCode(raw)
                  if (raw !== next) {
                    // Keep a correction in the middle from moving the caret to the end.
                    const position = roomCode(raw.slice(0, input.selectionStart ?? raw.length)).length
                    input.value = next
                    input.setSelectionRange(position, position)
                  }
                  setRoom(next)
                  setAtEnd(input.selectionStart === next.length)
                }}
              />
              <span className="code-rules" aria-hidden="true">
                {Array.from({ length: ROOM_LENGTH }, (_, i) => (
                  <i
                    key={i}
                    className={i < room.length ? 'filled' : atEnd && i === room.length ? 'next' : ''}
                  />
                ))}
              </span>
            </span>
          </label>
        )}
        <label className="name-field write-line">
          <span className={isJoin ? 'field-label' : 'sr-only'}>昵称</span>
          <input
            data-initial-focus={!isJoin || undefined}
            autoComplete="nickname"
            maxLength={12}
            data-long={nick.length >= 11 || undefined}
            onFocus={(e) => e.currentTarget.select()}
            value={nick}
            onChange={(e) => setNick(e.target.value)}
          />
        </label>
        {isJoin && (
          <div className="entry-status">
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
          </div>
        )}
        <Action type="submit" disabled={!valid || working}>
          {working ? '入座中…' : isJoin ? '入座' : '保存'}
        </Action>
      </form>
    </Modal>
  )
}

async function copyText(value: string) {
  try {
    await navigator.clipboard.writeText(value)
    return true
  } catch {
    // A phone opening an HTTP LAN address may not expose the Clipboard API.
    const field = document.createElement('textarea')
    ;(document.querySelector('dialog[open] .paper') ?? document.body).append(field)
    field.style.cssText = 'position:fixed;opacity:0;left:0;top:0;font-size:16px'
    field.value = value
    field.select()
    field.setSelectionRange(0, value.length)
    try {
      return document.execCommand('copy')
    } catch {
      return false
    } finally {
      field.remove()
    }
  }
}

export function Invite({ code, close }: { code: string; close: () => void }) {
  const [origin, setOrigin] = useState('')
  const [qr, setQr] = useState('')
  const [feedback, setFeedback] = useState('')
  const [manualCopy, setManualCopy] = useState<'code' | 'link' | null>(null)
  const url = origin ? origin + '/?room=' + code : ''
  useEffect(() => {
    let current = true
    const timeout = new AbortController()
    const limit = setTimeout(() => timeout.abort(), 1600)
    const address = fetch('/invite-origin', { signal: timeout.signal })
      .then((r) => r.json())
      .catch(() => null)
      .then((lan) => {
        const root = lan || location.origin
        if (current) setOrigin(root)
        return root
      })
    // The encoder is only used by the host when sharing a room. Start it
    // alongside LAN discovery, keeping the link usable if it fails.
    void Promise.all([address, import('qrcode')])
      .then(async ([root, { default: QRCode }]) => {
        if (!current) return
        const image = await QRCode.toDataURL(root + '/?room=' + code, {
          margin: 4,
          width: 360,
          color: { dark: '#151610', light: '#e2cca0' },
        })
        if (current) setQr(image)
      })
      .catch(() => {
        if (current) setFeedback((text) => text || '把房间码或链接发给朋友即可')
      })
    return () => {
      current = false
      clearTimeout(limit)
      timeout.abort()
    }
  }, [code])
  const copy = async (kind: 'code' | 'link') => {
    const copied = await copyText(kind === 'code' ? code : url)
    setManualCopy(copied ? null : kind)
    const item = kind === 'code' ? '房间码' : '邀请链接'
    setFeedback(copied ? '已复制' + item : '请长按' + item + '复制')
  }
  const share = async () => {
    try {
      await navigator.share({ title: '夜局', text: '来和我玩一局，房间码 ' + code, url })
    } catch (e) {
      if ((e as Error).name !== 'AbortError') void copy('link')
    }
  }
  return (
    <Modal title="邀请朋友" onClose={close} variant="invite">
      <div className="scroll-panel">
        <div className="qr">
          {qr ? (
            <img alt="入座二维码" src={qr} className="qr-print" />
          ) : (
            <img {...imageSource('/mark.svg')} alt="" className="invite-mark" />
          )}
        </div>
        {manualCopy === 'code' ? (
          <input
            readOnly
            className="manual-code"
            value={code}
            aria-label="房间码"
            onFocus={(e) => e.target.select()}
          />
        ) : (
          <button className="code-line" aria-label="复制房间码" onClick={() => void copy('code')}>
            <b>{code}</b>
            {feedback === '已复制房间码' ? <Check size={16} /> : <Copy size={16} />}
          </button>
        )}
        <p className="copy-status" role="status">
          {feedback ||
            (!qr
              ? '正在生成二维码…'
              : origin !== location.origin
                ? '请连接同一个局域网'
                : '朋友扫码或打开链接即可入座')}
        </p>
        <label className="write-line" hidden={manualCopy !== 'link'}>
          <input
            className="link"
            aria-label="邀请链接"
            readOnly
            value={url}
            onFocus={(e) => e.target.select()}
          />
        </label>
        <Action disabled={!url} onClick={() => void copy('link')}>
          {feedback === '已复制邀请链接' ? <Check /> : <Link2 />}复制链接
        </Action>
        {typeof navigator.share === 'function' && (
          <button className="practice" disabled={!url} onClick={() => void share()}>
            <Share2 size={17} />
            分享给朋友
          </button>
        )}
      </div>
    </Modal>
  )
}
