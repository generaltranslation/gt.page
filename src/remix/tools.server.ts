import { randomBytes } from 'node:crypto'
import { applyEdits, EditError, validateSources, type Sources } from './edits.ts'
import { body, isLoopback, fromApp, json, error } from './local.server.ts'
import { handleMcp, McpToolError } from './mcp.server.ts'

type Pending = ReturnType<typeof applyEdits> & { id: string; files: string[] }
type Share = {
  owner: string
  expires: number
  heartbeat: number
  sources: Sources
  pending?: Pending
  connected: boolean
  timer: ReturnType<typeof setTimeout>
}
const lifetime = 30 * 60_000
const idle = 2 * 60_000
const secret = () => randomBytes(32).toString('hex')

// Only virtual editor files live here. The MCP client can read and propose.
// A second secret lets the browser review or discard each proposal.
export function createToolBridge() {
  const shares = new Map<string, Share>()
  function close(token: string) {
    clearTimeout(shares.get(token)?.timer)
    shares.delete(token)
  }
  function get(token: string) {
    const share = shares.get(token)
    if (share && (share.expires <= Date.now() || share.heartbeat + idle <= Date.now())) {
      close(token)
      return
    }
    return share
  }
  async function manage(request: Request) {
    const url = new URL(request.url)
    if (!isLoopback(request, url) || !fromApp(request, url))
      return error('Connect from the local gt.page app at 127.0.0.1.', 403)
    const input = await body(request).catch(() => undefined)
    if (!input) return error('Invalid request.')
    if (input.action === 'share') {
      if (shares.size >= 16) return error('Close an existing connection first.', 429)
      try {
        validateSources(input.sources)
      } catch (e) {
        return e instanceof EditError ? error(e.message, e.status) : error('Invalid source.')
      }
      const token = secret()
      const share: Share = {
        owner: secret(),
        sources: input.sources,
        connected: false,
        expires: Date.now() + lifetime,
        heartbeat: Date.now(),
        timer: setTimeout(() => close(token), idle),
      }
      share.timer.unref()
      shares.set(token, share)
      return json({ token, owner: share.owner, expires: share.expires })
    }
    const token = typeof input.token === 'string' ? input.token : ''
    const share = get(token)
    if (!share || share.owner !== input.owner)
      return error('Connection expired. Connect again.', 410)
    if (input.action === 'end') {
      close(token)
      return json({})
    }
    if (input.action === 'poll') {
      share.heartbeat = Date.now()
      clearTimeout(share.timer)
      share.timer = setTimeout(() => close(token), Math.min(idle, share.expires - Date.now()))
      share.timer.unref()
      const pending = share.pending
      return json({
        connected: share.connected,
        proposal: pending && {
          id: pending.id,
          reply: pending.reply,
          files: pending.files,
        },
      })
    }
    const pending = share.pending
    if (!pending || input.id !== pending.id)
      return error('This proposal is no longer available.', 409)
    if (input.action === 'decline') {
      share.pending = undefined
      return json({})
    }
    if (input.action === 'preview') {
      share.pending = undefined
      share.sources = pending.sources
      return json({ sources: pending.sources, files: pending.files })
    }
    return error('Unknown action.')
  }

  async function mcp(request: Request) {
    const url = new URL(request.url)
    const origin = request.headers.get('origin')
    if (!isLoopback(request, url) || (origin !== null && origin !== url.origin))
      return error('Local connections only.', 403)
    const token = /^Bearer ([a-f0-9]{64})$/i.exec(request.headers.get('authorization') ?? '')?.[1]
    const share = token && get(token)
    if (!token || !share) return error('Connect through Customize in gt.page.', 401)
    const current = () => {
      if (get(token) !== share) throw new McpToolError('The connection expired.')
      share.connected = true
      return share
    }
    return handleMcp(request, {
      list: () => Object.keys(current().sources).sort(),
      read(file, fromLine = 1, lineCount = 1000) {
        const files = current().sources
        if (!Object.hasOwn(files, file)) throw new McpToolError('Unknown editor file.')
        return files[file]!.split('\n')
          .slice(fromLine - 1, fromLine - 1 + lineCount)
          .join('\n')
      },
      propose(input) {
        const link = current()
        if (link.pending)
          throw new McpToolError('Wait for the user to review the pending proposal in gt.page.')
        try {
          const change = applyEdits(input, link.sources)
          const files = Object.keys(change.sources).filter(
            (name) => change.sources[name] !== link.sources[name],
          )
          if (!files.length) throw new McpToolError('This proposal changes no files.')
          link.pending = { ...change, id: secret(), files }
          return (
            'Proposed changes to ' +
            files.join(', ') +
            '. Ask the user to preview them in gt.page. Nothing is saved yet.'
          )
        } catch (e) {
          if (e instanceof EditError) throw new McpToolError(e.message)
          throw e
        }
      },
    })
  }
  return { manage, mcp }
}
export const toolBridge = createToolBridge()
