import { useEffect, useState } from 'react'
import { ArrowRight, Check, Copy, Link2, PencilLine, Plus, Share2, PawPrint } from 'lucide-react'
import { CODE_ALPHABET, ROOM_LENGTH } from '../shared/protocol'
import { cleanName } from './preferences'
import { Action, Divider, Modal, IconButton } from './ui'

export function Profile({ name, edit }: { name: string; edit: () => void }) {
  return (
    <button type="button" className="profile" onClick={edit} aria-label={'更改昵称，当前为' + name}>
      <img src="/mark.svg" alt="" />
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
    <main className="home stage-enter">
      <div className="home-main">
        <div className="wordmark">
          <h1>
            <span>夜</span>
            <span>局</span>
          </h1>
          <span className="stamp" aria-hidden="true">
            <svg
              viewBox="0 0 24 30"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinejoin="round"
            >
              <path d="M3 13l1-9 6 4 5-1 5-4 1 11-4 5-6 2-6-4zM7 12l3 1m7-2-3 1M6 25l12-2" />
            </svg>
          </span>
        </div>
        <Divider>双人暗牌</Divider>
        <div className="entry-choices">
          <Action onClick={() => create(false)} disabled={disabled}>
            <Plus />
            创建房间
          </Action>
          <Action tone="ink" onClick={join} disabled={disabled}>
            <Link2 />
            加入房间
          </Action>
          <button className="practice" onClick={() => create(true)} disabled={disabled}>
            <PawPrint size={18} />
            单人练习
            <ArrowRight size={16} />
          </button>
        </div>
      </div>
    </main>
  )
}

export function EntryForm({
  name,
  code,
  onSave,
  close,
  working,
  error,
}: {
  name: string
  code?: string
  onSave: (name: string, code: string) => void
  close: () => void
  working: boolean
  error?: string
}) {
  const [nick, setNick] = useState(name),
    [room, setRoom] = useState(code ?? '')
  const isJoin = code !== undefined
  const valid = cleanName(nick) !== '' && (!isJoin || room.length === ROOM_LENGTH)
  return (
    <Modal title={isJoin ? '加入房间' : '你的昵称'} onClose={close} variant="entry">
      <form
        className="scroll-panel"
        onSubmit={(e) => {
          e.preventDefault()
          if (valid && !working) onSave(cleanName(nick), room)
        }}
      >
        {isJoin && (
          <label>
            房间码
            <input
              className="code-field"
              autoComplete="off"
              autoCapitalize="characters"
              autoCorrect="off"
              autoFocus={!code}
              placeholder="输入六位房间码"
              value={room}
              onChange={(e) => {
                const typed = e.target.value
                const input = typed.match(/[?&]room=([^&]+)/i)?.[1] ?? typed
                setRoom(
                  [...input.toUpperCase()]
                    .filter((c) => CODE_ALPHABET.includes(c))
                    .slice(0, ROOM_LENGTH)
                    .join(''),
                )
              }}
            />
          </label>
        )}
        <label>
          昵称
          <input
            autoFocus={!isJoin}
            autoComplete="nickname"
            maxLength={12}
            onFocus={(e) => e.currentTarget.select()}
            value={nick}
            onChange={(e) => setNick(e.target.value)}
          />
        </label>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <Action type="submit" disabled={!valid || working}>
          {working ? '入座中…' : isJoin ? '入座' : '保存'}
        </Action>
      </form>
    </Modal>
  )
}

export async function copyText(value: string) {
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
  const [origin, setOrigin] = useState(location.origin)
  const [qr, setQr] = useState('')
  const [feedback, setFeedback] = useState('')
  const url = origin + '/?room=' + code
  useEffect(() => {
    let current = true
    const timeout = new AbortController()
    const limit = setTimeout(() => timeout.abort(), 1600)
    const address = fetch('/invite-origin', { signal: timeout.signal })
      .then((r) => r.json())
      .catch(() => null)
    void Promise.all([address, import('qrcode')])
      .then(async ([lan, lib]) => {
        if (!current) return
        const root = lan || location.origin
        setOrigin(root)
        const image = await lib.default.toDataURL(root + '/?room=' + code, {
          margin: 2,
          width: 360,
          color: { dark: '#151219', light: '#ffedc9' },
        })
        if (current) setQr(image)
      })
      .catch(() => {
        if (current) setFeedback('也可以把房间码发给朋友')
      })
    return () => {
      current = false
      clearTimeout(limit)
      timeout.abort()
    }
  }, [code])
  const copy = async (text: string) => {
    const copied = await copyText(text)
    setFeedback(copied ? (text === code ? '已复制房间码' : '已复制邀请链接') : '请长按链接复制')
  }
  const share = async () => {
    try {
      await navigator.share({ title: '夜局', text: '来和我玩一局，房间码 ' + code, url })
    } catch (e) {
      if ((e as Error).name !== 'AbortError') void copy(url)
    }
  }
  return (
    <Modal title="邀请朋友" onClose={close} variant="invite">
      <div className="scroll-panel">
        <div className="qr">{qr && <img alt="入座二维码" src={qr} />}</div>
        <div className="code-line">
          <b>{code}</b>
          <IconButton label="复制房间码" onClick={() => void copy(code)}>
            <Copy size={18} />
          </IconButton>
        </div>
        <p>朋友扫码或打开链接即可入座</p>
        <input
          className="link"
          aria-label="邀请链接"
          readOnly
          value={url}
          onFocus={(e) => e.target.select()}
        />
        <p className="copy-status" role="status">
          {feedback || (origin !== location.origin ? '请连接同一个局域网' : '')}
        </p>
        <Action disabled={!qr && !feedback} onClick={() => void copy(url)}>
          {feedback === '已复制邀请链接' ? <Check /> : <Link2 />}复制链接
        </Action>
        {typeof navigator.share === 'function' && (
          <button className="practice" disabled={!qr && !feedback} onClick={() => void share()}>
            <Share2 size={17} />
            分享给朋友
          </button>
        )}
      </div>
    </Modal>
  )
}
