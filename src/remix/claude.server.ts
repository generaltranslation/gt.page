import { object, type ModelInput } from './edits.ts'

// Only these messages may cross the server boundary. Provider error bodies
// and network exceptions can contain request data.
export class ClaudeError extends Error {
  readonly status: number

  constructor(message: string, status = 502) {
    super(message)
    this.name = 'ClaudeError'
    this.status = status
  }
}

function failed(status: number) {
  switch (status) {
    case 401:
      return new ClaudeError('Check your Anthropic API key and reconnect.', 401)
    case 402:
      return new ClaudeError('Check your Claude API billing in the Claude Console.', 402)
    case 403:
      return new ClaudeError('This Anthropic API key does not have the required access.', 403)
    case 404:
      return new ClaudeError('This Claude model is unavailable. Choose another model.', 404)
    case 400:
    case 413:
      return new ClaudeError(
        'Claude could not process this request. Check your workspace key or try a shorter request.',
        status,
      )
    case 429:
      return new ClaudeError('Claude usage limit reached. Try again later.', 429)
    case 529:
    case 503:
      return new ClaudeError('Claude is busy. Try again later.', 503)
    default:
      return new ClaudeError('Claude could not complete this request. Try again.')
  }
}

function parse(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    throw new ClaudeError('Claude returned invalid JSON. Try again.')
  }
}

// Bound the decoded body even for chunked or compressed responses.
async function read(response: Response, signal: AbortSignal) {
  if (!response.body) throw new ClaudeError('Claude returned an empty response.')
  const reader = response.body.getReader()
  const cancel = () => {
    void reader.cancel().catch(() => {})
  }
  signal.addEventListener('abort', cancel)
  try {
    const decoder = new TextDecoder('utf-8', { fatal: true })
    let remaining = 1024 * 1024
    let text = ''
    for (;;) {
      signal.throwIfAborted()
      const { done, value } = await reader.read()
      signal.throwIfAborted()
      if (done) return parse(text + decoder.decode())
      remaining -= value.byteLength
      if (remaining < 0)
        throw new ClaudeError('The Claude response is too large. Ask for a smaller change.')
      text += decoder.decode(value, { stream: true })
    }
  } finally {
    signal.removeEventListener('abort', cancel)
    cancel()
  }
}

async function request(key: string, signal: AbortSignal, input?: ModelInput) {
  signal.throwIfAborted()
  if (!/^[\x21-\x7e]{1,1024}$/.test(key)) throw failed(401)
  const path = input ? 'messages' : 'models?limit=1000'
  try {
    const response = await fetch('https://api.anthropic.com/v1/' + path, {
      method: input ? 'POST' : 'GET',
      headers: {
        'x-api-key': key,
        'anthropic-version': '2026-10-21',
        ...(input && { 'Content-Type': 'application/json' }),
      },
      signal,
      cache: 'no-store',
      redirect: 'error',
      body:
        input &&
        JSON.stringify({
          model: input.model,
          system: input.instructions,
          messages: input.messages.map(({ role, content }) => ({
            role,
            content,
          })),
          max_tokens: 8192,
          output_config: {
            format: { type: 'json_schema', schema: input.schema },
          },
        }),
    })
    if (!response.ok) {
      void response.body?.cancel().catch(() => {})
      throw failed(response.status)
    }
    return await read(response, signal)
  } catch (error) {
    signal.throwIfAborted()
    if (error instanceof ClaudeError) throw error
    throw new ClaudeError('Could not reach Claude. Check your connection and try again.')
  }
}

export async function listClaudeModels(key: string, signal: AbortSignal) {
  const result = await request(key, signal)
  if (!object(result) || !Array.isArray(result.data))
    throw new ClaudeError('Could not load the Claude model list.')
  const models: { id: string; name: string }[] = []
  for (const model of result.data) {
    if (!object(model)) continue
    const { id, display_name: name, capabilities } = model
    if (
      typeof id !== 'string' ||
      !/^claude-[\w.:-]{1,121}$/.test(id) ||
      typeof name !== 'string' ||
      !name.trim() ||
      name.length > 160
    )
      continue
    if (
      object(capabilities) &&
      object(capabilities.structured_outputs) &&
      capabilities.structured_outputs.supported === false
    )
      continue
    models.push({ id, name })
  }
  return models
}

export async function askClaude(
  key: string,
  input: ModelInput,
  signal: AbortSignal,
): Promise<unknown> {
  const result = await request(key, signal, input)
  if (!object(result)) throw new ClaudeError('Invalid Claude response.')
  if (result.stop_reason === 'refusal')
    throw new ClaudeError('Claude declined the request. Try rephrasing it.')
  if (result.stop_reason !== 'end_turn' || !Array.isArray(result.content))
    throw new ClaudeError('Claude did not finish. Ask for a smaller change.')
  // Thinking blocks can precede the single structured text result.
  const blocks: unknown[] = result.content.filter(
    (block: unknown) => object(block) && block.type === 'text',
  )
  const [block] = blocks
  if (blocks.length !== 1 || !object(block) || typeof block.text !== 'string')
    throw new ClaudeError('Claude did not return a single answer. Try again.')
  return parse(block.text)
}
