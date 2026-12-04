const { getModelLimit } = require('./utils')
const { encode, decode } = require('./encoder')
const { getRequestKind, countRequestTokens, getRequestLimit, isTokenArray, firstModel } = require('./request')

const truncateMessage = (content, model, limit) => {
  const actualLimit = limit ?? getModelLimit(model)
  const encoded = encode(content, model)
  return decode(encoded.slice(0, Math.max(actualLimit, 0)), model)
}

const truncateInput = (item, model, limit) => (Array.isArray(item) ? item.slice(0, limit) : truncateMessage(item, model, limit))

const truncateEmbedding = (originalBody = {}) => {
  const { opts, ...body } = originalBody
  const limit = getRequestLimit(originalBody)
  const model = firstModel(body.model)

  // a single list of token ids is one input, not many
  if (isTokenArray(body.input) || !Array.isArray(body.input)) {
    return { ...body, input: truncateInput(body.input, model, limit) }
  }
  return { ...body, input: body.input.map(item => truncateInput(item, model, limit)) }
}

const OUTPUT_TYPES = /_output$/
const CALL_TYPES = /(^|_)call$/

/**
 * Describes one conversation item for grouping:
 * - role: 'system' items are never removed; 'user' and 'assistant' are removed in pairs
 * - callIds: tool calls this item makes
 * - answers: the tool call this item is the result of
 * - attachNext: reasoning items travel with the item after them
 */
const describe = (item) => {
  if (typeof item === 'string') {
    return { role: 'user', callIds: [] }
  }
  const role = item?.role
  const type = item?.type || ''

  if (role === 'system' || role === 'developer') {
    return { role: 'system', callIds: [] }
  }
  // Chat Completions tool results
  if (role === 'tool') {
    return { role: 'tool', answers: item.tool_call_id, callIds: [] }
  }
  if (role === 'function') {
    return { role: 'tool', answers: `fn:${item.name}`, callIds: [] }
  }
  // Responses API items
  if (type === 'reasoning') {
    return { attachNext: true, callIds: [] }
  }
  if (OUTPUT_TYPES.test(type)) {
    return { role: 'tool', answers: item.call_id, callIds: [] }
  }
  if (CALL_TYPES.test(type)) {
    return { role: 'assistant', callIds: [item.call_id ?? item.id].filter(Boolean) }
  }
  if (role === 'assistant') {
    const callIds = (item.tool_calls || []).map(c => c?.id).filter(Boolean)
    if (item.function_call) {
      callIds.push(`fn:${item.function_call.name}`)
    }
    return { role: 'assistant', callIds }
  }
  return { role: role || 'other', callIds: [] }
}

/**
 * Splits a conversation into groups that must be kept or removed together:
 * a tool call with all of its results, and reasoning items with the item that follows them.
 */
const groupItems = (items) => {
  const groups = []
  let pending = []

  items.forEach((item, index) => {
    const info = describe(item)

    if (info.attachNext) {
      pending.push(index)
      return
    }

    if (info.role === 'tool') {
      const owner = [...groups].reverse().find(g => info.answers != null && g.callIds.includes(info.answers)) ||
        [...groups].reverse().find(g => g.role !== 'system')
      if (owner) {
        owner.indexes.push(...pending, index)
        pending = []
        return
      }
    }

    groups.push({ role: info.role, callIds: info.callIds, indexes: [...pending, index] })
    pending = []
  })

  if (pending.length) {
    groups.push({ role: 'other', callIds: [], indexes: pending })
  }
  return groups
}

// Removes the oldest user turn and the oldest assistant turn (with its tool results) until the conversation fits.
const limitItems = (items, limit, count) => {
  const groups = groupItems(items)
  const removed = new Set()
  const remaining = () => items.filter((_, i) => !removed.has(i))

  // Message tokens add up independently, so count each item once and keep a running total
  // instead of re-tokenizing the whole conversation after every removal.
  const costs = items.map(item => count([item, item]) - count([item]))
  let total = count(items)

  while (total > limit) {
    const live = groups.filter(g => !g.removed)
    const user = live.find(g => g.role === 'user')
    const assistant = live.find(g => g.role === 'assistant')
    if (!user || !assistant) {
      console.warn('openai-tokens[truncate]: Unable to truncate any further. Prompts too large. Returning unresolvable.')
      break
    }
    for (const group of [user, assistant]) {
      group.removed = true
      for (const i of group.indexes) {
        removed.add(i)
        total -= costs[i]
      }
    }
  }

  return remaining()
}

const truncateConversation = (originalBody = {}, kind) => {
  const { opts, ...body } = originalBody
  const field = kind === 'responses' ? 'input' : 'messages'
  const limit = getRequestLimit(originalBody)
  const count = (items) => countRequestTokens({ ...originalBody, [field]: items })

  const items = body[field]
  if (count(items ?? []) <= limit) {
    return body
  }

  // a plain-text Responses API input is one user message: shorten the text itself
  if (typeof items === 'string') {
    const overhead = count('')
    return { ...body, input: truncateMessage(items, firstModel(body.model), limit - overhead) }
  }

  return { ...body, [field]: limitItems(JSON.parse(JSON.stringify(items)), limit, count) }
}

/**
 * Trims a request so it fits its model (or `opts.limit`, less `opts.buffer`).
 * - Chat Completions and Responses API: removes the oldest user/assistant turns in pairs,
 *   keeping system messages and keeping tool calls together with their results.
 * - Embeddings: trims each input.
 * The original body is never modified.
 * @param {object} body
 * @returns {object|string} the trimmed body (a JSON string when `opts.stringify` is set)
 */
const truncateWrapper = (body = {}) => {
  const kind = getRequestKind(body)
  const res = kind === 'embedding' ? truncateEmbedding(body) : truncateConversation(body, kind)
  return body.opts?.stringify ? JSON.stringify(res) : res
}

module.exports = {
  truncateMessage,
  truncateWrapper
}
