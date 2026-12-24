import { listClaudeModels, askClaude, ClaudeError } from './claude.server.ts'
import { EditError, applyEdits, modelInput, type EditRequest } from './edits.ts'
import { body, error, json, fromApp, isLoopback } from './local.server.ts'

// The panel supplies its own temporary key. Never fall back to credentials
// from the server environment or persist this request.
export async function claude(request: Request) {
  const url = new URL(request.url)
  if (!isLoopback(request, url) || !fromApp(request, url))
    return error('Use the local gt.page app at 127.0.0.1 to connect Claude.', 403)
  const input = await body(request).catch(() => undefined)
  if (!input || typeof input.key !== 'string' || !input.key.trim() || input.key.length > 1024)
    return error('Enter an Anthropic workspace API key.')
  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(180_000)])
  try {
    if (input.action === 'models')
      return json({ models: await listClaudeModels(input.key, signal) })
    if (input.action !== 'edit') return error('Unknown action.')
    const edit = input as EditRequest
    const output = await askClaude(input.key, modelInput(edit), signal)
    signal.throwIfAborted()
    return json(applyEdits(output, edit.sources))
  } catch (e) {
    if (e instanceof ClaudeError || e instanceof EditError) return error(e.message, e.status)
    if (signal.aborted) return error('Request stopped. Try again.', 408)
    return error('Could not complete the Claude request.', 502)
  }
}
