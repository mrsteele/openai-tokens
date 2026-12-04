const getModel = require('./models')
const { modelCatalog, aliasCatalog } = require('./model-data')
const { ENCODINGS } = require('./encoder')

describe('getModel', () => {
  afterEach(() => jest.restoreAllMocks())

  test('should default to gpt-3.5-turbo with a warning', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
    expect(getModel('nonexistent')).toMatchObject(getModel('gpt-3.5-turbo'))
    expect(getModel()).toMatchObject(getModel('gpt-3.5-turbo'))
    expect(warn.mock.calls[0][0]).toMatch(/nonexistent/)
  })

  test('should detect from table the correct data', () => {
    expect(getModel('gpt-4.1')).toMatchObject({
      tokens: 1047576,
      price: 0.000002,
      outputPrice: 0.000008
    })
  })

  test('should resolve dated variants by longest prefix', () => {
    expect(getModel('gpt-4.1-mini-2025-04-14')).toBe(modelCatalog['gpt-4.1-mini'])
    expect(getModel('gpt-5-2025-08-07')).toBe(modelCatalog['gpt-5'])
    expect(getModel('gpt-5.5-2026-04-23')).toBe(modelCatalog['gpt-5.5'])
    expect(getModel('gpt-4-32k-0613')).toBe(modelCatalog['gpt-4-32k'])
    expect(getModel('gpt-3.5-turbo-16k-0613')).toBe(modelCatalog['gpt-3.5-turbo-16k'])
    expect(getModel('gpt-3.5-turbo-0125')).toBe(modelCatalog['gpt-3.5-turbo'])
  })

  test('should not match partial words', () => {
    expect(getModel.resolveModel('gpt-4ox')).toBeNull()
    expect(getModel.resolveModel('o3x')).toBeNull()
  })

  test('should support runtime model registration', () => {
    getModel.registerModel('acme-model-1', { tokens: 2048, price: 0.00000001 })
    expect(getModel('acme-model-1')).toMatchObject({
      tokens: 2048,
      price: 0.00000001,
      inputPrice: 0.00000001,
      cachedInputPrice: null,
      outputPrice: null,
      encoding: 'o200k_base',
      type: 'chat',
      context: 2048,
      maxOutput: null,
      deprecated: false
    })
    // dated variants of a newly registered model resolve too
    expect(getModel('acme-model-1-2026-01-01')).toBe(modelCatalog['acme-model-1'])
  })
})

describe('normalizeModel', () => {
  const { normalizeModel } = getModel

  test('handles empty input', () => {
    expect(normalizeModel()).toBe('')
    expect(normalizeModel(null)).toBe('')
  })

  test('trims, lowercases and strips provider prefixes', () => {
    expect(normalizeModel('  OpenAI/GPT-5.5 ')).toBe('gpt-5.5')
  })

  test('unwraps fine-tuned ids', () => {
    expect(normalizeModel('ft:gpt-4o-mini-2024-07-18:my-org::abc123')).toBe('gpt-4o-mini-2024-07-18')
    expect(getModel.resolveModelName('ft:gpt-4o-mini-2024-07-18:my-org::abc123')).toBe('gpt-4o-mini')
  })

  test('applies aliases', () => {
    expect(normalizeModel('o3pro')).toBe('o3-pro')
    expect(normalizeModel('gpt-35-turbo')).toBe('gpt-3.5-turbo')
    expect(getModel.resolveModelName('gpt-6')).toBe('gpt-6-sol')
  })
})

describe('getModelInfo', () => {
  test('returns a copy with the resolved name', () => {
    const info = getModel.getModelInfo('gpt-6.2-astra')
    expect(info).toMatchObject({ model: 'gpt-6.2-astra', tokens: 922000, context: 1050000, maxOutput: 128000 })
    info.tokens = 1
    expect(modelCatalog['gpt-6.2-astra'].tokens).toBe(922000)
  })

  test('returns null for unknown models without warning', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
    expect(getModel.getModelInfo('nope')).toBeNull()
    expect(getModel.getModelInfo()).toBeNull()
    expect(warn).not.toHaveBeenCalled()
    warn.mockRestore()
  })
})

describe('listSupportedModels', () => {
  test('lists everything by default', () => {
    const all = getModel.listSupportedModels()
    expect(all).toEqual(expect.arrayContaining(['gpt-6.2-astra', 'gpt-5.5', 'gpt-4o', 'text-embedding-3-small', 'gpt-3.5-turbo']))
  })

  test('filters by type', () => {
    const embeddings = getModel.listSupportedModels({ type: 'embedding' })
    expect(embeddings).toEqual(expect.arrayContaining(['text-embedding-3-small', 'text-embedding-3-large', 'text-embedding-ada-002']))
    expect(embeddings).not.toContain('gpt-4o')
  })

  test('can hide deprecated models', () => {
    const current = getModel.listSupportedModels({ includeDeprecated: false })
    expect(current).toContain('gpt-6.2-sol')
    expect(current).not.toContain('gpt-4o')
    expect(current).not.toContain('gpt-3.5-turbo')
  })
})

describe('registerModel', () => {
  const { registerModel, registerModels } = getModel

  test('validates input', () => {
    expect(() => registerModel('', { tokens: 1, price: 0 })).toThrow(/model/)
    expect(() => registerModel('x', { tokens: 0, price: 0 })).toThrow(/tokens/)
    expect(() => registerModel('x', { tokens: 10 })).toThrow(/price/)
    expect(() => registerModel('x', { tokens: 10, price: -1 })).toThrow(/price/)
    expect(() => registerModel('x', { tokens: 10, price: 0, outputPrice: 'abc' })).toThrow(/outputPrice/)
    expect(() => registerModel('x', { tokens: 10, price: 0, encoding: 'nope' })).toThrow(/encoding/)
    expect(() => registerModel('x')).toThrow(/tokens/)
  })

  test('accepts full model info', () => {
    const info = registerModel('Acme-Full', {
      tokens: 1000,
      context: 1200,
      maxOutput: 200,
      inputPrice: 0.000001,
      cachedInputPrice: 0.0000001,
      outputPrice: 0.000002,
      encoding: 'cl100k_base',
      type: 'chat',
      deprecated: true
    })
    expect(info).toMatchObject({ tokens: 1000, context: 1200, maxOutput: 200, price: 0.000001, cachedInputPrice: 0.0000001, outputPrice: 0.000002, encoding: 'cl100k_base', deprecated: true })
    expect(getModel('acme-full')).toBe(info)
  })

  test('registers many at once', () => {
    const list = registerModels({
      'bulk-a': { tokens: 100, price: 0 },
      'bulk-b': { tokens: 200, price: 0, type: 'embedding' }
    })
    expect(list).toEqual(expect.arrayContaining(['bulk-a', 'bulk-b']))
    expect(registerModels()).toEqual(getModel.listSupportedModels())
  })
})

describe('model catalog', () => {
  const entries = Object.entries(modelCatalog).filter(([name]) => !/^(acme|bulk)/.test(name))

  test.each(entries)('%s has consistent data', (name, info) => {
    expect(info.tokens).toBeGreaterThan(0)
    expect(info.context).toBeGreaterThanOrEqual(info.tokens)
    expect(ENCODINGS).toContain(info.encoding)
    expect(['chat', 'embedding', 'completion']).toContain(info.type)
    expect(info.price).toBe(info.inputPrice)
    expect(info.inputPrice).toBeGreaterThanOrEqual(0)
    if (info.cachedInputPrice != null) {
      expect(info.cachedInputPrice).toBeLessThanOrEqual(info.inputPrice)
    }
    if (info.type === 'embedding') {
      expect(info.outputPrice).toBeNull()
    } else {
      expect(info.outputPrice).toBeGreaterThanOrEqual(info.inputPrice)
    }
  })

  test('aliases point at real models', () => {
    for (const target of Object.values(aliasCatalog)) {
      expect(modelCatalog[target]).toBeDefined()
    }
  })

  test('has current pricing for the flagship models', () => {
    expect(getModel.getModelInfo('gpt-6.2-astra')).toMatchObject({ inputPrice: 8e-6, cachedInputPrice: 4e-7, outputPrice: 4e-5 })
    expect(getModel.getModelInfo('gpt-6-luna')).toMatchObject({ inputPrice: 1e-7, cachedInputPrice: 1e-8, outputPrice: 5e-7 })
    expect(getModel.getModelInfo('gpt-5.4-mini')).toMatchObject({ tokens: 272000, context: 400000 })
  })
})
