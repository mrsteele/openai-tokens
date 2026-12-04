const getModel = require('./models')
const { resolveModel } = require('./models')
const { encode } = require('./encoder')
const { countMessageTokens } = require('./counters')
const { contentToText } = require('./content')

const firstModel = (model) => [].concat(model ?? [])[0]

const isTokenArray = (value) => Array.isArray(value) && value.length > 0 && value.every(Number.isInteger)

/**
 * Works out what kind of request a body is:
 * - 'chat'      - Chat Completions (`messages`)
 * - 'responses' - Responses API (`input` as message items, or a string sent to a chat model)
 * - 'embedding' - Embeddings (`input` as text, text list or token ids)
 * @param {object} body
 * @returns {'chat'|'responses'|'embedding'}
 */
const getRequestKind = (body = {}) => {
  if (Array.isArray(body.messages) || !('input' in body)) {
    return 'chat'
  }

  const { input } = body
  if (Array.isArray(input) && input.some(item => item && typeof item === 'object' && !Array.isArray(item))) {
    return 'responses'
  }
  if ('instructions' in body || 'max_output_tokens' in body || 'previous_response_id' in body) {
    return 'responses'
  }

  const info = resolveModel(firstModel(body.model))
  if (typeof input === 'string' && info && info.type !== 'embedding') {
    return 'responses'
  }
  return 'embedding'
}

const outputToText = (output) => (typeof output === 'string' || Array.isArray(output) ? contentToText(output) : JSON.stringify(output ?? ''))

/**
 * Converts one Responses API input item to the chat message it costs the same as.
 * Returns null for items that are not counted (reasoning, built-in tool calls, references).
 */
const itemToMessage = (item) => {
  if (typeof item === 'string') {
    return { role: 'user', content: item }
  }
  if (!item || typeof item !== 'object') {
    return null
  }

  const type = item.type || (item.role ? 'message' : '')
  if (type === 'message') {
    return { role: item.role || 'user', content: item.content }
  }
  if (type === 'function_call' || type === 'custom_tool_call') {
    return {
      role: 'assistant',
      content: null,
      tool_calls: [{ function: { name: item.name || '', arguments: item.arguments ?? item.input ?? '' } }]
    }
  }
  if (type === 'function_call_output' || type === 'custom_tool_call_output') {
    return { role: 'tool', content: outputToText(item.output) }
  }
  return null
}

/** The Responses API body as the chat messages it is billed like (instructions become a system message). */
const responsesToMessages = (body = {}) => {
  const messages = []
  if (typeof body.instructions === 'string' && body.instructions) {
    messages.push({ role: 'system', content: body.instructions })
  }
  const items = typeof body.input === 'string' ? [body.input] : [].concat(body.input ?? [])
  for (const item of items) {
    const message = itemToMessage(item)
    if (message) {
      messages.push(message)
    }
  }
  return messages
}

const countEmbeddingInput = (input, model) => {
  if (isTokenArray(input)) {
    return input.length
  }
  if (Array.isArray(input)) {
    return input.reduce((total, item) => total + (Array.isArray(item) ? item.length : encode(contentToText(item), model).length), 0)
  }
  return encode(contentToText(input), model).length
}

// exact counting is opt-in for Chat Completions (it changed results in 3.x) and always on for the Responses API
const isExact = (body = {}, kind = getRequestKind(body)) => kind === 'responses' || Boolean(body.opts?.exact)

/**
 * Counts the prompt tokens of a request body.
 * - embeddings: the tokens of every input
 * - chat: message content only, or (with `opts.exact`) the billed prompt including message overhead and tools
 * - responses: the billed prompt, including instructions, overhead and tools
 * @param {object} body
 * @returns {number}
 */
const countRequestTokens = (body = {}) => {
  const kind = getRequestKind(body)
  const model = firstModel(body.model)

  if (kind === 'embedding') {
    return countEmbeddingInput(body.input, model)
  }

  const messages = kind === 'responses' ? responsesToMessages(body) : (body.messages || [])
  if (isExact(body, kind)) {
    return countMessageTokens(messages, model, { tools: body.tools })
  }
  return messages.reduce((total, message) => total + encode(contentToText(message?.content), model).length, 0)
}

/** Output tokens the request asks for, which exact counting keeps free. */
const requestedOutput = (body = {}) => Number(body.max_output_tokens ?? body.max_completion_tokens ?? body.max_tokens ?? 0) || 0

/**
 * The most prompt tokens a request may use: the model's input limit (or a smaller `opts.limit`)
 * minus `opts.buffer`. With exact counting and no buffer, the requested output tokens are kept free instead.
 * @param {object} body
 * @returns {number}
 */
const getRequestLimit = (body = {}) => {
  const modelLimit = getModel(firstModel(body.model)).tokens
  // a custom limit can tighten the model window, never widen it
  const limit = body.opts?.limit ? Math.min(body.opts.limit, modelLimit) : modelLimit
  const buffer = body.opts?.buffer ?? (isExact(body) ? requestedOutput(body) : 0)
  return limit - (buffer || 0)
}

module.exports = {
  getRequestKind,
  countRequestTokens,
  getRequestLimit,
  responsesToMessages,
  isTokenArray,
  firstModel
}
