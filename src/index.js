const { validateMessage, validateWrapper } = require('./validate')
const { truncateMessage, truncateWrapper } = require('./truncate')
const { dynamicWrapper } = require('./dynamic')
const createClient = require('./client')
const { countTokens, countMessageTokens, countImageTokens, countToolTokens, estimateCost } = require('./counters')
const { chunkText } = require('./chunk')
const { getRequestKind, countRequestTokens } = require('./request')
const { encode, decode, getEncodingName } = require('./encoder')
const {
  listSupportedModels,
  resolveModel,
  getModelInfo,
  registerModel,
  registerModels,
  defaultModel
} = require('./models')

module.exports = {
  // wrappers
  validateMessage,
  validateWrapper,
  truncateWrapper,
  truncateMessage,
  dynamicWrapper,
  createClient,

  // counters
  countTokens,
  countMessageTokens,
  countImageTokens,
  countToolTokens,
  countRequestTokens,
  estimateCost,
  chunkText,
  getRequestKind,

  // tokenizer
  encode,
  decode,
  getEncodingName,

  // model registry
  listSupportedModels,
  resolveModel,
  getModelInfo,
  registerModel,
  registerModels,
  defaultModel
}
