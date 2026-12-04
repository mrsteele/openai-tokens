const { getTokens, getAllTokens, contentToText, getBodyLimit } = require('./utils')

describe('getTokens', () => {
  test('should encode a fixed value', () => {
    expect(getTokens('hi')).toBe(1)
  })

  test('should still work when empty', () => {
    expect(getTokens('')).toBe(0)
    expect(getTokens()).toBe(0)
  })
})

describe('contentToText', () => {
  test('handles every content shape', () => {
    expect(contentToText(null)).toBe('')
    expect(contentToText(undefined)).toBe('')
    expect(contentToText('abc')).toBe('abc')
    expect(contentToText(12)).toBe('12')
    expect(contentToText(['a', { type: 'text', text: 'b' }, { type: 'image_url' }, null])).toBe('ab')
  })
})

describe('getBodyLimit', () => {
  test('uses the model limit, an override, and a buffer', () => {
    expect(getBodyLimit({ model: 'gpt-4' })).toBe(8192)
    expect(getBodyLimit({ model: 'gpt-4', opts: { limit: 100 } })).toBe(100)
    expect(getBodyLimit({ model: 'gpt-4', opts: { limit: 100, buffer: 10 } })).toBe(90)
    expect(getBodyLimit({ model: 'gpt-4', opts: { buffer: 192 } })).toBe(8000)
  })
})

describe('getAllTokens', () => {
  test('should count single messages', () => {
    const tokens = getAllTokens({
      model: 'gpt-3.5-turbo',
      messages: [{
        role: 'user',
        content: 'This is the content'
      }]
    })

    expect(tokens).toBe(4)
  })

  test('should count multiple messages', () => {
    const tokens = getAllTokens({
      model: 'gpt-3.5-turbo',
      messages: [{
        role: 'system',
        content: 'This is the content'
      }, {
        role: 'user',
        content: 'This is the content'
      }]
    })

    expect(tokens).toBe(8)
  })

  test('should count content parts and null content', () => {
    const tokens = getAllTokens({
      model: 'gpt-4o',
      messages: [
        { role: 'user', content: [{ type: 'text', text: 'This is the content' }] },
        { role: 'assistant', content: null }
      ]
    })
    expect(tokens).toBe(4)
  })

  test('should count empty messages if they ever happened', () => {
    expect(getAllTokens({ mode: '', messages: [] })).toBe(0)
    expect(getAllTokens({})).toBe(0)
  })

  test('should count embedding inputs', () => {
    expect(getAllTokens({ model: 'text-embedding-3-small', input: 'This is the content' })).toBe(4)
    expect(getAllTokens({ model: 'text-embedding-3-small', input: ['This is the content', 'hi'] })).toBe(5)
  })
})
