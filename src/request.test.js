const { truncateWrapper, validateWrapper, dynamicWrapper } = require('.')

const big = 'word '.repeat(5000)
const call = (id, name = 'lookup') => ({ id, type: 'function', function: { name, arguments: '{}' } })

describe('Responses API bodies', () => {
  test('are not treated as embeddings when truncating', () => {
    const body = {
      model: 'gpt-4o',
      input: [
        { role: 'user', content: 'first question' },
        { role: 'assistant', content: 'first answer' },
        { role: 'user', content: 'latest question' }
      ]
    }
    const result = truncateWrapper(body)
    expect(result.input).toEqual(body.input)
  })

  test('drop the oldest turns when they are too big', () => {
    const result = truncateWrapper({
      model: 'gpt-3.5-turbo',
      instructions: 'Always kept.',
      input: [
        { role: 'user', content: big },
        { role: 'assistant', content: 'old answer' },
        { role: 'user', content: 'latest question' }
      ]
    })
    expect(result.instructions).toBe('Always kept.')
    expect(result.input).toEqual([{ role: 'user', content: 'latest question' }])
  })

  test('are counted from their message content', () => {
    const results = validateWrapper({ model: 'gpt-4o', input: [{ role: 'user', content: big }] })
    expect(results.tokenTotal).toBeGreaterThan(5000)
    expect(results.valid).toBe(true)
  })

  test('route to a model that fits', () => {
    const result = dynamicWrapper({
      model: ['gpt-3.5-turbo', 'gpt-4o'],
      input: [{ role: 'user', content: big }]
    })
    expect(result.model).toBe('gpt-4o')
  })
})

describe('Truncating tool calls', () => {
  test('removes tool results together with the call that requested them', () => {
    const result = truncateWrapper({
      model: 'gpt-3.5-turbo',
      messages: [
        { role: 'system', content: 'sys' },
        { role: 'user', content: big },
        { role: 'assistant', content: null, tool_calls: [call('call_1'), call('call_2')] },
        { role: 'tool', tool_call_id: 'call_1', content: 'result 1' },
        { role: 'tool', tool_call_id: 'call_2', content: 'result 2' },
        { role: 'user', content: 'next' }
      ]
    })
    expect(result.messages.map(m => m.role)).toEqual(['system', 'user'])
    expect(result.messages[1].content).toBe('next')
  })

  test('never leaves a tool result without its call', () => {
    const result = truncateWrapper({
      model: 'gpt-3.5-turbo',
      messages: [
        { role: 'user', content: big },
        { role: 'assistant', content: 'Let me check.' },
        { role: 'user', content: 'ok' },
        { role: 'assistant', content: null, tool_calls: [call('call_9')] },
        { role: 'tool', tool_call_id: 'call_9', content: 'result' },
        { role: 'assistant', content: 'Done.' }
      ]
    })
    const ids = new Set(result.messages.flatMap(m => (m.tool_calls || []).map(c => c.id)))
    for (const m of result.messages.filter(m => m.role === 'tool')) {
      expect(ids.has(m.tool_call_id)).toBe(true)
    }
  })
})

const { getRequestKind, countRequestTokens, getRequestLimit, responsesToMessages } = require('./request')
const { countMessageTokens, countTokens } = require('./counters')

describe('getRequestKind', () => {
  test.each([
    [{ model: 'gpt-4o', messages: [] }, 'chat'],
    [{ model: 'gpt-4o' }, 'chat'],
    [{ model: 'gpt-4o', input: [{ role: 'user', content: 'hi' }] }, 'responses'],
    [{ model: 'gpt-4o', input: 'hi' }, 'responses'],
    [{ model: 'gpt-4o', input: ['a', { type: 'function_call_output', call_id: 'c', output: 'x' }] }, 'responses'],
    [{ model: 'unknown', instructions: 'be nice', input: 'hi' }, 'responses'],
    [{ model: 'unknown', max_output_tokens: 10, input: 'hi' }, 'responses'],
    [{ model: 'unknown', previous_response_id: 'resp_1', input: 'hi' }, 'responses'],
    [{ model: ['gpt-4o-mini', 'gpt-4o'], input: 'hi' }, 'responses'],
    [{ model: 'text-embedding-3-small', input: 'hi' }, 'embedding'],
    [{ model: 'text-embedding-3-small', input: ['a', 'b'] }, 'embedding'],
    [{ model: 'text-embedding-3-small', input: [1, 2, 3] }, 'embedding'],
    [{ model: 'text-embedding-3-small', input: [[1, 2], [3]] }, 'embedding'],
    [{ model: 'gpt-4o', input: ['a', 'b'] }, 'embedding'],
    [{ model: 'unknown', input: 'hi' }, 'embedding']
  ])('%j is %s', (body, kind) => {
    expect(getRequestKind(body)).toBe(kind)
  })

  test('defaults to chat', () => {
    expect(getRequestKind()).toBe('chat')
  })
})

describe('responsesToMessages', () => {
  test('maps every countable item type', () => {
    expect(responsesToMessages({
      instructions: 'Be brief.',
      input: [
        'plain string',
        { role: 'user', content: [{ type: 'input_text', text: 'hi' }] },
        { type: 'message', role: 'assistant', content: [{ type: 'output_text', text: 'hello' }] },
        { type: 'message', content: 'no role' },
        { type: 'reasoning', summary: [] },
        { type: 'function_call', call_id: 'c1', name: 'get', arguments: '{"a":1}' },
        { type: 'function_call_output', call_id: 'c1', output: 'done' },
        { type: 'custom_tool_call', call_id: 'c2', name: 'run', input: 'ls' },
        { type: 'custom_tool_call_output', call_id: 'c2', output: [{ type: 'input_text', text: 'file' }] },
        { type: 'function_call_output', call_id: 'c3', output: { ok: true } },
        { type: 'function_call_output', call_id: 'c4' },
        { type: 'function_call' },
        { type: 'web_search_call', id: 'ws' },
        null
      ]
    })).toEqual([
      { role: 'system', content: 'Be brief.' },
      { role: 'user', content: 'plain string' },
      { role: 'user', content: [{ type: 'input_text', text: 'hi' }] },
      { role: 'assistant', content: [{ type: 'output_text', text: 'hello' }] },
      { role: 'user', content: 'no role' },
      { role: 'assistant', content: null, tool_calls: [{ function: { name: 'get', arguments: '{"a":1}' } }] },
      { role: 'tool', content: 'done' },
      { role: 'assistant', content: null, tool_calls: [{ function: { name: 'run', arguments: 'ls' } }] },
      { role: 'tool', content: 'file' },
      { role: 'tool', content: '{"ok":true}' },
      { role: 'tool', content: '""' },
      { role: 'assistant', content: null, tool_calls: [{ function: { name: '', arguments: '' } }] }
    ])
  })

  test('handles string input and missing input', () => {
    expect(responsesToMessages({ input: 'hi' })).toEqual([{ role: 'user', content: 'hi' }])
    expect(responsesToMessages()).toEqual([])
  })
})

describe('countRequestTokens', () => {
  const messages = [{ role: 'system', content: 'Be brief.' }, { role: 'user', content: 'Hello there' }]

  test('counts chat content only by default (unchanged from 3.x)', () => {
    expect(countRequestTokens({ model: 'gpt-4o', messages })).toBe(countTokens('Be brief.', 'gpt-4o') + countTokens('Hello there', 'gpt-4o'))
  })

  test('counts the billed chat prompt with opts.exact', () => {
    const tools = [{ type: 'function', function: { name: 'f', description: 'does f' } }]
    expect(countRequestTokens({ model: 'gpt-4o', messages, tools, opts: { exact: true } }))
      .toBe(countMessageTokens(messages, 'gpt-4o', { tools }))
  })

  test('always counts Responses API bodies exactly, including instructions', () => {
    expect(countRequestTokens({ model: 'gpt-4o', instructions: 'Be brief.', input: 'Hello there' }))
      .toBe(countMessageTokens(messages, 'gpt-4o'))
  })

  test('counts embedding token ids by length', () => {
    expect(countRequestTokens({ model: 'text-embedding-3-small', input: [1, 2, 3] })).toBe(3)
    expect(countRequestTokens({ model: 'text-embedding-3-small', input: [[1, 2], [3], 'hi'] })).toBe(4)
  })
})

describe('getRequestLimit', () => {
  test('keeps the requested output free with exact counting', () => {
    expect(getRequestLimit({ model: 'gpt-4o', messages: [], max_tokens: 1000, opts: { exact: true } })).toBe(127000)
    expect(getRequestLimit({ model: 'gpt-4o', messages: [], max_completion_tokens: 2000, opts: { exact: true } })).toBe(126000)
    expect(getRequestLimit({ model: 'gpt-4o', input: 'hi', max_output_tokens: 3000 })).toBe(125000)
  })

  test('ignores requested output without exact counting', () => {
    expect(getRequestLimit({ model: 'gpt-4o', messages: [], max_tokens: 1000 })).toBe(128000)
  })

  test('an explicit buffer wins, even zero', () => {
    expect(getRequestLimit({ model: 'gpt-4o', input: 'hi', max_output_tokens: 3000, opts: { buffer: 10 } })).toBe(127990)
    expect(getRequestLimit({ model: 'gpt-4o', input: 'hi', max_output_tokens: 3000, opts: { buffer: 0 } })).toBe(128000)
  })

  test('handles non-numeric output settings', () => {
    expect(getRequestLimit({ model: 'gpt-4o', input: 'hi', max_output_tokens: 'lots' })).toBe(128000)
  })
})

describe('validateWrapper with exact counting', () => {
  test('reports the request kind', () => {
    expect(validateWrapper({ model: 'gpt-4o', input: 'hi' }).kind).toBe('responses')
    expect(validateWrapper({ model: 'gpt-4o', messages: [] }).kind).toBe('chat')
    expect(validateWrapper({ model: 'text-embedding-3-small', input: 'hi' }).kind).toBe('embedding')
  })

  test('a prompt that fits by content can fail once overhead and output are counted', () => {
    const body = {
      model: 'gpt-3.5-turbo',
      max_tokens: 500,
      messages: [{ role: 'user', content: 'word '.repeat(3800) }]
    }
    expect(validateWrapper(body).valid).toBe(true)
    expect(validateWrapper({ ...body, opts: { exact: true } }).valid).toBe(false)
  })
})

describe('truncating Responses API bodies', () => {
  test('keeps function calls with their outputs and reasoning with the next item', () => {
    const result = truncateWrapper({
      model: 'gpt-3.5-turbo',
      input: [
        { role: 'developer', content: 'Kept.' },
        { role: 'user', content: big },
        { type: 'reasoning', id: 'rs_1', summary: [] },
        { type: 'function_call', call_id: 'c1', name: 'f', arguments: '{}' },
        { type: 'function_call_output', call_id: 'c1', output: 'out' },
        { role: 'user', content: 'latest' }
      ]
    })
    expect(result.input).toEqual([{ role: 'developer', content: 'Kept.' }, { role: 'user', content: 'latest' }])
  })

  test('keeps parallel calls with their own outputs', () => {
    const result = truncateWrapper({
      model: 'gpt-3.5-turbo',
      input: [
        { role: 'user', content: big },
        { type: 'function_call', call_id: 'a', name: 'f', arguments: '{}' },
        { type: 'function_call', call_id: 'b', name: 'g', arguments: '{}' },
        { type: 'function_call_output', call_id: 'a', output: 'A' },
        { type: 'function_call_output', call_id: 'b', output: 'B' },
        { role: 'user', content: 'latest' }
      ]
    })
    expect(result.input.map(i => i.call_id || i.content)).toEqual(['b', 'b', 'latest'])
  })

  test('shortens a plain-text input that is too long', () => {
    const result = truncateWrapper({ model: 'gpt-3.5-turbo', input: big })
    expect(typeof result.input).toBe('string')
    expect(validateWrapper({ model: 'gpt-3.5-turbo', input: result.input }).valid).toBe(true)
    expect(big.startsWith(result.input)).toBe(true)
  })

  test('treats plain strings in the input list as user turns', () => {
    const result = truncateWrapper({
      model: 'gpt-3.5-turbo',
      input: [big, { role: 'assistant', content: 'a' }, 'latest']
    })
    expect(result.input).toEqual(['latest'])
  })

  test('keeps a trailing reasoning item when older turns are removed', () => {
    const result = truncateWrapper({
      model: 'gpt-3.5-turbo',
      input: [{ role: 'user', content: big }, { role: 'assistant', content: 'a' }, { role: 'user', content: 'latest' }, { type: 'reasoning', id: 'rs' }]
    })
    expect(result.input.map(i => i.id || i.content)).toEqual(['latest', 'rs'])
  })

  test('keeps trailing reasoning items', () => {
    const input = [{ role: 'user', content: 'hi' }, { type: 'reasoning', id: 'rs' }]
    expect(truncateWrapper({ model: 'gpt-4o', input }).input).toEqual(input)
  })

  test('drops dangling reasoning with the user turn it precedes', () => {
    const result = truncateWrapper({
      model: 'gpt-3.5-turbo',
      input: [
        { type: 'reasoning', id: 'rs' },
        { role: 'user', content: big },
        { role: 'assistant', content: 'a' },
        { role: 'user', content: 'latest' },
        { type: 'web_search_call', id: 'ws' }
      ]
    })
    expect(result.input.map(i => i.id || i.content)).toEqual(['latest', 'ws'])
  })

  test('does not modify the original body', () => {
    const input = [{ role: 'user', content: big }, { role: 'assistant', content: 'a' }, { role: 'user', content: 'b' }]
    truncateWrapper({ model: 'gpt-3.5-turbo', input })
    expect(input.length).toBe(3)
  })
})

describe('truncating chat tool messages', () => {
  test('keeps legacy function results with their call', () => {
    const result = truncateWrapper({
      model: 'gpt-3.5-turbo',
      messages: [
        { role: 'user', content: big },
        { role: 'assistant', content: null, function_call: { name: 'f', arguments: '{}' } },
        { role: 'function', name: 'f', content: 'result' },
        { role: 'user', content: 'latest' }
      ]
    })
    expect(result.messages).toEqual([{ role: 'user', content: 'latest' }])
  })

  test('attaches unmatched tool results to the turn before them', () => {
    const result = truncateWrapper({
      model: 'gpt-3.5-turbo',
      messages: [
        { role: 'system', content: 'sys' },
        { role: 'tool', tool_call_id: 'orphan', content: 'kept, nothing to attach to' },
        { role: 'user', content: big },
        { role: 'tool', tool_call_id: 'missing', content: 'goes with the user turn' },
        { role: 'assistant', content: 'a' },
        { role: 'user', content: 'latest' }
      ]
    })
    expect(result.messages.map(m => m.content)).toEqual(['sys', 'kept, nothing to attach to', 'latest'])
  })

  test('exact truncation leaves room for the requested output', () => {
    const turn = (n) => [{ role: 'user', content: `question ${n} ` + 'word '.repeat(300) }, { role: 'assistant', content: `answer ${n}` }]
    const messages = [...turn(1), ...turn(2), ...turn(3), { role: 'user', content: 'latest' }]
    const body = { model: 'gpt-3.5-turbo', max_tokens: 3500, messages }
    expect(truncateWrapper(body).messages.length).toBe(7)
    const exact = truncateWrapper({ ...body, opts: { exact: true } })
    expect(exact.messages.length).toBeLessThan(7)
    expect(validateWrapper({ ...body, messages: exact.messages, opts: { exact: true } }).valid).toBe(true)
  })
})

describe('truncating embedding token ids', () => {
  test('slices a single token list', () => {
    expect(truncateWrapper({ model: 'text-embedding-3-small', input: [1, 2, 3, 4], opts: { limit: 2 } }).input).toEqual([1, 2])
  })

  test('slices each token list in a batch', () => {
    expect(truncateWrapper({ model: 'text-embedding-3-small', input: [[1, 2, 3], [4], 'one two three'], opts: { limit: 2 } }).input)
      .toEqual([[1, 2], [4], 'one two'])
  })
})
