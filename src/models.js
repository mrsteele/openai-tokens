const { modelCatalog, aliasCatalog } = require('./model-data')

const defaultModel = 'gpt-3.5-turbo'

// Known names, longest first, so "gpt-4.1-mini-2025-04-14" matches "gpt-4.1-mini" before "gpt-4.1".
let prefixCache = null
const getPrefixes = () => {
  if (!prefixCache) {
    prefixCache = Object.keys(modelCatalog).sort((a, b) => b.length - a.length)
  }
  return prefixCache
}

/**
 * Turns user input into a catalog key candidate:
 * - trims whitespace and lowercases
 * - drops a provider prefix ("openai/gpt-5" -> "gpt-5")
 * - unwraps fine-tuned ids ("ft:gpt-4o-mini-2024-07-18:org::abc" -> "gpt-4o-mini-2024-07-18")
 * - applies aliases ("o3pro" -> "o3-pro")
 */
const normalizeModel = (model = '') => {
  let value = String(model || '').trim().toLowerCase()
  if (!value) {
    return value
  }

  if (value.startsWith('openai/')) {
    value = value.slice('openai/'.length)
  }

  if (value.startsWith('ft:')) {
    value = value.slice(3).split(':')[0]
  }

  return aliasCatalog[value] || value
}

/**
 * Finds the catalog key for a model name, or null when it is unknown.
 * Exact names win; otherwise the longest known name that is a dash-prefix of the input wins,
 * which covers dated snapshots such as "gpt-5-2025-08-07".
 */
const resolveModelName = (model = '') => {
  const normalized = normalizeModel(model)
  if (!normalized) {
    return null
  }

  if (modelCatalog[normalized]) {
    return normalized
  }

  for (const known of getPrefixes()) {
    if (normalized.startsWith(`${known}-`)) {
      return known
    }
  }

  return null
}

const resolveModel = (model = '') => {
  const name = resolveModelName(model)
  return name ? modelCatalog[name] : null
}

const getModel = (model = '') => {
  const lookup = resolveModel(model)
  if (!lookup) {
    console.warn(`openai-tokens: The model "${model}" is not currently supported. Defaulting to "${defaultModel}"`)
    return modelCatalog[defaultModel]
  }

  return lookup
}

/**
 * Returns a copy of everything known about a model, including the name it resolved to.
 * Returns null for unknown models (no warning, no fallback).
 */
const getModelInfo = (model = '') => {
  const name = resolveModelName(model)
  return name ? { model: name, ...modelCatalog[name] } : null
}

const listSupportedModels = ({ type, includeDeprecated = true } = {}) => Object.keys(modelCatalog).filter((name) => {
  const info = modelCatalog[name]
  if (type && info.type !== type) {
    return false
  }
  return includeDeprecated || !info.deprecated
})

const optionalPrice = (value, field) => {
  if (value == null) {
    return null
  }
  const num = Number(value)
  if (!Number.isFinite(num) || num < 0) {
    throw new Error(`openai-tokens: \`${field}\` must be a non-negative number when registering a model.`)
  }
  return num
}

const registerModel = (model, info = {}) => {
  const name = String(model || '').trim().toLowerCase()
  if (!name) {
    throw new Error('openai-tokens: `model` is required when registering a model.')
  }

  const tokens = Number(info.tokens)
  if (!Number.isFinite(tokens) || tokens <= 0) {
    throw new Error('openai-tokens: `tokens` must be a positive number when registering a model.')
  }

  const inputPrice = optionalPrice(info.inputPrice ?? info.price, 'price')
  if (inputPrice == null) {
    throw new Error('openai-tokens: `price` must be a non-negative number when registering a model.')
  }

  const encoding = info.encoding || 'o200k_base'
  const { ENCODINGS } = require('./encoder')
  if (!ENCODINGS.includes(encoding)) {
    throw new Error(`openai-tokens: \`encoding\` must be one of ${ENCODINGS.join(', ')}.`)
  }

  modelCatalog[name] = {
    tokens,
    context: Number(info.context) || tokens,
    maxOutput: info.maxOutput == null ? null : Number(info.maxOutput),
    price: inputPrice,
    inputPrice,
    cachedInputPrice: optionalPrice(info.cachedInputPrice, 'cachedInputPrice'),
    outputPrice: optionalPrice(info.outputPrice, 'outputPrice'),
    encoding,
    type: info.type || 'chat',
    deprecated: Boolean(info.deprecated)
  }
  prefixCache = null
  return modelCatalog[name]
}

const registerModels = (entries = {}) => {
  for (const [model, info] of Object.entries(entries)) {
    registerModel(model, info)
  }

  return listSupportedModels()
}

module.exports = getModel
module.exports.getModel = getModel
module.exports.getModelInfo = getModelInfo
module.exports.resolveModel = resolveModel
module.exports.resolveModelName = resolveModelName
module.exports.normalizeModel = normalizeModel
module.exports.listSupportedModels = listSupportedModels
module.exports.registerModel = registerModel
module.exports.registerModels = registerModels
module.exports.defaultModel = defaultModel
