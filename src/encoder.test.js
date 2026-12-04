const { encode, decode, getEncodingName, getEncoder } = require('./encoder')

describe('Encoder', () => {
  test('encodes for many models', () => {
    const models = ['gpt-6.2-sol', 'gpt-5', 'gpt-4o', 'gpt-4', 'gpt-3.5-turbo', 'davinci', 'text-davinci-edit-001', 'gpt2', 'unknown-model']
    for (const model of models) {
      const tokens = encode('this is a sentence', model)
      expect(tokens.length).toBeGreaterThan(0)
    }
  })

  test('round-trips text', () => {
    const text = 'Round trip ✓ with unicode 東京'
    expect(decode(encode(text, 'gpt-5.5'), 'gpt-5.5')).toBe(text)
    expect(decode(encode(text, 'gpt-4'), 'gpt-4')).toBe(text)
  })

  test('encodes empty and nullish input', () => {
    expect(encode(undefined, 'gpt-4o')).toEqual([])
    expect(encode(null, 'gpt-4o')).toEqual([])
  })

  test('picks encodings from the catalog first', () => {
    expect(getEncodingName('gpt-6.2-astra')).toBe('o200k_base')
    expect(getEncodingName('gpt-oss-120b')).toBe('o200k_base')
    expect(getEncodingName('gpt-4')).toBe('cl100k_base')
    expect(getEncodingName('text-davinci-003')).toBe('p50k_base')
  })

  test('accepts an encoding name directly', () => {
    expect(getEncodingName('r50k_base')).toBe('r50k_base')
  })

  test('falls back to js-tiktoken, then the default model', () => {
    expect(getEncodingName('davinci')).toBe('r50k_base')
    expect(getEncodingName('who-knows')).toBe('cl100k_base')
    expect(getEncodingName()).toBe('cl100k_base')
  })

  test('reuses encoder instances', () => {
    expect(getEncoder('gpt-4o')).toBe(getEncoder('gpt-5'))
  })
})
