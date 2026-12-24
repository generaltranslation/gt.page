import { useEffect, useState } from 'react'
import { Copy, Check } from 'lucide-react'
import type { Sources } from './edits.ts'
import { chat as t } from './messages.en-US.ts'

type Access = { token: string; owner: string; expires: number }
type Status = {
  connected: boolean
  proposal?: { id: string; reply: string; files: string[] }
}
type Props = {
  claude: boolean
  sources: Sources
  busy: boolean
  editing: boolean
  setEditing: (editing: boolean) => void
  onEdit: (sources: Sources, files: string[]) => Promise<void>
  close: (notice?: string) => void
}

async function manage<T>(action: string, params: object): Promise<T> {
  const response = await fetch('/auth/tools', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ action, ...params }),
    cache: 'no-store',
    redirect: 'error',
    keepalive: action === 'end',
  })
  const result = await response.json()
  if (!response.ok) throw Error(result.error || t.unavailable)
  return result
}

function claudeCommand(value: string) {
  // The URL is loopback only and the generated token contains hex digits.
  if (!/^[0-9a-f]{64}$/.test(value) || location.hostname !== '127.0.0.1') throw Error(t.unavailable)
  const config = {
    mcpServers: {
      'gt-page': {
        type: 'http',
        url: location.origin + '/mcp',
        headers: { Authorization: 'Bearer ' + value },
      },
    },
  }
  return (
    "claude --tools '' --strict-mcp-config --mcp-config '" +
    JSON.stringify(config) +
    "' --append-system-prompt 'Use the gt-page MCP tools to inspect editor source and propose edits. Do not change files on disk.'"
  )
}

function CopyDetail({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false)
  const [manual, setManual] = useState(false)
  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), 1800)
    return () => clearTimeout(timer)
  }, [copied])
  return (
    <>
      <button
        className="copy-detail"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value)
            setCopied(true)
          } catch {
            setManual(true)
          }
        }}
      >
        {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? t.copied : label}
      </button>
      {manual && (
        <>
          <p className="fine">{t.copyError}</p>
          <textarea aria-label={label} readOnly value={value} onFocus={(e) => e.target.select()} />
        </>
      )}
    </>
  )
}

export function ToolConnection({
  claude,
  sources,
  busy,
  editing,
  setEditing,
  onEdit,
  close,
}: Props) {
  const [initial] = useState(sources)
  const [snapshot, setSnapshot] = useState(sources)
  const [access, setAccess] = useState<Access>()
  const [state, setState] = useState<Status>({ connected: false })
  const [error, setError] = useState('')
  const { proposal } = state
  const stale = sources !== snapshot
  useEffect(() => {
    if (stale) close(t.changed)
  }, [stale, close])

  useEffect(() => {
    let live = true
    const active = () => live
    let timer: number
    let link: Access | undefined
    function end() {
      live = false
      window.clearTimeout(timer)
      if (link) void manage('end', link).catch(() => {})
    }
    async function poll() {
      if (!active() || !link) return
      try {
        const data = await manage<Status>('poll', link)
        if (!active()) return
        setState(data)
        timer = window.setTimeout(poll, 1800)
      } catch (e) {
        if (active()) setError(e instanceof Error && e.name === 'Error' ? e.message : t.unavailable)
      }
    }
    async function start() {
      try {
        link = await manage<Access>('share', { sources: initial })
        if (!active()) {
          end()
          return
        }
        setAccess(link)
        await poll()
      } catch (e) {
        if (active()) setError(e instanceof Error && e.name === 'Error' ? e.message : t.unavailable)
      }
    }
    void start()
    window.addEventListener('pagehide', end)
    return () => {
      window.removeEventListener('pagehide', end)
      end()
    }
  }, [initial])

  async function review(action: 'preview' | 'decline') {
    if (!access || !proposal || stale || busy || editing) return
    setEditing(true)
    try {
      const result = await manage<{ sources: Sources; files: string[] }>(action, {
        ...access,
        id: proposal.id,
      })
      setState({ connected: true })
      if (action === 'preview') {
        setSnapshot(result.sources)
        await onEdit(result.sources, result.files)
      }
    } catch {
      setError(t.unavailable)
    } finally {
      setEditing(false)
    }
  }
  return (
    <>
      <div className="row-between chat-account">
        <output>
          {stale || error
            ? ''
            : !access
              ? t.connecting
              : state.connected
                ? t.activeTool
                : t.waitingForTool}
        </output>
        <button disabled={busy || editing} onClick={() => close()}>
          {t.signOut}
        </button>
      </div>
      {error || stale ? (
        <p className="danger" role="alert">
          {stale ? t.changed : error}
        </p>
      ) : (
        access && (
          <>
            {proposal && (
              <div className="tool-proposal">
                <strong>{t.proposal}</strong>
                <p>{proposal.reply}</p>
                <p className="fine">{proposal.files.join(', ')}</p>
                <div className="studio-buttons">
                  <button disabled={editing || busy} onClick={() => review('decline')}>
                    {t.decline}
                  </button>
                  <button
                    className="dark-button"
                    disabled={editing || busy}
                    onClick={() => review('preview')}
                  >
                    {t.preview}
                  </button>
                </div>
              </div>
            )}
            <div className="tool-access">
              <strong>{claude ? 'Claude Code' : t.setup}</strong>
              <p>{claude ? t.commandHelp : t.mcpInfo}</p>
              {claude ? (
                <CopyDetail label={t.command} value={claudeCommand(access.token)} />
              ) : (
                <>
                  <CopyDetail label={t.copyUrl} value={location.origin + '/mcp'} />
                  <CopyDetail label={t.copyToken} value={access.token} />
                </>
              )}
              <p className="fine">{t.linkInfo}</p>
            </div>
            <p className="fine chat-privacy">{t.shared}</p>
          </>
        )
      )}
    </>
  )
}
