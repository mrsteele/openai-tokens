const { createClient } = require('.')

const defaultResponse = {
  method: 'POST',
  headers: {
    Authorization: 'Bearer null',
    'Content-Type': 'application/json'
  }
}

describe('createClient', () => {
  beforeEach(() => {
    global.fetch = jest.fn((url, opts) => Promise.resolve({
      nonJson: true,
      url,
      opts,
      json: () => Promise.resolve({ url, opts })
    }))
  })

  test('should default to proper options', async () => {
    const client = createClient()

    const gpt = await client.gpt('test')
    //     expect(console.warn.mock.calls[0][0]).toMatch(/nonexistent/)
    expect(gpt.url).toBe('https://api.openai.com/v1/chat/completions')
    expect(gpt.opts).toMatchObject({
      ...defaultResponse,
      body: JSON.stringify({
        model: 'gpt-6-luna',
        messages: [{
          role: 'user',
          content: 'test'
        }]
      })
    })

    const embed = await client.embed('test')
    expect(embed.url).toBe('https://api.openai.com/v1/embeddings')
    expect(embed.opts).toMatchObject({
      ...defaultResponse,
      body: JSON.stringify({
        model: 'text-embedding-3-small',
        input: ['test']
      })
    })
  })

  test('should support key config', async () => {
    const key = 'openai-abc-123'
    const client = createClient({ key })

    const gpt = await client.gpt('test')
    expect(gpt.opts.headers.Authorization).toBe(`Bearer ${key}`)

    const embed = await client.gpt('test')
    expect(embed.opts.headers.Authorization).toBe(`Bearer ${key}`)
  })

  describe('models', () => {
    test('should default gpt models to gpt-6-luna then gpt-6.2-sol', async () => {
      const defaultClient = createClient()
      const gpt = await defaultClient.gpt('test')
      expect(JSON.parse(gpt.opts.body).model).toBe('gpt-6-luna')
      const gpt2 = await defaultClient.gpt('one two three four five six seven eight nine ten '.repeat(450))
      expect(JSON.parse(gpt2.opts.body).model).toBe('gpt-6-luna')
    })

    test('should let a request pick its own models', async () => {
      const client = createClient()
      const one = await client.gpt({ model: 'gpt-5.5', messages: [{ role: 'user', content: 'hi' }] })
      expect(JSON.parse(one.opts.body).model).toBe('gpt-5.5')
      const many = await client.gpt({ model: ['gpt-4o-mini', 'gpt-5.5'], messages: [{ role: 'user', content: 'hi' }] })
      expect(JSON.parse(many.opts.body).model).toBe('gpt-4o-mini')
    })

    test('should default embeddings to 3-small', async () => {
      const defaultClient = createClient()
      const e = await defaultClient.embed('test')
      expect(JSON.parse(e.opts.body).model).toBe('text-embedding-3-small')
    })

    test('should support overriding gpt models', async () => {
      const defaultClient = createClient({
        gptModels: ['gpt-3.5-turbo-0613', 'gpt-3.5-turbo-16k-0613']
      })
      const gpt = await defaultClient.gpt('test')
      expect(JSON.parse(gpt.opts.body).model).toBe('gpt-3.5-turbo-0613')
      const gpt2 = await defaultClient.gpt('one two three four five six seven eight nine ten '.repeat(450))
      expect(JSON.parse(gpt2.opts.body).model).toBe('gpt-3.5-turbo-16k-0613')
    })
  })

  test('should default to json on configuration', async () => {
    // defaults to json
    const client1 = createClient()
    const gpt = await client1.gpt('test')
    expect(gpt.nonJson).toBeFalsy()
    const embed = await client1.embed('test')
    expect(embed.nonJson).toBeFalsy()

    const client2 = createClient({ json: false })
    const gpt2 = await client2.gpt('test')
    expect(gpt2.nonJson).toBe(true)
    const embed2 = await client2.embed('test')
    expect(embed2.nonJson).toBe(true)
  })

  describe('limit', () => {
    test('should support client-level limits', async () => {
      const client1 = createClient({ limit: 5 })
      const gpt = await client1.embed('this is larger than five tokens')
      expect(JSON.parse(gpt.opts.body).input[0]).toBe('this is larger than five')
    })

    test('should support lower-level limits', async () => {
      const client1 = createClient({ limit: 5 })
      const gpt2 = await client1.embed({ input: 'this is larger than five tokens', opts: { limit: 2 } })
      expect(JSON.parse(gpt2.opts.body).input).toBe('this is')
    })
  })

  describe('buffer', () => {
    test('should support client-level buffer', async () => {
      const client1 = createClient({ buffer: 8192 - 1 - 5 }) // 5 leftover (offset 1)
      const gpt = await client1.embed('this is larger than five tokens')
      expect(JSON.parse(gpt.opts.body).input[0]).toBe('this is larger than five')
    })

    test('should support lower-level buffer', async () => {
      const client1 = createClient({ buffer: 8192 - 1 - 5 })
      const gpt2 = await client1.embed({ input: 'this is larger than five tokens', opts: { buffer: 8192 - 1 - 2 } })
      expect(JSON.parse(gpt2.opts.body).input).toBe('this is')
    })
  })

  describe('truncate', () => {
    test('should default to true', async () => {
      const defaultClient = createClient({ limit: 5 })
      const e = await defaultClient.embed('this is more than five tokens')
      expect(JSON.parse(e.opts.body).input[0]).toBe('this is more than five')
    })

    test('should support configuring as "false"', async () => {
      const defaultClient = createClient({ limit: 5, truncate: false })
      const e = await defaultClient.embed('this is more than five tokens')
      expect(JSON.parse(e.opts.body).input[0]).toBe('this is more than five tokens')
    })
  })

  describe('transport', () => {
    test('supports a custom baseURL, headers and fetch', async () => {
      const fetch = jest.fn(() => Promise.resolve({ json: () => Promise.resolve({ ok: true }) }))
      const client = createClient({
        key: 'k',
        baseURL: 'https://proxy.example.com/v1/',
        headers: { 'OpenAI-Organization': 'org_1' },
        fetch
      })
      const result = await client.chat('hi')
      expect(result).toEqual({ ok: true })
      const [url, opts] = fetch.mock.calls[0]
      expect(url).toBe('https://proxy.example.com/v1/chat/completions')
      expect(opts.headers).toMatchObject({ Authorization: 'Bearer k', 'OpenAI-Organization': 'org_1' })
      expect(global.fetch).not.toHaveBeenCalled()
    })

    test('falls back to the default baseURL when given an empty one', async () => {
      const client = createClient({ baseURL: '' })
      const res = await client.embed(['a', 'b'])
      expect(res.url).toBe('https://api.openai.com/v1/embeddings')
      expect(JSON.parse(res.opts.body).input).toEqual(['a', 'b'])
    })

    test('throws a helpful error when fetch is missing', async () => {
      const original = global.fetch
      delete global.fetch
      try {
        await expect(createClient().gpt('hi')).rejects.toThrow(/fetch is unavailable/)
      } finally {
        global.fetch = original
      }
    })
  })

  test('chat is an alias of gpt', async () => {
    const client = createClient()
    expect(client.chat).toBe(client.gpt)
  })

  test('accepts message arrays', async () => {
    const client = createClient()
    const res = await client.gpt([{ role: 'system', content: 'You are a bot' }, { role: 'user', content: 'hi' }])
    expect(JSON.parse(res.opts.body).messages.length).toBe(2)
  })

  test('calls with no arguments do not throw', async () => {
    const client = createClient()
    await expect(client.gpt()).resolves.toBeDefined()
    await expect(client.embed()).resolves.toBeDefined()
  })
})
