const { getEncoding, getEncodingNameForModel } = require('js-tiktoken')
const { resolveModel, defaultModel } = require('./models')

const ENCODINGS = ['gpt2', 'r50k_base', 'p50k_base', 'p50k_edit', 'cl100k_base', 'o200k_base']

// Encoders are large, so build each one the first time it is needed and keep it.
const cache = new Map()
const loadEncoding = (name) => {
  if (!cache.has(name)) {
    cache.set(name, getEncoding(name))
  }
  return cache.get(name)
}

/**
 * Picks the tiktoken encoding name for a model:
 * 1. an encoding name passed directly ("o200k_base")
 * 2. the model catalog (covers new models js-tiktoken does not know yet)
 * 3. js-tiktoken's own model table
 * 4. the default model's encoding
 */
const getEncodingName = (model) => {
  if (ENCODINGS.includes(model)) {
    return model
  }

  const info = model ? resolveModel(model) : null
  if (info?.encoding) {
    return info.encoding
  }

  try {
    return getEncodingNameForModel(model)
  } catch (err) {
    return resolveModel(defaultModel).encoding
  }
}

const getEncoder = (model) => loadEncoding(getEncodingName(model))

const encode = (text, model) => getEncoder(model).encode(String(text ?? ''), [], [])

const decode = (tokens, model) => getEncoder(model).decode(tokens)

module.exports = {
  ENCODINGS,
  encode,
  decode,
  getEncoder,
  getEncodingName
}
