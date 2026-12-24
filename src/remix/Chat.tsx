import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from 'react'
import { ArrowUp, ArrowUpRight, Square, X } from 'lucide-react'
import { applyEdits, modelInput, type Sources, type EditRequest } from './edits.ts'
import { askCompatible, compatibleEndpoint } from './compatible.ts'
import { ToolConnection } from './ToolConnection'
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
async function request<T>(
  action: string,
  params: object = {},
  signal?: AbortSignal,
  provider: 'chatgpt' | 'claude' = 'chatgpt',
): Promise<T> {
  const response = await fetch('/auth/' + provider, {
    method: 'POST',
    credentials: 'same-origin',
    redirect: 'error',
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
  return error instanceof Error && !(error instanceof DOMException) && !(error instanceof TypeError)
    ? error.message
    : t.unavailable
}
function Usage() {
  return (
    <a target="_blank" rel="noopener noreferrer" href="https://chatgpt.com/settings/usage">
      {t.usage} <ArrowUpRight size={14} />
    </a>
  )
}
export function Chat(props: Props) {
  const [tool, setTool] = useState('chatgpt')
  return (
    <>
      <div className="row-between provider-choice">
        <span>{t.tool}</span>
        <Picker
          aria-label={t.tool}
          disabled={props.busy || props.editing}
          value={tool}
          onChange={(e) => setTool(e.target.value)}
          options={[
            { value: 'chatgpt', label: 'ChatGPT' },
            { value: 'claude', label: t.claude },
            { value: 'other', label: t.other },
          ]}
        />
      </div>
      {tool === 'chatgpt' ? (
        <ChatGPT {...props} />
      ) : (
        <OtherTool key={tool} claude={tool === 'claude'} {...props} />
      )}
    </>
  )
}
function ChatGPT(props: Props) {
  const { busy, editing } = props
  const [session, setSession] = useState<Account>()
  const [account, setAccount] = useState(-1)
  const [models, setModels] = useState<Model[]>([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [retry, setRetry] = useState(0)
  const poll = useRef<AbortController | null>(null)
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
      setModels([])
      setError(data.notice ?? '')
    } catch (e) {
      setError(message(e))
    } finally {
      setLoading(false)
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

      {connected && models.length > 0 && (
        <Conversation
          {...props}
          service="ChatGPT"
          models={models}
          ask={(edit, signal) => request('edit', { ...edit, account: session.active }, signal)}
          cancel={() => {
            void request('cancel', { account: session.active }).catch(() => setError(t.unavailable))
          }}
        />
      )}
      {connected && (
        <div className="row-between fine">
          {t.plan}
          <Usage />
        </div>
      )}
      {!connected && <p className="fine chat-privacy">{t.privacy}</p>}
    </>
  )
}

type Answer = { reply: string; sources: Sources }
type Connection = {
  service: string
  models: Model[]
  ask: (edit: EditRequest, signal: AbortSignal) => Promise<Answer>
  cancel?: () => void
}
function Conversation({
  sources,
  compileError,
  busy,
  editing,
  setEditing,
  onEdit,
  service,
  models,
  ask,
  cancel,
}: Props & Connection) {
  const [model, setModel] = useState(models[0]?.id ?? '')
  const [error, setError] = useState('')
  const [history, setHistory] = useState<Message[]>([])
  const [prompt, setPrompt] = useState('')
  const controller = useRef<AbortController | null>(null)
  const scroll = useRef<HTMLDivElement>(null)
  useEffect(() => () => controller.current?.abort(), [])
  useEffect(() => {
    if (scroll.current) scroll.current.scrollTop = scroll.current.scrollHeight
  }, [history, editing])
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
      const answer = await ask(
        {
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

  return (
    <>
      <div className="chat-history" ref={scroll} role="log" aria-label={t.conversation}>
        {!history.length && (
          <div className="chat-intro">
            <h3>{t.question}</h3>
            <p>{t.example}</p>
          </div>
        )}
        {history.map(({ role, text }, i) => (
          <div className={'chat-message ' + role} key={i}>
            <strong>{role === 'user' ? t.you : service}</strong>
            <p>{text}</p>
          </div>
        ))}
        {editing && !busy && <output className="fine">{t.thinking}</output>}
      </div>

      {error && (
        <p role="alert" className="danger">
          {error}
        </p>
      )}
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
            aria-label={service === 'ChatGPT' ? t.model : t.modelLabel}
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
                cancel?.()
              }}
            >
              <Square size={14} />
            </button>
          ) : (
            <button
              className="dark-button"
              aria-label={service === 'ChatGPT' ? t.send : t.ask}
              disabled={!prompt.trim() || busy}
              onClick={send}
            >
              <ArrowUp size={16} />
            </button>
          )}
        </div>
      </div>

      {!history.length && <p className="fine chat-privacy">{t.privacy}</p>}
    </>
  )
}

function OtherTool({ claude, ...props }: Props & { claude: boolean }) {
  const [connection, setConnection] = useState<Connection>()
  const [share, setShare] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const attempt = useRef<AbortController | null>(null)
  useEffect(() => () => attempt.current?.abort(), [])
  async function connect(form: HTMLFormElement) {
    if (loading) return
    const fields = new FormData(form)
    const field = (name: string) => {
      const value = fields.get(name)
      return typeof value === 'string' ? value.trim() : ''
    }
    const key = field('key')
    const controller = new AbortController()
    attempt.current = controller
    setLoading(true)
    setError('')
    try {
      if (claude) {
        const { models } = await request<{ models: Model[] }>(
          'models',
          { key },
          controller.signal,
          'claude',
        )
        if (!models.length) throw Error(t.noModels)
        setConnection({
          models,
          service: t.claude,
          ask: (edit, signal) => request('edit', { ...edit, key }, signal, 'claude'),
        })
      } else {
        const endpoint = compatibleEndpoint(field('url'))
        const id = field('model')
        setConnection({
          models: [{ id, name: id }],
          service: new URL(endpoint).host,
          ask: async (edit, signal) => {
            const response = await askCompatible(
              endpoint,
              key,
              modelInput(edit),
              AbortSignal.any([signal, AbortSignal.timeout(180_000)]),
            )
            return applyEdits(response, edit.sources)
          },
        })
      }
    } catch (e) {
      if (!controller.signal.aborted) setError(message(e))
    } finally {
      setLoading(false)
    }
  }
  if (connection)
    return (
      <>
        <div className="row-between chat-account">
          <span className="ellipsis" title={connection.service}>
            {connection.service}
          </span>
          <button disabled={props.editing || props.busy} onClick={() => setConnection(undefined)}>
            {t.signOut}
          </button>
        </div>
        <Conversation {...props} {...connection} />
      </>
    )
  if (share)
    return (
      <ToolConnection
        {...props}
        claude={claude}
        close={(notice) => {
          setError(notice ?? '')
          setShare(false)
        }}
      />
    )
  return (
    <>
      <div className="chat-intro connect-tool">
        <h3>{claude ? t.claudeTitle : t.mcpTitle}</h3>
        <p>{claude ? t.claudeInfo : t.mcpInfo}</p>
        <button
          className="dark-button sign-in"
          disabled={loading || props.busy}
          onClick={() => {
            setError('')
            setShare(true)
          }}
        >
          {claude ? t.claudeConnect : t.mcpConnect}
        </button>
        <details className="provider-api">
          <summary>{claude ? t.apiTitle : t.customTitle}</summary>
          <form
            autoComplete="off"
            onSubmit={(e) => {
              e.preventDefault()
              void connect(e.currentTarget)
            }}
          >
            <p className="fine">
              {claude ? t.apiNote : t.customNote}{' '}
              {claude && (
                <a
                  href="https://platform.claude.com/keys/api-keys"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {t.getKey}
                  <ArrowUpRight size={14} />
                </a>
              )}
            </p>
            {!claude && (
              <>
                <label>
                  {t.endpoint}
                  <input
                    type="url"
                    name="url"
                    required
                    spellCheck={false}
                    placeholder="https://example.com/v1"
                  />
                </label>
                <label>
                  {t.modelId}
                  <input
                    name="model"
                    required
                    maxLength={200}
                    pattern=".*\S.*"
                    spellCheck={false}
                  />
                </label>
              </>
            )}
            <label>
              {claude ? t.key : t.optionalKey}
              <input
                name="key"
                type="password"
                autoComplete="off"
                required={claude}
                maxLength={1024}
              />
            </label>
            <p className="fine">{t.ephemeral}</p>
            <button className="dark-button" type="submit" disabled={loading}>
              {loading ? t.connecting : claude ? t.apiConnect : t.customConnect}
            </button>
          </form>
        </details>
        {error && (
          <p className="danger" role="alert">
            {error}
          </p>
        )}
      </div>
      <p className="fine chat-privacy">{t.shared}</p>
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
