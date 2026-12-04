const getModel = require('./models')
const { encode, getEncodingName } = require('./encoder')
const { contentToText } = require('./content')

// Chat formatting overhead, from OpenAI's "How to count tokens with tiktoken" cookbook.
const TOKENS_PER_MESSAGE = 3
const TOKENS_PER_NAME = 1
const REPLY_PRIMER = 3

// Image tile costs. Most vision models use these; a model can override them with `vision` in the catalog.
const DEFAULT_VISION = { base: 85, tile: 170 }
// Token cost of a high-detail image whose size is not known (a 1024x1024 image: 4 tiles).
const UNKNOWN_IMAGE_TILES = 4

const textTokens = (text, model) => encode(text, model).length

/**
 * Counts the tokens in a piece of text (or content-part array) for a model.
 * @param {string|Array} text
 * @param {string} [model]
 * @returns {number}
 */
const countTokens = (text = '', model) => textTokens(contentToText(text), model)

/**
 * Estimates the input tokens for one image, using OpenAI's tile method:
 * low detail costs a flat base; high detail scales the image to fit 2048x2048,
 * then so the short side is at most 768, and charges per 512px tile.
 * @param {{ width?: number, height?: number, detail?: 'low'|'high'|'auto' }} image
 * @param {string} [model]
 * @returns {number}
 */
const countImageTokens = ({ width, height, detail = 'auto' } = {}, model) => {
  const { base, tile } = (model && getModel(model).vision) || DEFAULT_VISION
  if (detail === 'low') {
    return base
  }

  const w = Number(width)
  const h = Number(height)
  if (!(w > 0) || !(h > 0)) {
    return base + tile * UNKNOWN_IMAGE_TILES
  }

  let scale = Math.min(1, 2048 / Math.max(w, h))
  let sw = w * scale
  let sh = h * scale
  scale = Math.min(1, 768 / Math.min(sw, sh))
  sw *= scale
  sh *= scale

  const tiles = Math.ceil(sw / 512) * Math.ceil(sh / 512)
  return base + tile * tiles
}

const partTokens = (part, model) => {
  if (typeof part === 'string') {
    return textTokens(part, model)
  }
  if (!part || typeof part !== 'object') {
    return 0
  }
  if (typeof part.text === 'string') {
    return textTokens(part.text, model)
  }
  if (part.type === 'image_url' || part.type === 'input_image') {
    const image = typeof part.image_url === 'object' && part.image_url ? part.image_url : part
    return countImageTokens({ width: image.width, height: image.height, detail: image.detail }, model)
  }
  return 0
}

const contentTokens = (content, model) => {
  if (content == null) {
    return 0
  }
  if (Array.isArray(content)) {
    return content.reduce((total, part) => total + partTokens(part, model), 0)
  }
  return textTokens(String(content), model)
}

const toolCallTokens = (toolCalls = [], model) => toolCalls.reduce((total, call) => {
  const fn = call?.function || {}
  return total + textTokens(fn.name || '', model) + textTokens(fn.arguments || '', model)
}, 0)

const stripPeriod = (text = '') => (text.endsWith('.') ? text.slice(0, -1) : text)

/**
 * Estimates the prompt tokens that function/tool definitions add to a request,
 * using the method from OpenAI's token-counting cookbook.
 * Accepts Chat Completions tools (`{ type: 'function', function: { name, ... } }`)
 * and Responses API tools (`{ type: 'function', name, ... }`). Other tool types count 0.
 * @param {Array} tools
 * @param {string} [model]
 * @returns {number}
 */
const countToolTokens = (tools = [], model) => {
  const functions = tools
    .map((tool) => tool?.function || (tool?.type === 'function' || tool?.name ? tool : null))
    .filter(Boolean)
  if (!functions.length) {
    return 0
  }

  // newer (o200k) models open each function with slightly fewer tokens than cl100k models
  const funcInit = getEncodingName(model) === 'o200k_base' ? 7 : 10
  const propInit = 3
  const propKey = 3
  const enumInit = -3
  const enumItem = 3
  const funcEnd = 12

  let total = 0
  for (const fn of functions) {
    total += funcInit
    total += textTokens(`${fn.name || ''}:${stripPeriod(fn.description || '')}`, model)

    const properties = fn.parameters?.properties || {}
    const keys = Object.keys(properties)
    if (keys.length) {
      total += propInit
      for (const key of keys) {
        const prop = properties[key] || {}
        total += propKey
        if (Array.isArray(prop.enum)) {
          total += enumInit
          for (const item of prop.enum) {
            total += enumItem + textTokens(String(item), model)
          }
        }
        total += textTokens(`${key}:${prop.type || ''}:${stripPeriod(prop.description || '')}`, model)
      }
    }
  }
  return total + funcEnd
}

/**
 * Counts the prompt tokens for a list of chat messages, including the per-message
 * formatting overhead and the tokens that prime the reply. This matches what the
 * Chat Completions API reports as `prompt_tokens` for text-only messages.
 * Images are estimated with countImageTokens; pass `tools` to include tool definitions.
 * @param {Array<{ role: string, content: any, name?: string, tool_calls?: Array }>} messages
 * @param {string} [model]
 * @param {{ tools?: Array }} [options]
 * @returns {number}
 */
const countMessageTokens = (messages = [], model, { tools } = {}) => {
  const toolTokens = Array.isArray(tools) ? countToolTokens(tools, model) : 0
  if (!messages.length) {
    return toolTokens
  }

  let total = REPLY_PRIMER + toolTokens
  for (const message of messages) {
    total += TOKENS_PER_MESSAGE
    total += textTokens(message.role || '', model)
    total += contentTokens(message.content, model)
    if (message.name) {
      total += TOKENS_PER_NAME + textTokens(message.name, model)
    }
    if (typeof message.tool_call_id === 'string') {
      total += textTokens(message.tool_call_id, model)
    }
    if (Array.isArray(message.tool_calls)) {
      total += toolCallTokens(message.tool_calls, model)
    }
  }
  return total
}

/**
 * Reads token counts from a number set or an OpenAI `usage` object
 * (Chat Completions or Responses API shape).
 */
const readUsage = (usage = {}) => ({
  inputTokens: Number(usage.inputTokens ?? usage.input_tokens ?? usage.prompt_tokens ?? 0),
  cachedInputTokens: Number(
    usage.cachedInputTokens ??
    usage.input_tokens_details?.cached_tokens ??
    usage.prompt_tokens_details?.cached_tokens ??
    0
  ),
  outputTokens: Number(usage.outputTokens ?? usage.output_tokens ?? usage.completion_tokens ?? 0)
})

// Batch and Flex are billed at a flat 50% of standard rates.
const TIERS = { standard: 1, batch: 0.5, flex: 0.5 }

/**
 * Estimates the USD cost of a request.
 * Cached tokens are treated as part of the input tokens, as the OpenAI API reports them.
 * Models with long-context pricing bill the whole request at higher rates when input exceeds their threshold.
 * @param {string} model
 * @param {object} usage - `{ inputTokens, cachedInputTokens, outputTokens }` or an OpenAI `usage` object
 * @param {{ tier?: 'standard'|'batch'|'flex' }} [options]
 * @returns {{ model: string, tier: string, longContext: boolean, inputTokens: number, cachedInputTokens: number, outputTokens: number, input: number, cachedInput: number, output: number, total: number }}
 */
const estimateCost = (model, usage = {}, { tier = 'standard' } = {}) => {
  const discount = TIERS[tier]
  if (discount == null) {
    throw new Error(`openai-tokens: unknown pricing tier "${tier}". Use ${Object.keys(TIERS).join(', ')}.`)
  }

  const info = getModel(model)
  const { inputTokens, cachedInputTokens, outputTokens } = readUsage(usage)
  const cached = Math.min(cachedInputTokens, inputTokens)

  const long = info.longContext && inputTokens > info.longContext.threshold ? info.longContext : null
  const inputRate = long ? long.input : 1
  const outputRate = long ? long.output : 1

  const inputPrice = (info.inputPrice ?? info.price ?? 0) * inputRate * discount
  // some models have no cache discount on batch/flex: cached tokens cost the (discounted) input price
  const noCacheDiscount = info.cachedInputPrice == null || (discount !== 1 && info.batchCachedInput === false)
  const cachedPrice = noCacheDiscount ? inputPrice : info.cachedInputPrice * inputRate * discount
  const outputPrice = (info.outputPrice ?? 0) * outputRate * discount

  // round away float noise (0.09999999999999999 -> 0.1)
  const round = (n) => Number(n.toPrecision(12))
  const input = round((inputTokens - cached) * inputPrice)
  const cachedInput = round(cached * cachedPrice)
  const output = round(outputTokens * outputPrice)

  return {
    model,
    tier,
    longContext: Boolean(long),
    inputTokens,
    cachedInputTokens: cached,
    outputTokens,
    input,
    cachedInput,
    output,
    total: round(input + cachedInput + output)
  }
}

module.exports = {
  countTokens,
  countMessageTokens,
  countImageTokens,
  countToolTokens,
  estimateCost
}
