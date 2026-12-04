const getModel = require('./models')
const { encode } = require('./encoder')

/**
 * Flattens message content to plain text.
 * Supports strings, null/undefined, and content-part arrays
 * (Chat Completions `{ type: 'text', text }` and Responses API `{ type: 'input_text', text }`).
 * Non-text parts (images, audio, files) contribute no text.
 */
const contentToText = (content) => {
  if (content == null) {
    return ''
  }
  if (typeof content === 'string') {
    return content
  }
  if (Array.isArray(content)) {
    return content.map((part) => {
      if (typeof part === 'string') {
        return part
      }
      return typeof part?.text === 'string' ? part.text : ''
    }).join('')
  }
  return String(content)
}

const getTokens = (content = '', model) => encode(contentToText(content), model).length
const getModelLimit = (model = '') => getModel(model).tokens
const getBodyLimit = (body = {}) => {
  // a custom limit can tighten the model window, never widen it
  const modelLimit = getModelLimit(body.model)
  const limit = body.opts?.limit ? Math.min(body.opts.limit, modelLimit) : modelLimit
  return limit - (body.opts?.buffer || 0)
}
const getAllTokens = (body = {}) => {
  if ('input' in body) {
    return Array.isArray(body.input)
      ? body.input.reduce((total, current) => total + getTokens(current, body.model), 0)
      : getTokens(body.input, body.model)
  }
  return (body.messages || []).reduce((total, current) => total + getTokens(current?.content, body.model), 0)
}

module.exports = {
  contentToText,
  getTokens,
  getBodyLimit,
  getAllTokens,
  getModelLimit
}
