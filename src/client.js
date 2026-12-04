const { dynamicWrapper } = require('./dynamic')
const { truncateWrapper } = require('./truncate')

const DEFAULT_BASE_URL = 'https://api.openai.com/v1'

const defaultConfig = {
  json: true, // respond with parsed JSON
  truncate: true, // trim prompts that do not fit
  buffer: null, // tokens to keep free for the reply
  limit: null, // a stricter prompt limit than the model's
  key: null, // OpenAI API key
  baseURL: DEFAULT_BASE_URL, // any OpenAI-compatible endpoint
  fetch: null, // custom fetch implementation
  headers: {}, // extra request headers
  gptModels: ['gpt-6-luna', 'gpt-6.2-sol'],
  embeddingModels: ['text-embedding-3-small', 'text-embedding-3-large']
}

const getFetch = (custom) => {
  const fn = custom || globalThis.fetch
  if (typeof fn !== 'function') {
    throw new Error('openai-tokens: fetch is unavailable. Use Node.js 20+ or pass `fetch` to createClient.')
  }
  return fn
}

const argsToObject = (content, isGpt) => {
  if (Array.isArray(content)) {
    return isGpt ? { messages: content, opts: {} } : { input: content, opts: {} }
  }
  if (typeof content === 'string') {
    return isGpt
      ? { opts: {}, messages: [{ role: 'user', content }] }
      : { opts: {}, input: [content] }
  }
  return { opts: {}, ...content }
}

const pickOpts = (keys, clientOpts, argsOpts = {}) => {
  const opts = {}
  for (const key of keys) {
    if (argsOpts[key]) {
      opts[key] = argsOpts[key]
    } else if (clientOpts[key]) {
      opts[key] = clientOpts[key]
    }
  }
  return opts
}

const createClient = (config = {}) => {
  const opts = {
    ...defaultConfig,
    ...config
  }
  const baseURL = String(opts.baseURL || DEFAULT_BASE_URL).replace(/\/+$/, '')

  const request = async (isGpt, models = [], args = {}) => {
    const { model: requested, ...obj } = argsToObject(args, isGpt)
    const body = dynamicWrapper({
      model: requested ? [].concat(requested) : models,
      ...obj,
      opts: pickOpts(['buffer'], opts, obj.opts)
    })

    const response = await getFetch(opts.fetch)(`${baseURL}${isGpt ? '/chat/completions' : '/embeddings'}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${opts.key}`,
        'Content-Type': 'application/json',
        ...opts.headers
      },
      body: opts.truncate
        ? truncateWrapper({
          ...body,
          opts: { ...pickOpts(['limit', 'buffer'], opts, obj.opts), stringify: true }
        })
        : JSON.stringify(body)
    })

    return opts.json ? response.json() : response
  }

  const embed = (args = {}) => request(false, opts.embeddingModels, args)
  const gpt = (args = {}) => request(true, opts.gptModels, args)

  return { embed, gpt, chat: gpt }
}

module.exports = createClient
module.exports.createClient = createClient
module.exports.defaultConfig = defaultConfig
