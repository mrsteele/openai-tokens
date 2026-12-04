// Compile-only check that the published type declarations are usable.
import {
  countTokens,
  countMessageTokens,
  countToolTokens,
  countImageTokens,
  estimateCost,
  createClient,
  getModelInfo,
  listSupportedModels,
  registerModel,
  truncateWrapper,
  validateWrapper,
  type CostEstimate,
  type Message
} from 'openai-tokens'
import getModel = require('openai-tokens/models')

const messages: Message[] = [
  { role: 'system', content: 'You are helpful.' },
  { role: 'user', content: [{ type: 'text', text: 'What is this?' }, { type: 'image_url', image_url: { url: 'https://example.com/a.png', detail: 'low' } }] },
  { role: 'assistant', content: null, tool_calls: [{ id: '1', type: 'function', function: { name: 'f', arguments: '{}' } }] }
]

const a: number = countTokens('hello', 'gpt-6.2-sol')
const b: number = countMessageTokens(messages, 'gpt-6.2-sol', { tools: [{ type: 'function', function: { name: 'f' } }] })
const c: number = countToolTokens([{ type: 'function', name: 'f', description: 'd' }])
const d: number = countImageTokens({ width: 1024, height: 1024, detail: 'high' })
const cost: CostEstimate = estimateCost('gpt-6.2-sol', { prompt_tokens: 10, completion_tokens: 5 })
const total: number = cost.total
const info = getModelInfo('gpt-5.5')
const tokens: number | undefined = info?.tokens
const names: string[] = listSupportedModels({ type: 'chat', includeDeprecated: false })
registerModel('my-model', { tokens: 1000, inputPrice: 0.000001, outputPrice: 0.000002 })
const valid: boolean = validateWrapper({ model: 'gpt-4o', messages }).valid
truncateWrapper({ model: 'text-embedding-3-small', input: ['x'], opts: { limit: 10 } })
const limit: number = getModel('gpt-4o').tokens

const client = createClient({ key: 'sk-test', baseURL: 'https://example.com/v1', gptModels: ['gpt-6-luna'] })
client.chat<{ id: string }>('hi').then((res) => res.id)

export { a, b, c, d, total, tokens, names, valid, limit }
