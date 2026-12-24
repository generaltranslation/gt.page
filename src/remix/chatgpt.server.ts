import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import {
  ChatGPTLoginError,
  prepareLogin,
  finishLogin,
  refreshLogin,
  revokeLogin,
  type Credentials,
} from './chatgpt-auth.server.ts'
import {
  ChatGPTError,
  listModels,
  editWithChatGPT,
  type EditRequest,
} from './chatgpt-edit.server.ts'

type Account = Pick<Credentials, 'clientId' | 'subject' | 'email'>
type Profile = {
  hostId: string
  accounts: Account[]
  active?: Credentials
  welcomed?: boolean
}
type Session = {
  profile: Profile
  login?: ReturnType<typeof prepareLogin>
  notice?: string
  connecting?: boolean
  working?: AbortController
  lastUsed: number
}
const headers = {
  'cache-control': 'no-store',
  'referrer-policy': 'no-referrer',
  'x-content-type-options': 'nosniff',
  'content-security-policy': "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
}
function json(value: unknown, status = 200) {
  return Response.json(value, { status, headers })
}
function error(message: string, status = 400) {
  return json({ error: message }, status)
}
// Only fixed text is rendered here. Remove the one-use code from history
// before closing the login tab. Some browsers require the user to close it.
function finishTab(connected: boolean) {
  const nonce = randomBytes(18).toString('base64')
  const message = connected ? 'Connected to ChatGPT.' : 'Sign-in did not finish.'
  return new Response(
    `<!doctype html><html lang="en"><meta charset="utf-8"><title>gt.page</title>
    <p>${message} Close this tab and return to gt.page.</p>
    <script nonce="${nonce}">history.replaceState(null, "", location.pathname); window.close()</script></html>`,
    {
      headers: {
        ...headers,
        'content-type': 'text/html; charset=utf-8',
        'content-security-policy':
          headers['content-security-policy'] + "; script-src 'nonce-" + nonce + "'",
      },
    },
  )
}
function activeAccount({ active, accounts }: Profile) {
  return active ? accounts.findIndex((account) => account.clientId === active.clientId) : -1
}
function status(session: Session) {
  const { active, accounts, welcomed } = session.profile
  const response = json({
    accounts: accounts.map(({ email }, index) => (email || 'ChatGPT') + ' · ' + (index + 1)),
    active: activeAccount(session.profile),
    pending: !!(session.login || session.connecting),
    welcome: !!active && !welcomed,
    notice: session.notice,
  })
  session.notice = undefined
  return response
}

async function body(request: Request) {
  const reader = request.body?.getReader()
  if (!reader) return
  const chunks: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    if ((size += value.length) > 1_500_000) {
      await reader.cancel()
      return
    }
    chunks.push(value)
  }
  const input: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'))
  if (input && typeof input === 'object' && !Array.isArray(input))
    return input as Record<string, unknown>
}

const provider = {
  prepareLogin,
  finishLogin,
  refreshLogin,
  revokeLogin,
  listModels,
  editWithChatGPT,
}

// One profile per browser. Keep credentials outside the Vite root and source bundle.
export function createChatGPTService(
  directory = join(homedir(), '.config', 'gt-page', 'chatgpt'),
  api = provider,
) {
  const sessions = new Map<string, Session>()
  return async function handle(request: Request) {
    const url = new URL(request.url)
    if (
      url.protocol !== 'http:' ||
      url.hostname !== '127.0.0.1' ||
      request.headers.get('host') !== url.host ||
      request.headers.has('forwarded') ||
      request.headers.has('x-forwarded-host') ||
      request.headers.has('x-forwarded-for')
    ) {
      return error('ChatGPT sign-in is available in the local gt.page app at 127.0.0.1.', 403)
    }
    const callback = request.method === 'GET' && url.pathname === '/auth/callback'
    if (
      !callback &&
      (request.method !== 'POST' ||
        url.pathname !== '/auth/chatgpt' ||
        request.headers.get('origin') !== url.origin ||
        request.headers.get('content-type')?.split(';')[0] !== 'application/json')
    )
      return error('Open Customize in gt.page to continue.', 403)
    const input = callback ? undefined : await body(request).catch(() => undefined)
    if (!callback && !input) return error('Invalid or oversized request.')
    const name = 'gt-page-chatgpt-' + url.port
    const cookie = request.headers
      .get('cookie')
      ?.split(/;\s*/)
      .find((c) => c.startsWith(name + '='))
      ?.slice(name.length + 1)
    const now = Date.now()
    for (const [key, entry] of sessions)
      if (!entry.working && !entry.connecting && now - entry.lastUsed > 30 * 60_000)
        sessions.delete(key)
    const pathFor = (secret: string) =>
      join(directory, createHash('sha256').update(secret).digest('hex') + '.json')
    const existing = cookie && /^[a-f0-9]{64}$/.test(cookie) ? pathFor(cookie) : ''
    try {
      let session = sessions.get(existing)
      if (!session && existing && existsSync(existing)) {
        session = {
          profile: JSON.parse(readFileSync(existing, 'utf8')),
          lastUsed: now,
        }
        sessions.set(existing, session)
      }
      if (!session) {
        if (input?.action !== 'status')
          return error('Open Customize again to start a new session.', 401)
        const secret = randomBytes(32).toString('hex')
        session = {
          profile: { hostId: 'urn:uuid:' + randomUUID(), accounts: [] },
          lastUsed: now,
        }
        sessions.set(pathFor(secret), session)
        const response = status(session)
        response.headers.set(
          'set-cookie',
          name + '=' + secret + '; Path=/auth/; HttpOnly; SameSite=Lax; Max-Age=31536000',
        )
        return response
      }
      session.lastUsed = now
      const profile = session.profile
      function save() {
        mkdirSync(directory, { recursive: true, mode: 0o700 })
        const tmp = existing + '.' + randomUUID()
        writeFileSync(tmp, JSON.stringify(profile), {
          flag: 'wx',
          mode: 0o600,
        })
        renameSync(tmp, existing)
      }
      if (session.login && now >= session.login.expiresAt) {
        session.login = undefined
        session.notice = 'Sign-in expired. Please try again.'
      }
      if (callback) {
        const pending = session.login
        if (!pending || pending.state !== url.searchParams.get('state'))
          return error('This sign-in link has expired. Return to gt.page to try again.')
        session.login = undefined
        session.connecting = true
        try {
          const next = await api.finishLogin(pending, url.searchParams)
          const { clientId, subject, email } = next
          const known = profile.accounts.find((a) => a.clientId === clientId)
          if (known && known.subject !== subject) throw Error()
          if (!known) profile.accounts.push({ clientId, subject, email })
          profile.active = next
          save()
        } catch (e) {
          profile.active = undefined
          session.notice =
            e instanceof ChatGPTLoginError
              ? e.message
              : 'Could not verify sign-in. Please try again.'
        } finally {
          session.connecting = false
        }
        return finishTab(!!profile.active)
      }
      if (input?.action === 'status') return status(session)
      if (session.connecting) return error('Sign-in is in progress.', 409)
      if (input?.action === 'login' && !profile.active) {
        const index = input.account
        if (
          index !== -1 &&
          (typeof index !== 'number' || !Number.isInteger(index) || !profile.accounts[index])
        )
          return error('Choose a ChatGPT account.')
        const account = profile.accounts[index]
        save()
        session.notice = undefined
        session.login = api.prepareLogin({
          ...account,
          hostId: profile.hostId,
          redirectUri: url.origin + '/auth/callback',
        })
        return json({ url: session.login.url })
      }
      // Another tab may have changed accounts since this chat was opened.
      if (profile.active && input?.account !== activeAccount(profile))
        return error('The ChatGPT account changed. Reopen Customize.', 409)
      if (input?.action === 'cancel') {
        session.login = undefined
        session.working?.abort()
        return status(session)
      }
      if (!profile.active) return error('Connect your ChatGPT account first.', 401)
      if (input?.action === 'logout') {
        session.working?.abort()
        const previous = profile.active
        profile.active = undefined
        save()
        if (!(await api.revokeLogin(previous)))
          session.notice = 'Signed out here. Confirm disconnection in ChatGPT settings.'
        return status(session)
      }
      if (input?.action === 'welcome') {
        profile.welcomed = true
        save()
        return status(session)
      }
      if (input?.action !== 'models' && input?.action !== 'edit') return error('Unknown action.')
      if (session.working) return error('A request is already in progress.', 409)
      const controller = new AbortController()
      session.working = controller
      const signal = AbortSignal.any([
        controller.signal,
        request.signal,
        AbortSignal.timeout(180000),
      ])
      try {
        const active = profile.active
        if (active.expiresAt <= Date.now() + 60000) {
          const renewed = await api.refreshLogin(active)
          if (profile.active !== active) return error('Signed out.', 401)
          profile.active = renewed
          save()
        }
        const token = profile.active.accessToken
        if (input.action === 'models') return json({ models: await api.listModels(token, signal) })
        return json(await api.editWithChatGPT(token, input as EditRequest, signal))
      } finally {
        session.working = undefined
      }
    } catch (e) {
      if (e instanceof ChatGPTError) return error(e.message, e.status)
      if (e instanceof ChatGPTLoginError) return error(e.message, 401)
      if (e instanceof Error && (e.name === 'AbortError' || e.name === 'TimeoutError'))
        return error('Request stopped. Try again.', 408)
      return error('Could not complete the ChatGPT request. Try again or reconnect.', 502)
    }
  }
}
export const chatGPT = createChatGPTService()
