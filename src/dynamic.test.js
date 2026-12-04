const { dynamicWrapper } = require('.')
const ten = 'this is 10 tokens long for reference? '

const defaultRequest = {
  model: ['gpt-3.5-turbo', 'gpt-3.5-turbo-16k']
}

describe('dynamicWrapper', () => {
  test('picks the first one when valid', () => {
    const result = dynamicWrapper({
      ...defaultRequest,
      messages: [{
        role: 'user',
        content: 'This makes works fine'
      }]
    })

    expect(result.model).toBe(defaultRequest.model[0])
  })

  test('picks the larger when exceeding the first one', () => {
    const result = dynamicWrapper({
      ...defaultRequest,
      messages: [{
        role: 'user',
        content: ten.repeat(500)
      }]
    })

    expect(result.model).toBe(defaultRequest.model[1])
  })

  test('picks the "best" when you exceed everything (lower)', () => {
    const result = dynamicWrapper({
      ...defaultRequest,
      limit: 2,
      opts: {
        limit: 4000
      },
      messages: [{
        role: 'user',
        content: ten.repeat(1000)
      }]
    })

    expect(result.model).toBe(defaultRequest.model[0])
  })

  test('picks the "best" when you exceed everything (higher)', () => {
    const result2 = dynamicWrapper({
      ...defaultRequest,
      opts: {
        limit: 9000
      },
      messages: [{
        role: 'user',
        content: ten.repeat(1000)
      }]
    })

    expect(result2.model).toBe(defaultRequest.model[1])
  })

  test('should still stringify if we must', () => {
    const args = {
      ...defaultRequest,
      messages: [{
        role: 'user',
        content: 'This makes works fine'
      }],
      opts: {
        stringify: true,
        buffer: 1000
      }
    }
    const result = dynamicWrapper(args)

    const { opts, model, ...body } = args
    expect(result.length).toBe(JSON.stringify({ ...body, model: defaultRequest.model[0] }).length)
  })

  test('accepts a single model string', () => {
    const result = dynamicWrapper({ model: 'gpt-4o', messages: [{ role: 'user', content: 'hi' }] })
    expect(result.model).toBe('gpt-4o')
  })

  test('requires at least one model', () => {
    expect(() => dynamicWrapper({ messages: [] })).toThrow(/at least one model/)
    expect(() => dynamicWrapper({ model: [], messages: [] })).toThrow(/at least one model/)
  })

  test('warns and uses the largest model when nothing fits', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
    const result = dynamicWrapper({
      ...defaultRequest,
      messages: [{ role: 'user', content: ten.repeat(2000) }]
    })
    expect(result.model).toBe(defaultRequest.model[1])
    expect(warn.mock.calls[0][0]).toMatch(/No valid model/)
    warn.mockRestore()
  })

  test('warns when no backup model is big enough either', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
    const result = dynamicWrapper({
      ...defaultRequest,
      opts: { limit: 100000 },
      messages: [{ role: 'user', content: ten.repeat(2000) }]
    })
    expect(result.model).toBe(defaultRequest.model[1])
    expect(warn).toHaveBeenCalled()
    warn.mockRestore()
  })

  test('routes between current models', () => {
    const models = ['gpt-4o-mini', 'gpt-6-luna']
    expect(dynamicWrapper({ model: models, input: 'small' }).model).toBe('gpt-4o-mini')
    expect(dynamicWrapper({ model: models, messages: [{ role: 'user', content: ten.repeat(16000) }] }).model).toBe('gpt-6-luna')
  })
})
