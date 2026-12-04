const { chunkText, countTokens } = require('.')

const doc = [
  '# Getting started',
  '',
  'This guide explains how to install the package. It also covers configuration, testing, and deployment.',
  '',
  'Install it with npm. Then import the functions you need; everything is tree-shakeable!',
  'Does it work offline? Yes, it never calls the network.',
  '',
  'A final paragraph closes things out.'
].join('\n')

const tokensOf = (chunks, model = 'text-embedding-3-small') => chunks.map(c => countTokens(c, model))

describe('chunkText', () => {
  test.each([4, 8, 16, 32, 64, 1000])('keeps every chunk within %i tokens and loses no text', (maxTokens) => {
    const chunks = chunkText(doc, { maxTokens })
    expect(Math.max(...tokensOf(chunks))).toBeLessThanOrEqual(maxTokens)
    expect(chunks.join('')).toBe(doc)
  })

  test('returns one chunk when the text fits', () => {
    expect(chunkText(doc, { maxTokens: 1000 })).toEqual([doc])
  })

  test('breaks at paragraphs when they fit', () => {
    const chunks = chunkText(doc, { maxTokens: 40 })
    expect(chunks.length).toBeGreaterThan(1)
    for (const chunk of chunks.slice(0, -1)) {
      expect(chunk.endsWith('\n\n')).toBe(true)
    }
  })

  test('packs pieces up to the limit', () => {
    // "a b c " is 4 tokens: a, " b", " c", " "
    const chunks = chunkText('a b c d e f g h', { maxTokens: 4, model: 'gpt-4o' })
    expect(chunks).toEqual(['a b c ', 'd e f ', 'g h'])
  })

  test('repeats trailing context when overlap is set', () => {
    const text = Array.from({ length: 30 }, (_, i) => `Sentence ${i} has a few words in it.`).join(' ')
    const chunks = chunkText(text, { maxTokens: 30, overlap: 8 })
    expect(Math.max(...tokensOf(chunks))).toBeLessThanOrEqual(30)
    for (let i = 1; i < chunks.length; i++) {
      // each chunk starts with text that ended the one before it
      const head = chunks[i].slice(0, 10)
      expect(chunks[i - 1]).toContain(head)
    }
    expect(chunks.join('').length).toBeGreaterThan(text.length)
  })

  test('carries whole pieces when they fit in the overlap', () => {
    const chunks = chunkText('a b c d e f g h', { maxTokens: 4, overlap: 2, model: 'gpt-4o' })
    expect(chunks).toEqual(['a b c ', 'c d e ', 'e f g h'])
  })

  test('carries trailing words when the last piece is bigger than the overlap', () => {
    const chunks = chunkText('one two three four five six. seven eight nine ten eleven twelve.', {
      maxTokens: 10, overlap: 3, separators: ['. ', ' '], model: 'gpt-4o'
    })
    // the first sentence is 8 tokens, too big to carry whole, so only its last word carries over
    expect(chunks).toEqual(['one two three four five six. ', 'six. seven eight nine ten eleven twelve.'])
  })

  test('drops overlap that would not fit beside the next piece', () => {
    // "aaa. " (3 tokens) would carry over, but beside the 4-token second piece it breaks the 5-token limit
    const chunks = chunkText('aaa. bbbbbbbbbbbb.', { maxTokens: 5, overlap: 3, separators: ['. '], model: 'gpt-4o' })
    expect(chunks).toEqual(['aaa. ', 'bbbbbbbbbbbb.'])
  })

  test('cuts by tokens when a single word is too long', () => {
    const word = 'x'.repeat(400)
    const chunks = chunkText(word, { maxTokens: 10 })
    expect(Math.max(...tokensOf(chunks))).toBeLessThanOrEqual(10)
    expect(chunks.join('')).toBe(word)
  })

  test('uses the model tokenizer', () => {
    const text = 'Tokenizers differ: ñandú, 東京, and emoji 🎉 all count differently. '.repeat(20)
    const a = chunkText(text, { maxTokens: 25, model: 'gpt-4' })
    const b = chunkText(text, { maxTokens: 25, model: 'gpt-6.2-sol' })
    expect(Math.max(...tokensOf(a, 'gpt-4'))).toBeLessThanOrEqual(25)
    expect(Math.max(...tokensOf(b, 'gpt-6.2-sol'))).toBeLessThanOrEqual(25)
    expect(a.join('')).toBe(text)
    expect(b.join('')).toBe(text)
  })

  test('accepts custom separators', () => {
    const chunks = chunkText('alpha|beta|gamma|delta', { maxTokens: 4, separators: ['|'], model: 'gpt-4o' })
    expect(chunks.join('')).toBe('alpha|beta|gamma|delta')
    for (const chunk of chunks.slice(0, -1)) {
      expect(chunk.endsWith('|')).toBe(true)
    }
  })

  test('returns nothing for empty text', () => {
    expect(chunkText('')).toEqual([])
    expect(chunkText()).toEqual([])
    expect(chunkText(null)).toEqual([])
  })

  test('validates options', () => {
    expect(() => chunkText('x', { maxTokens: 0 })).toThrow(/maxTokens/)
    expect(() => chunkText('x', { maxTokens: 1.5 })).toThrow(/maxTokens/)
    expect(() => chunkText('x', { maxTokens: 10, overlap: 10 })).toThrow(/overlap/)
    expect(() => chunkText('x', { maxTokens: 10, overlap: -1 })).toThrow(/overlap/)
  })
})
