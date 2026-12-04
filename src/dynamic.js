const getModel = require('./models')
const { validateWrapper } = require('./validate')

// Used when nothing fits but a limit/buffer was given and truncation will happen anyway:
// pick the first (smallest) model whose window is larger than limit + buffer.
const findBackupModel = (models, opts = {}) => {
  const totalLimit = (opts.limit || 0) + (opts.buffer || 0)
  return models.find(a => getModel(a).tokens > totalLimit)
}

/**
 * Picks the first model, in order, that the request fits in.
 * @param {object} originalBody - a request body whose `model` is a list of candidates (smallest/cheapest first)
 * @returns {object|string} the body with a single `model` (a JSON string when `opts.stringify` is set)
 */
const dynamicWrapper = (originalBody = {}) => {
  const models = [].concat(originalBody.model ?? [])
  if (!models.length) {
    throw new Error('openai-tokens[dynamic]: `model` must list at least one model.')
  }

  let model = models.find(a => validateWrapper({ ...originalBody, model: a }).valid)

  if (!model && originalBody.opts && (originalBody.opts.limit || originalBody.opts.buffer)) {
    model = findBackupModel(models, originalBody.opts)
  }

  if (!model) {
    console.warn('openai-tokens[dynamic]: No valid model available. Either add larger models, adjust options, wrap it with the `truncateWrapper` or reduce prompt sizes.')
    model = models[models.length - 1]
  }

  const { opts, ...body } = originalBody
  const results = {
    ...body,
    model
  }

  return opts?.stringify ? JSON.stringify(results) : results
}

module.exports.dynamicWrapper = dynamicWrapper
