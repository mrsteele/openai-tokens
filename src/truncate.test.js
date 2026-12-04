const { truncateWrapper, truncateMessage } = require('./truncate')

const ten = 'this is 10 tokens long for reference? '
const bigStr = 'so not even Matt can explore it '.repeat(1200)
const str = 'so not even Matt can explore it '.repeat(1170) + 'hi'
// target (18722)
// 588 =18816
// 589 = 18848
// 590 = 18880

const compareArrays = (arr1, arr2) => {
  expect(arr1.map(a => a.length)).toMatchObject(arr2.map(a => a.length))
}

describe('truncateWrapper', () => {
  test('should truncate embeddings (singular)', () => {
    const response = truncateWrapper({
      model: 'text-embedding-ada-002',
      input: bigStr
    })

    expect(response.input.length).toBe(str.length)
  })

  test('should truncate embeddings (multiple)', () => {
    const response = truncateWrapper({
      model: 'text-embedding-ada-002',
      input: [bigStr, bigStr, 'small embedding']
    })
    compareArrays(response.input, [str, str, 'small embedding'])
  })

  test('should support supplied limits', () => {
    const response = truncateWrapper({
      model: 'text-embedding-ada-002',
      opts: {
        limit: 2
      },
      input: [bigStr, 'testing a ' + bigStr, 'small embedding']
    })

    compareArrays(response.input, ['so not', 'testing a', 'small embedding'])
  })

  test('should truncate in pairs when they are too big', () => {
    const response = truncateWrapper({
      model: 'gpt-3.5-turbo',
      messages: [{
        role: 'system',
        content: 'This should always be there!'
      }, {
        role: 'user',
        content: bigStr
      }, {
        role: 'assistant',
        content: 'Just a small string (does not matter, because we remove in pairs)'
      }, {
        role: 'user',
        content: 'Final user prompt'
      }]
    })

    expect(response.messages).toMatchObject([{
      role: 'system',
      content: 'This should always be there!'
    }, {
      role: 'user',
      content: 'Final user prompt'
    }])
  })

  test('should support buffers', () => {
    const response = truncateWrapper({
      model: 'gpt-3.5-turbo',
      opts: {
        buffer: 1000
      },
      messages: [
        ...Array(500).fill({
          role: 'user',
          content: ten
        }),
        ...Array(500).fill({
          role: 'assistant',
          content: ten
        })
      ]
    })

    expect(response.messages.length).toBe(308)
  })

  test('should remove the right pair when indexes have different digit counts', () => {
    // the first user message is at index 10 and the first assistant at index 2;
    // a string sort used to splice index 2 first and then delete the wrong message
    const messages = [
      { role: 'system', content: 'sys' },
      { role: 'system', content: 'sys' },
      { role: 'assistant', content: 'early reply' },
      ...Array(7).fill({ role: 'system', content: 'sys' }),
      { role: 'user', content: bigStr },
      { role: 'user', content: 'keep me' }
    ]
    const response = truncateWrapper({ model: 'gpt-3.5-turbo', messages })
    expect(response.messages.map(m => m.content)).toEqual([...Array(9).fill('sys'), 'keep me'])
  })

  test('should warn and give up when no pair can be removed', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
    const response = truncateWrapper({
      model: 'gpt-3.5-turbo',
      messages: [{ role: 'system', content: bigStr }, { role: 'user', content: 'hi' }]
    })
    expect(response.messages.length).toBe(2)
    expect(warn.mock.calls[0][0]).toMatch(/Unable to truncate/)
    warn.mockRestore()
  })

  test('should not mutate the original messages', () => {
    const messages = [{ role: 'user', content: bigStr }, { role: 'assistant', content: 'a' }, { role: 'user', content: 'b' }]
    truncateWrapper({ model: 'gpt-3.5-turbo', messages })
    expect(messages.length).toBe(3)
  })

  test('should stringify when asked', () => {
    const response = truncateWrapper({ model: 'text-embedding-3-small', input: 'hello', opts: { stringify: true } })
    expect(JSON.parse(response)).toEqual({ model: 'text-embedding-3-small', input: 'hello' })
  })
})

describe('truncateMessage', () => {
  test('truncates to a token limit', () => {
    expect(truncateMessage('one two three four', 'gpt-4o', 2)).toBe('one two')
  })

  test('defaults to the model limit', () => {
    expect(truncateMessage('short', 'gpt-4o')).toBe('short')
    expect(truncateMessage(bigStr, 'gpt-3.5-turbo').length).toBeLessThan(bigStr.length)
  })
})
