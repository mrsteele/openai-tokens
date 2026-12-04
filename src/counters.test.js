const {
  countTokens,
  countMessageTokens,
  countImageTokens,
  countToolTokens,
  estimateCost
} = require('.')

// Reference conversation and API-verified counts from OpenAI's
// "How to count tokens with tiktoken" cookbook.
const cookbookMessages = [
  { role: 'system', content: 'You are a helpful, pattern-following assistant that translates corporate jargon into plain English.' },
  { role: 'system', name: 'example_user', content: 'New synergies will help drive top-line growth.' },
  { role: 'system', name: 'example_assistant', content: 'Things working well together will increase revenue.' },
  { role: 'system', name: 'example_user', content: "Let's circle back when we have more bandwidth to touch base on opportunities for increased leverage." },
  { role: 'system', name: 'example_assistant', content: "Let's talk later when we're less busy about how to do better." },
  { role: 'user', content: "This late pivot means we don't have time to boil the ocean for the client deliverable." }
]

const cookbookTools = [{
  type: 'function',
  function: {
    name: 'get_current_weather',
    description: 'Get the current weather in a given location',
    parameters: {
      type: 'object',
      properties: {
        location: { type: 'string', description: 'The city and state, e.g. San Francisco, CA' },
        unit: { type: 'string', description: 'The unit of temperature to return', enum: ['celsius', 'fahrenheit'] }
      },
      required: ['location']
    }
  }
}]

const cookbookToolMessages = [
  { role: 'system', content: 'You are a helpful assistant that can answer to questions about the weather.' },
  { role: 'user', content: "What's the weather like in San Francisco?" }
]

describe('countTokens', () => {
  test('counts plain text', () => {
    expect(countTokens('hi', 'gpt-4o')).toBe(1)
    expect(countTokens('2 + 2 = 4', 'gpt-3.5-turbo')).toBe(7)
    expect(countTokens('2 + 2 = 4', 'gpt-6.2-sol')).toBe(7)
  })

  test('returns 0 for empty input', () => {
    expect(countTokens()).toBe(0)
    expect(countTokens('', 'gpt-5')).toBe(0)
    expect(countTokens(null, 'gpt-5')).toBe(0)
  })

  test('counts the text inside content-part arrays', () => {
    const parts = [{ type: 'text', text: 'hello ' }, { type: 'image_url', image_url: { url: 'x' } }, { type: 'input_text', text: 'world' }]
    expect(countTokens(parts, 'gpt-4o')).toBe(countTokens('hello world', 'gpt-4o'))
  })

  test('uses the model tokenizer', () => {
    const text = 'Tokenizers differ: ñandú, 東京, and emoji 🎉 all count differently.'
    expect(countTokens(text, 'gpt-4')).not.toBe(countTokens(text, 'gpt-4o'))
  })

  test('treats special-token text as normal text instead of throwing', () => {
    expect(() => countTokens('<|endoftext|>', 'gpt-4o')).not.toThrow()
    expect(countTokens('<|endoftext|>', 'gpt-4o')).toBeGreaterThan(1)
  })
})

describe('countMessageTokens', () => {
  test.each([
    ['gpt-3.5-turbo', 129],
    ['gpt-4-0613', 129],
    ['gpt-4', 129],
    ['gpt-4o', 124],
    ['gpt-4o-mini', 124]
  ])('matches the API count for %s (%i)', (model, expected) => {
    expect(countMessageTokens(cookbookMessages, model)).toBe(expected)
  })

  test('counts newer models with the o200k tokenizer', () => {
    expect(countMessageTokens(cookbookMessages, 'gpt-6.2-sol')).toBe(124)
    expect(countMessageTokens(cookbookMessages, 'gpt-5.5')).toBe(124)
  })

  test('returns 0 with no messages', () => {
    expect(countMessageTokens()).toBe(0)
    expect(countMessageTokens([], 'gpt-4o')).toBe(0)
  })

  test('adds overhead per message and for the reply primer', () => {
    const content = countTokens('hi', 'gpt-4o') + countTokens('user', 'gpt-4o')
    expect(countMessageTokens([{ role: 'user', content: 'hi' }], 'gpt-4o')).toBe(content + 3 + 3)
  })

  test('counts null content and tool calls on assistant messages', () => {
    const base = countMessageTokens([{ role: 'assistant', content: null }], 'gpt-4o')
    const withCall = countMessageTokens([{
      role: 'assistant',
      content: null,
      tool_calls: [{ id: 'call_1', type: 'function', function: { name: 'get_weather', arguments: '{"city":"Paris"}' } }, {}]
    }], 'gpt-4o')
    expect(withCall - base).toBe(countTokens('get_weather', 'gpt-4o') + countTokens('{"city":"Paris"}', 'gpt-4o'))
  })

  test('counts content parts, including images', () => {
    const tokens = countMessageTokens([{
      role: 'user',
      content: [
        'raw ',
        { type: 'text', text: 'What is in this image?' },
        { type: 'image_url', image_url: { url: 'https://example.com/a.png', detail: 'low' } },
        { type: 'input_image', image_url: 'https://example.com/b.png', detail: 'low' },
        { type: 'input_audio' },
        null
      ]
    }], 'gpt-4o')
    const text = countTokens('raw ', 'gpt-4o') + countTokens('What is in this image?', 'gpt-4o')
    expect(tokens).toBe(3 + 3 + countTokens('user', 'gpt-4o') + text + 85 + 85)
  })

  test('includes tool definitions when given', () => {
    expect(countMessageTokens(cookbookToolMessages, 'gpt-4o', { tools: cookbookTools })).toBe(101)
    expect(countMessageTokens([], 'gpt-4o', { tools: cookbookTools })).toBe(countToolTokens(cookbookTools, 'gpt-4o'))
  })

  test('counts tool result ids', () => {
    const without = countMessageTokens([{ role: 'tool', content: 'ok' }], 'gpt-4o')
    const withId = countMessageTokens([{ role: 'tool', tool_call_id: 'call_abc', content: 'ok' }], 'gpt-4o')
    expect(withId - without).toBe(countTokens('call_abc', 'gpt-4o'))
  })

  test('counts non-string content as text', () => {
    expect(countMessageTokens([{ role: 'user', content: 42 }], 'gpt-4o'))
      .toBe(countMessageTokens([{ role: 'user', content: '42' }], 'gpt-4o'))
  })
})

describe('countToolTokens', () => {
  test.each([
    ['gpt-3.5-turbo', 105],
    ['gpt-4', 105],
    ['gpt-4o', 101],
    ['gpt-4o-mini', 101]
  ])('matches the API count for %s (%i, with messages)', (model, expected) => {
    expect(countToolTokens(cookbookTools, model) + countMessageTokens(cookbookToolMessages, model)).toBe(expected)
  })

  test('accepts Responses API tool shapes', () => {
    const flat = cookbookTools.map(t => ({ type: 'function', ...t.function }))
    expect(countToolTokens(flat, 'gpt-4o')).toBe(countToolTokens(cookbookTools, 'gpt-4o'))
  })

  test('returns 0 when there are no function tools', () => {
    expect(countToolTokens()).toBe(0)
    expect(countToolTokens([{ type: 'web_search' }], 'gpt-4o')).toBe(0)
  })

  test('handles functions without descriptions or parameters', () => {
    const tokens = countToolTokens([{ type: 'function', function: { name: 'ping' } }], 'gpt-4o')
    expect(tokens).toBe(7 + countTokens('ping:', 'gpt-4o') + 12)
  })

  test('handles properties without type or description', () => {
    const tokens = countToolTokens([{ name: 'f', parameters: { properties: { a: null } } }], 'gpt-4o')
    expect(tokens).toBe(7 + countTokens('f:', 'gpt-4o') + 3 + 3 + countTokens('a::', 'gpt-4o') + 12)
  })
})

describe('countImageTokens', () => {
  test('low detail is a flat cost', () => {
    expect(countImageTokens({ detail: 'low', width: 4000, height: 4000 })).toBe(85)
  })

  test('high detail is tiled', () => {
    // 1024x1024 -> scaled to 768x768 -> 4 tiles
    expect(countImageTokens({ width: 1024, height: 1024, detail: 'high' })).toBe(85 + 170 * 4)
    // 2048x4096 -> 1024x2048 -> 768x1536 -> 2x3 tiles
    expect(countImageTokens({ width: 2048, height: 4096 })).toBe(85 + 170 * 6)
    // small images are not scaled up
    expect(countImageTokens({ width: 300, height: 200 })).toBe(85 + 170)
  })

  test('assumes 4 tiles when the size is unknown', () => {
    expect(countImageTokens()).toBe(765)
    expect(countImageTokens({ width: 'abc', height: 10 })).toBe(765)
  })

  test('uses model-specific tile costs', () => {
    expect(countImageTokens({ width: 1024, height: 1024 }, 'gpt-4o-mini')).toBe(2833 + 5667 * 4)
    expect(countImageTokens({ width: 1024, height: 1024 }, 'gpt-4o')).toBe(765)
  })
})

describe('estimateCost', () => {
  test('prices input and output tokens', () => {
    const cost = estimateCost('gpt-6.2-sol', { inputTokens: 100000, outputTokens: 1000000 })
    expect(cost.input).toBeCloseTo(0.2)
    expect(cost.output).toBeCloseTo(10)
    expect(cost.total).toBeCloseTo(10.2)
    expect(cost).toMatchObject({ tier: 'standard', longContext: false })
    expect(cost.model).toBe('gpt-6.2-sol')
  })

  test('discounts cached tokens', () => {
    const cost = estimateCost('gpt-6.2-sol', { inputTokens: 200000, cachedInputTokens: 100000, outputTokens: 0 })
    expect(cost.input).toBeCloseTo(0.2)
    expect(cost.cachedInput).toBeCloseTo(0.01)
    expect(cost.total).toBeCloseTo(0.21)
  })

  test('never counts more cached tokens than input tokens', () => {
    const cost = estimateCost('gpt-6.2-sol', { inputTokens: 10, cachedInputTokens: 50 })
    expect(cost.cachedInputTokens).toBe(10)
    expect(cost.input).toBe(0)
  })

  test('reads Chat Completions usage objects', () => {
    const cost = estimateCost('gpt-4o', {
      prompt_tokens: 1000,
      completion_tokens: 200,
      prompt_tokens_details: { cached_tokens: 400 }
    })
    expect(cost).toMatchObject({ inputTokens: 1000, cachedInputTokens: 400, outputTokens: 200 })
    expect(cost.total).toBeCloseTo(600 * 2.5e-6 + 400 * 1.25e-6 + 200 * 10e-6)
  })

  test('reads Responses API usage objects', () => {
    const cost = estimateCost('gpt-5.5', {
      input_tokens: 100,
      output_tokens: 50,
      input_tokens_details: { cached_tokens: 20 }
    })
    expect(cost).toMatchObject({ inputTokens: 100, cachedInputTokens: 20, outputTokens: 50 })
  })

  test('charges the full input price when a model has no cache discount', () => {
    const cost = estimateCost('gpt-5.5-pro', { inputTokens: 100, cachedInputTokens: 100 })
    expect(cost.cachedInput).toBeCloseTo(100 * 30e-6)
  })

  test('embeddings have no output cost', () => {
    const cost = estimateCost('text-embedding-3-small', { inputTokens: 1000000, outputTokens: 10 })
    expect(cost.input).toBeCloseTo(0.02)
    expect(cost.output).toBe(0)
  })

  test('returns clean numbers', () => {
    expect(estimateCost('gpt-6-luna', { inputTokens: 100000 }).total).toBe(0.01)
    expect(estimateCost('gpt-6.2-sol', { inputTokens: 200000, cachedInputTokens: 100000 }).cachedInput).toBe(0.01)
  })

  test('applies long-context rates to the whole request above the threshold', () => {
    // gpt-5.5: $5 / $0.50 / $30 per 1M; over 272K input it is 2x input and cached, 1.5x output
    const under = estimateCost('gpt-5.5', { inputTokens: 272000, outputTokens: 1000 })
    expect(under.longContext).toBe(false)
    expect(under.input).toBeCloseTo(272000 * 5e-6)

    const over = estimateCost('gpt-5.5', { inputTokens: 300000, cachedInputTokens: 100000, outputTokens: 1000 })
    expect(over.longContext).toBe(true)
    expect(over.input).toBeCloseTo(200000 * 10e-6)
    expect(over.cachedInput).toBeCloseTo(100000 * 1e-6)
    expect(over.output).toBeCloseTo(1000 * 45e-6)
  })

  test('models without long-context pricing never apply it', () => {
    expect(estimateCost('gpt-4.1', { inputTokens: 900000 })).toMatchObject({ longContext: false, input: 1.8 })
  })

  test.each(['batch', 'flex'])('%s tier is half the standard price', (tier) => {
    const usage = { inputTokens: 100000, cachedInputTokens: 50000, outputTokens: 10000 }
    const standard = estimateCost('gpt-6.2-sol', usage)
    const discounted = estimateCost('gpt-6.2-sol', usage, { tier })
    expect(discounted.tier).toBe(tier)
    expect(discounted.input).toBeCloseTo(standard.input / 2)
    expect(discounted.cachedInput).toBeCloseTo(standard.cachedInput / 2)
    expect(discounted.output).toBeCloseTo(standard.output / 2)
  })

  test('batch tier stacks with long-context rates', () => {
    const cost = estimateCost('gpt-5.5', { inputTokens: 300000, outputTokens: 1000 }, { tier: 'batch' })
    expect(cost.input).toBeCloseTo(300000 * 5e-6)
    expect(cost.output).toBeCloseTo(1000 * 22.5e-6)
  })

  test('older models get no cache discount on batch', () => {
    const cost = estimateCost('gpt-4o', { inputTokens: 1000, cachedInputTokens: 1000 }, { tier: 'batch' })
    expect(cost.cachedInput).toBeCloseTo(1000 * 1.25e-6) // half of $2.50 input, not half of $1.25 cached
    expect(estimateCost('gpt-5.5', { inputTokens: 1000, cachedInputTokens: 1000 }, { tier: 'batch' }).cachedInput)
      .toBeCloseTo(1000 * 0.25e-6)
  })

  test('rejects unknown tiers', () => {
    expect(() => estimateCost('gpt-4o', {}, { tier: 'fast' })).toThrow(/unknown pricing tier/)
  })

  test('defaults to zero usage', () => {
    expect(estimateCost('gpt-4o').total).toBe(0)
  })

  test('falls back to `price` for registered models without inputPrice', () => {
    const { modelCatalog } = require('./model-data')
    modelCatalog['legacy-shape'] = { tokens: 10, price: 0.5 }
    expect(estimateCost('legacy-shape', { inputTokens: 2, outputTokens: 3 }).total).toBe(1)
    modelCatalog['no-price'] = { tokens: 10 }
    expect(estimateCost('no-price', { inputTokens: 2 }).total).toBe(0)
  })
})
