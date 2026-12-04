// Model catalog for openai-tokens.
//
// Prices and limits come from the OpenAI API docs:
//   https://developers.openai.com/api/docs/pricing
//   https://developers.openai.com/api/docs/models/<model>
// Retrieved December 4, 2026. Prices are the standard tier, short-context
// (<= 272K input) rates.
//
// Every entry has these fields:
//   tokens           - the most input (prompt) tokens the model accepts. Used for validation and truncation.
//   context          - the total context window (input + output).
//   maxOutput        - the most output tokens the model can produce (null when not applicable).
//   price            - input price in USD per token (kept for backwards compatibility, same as inputPrice).
//   inputPrice       - input price in USD per token.
//   cachedInputPrice - cached input price in USD per token (null when the model has no cache discount).
//   outputPrice      - output price in USD per token (null for embeddings).
//   encoding         - the tiktoken encoding the model uses.
//   type             - 'chat', 'embedding' or 'completion'.
//   deprecated       - true when OpenAI lists the model as deprecated or shut down.
//   longContext      - (optional) surcharge when a request's input exceeds `threshold` tokens:
//                      the whole request is billed at `input`x input/cached and `output`x output rates.
//   batchCachedInput - (optional) false when the Batch/Flex tiers give no cache discount.

const M = 1000000
// toPrecision trims float noise (0.1 / 1e6 would otherwise be 1.0000000000000001e-7)
const perToken = (usdPerMillion) => usdPerMillion == null ? null : Number((usdPerMillion / M).toPrecision(12))

const define = ({
  context,
  maxInput,
  maxOutput = null,
  input,
  cached = null,
  output = null,
  encoding = 'o200k_base',
  type = 'chat',
  deprecated = false,
  vision,
  longContext,
  batchCachedInput
}) => {
  const entry = {
    tokens: maxInput ?? context,
    context,
    maxOutput,
    price: perToken(input),
    inputPrice: perToken(input),
    cachedInputPrice: perToken(cached),
    outputPrice: perToken(output),
    encoding,
    type,
    deprecated
  }
  if (vision) {
    entry.vision = vision
  }
  if (longContext) {
    entry.longContext = longContext
  }
  if (batchCachedInput === false) {
    entry.batchCachedInput = false
  }
  return entry
}

// Prompts over 272K input tokens cost 2x input (and cached input) and 1.5x output for the whole request.
const LONG_CONTEXT = { threshold: 272000, input: 2, output: 1.5 }
// GPT-5.4 and newer flagship models: 1,050,000 context, 128,000 output, 922,000 input, long-context pricing.
const frontier = (input, cached, output, extra = {}) => define({ context: 1050000, maxInput: 922000, maxOutput: 128000, input, cached, output, longContext: LONG_CONTEXT, ...extra })
// GPT-5 through GPT-5.3 class models: 400,000 context, 128,000 output, 272,000 input.
const gpt5 = (input, cached, output, extra = {}) => define({ context: 400000, maxInput: 272000, maxOutput: 128000, input, cached, output, ...extra })
// GPT-4.1 family: 1,047,576 context, 32,768 output.
const gpt41 = (input, cached, output, extra = {}) => define({ context: 1047576, maxInput: 1047576, maxOutput: 32768, input, cached, output, batchCachedInput: false, ...extra })
// o-series reasoning models: 200,000 context, 100,000 output.
const reasoning = (input, cached, output, extra = {}) => define({ context: 200000, maxInput: 200000, maxOutput: 100000, input, cached, output, ...extra })
// Legacy cl100k models where the whole window is shared between input and output.
const legacy = (context, input, output, extra = {}) => define({ context, maxInput: context, input, output, encoding: 'cl100k_base', deprecated: true, ...extra })
const embedding = (input, extra = {}) => define({ context: 8191, maxInput: 8191, input, encoding: 'cl100k_base', type: 'embedding', ...extra })

const modelCatalog = {
  // GPT-6 family
  'gpt-6.2-astra': frontier(8, 0.4, 40),
  'gpt-6.2-sol': frontier(2, 0.1, 10),
  'gpt-6.1-terra': frontier(1, 0.05, 5),
  'gpt-6.1-sol': frontier(2, 0.1, 10),
  'gpt-6-astra': frontier(10, 1, 50),
  'gpt-6-sol': frontier(2, 0.2, 10),
  'gpt-6-luna': frontier(0.1, 0.01, 0.5),

  // GPT-5.6 family
  'gpt-5.6-sol': frontier(5, 0.5, 30),
  'gpt-5.6-terra': frontier(2, 0.2, 12),
  'gpt-5.6-luna': frontier(0.2, 0.02, 1.2),

  // GPT-5.5 / GPT-5.4
  'gpt-5.5': frontier(5, 0.5, 30),
  'gpt-5.5-pro': frontier(30, null, 180),
  'gpt-5.4': frontier(2.5, 0.25, 15),
  'gpt-5.4-pro': frontier(30, null, 180),
  'gpt-5.4-mini': gpt5(0.75, 0.075, 4.5),
  'gpt-5.4-nano': gpt5(0.2, 0.02, 1.25, { deprecated: true }),

  // GPT-5 through GPT-5.3
  'gpt-5.3-codex': gpt5(1.75, 0.175, 14, { deprecated: true }),
  'gpt-5.2': gpt5(1.75, 0.175, 14),
  'gpt-5.2-pro': gpt5(21, null, 168, { deprecated: true }),
  'gpt-5.1': gpt5(1.25, 0.125, 10, { deprecated: true }),
  'gpt-5': gpt5(1.25, 0.125, 10, { deprecated: true }),
  'gpt-5-chat-latest': define({ context: 128000, maxInput: 128000, maxOutput: 16384, input: 1.25, cached: 0.125, output: 10, deprecated: true }),
  'gpt-5-mini': gpt5(0.25, 0.025, 2, { deprecated: true }),
  'gpt-5-nano': gpt5(0.05, 0.005, 0.4, { deprecated: true }),
  'gpt-5-pro': define({ context: 400000, maxInput: 272000, maxOutput: 272000, input: 15, output: 120, deprecated: true }),

  // GPT-4.1 family
  'gpt-4.1': gpt41(2, 0.5, 8, { deprecated: true }),
  'gpt-4.1-mini': gpt41(0.4, 0.1, 1.6, { deprecated: true }),
  'gpt-4.1-nano': gpt41(0.1, 0.025, 0.4, { deprecated: true }),

  // GPT-4o family
  'gpt-4o': define({ context: 128000, maxInput: 128000, maxOutput: 16384, input: 2.5, cached: 1.25, output: 10, deprecated: true, batchCachedInput: false }),
  'gpt-4o-mini': define({ context: 128000, maxInput: 128000, maxOutput: 16384, input: 0.15, cached: 0.075, output: 0.6, deprecated: true, batchCachedInput: false, vision: { base: 2833, tile: 5667 } }),
  'chatgpt-4o-latest': define({ context: 128000, maxInput: 128000, maxOutput: 16384, input: 5, output: 15, deprecated: true }),

  // o-series reasoning models
  o1: reasoning(15, 7.5, 60, { deprecated: true }),
  'o1-pro': reasoning(150, null, 600, { deprecated: true }),
  o3: reasoning(2, 0.5, 8, { deprecated: true, batchCachedInput: false }),
  'o3-pro': reasoning(20, null, 80, { deprecated: true }),
  'o3-mini': reasoning(1.1, 0.55, 4.4, { deprecated: true }),
  'o4-mini': reasoning(1.1, 0.275, 4.4, { deprecated: true }),

  // open-weight models (self-hosted, so no API price)
  'gpt-oss-120b': define({ context: 131072, maxInput: 131072, maxOutput: 131072, input: 0, output: 0 }),
  'gpt-oss-20b': define({ context: 131072, maxInput: 131072, maxOutput: 131072, input: 0, output: 0 }),

  // embeddings
  'text-embedding-3-small': embedding(0.02),
  'text-embedding-3-large': embedding(0.13),
  'text-embedding-ada-002': embedding(0.1),

  // legacy models
  'gpt-4-turbo': legacy(128000, 10, 30, { maxOutput: 4096 }),
  'gpt-4': legacy(8192, 30, 60),
  'gpt-4-32k': legacy(32768, 60, 120),
  'gpt-3.5-turbo': legacy(4096, 1.5, 2),
  'gpt-3.5-turbo-16k': legacy(16384, 3, 4),
  'gpt-3.5-turbo-instruct': legacy(4096, 1.5, 2, { type: 'completion' }),
  'text-davinci-003': legacy(4097, 20, 20, { encoding: 'p50k_base', type: 'completion' }),
  'text-davinci-002': legacy(4097, 20, 20, { encoding: 'p50k_base', type: 'completion' }),
  'code-davinci-002': legacy(8001, 0, 0, { encoding: 'p50k_base', type: 'completion' })
}

// Short names people commonly type.
const aliasCatalog = {
  o1pro: 'o1-pro',
  o3pro: 'o3-pro',
  'gpt-6': 'gpt-6-sol',
  'gpt-6.1': 'gpt-6.1-sol',
  'gpt-6.2': 'gpt-6.2-sol',
  'gpt-5.6': 'gpt-5.6-sol',
  'gpt-3.5': 'gpt-3.5-turbo',
  'gpt-35-turbo': 'gpt-3.5-turbo',
  'gpt-35-turbo-16k': 'gpt-3.5-turbo-16k'
}

module.exports = {
  modelCatalog,
  aliasCatalog
}
