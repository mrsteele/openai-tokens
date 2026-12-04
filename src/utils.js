const getModel = require('./models')
const { encode } = require('./encoder')
const { contentToText } = require('./content')
const { countRequestTokens, getRequestLimit } = require('./request')

const getTokens = (content = '', model) => encode(contentToText(content), model).length
const getModelLimit = (model = '') => getModel(model).tokens

module.exports = {
  contentToText,
  getTokens,
  getModelLimit,
  // kept for existing imports; see request.js
  getBodyLimit: getRequestLimit,
  getAllTokens: countRequestTokens
}
