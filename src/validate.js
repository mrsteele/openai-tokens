const { getModelLimit, getTokens } = require('./utils')
const { getRequestKind, countRequestTokens, getRequestLimit, firstModel } = require('./request')
const getModel = require('./models')

/**
 * Checks whether a request fits its model and estimates its input cost.
 * @param {object} body - a Chat Completions, Responses API or Embeddings body (plus optional `opts`)
 * @returns {{ kind: string, tokenLimit: number, tokenTotal: number, valid: boolean, cost: number }}
 */
const validateWrapper = (body = {}) => {
  const model = getModel(firstModel(body.model))

  const tokenTotal = countRequestTokens(body)
  const tokenLimit = getRequestLimit(body)

  return {
    kind: getRequestKind(body),
    tokenLimit,
    tokenTotal,
    valid: tokenTotal <= tokenLimit,
    cost: model.price * tokenTotal
  }
}

const validateMessage = (content = '', model) => getTokens(content, model) <= getModelLimit(model)

module.exports = {
  validateWrapper,
  validateMessage
}
