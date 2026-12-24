import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from 'react'
import { ArrowUp, ArrowUpRight, Square, X } from 'lucide-react'
import type { Sources } from './compiler'
import { chat as t } from './messages.en-US.ts'

type Account = {
  active: number
  accounts: string[]
  pending: boolean
  notice?: string
  welcome: boolean
}
type Model = { id: string; name: string }
type Message = { role: 'assistant' | 'user'; text: string }
type Props = {
  sources: Sources
  compileError: string
  busy: boolean
  editing: boolean
  setEditing: (value: boolean) => void
  onEdit: (sources: Sources, changed: string[]) => Promise<void>
}
async function request<T>(action: string, params: object = {}, signal?: AbortSignal): Promise<T> {
  const response = await fetch('/auth/chatgpt', {
    method: 'POST',
    credentials: 'same-origin',
    cache: 'no-store',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ action, ...params }),
    signal,
  })
  if (!response.headers.get('content-type')?.includes('application/json'))
    throw Error(t.unavailable)
  const data = await response.json()
  if (!response.ok) throw Error(data.error || t.unavailable)
  return data
}
function message(error: unknown) {
  return error instanceof Error && error.name === 'Error' ? error.message : t.unavailable
}
function Usage() {
  return (
    <a target="_blank" rel="noopener noreferrer" href="https://chatgpt.com/settings/usage">
      {t.usage} <ArrowUpRight size={14} />
    </a>
  )
}
export function Chat({ sources, compileError, busy, editing, setEditing, onEdit }: Props) {
  const [session, setSession] = useState<Account>()
  const [account, setAccount] = useState(-1)
  const [models, setModels] = useState<Model[]>([])
  const [model, setModel] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [history, setHistory] = useState<Message[]>([])
  const [prompt, setPrompt] = useState('')
  const [retry, setRetry] = useState(0)
  const controller = useRef<AbortController | null>(null)
  const poll = useRef<AbortController | null>(null)
  const scroll = useRef<HTMLDivElement>(null)
  const connected = session !== undefined && session.active >= 0
  const current = session?.accounts[session.active]
  useEffect(() => {
    const abort = new AbortController()
    poll.current = abort
    let timer: number
    const stopped = () => abort.signal.aborted
    async function load() {
      if (stopped()) return
      try {
        const data = await request<Account>('status', {}, abort.signal)
        if (stopped()) return
        setSession(data)
        setError(data.notice ?? '')
        if (data.pending) {
          timer = window.setTimeout(load, 1200)
          return
        }
        if (data.active === -1) {
          setAccount(data.accounts.length - 1)
          return
        }
        const list = await request<{ models: Model[] }>(
          'models',
          { account: data.active },
          abort.signal,
        )
        if (stopped()) return
        if (!list.models[0]) throw Error(t.noModels)
        setModels(list.models)
        setModel(list.models[0].id)
      } catch (e) {
        if (!stopped()) setError(message(e))
      } finally {
        if (!stopped()) setLoading(false)
      }
    }
    void load()
    return () => {
      abort.abort()
      window.clearTimeout(timer)
    }
  }, [retry])
  useEffect(() => () => controller.current?.abort(), [])
  useEffect(() => {
    if (scroll.current) scroll.current.scrollTop = scroll.current.scrollHeight
  }, [history, editing])
  async function login() {
    const popup = window.open('about:blank', '_blank')
    if (!popup) {
      setError(t.popup)
      return
    }
    popup.opener = null
    setLoading(true)
    setError('')
    try {
      const { url } = await request<{ url: string }>('login', { account })
      if (new URL(url).origin !== 'https://auth.openai.com') throw Error(t.unavailable)
      popup.location.replace(url)
      setRetry((x) => x + 1)
    } catch (e) {
      popup.close()
      setError(message(e))
      setLoading(false)
    }
  }
  async function disconnect(action: 'cancel' | 'logout') {
    setLoading(true)
    setError('')
    poll.current?.abort()
    try {
      const data = await request<Account>(action, { account: session?.active })
      setSession(data)
      setAccount(data.accounts.length - 1)
      setHistory([])
      setModels([])
      setPrompt('')
      setError(data.notice ?? '')
    } catch (e) {
      setError(message(e))
    } finally {
      setLoading(false)
    }
  }
  async function send() {
    const text = prompt.trim()
    if (!text || !model || busy || editing || controller.current) return
    const abort = new AbortController()
    controller.current = abort
    setEditing(true)
    setError('')
    setPrompt('')
    const next: Message[] = [...history, { role: 'user', text }]
    setHistory(next)
    try {
      const answer = await request<{ reply: string; sources: Sources }>(
        'edit',
        {
          account: session?.active,
          sources,
          compileError: compileError.slice(0, 1000),
          model,
          prompt: text,
          history: history.slice(-12).map((m) => ({ ...m, text: m.text.slice(0, 1300) })),
        },
        abort.signal,
      )
      if (abort.signal.aborted) return
      setHistory([...next, { role: 'assistant', text: answer.reply }])
      const changed = Object.keys(answer.sources).filter(
        (name) => answer.sources[name] !== sources[name],
      )
      if (changed.length) await onEdit(answer.sources, changed)
    } catch (e) {
      setHistory(history)
      setPrompt(text)
      if (!abort.signal.aborted) setError(message(e))
    } finally {
      controller.current = null
      setEditing(false)
    }
  }
  function dismiss() {
    setSession((prev) => prev && { ...prev, welcome: false })
    void request('welcome', { account: session?.active }).catch((e) => setError(message(e)))
  }
  return (
    <>
      {connected && session.welcome && (
        <Modal label={t.welcome} onClose={dismiss} onSubmit={dismiss}>
          <div className="dialog-content">
            <h2>{t.welcome}</h2>
            <p>
              {t.planNote} <Usage />
            </p>
            <div className="dialog-actions">
              <button type="submit" className="dark-button">
                {t.gotIt}
              </button>
            </div>
          </div>
        </Modal>
      )}
      {connected ? (
        <>
          <div className="row-between chat-account">
            <span className="ellipsis">{current}</span>
            <button disabled={busy || editing || loading} onClick={() => disconnect('logout')}>
              {t.signOut}
            </button>
          </div>
          <div className="chat-history" ref={scroll} role="log" aria-label={t.conversation}>
            {!history.length && (
              <div className="chat-intro">
                <h3>{t.question}</h3>
                <p>{t.example}</p>
              </div>
            )}
            {history.map(({ role, text }, i) => (
              <div className={'chat-message ' + role} key={i}>
                <strong>{role === 'user' ? t.you : 'ChatGPT'}</strong>
                <p>{text}</p>
              </div>
            ))}
            {editing && !busy && <output className="fine">{t.thinking}</output>}
          </div>
        </>
      ) : session?.pending ? (
        <div className="chat-intro">
          <h3>{t.waiting}</h3>
          <p>{t.waitNote}</p>
          <button className="cancel-login" onClick={() => disconnect('cancel')}>
            <X size={14} />
            {t.cancel}
          </button>
        </div>
      ) : (
        <div className="chat-intro">
          <h3>{t.question}</h3>
          <p>{t.intro}</p>
          {!!session?.accounts.length && (
            <Picker
              aria-label={t.account}
              value={account}
              onChange={(e) => setAccount(Number(e.target.value))}
              options={[
                ...session.accounts.map((label, value) => ({ value, label })),
                { value: -1, label: t.another },
              ]}
            />
          )}
          {session && (
            <button
              className="dark-button sign-in"
              data-oai-siwc-button=""
              disabled={loading}
              onClick={login}
            >
              {t.connect}
              <ArrowUpRight size={16} />
            </button>
          )}
          {!session && loading && <p className="fine">{t.connecting}</p>}
          <p className="fine">{t.planNote}</p>
        </div>
      )}
      {error && (
        <div className="chat-error" role="alert">
          <p className="danger">{error}</p>
          {(!session || (connected && !models.length)) && (
            <button disabled={loading} onClick={() => setRetry((x) => x + 1)}>
              {t.retry}
            </button>
          )}
        </div>
      )}
      {connected && (
        <>
          {models.length > 0 && (
            <div className="composer">
              <textarea
                aria-label={t.prompt}
                value={prompt}
                rows={3}
                disabled={editing || busy}
                maxLength={16000}
                placeholder={t.prompt}
                onChange={(e) => setPrompt(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault()
                    void send()
                  }
                }}
              />
              <div className="row-between">
                <Picker
                  aria-label={t.model}
                  value={model}
                  disabled={editing || busy}
                  onChange={(e) => setModel(e.target.value)}
                  options={models.map((m) => ({ value: m.id, label: m.name }))}
                />
                {editing ? (
                  <button
                    className="dark-button"
                    disabled={busy}
                    aria-label={t.stop}
                    onClick={() => {
                      controller.current?.abort()
                      void request('cancel', {
                        account: session.active,
                      }).catch(() => setError(t.unavailable))
                    }}
                  >
                    <Square size={14} />
                  </button>
                ) : (
                  <button
                    className="dark-button"
                    aria-label={t.send}
                    disabled={!prompt.trim() || busy}
                    onClick={send}
                  >
                    <ArrowUp size={16} />
                  </button>
                )}
              </div>
            </div>
          )}
          <div className="row-between fine">
            {t.plan} <Usage />
          </div>
        </>
      )}
      {!history.length && <p className="fine chat-privacy">{t.privacy}</p>}
    </>
  )
}

export function Picker({
  options,
  ...props
}: ComponentProps<'select'> & { options: { value: string | number; label: string }[] }) {
  return (
    <select className="picker" {...props}>
      {options.map((item) => (
        <option key={item.value} value={item.value}>
          {item.label}
        </option>
      ))}
    </select>
  )
}

function Modal({
  label,
  onClose,
  onSubmit,
  children,
}: {
  label: string
  onClose: () => void
  onSubmit: () => void
  children: ReactNode
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = dialog.current!
    el.showModal()
    el.querySelector('button')?.focus()
    return () => el.close()
  }, [])
  return (
    <dialog ref={dialog} aria-label={label} onCancel={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          onSubmit()
        }}
      >
        {children}
      </form>
    </dialog>
  )
}
