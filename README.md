# openai-tokens

**Count, validate, truncate and price OpenAI prompts, with no API calls.**

[![npm version](https://img.shields.io/npm/v/openai-tokens.svg)](https://www.npmjs.com/package/openai-tokens)
[![CI](https://github.com/mrsteele/openai-tokens/actions/workflows/ci.yml/badge.svg)](https://github.com/mrsteele/openai-tokens/actions/workflows/ci.yml)
[![codecov](https://codecov.io/gh/mrsteele/openai-tokens/branch/main/graph/badge.svg?token=NCG32SMS6Z)](https://codecov.io/gh/mrsteele/openai-tokens)
[![npm downloads](https://img.shields.io/npm/dm/openai-tokens.svg)](https://www.npmjs.com/package/openai-tokens)
[![license](https://img.shields.io/npm/l/openai-tokens.svg)](LICENSE)

```js
import { countMessageTokens, estimateCost } from 'openai-tokens'

const messages = [
  { role: 'system', content: 'You are a helpful assistant.' },
  { role: 'user', content: 'How many tokens is this?' }
]

countMessageTokens(messages, 'gpt-6.2-sol') // 23
estimateCost('gpt-6.2-sol', { inputTokens: 23, outputTokens: 400 }).total // 0.004046 (USD)
```

## Why openai-tokens?

- 🎯 **Matches the API.** Chat and tool-definition counts match the `prompt_tokens` OpenAI reports. The test suite checks them against OpenAI's published reference numbers.
- 🆕 **Current models.** Ships limits and prices for 50+ models, from GPT-6.2 back to `text-davinci`, with the right tokenizer for each one.
- 💰 **Cost estimates.** Prices input, cached input and output tokens. You can pass a `usage` object straight from an API response.
- ✂️ **Fits prompts.** Truncates Chat Completions, Responses API and embedding requests to a model's window, keeping tool calls with their results. Routes each request to the cheapest model it fits in.
- 🧩 **Chunks text.** Splits documents for embeddings and retrieval at natural boundaries, with optional overlap.
- 🪶 **Small and local.** One runtime dependency ([js-tiktoken](https://github.com/dqbd/tiktoken)). Tokenizers load lazily. Works offline and never sends your data anywhere.
- 🟦 **Typed.** Ships its own TypeScript declarations and works with both `import` and `require`.

## Install

```sh
npm i openai-tokens
```

Requires Node.js 20 or newer.

## Contents

- [Counting tokens](#counting-tokens)
- [Estimating cost](#estimating-cost)
- [Chunking text](#chunking-text)
- [Fitting prompts: truncate, validate, dynamic](#fitting-prompts)
- [The client](#the-client)
- [Models](#models)
- [API reference](#api-reference)
- [Supported models](#supported-models)
- [Contributing and releases](#contributing-and-releases)

## Counting tokens

### Text

```js
import { countTokens } from 'openai-tokens'

countTokens('Hello, world!', 'gpt-5.5') // 4
countTokens('Hello, world!', 'gpt-4')   // 4 (cl100k tokenizer)
```

Each model uses its own tokenizer (`o200k_base` for GPT-4o and newer, `cl100k_base` for GPT-4/3.5 and embeddings). Text that looks like a special token, such as `<|endoftext|>`, is counted as plain text instead of throwing.

### Chat messages

`countMessageTokens` adds the per-message formatting tokens and the reply primer, so the result matches what the Chat Completions API bills as `prompt_tokens`:

```js
import { countMessageTokens } from 'openai-tokens'

countMessageTokens([
  { role: 'system', content: 'You translate corporate jargon into plain English.' },
  { role: 'system', name: 'example_user', content: 'New synergies will help drive top-line growth.' },
  { role: 'user', content: 'Let us circle back on that.' }
], 'gpt-6.2-sol')
```

It understands:

- `name` fields
- content-part arrays (`{ type: 'text' }`, `{ type: 'input_text' }`, `{ type: 'image_url' }`, `{ type: 'input_image' }`)
- assistant `tool_calls` (function names and arguments)
- `null` content

### Tool definitions

Function definitions add tokens to a request too. Pass them as `tools`, or count them on their own:

```js
import { countMessageTokens, countToolTokens } from 'openai-tokens'

const tools = [{
  type: 'function',
  function: {
    name: 'get_current_weather',
    description: 'Get the current weather in a given location',
    parameters: {
      type: 'object',
      properties: {
        location: { type: 'string', description: 'The city and state, e.g. San Francisco, CA' },
        unit: { type: 'string', enum: ['celsius', 'fahrenheit'] }
      }
    }
  }
}]

countMessageTokens(messages, 'gpt-4o', { tools }) // messages + tools
countToolTokens(tools, 'gpt-4o')                  // tools only
```

Both Chat Completions (`{ type: 'function', function: {...} }`) and Responses API (`{ type: 'function', name, ... }`) tool shapes work.

### Whole requests

`countRequestTokens` counts any request body: Chat Completions, Responses API or Embeddings.

```js
import { countRequestTokens } from 'openai-tokens'

countRequestTokens({
  model: 'gpt-6.2-sol',
  instructions: 'Be brief.',
  input: [
    { role: 'user', content: 'What is the weather in Paris?' },
    { type: 'function_call', call_id: 'c1', name: 'get_weather', arguments: '{"city":"Paris"}' },
    { type: 'function_call_output', call_id: 'c1', output: '18°C, sunny' }
  ],
  tools
})
```

The request type is detected from the body; `getRequestKind(body)` returns `'chat'`, `'responses'` or `'embedding'`.

- **Responses API** bodies are always counted as billed: instructions, message overhead, function calls and their outputs, and tools. Reasoning items and built-in tool calls (web search, file search) are kept but not counted.
- **Chat Completions** bodies count message content only, as in 3.0. Add `opts: { exact: true }` to count them as billed. This becomes the default in 4.0.
- **Embeddings** count every input, including inputs passed as token ids.

### Images

```js
import { countImageTokens } from 'openai-tokens'

countImageTokens({ width: 1024, height: 1024 })             // 765
countImageTokens({ width: 1024, height: 1024, detail: 'low' }) // 85
countImageTokens({ width: 1024, height: 1024 }, 'gpt-4o-mini') // 25501
```

This uses OpenAI's tile method: the image is scaled to fit 2048×2048, then so its short side is at most 768px, and each 512px tile costs a fixed number of tokens. When the size is unknown it assumes a 1024×1024 image. Treat the result as an estimate, because some newer models bill images differently.

## Estimating cost

```js
import { estimateCost } from 'openai-tokens'

estimateCost('gpt-6.2-sol', { inputTokens: 12000, cachedInputTokens: 8000, outputTokens: 900 })
// {
//   model: 'gpt-6.2-sol',
//   inputTokens: 12000, cachedInputTokens: 8000, outputTokens: 900,
//   input: 0.008, cachedInput: 0.0008, output: 0.009, total: 0.0178
// }
```

You can also pass the `usage` object from a response. Chat Completions (`prompt_tokens`, `completion_tokens`, `prompt_tokens_details.cached_tokens`) and Responses API (`input_tokens`, `output_tokens`, `input_tokens_details.cached_tokens`) shapes are both read:

```js
const response = await openai.chat.completions.create({ model: 'gpt-6.2-sol', messages })
const { total } = estimateCost(response.model, response.usage)
```

Cached tokens are treated as part of the input tokens, as the API reports them. Models without a cache discount charge cached tokens at the full input price.

**Pricing tiers.** Pass `{ tier: 'batch' }` or `{ tier: 'flex' }` for the Batch API or Flex processing. Both cost half the standard price. On older models (GPT-4.1, GPT-4o, o3), batch has no cache discount, so cached tokens cost the discounted input price.

```js
estimateCost('gpt-5.5', usage, { tier: 'batch' })
```

**Long context.** GPT-5.4 and newer flagship models charge more when a request's input is over 272K tokens. The whole request is billed at 2× input and cached rates and 1.5× output, and the result shows `longContext: true`. This also applies on the batch and flex tiers.

Fast mode (formerly priority) is priced per model and is not modelled.

## Chunking text

`chunkText` splits a document into pieces that each fit a token budget, for embeddings and retrieval (RAG):

```js
import { chunkText } from 'openai-tokens'

const chunks = chunkText(longDocument, {
  model: 'text-embedding-3-small', // picks the tokenizer (default)
  maxTokens: 512,                  // most tokens per chunk (default)
  overlap: 50                      // trailing context repeated at the start of the next chunk (default 0)
})
```

Chunks break at the largest natural boundary that fits, trying in turn:

- paragraphs
- lines
- sentences
- clauses
- words

A chunk is only cut in the middle of a word when a single word is longer than `maxTokens`. Overlap carries whole sentences when they fit, and otherwise the last few words.

Each chunk is measured with the real tokenizer, so none goes over `maxTokens`. With no overlap, `chunks.join('')` gives back exactly the original text. Pass `separators` to split on your own boundaries, largest first.

## Fitting prompts

### Truncate

`truncateWrapper` makes a request fit its model, or your own `limit`:

- **Chat Completions and Responses API:** removes the oldest user turn and the oldest assistant turn together until the rest fits.
  - System and developer messages (and `instructions`) are never removed.
  - A tool call is always removed together with its results, so the API never sees a tool result without its call.
  - A reasoning item stays with the item that follows it.
  - A plain-text Responses API `input` that is too long is shortened.
  - Your original body is never modified.
- **Embeddings:** trims each `input` (text or token ids) to the limit.

```js
import { truncateWrapper } from 'openai-tokens'

const body = truncateWrapper({
  model: 'gpt-4o',
  messages: [
    { role: 'system', content: 'Always kept.' },
    { role: 'user', content: veryLongMessage },           // removed...
    { role: 'assistant', content: 'An old reply.' },        // ...together with this one
    { role: 'user', content: 'The latest question.' }
  ],
  opts: {
    buffer: 1000,     // leave room for the reply: limit = model max - buffer
    stringify: true   // return a JSON string, ready for fetch
  }
})

await fetch('https://api.openai.com/v1/chat/completions', { method: 'POST', headers, body })
```

```js
// Responses API
truncateWrapper({
  model: 'gpt-6.2-sol',
  instructions: 'Always kept.',
  max_output_tokens: 2000, // kept free for the reply
  input: conversationItems
})

// embeddings
truncateWrapper({
  model: 'text-embedding-3-small',
  input: ['a very long document...', 'another one...']
})
```

Truncate a single string with `truncateMessage(text, model, limit?)`. It cuts at a token boundary.

### Validate

```js
import { validateWrapper, validateMessage } from 'openai-tokens'

validateMessage('Will this fit?', 'gpt-4') // true

validateWrapper({
  model: 'gpt-4o',
  messages: [{ role: 'user', content: 'Will this fit?' }],
  opts: { buffer: 500 }
})
// { kind: 'chat', tokenLimit: 127500, tokenTotal: 4, valid: true, cost: 0.00001 }
```

`cost` is the input cost in USD. `kind` is the detected request type.

### Dynamic model routing

List models from cheapest to largest. `dynamicWrapper` picks the first one the request fits in:

```js
import { dynamicWrapper } from 'openai-tokens'

const body = dynamicWrapper({
  model: ['gpt-4o-mini', 'gpt-6-luna', 'gpt-6.2-sol'],
  messages,
  opts: { buffer: 1000, stringify: true }
})
```

If nothing fits, it picks the first model larger than `limit + buffer` when you gave one. Otherwise it warns and uses the last model. You can combine it with `truncateWrapper`:

```js
const body = truncateWrapper({
  ...dynamicWrapper({ model: ['gpt-4o-mini', 'gpt-6-luna'], messages, opts: { buffer: 1000 } }),
  opts: { buffer: 1000, stringify: true } // dynamicWrapper strips opts, so pass them again
})
```

### Options

Every wrapper accepts `opts`. They are removed before the body is returned.

| Option | Type | Default | Description |
|---|---|---|---|
| `limit` | number | model max | A stricter token limit. It can tighten the model's window but never widen it. For chat it applies to all messages together; for embeddings it applies to each input. |
| `buffer` | number | `0` | Tokens to keep free, usually for the reply. The effective limit is `limit - buffer`. |
| `stringify` | boolean | `false` | Return a JSON string instead of an object. |
| `exact` | boolean | `false` | Count Chat Completions bodies as billed: message overhead, tool definitions, and keep `max_tokens` / `max_completion_tokens` free when no `buffer` is set. Always on for Responses API bodies, which keep `max_output_tokens` free. Becomes the default in 4.0. |

## The client

`createClient` combines routing, truncation and the HTTP call into one small client:

```js
import { createClient } from 'openai-tokens'

const client = createClient({
  key: process.env.OPENAI_API_KEY,
  buffer: 1000
})

await client.chat('Is this working?')

await client.chat([
  { role: 'system', content: 'You are a bot' },
  { role: 'user', content: 'What is your name?' }
])

await client.chat({
  model: 'gpt-5.5',          // optional: overrides gptModels for this call
  temperature: 0.2,          // any other API field passes through
  messages,
  opts: { buffer: 500 }      // overrides the client settings for this call
})

await client.embed(['first document', 'second document'])
```

| Option | Default | Description |
|---|---|---|
| `key` | `null` | Your OpenAI API key. |
| `gptModels` | `['gpt-6-luna', 'gpt-6.2-sol']` | Chat models to route between, cheapest first. |
| `embeddingModels` | `['text-embedding-3-small', 'text-embedding-3-large']` | Embedding models to route between. |
| `limit` | `null` | Prompt token limit (see [Options](#options)). |
| `buffer` | `null` | Tokens kept free for the reply. |
| `truncate` | `true` | Trim prompts that do not fit. |
| `json` | `true` | Return parsed JSON. Set `false` to get the raw `Response`. |
| `baseURL` | `https://api.openai.com/v1` | Any OpenAI-compatible endpoint, such as a proxy or gateway. |
| `headers` | `{}` | Extra request headers, such as `OpenAI-Organization`. |
| `fetch` | `globalThis.fetch` | A custom `fetch` implementation. |

`client.gpt` is the same function as `client.chat`.

## Models

```js
import { getModelInfo, listSupportedModels, registerModel } from 'openai-tokens'

getModelInfo('gpt-5.5-2026-04-23')
// {
//   model: 'gpt-5.5', tokens: 922000, context: 1050000, maxOutput: 128000,
//   inputPrice: 0.000005, cachedInputPrice: 5e-7, outputPrice: 0.00003, price: 0.000005,
//   encoding: 'o200k_base', type: 'chat', deprecated: false
// }

listSupportedModels()                                     // every model
listSupportedModels({ type: 'embedding' })                // embeddings only
listSupportedModels({ includeDeprecated: false })         // current models only

registerModel('my-finetune', {
  tokens: 128000,             // max input tokens (required)
  inputPrice: 0.0000003,      // USD per token (required; `price` also works)
  outputPrice: 0.0000012,
  cachedInputPrice: 0.00000015,
  encoding: 'o200k_base'      // default
})
```

Model names are matched flexibly:

- **Dated snapshots** resolve to their base model: `gpt-4.1-mini-2025-04-14` → `gpt-4.1-mini`. The longest match wins.
- **Fine-tuned ids** resolve to their base model: `ft:gpt-4o-mini-2024-07-18:org::id` → `gpt-4o-mini`.
- **Provider prefixes and case** are ignored: `openai/GPT-5` → `gpt-5`.
- **Aliases** work: `gpt-6` → `gpt-6-sol`, `gpt-35-turbo` → `gpt-3.5-turbo`, `o3pro` → `o3-pro`.

Unknown models log a warning and fall back to `gpt-3.5-turbo` limits in the wrappers. `getModelInfo` and `resolveModel` return `null` instead. Register a model to silence the warning.

The model helpers are also available on their own at `openai-tokens/models`.

## API reference

| Function | Returns |
|---|---|
| `countTokens(text, model?)` | Tokens in a string or content-part array. |
| `countMessageTokens(messages, model?, { tools? })` | Prompt tokens for chat messages, including overhead. |
| `countToolTokens(tools, model?)` | Tokens added by function/tool definitions. |
| `countImageTokens({ width, height, detail }, model?)` | Estimated tokens for one image. |
| `countRequestTokens(body)` | Prompt tokens for any request body. |
| `getRequestKind(body)` | `'chat'`, `'responses'` or `'embedding'`. |
| `estimateCost(model, usage, { tier? })` | `{ input, cachedInput, output, total, tier, longContext, ...tokens }` in USD. |
| `chunkText(text, { model?, maxTokens?, overlap?, separators? })` | Text split into chunks of at most `maxTokens`. |
| `validateWrapper(body)` | `{ kind, tokenLimit, tokenTotal, valid, cost }`. |
| `validateMessage(text, model?)` | `true` if the text fits the model. |
| `truncateWrapper(body)` | The body, trimmed to fit. |
| `truncateMessage(text, model?, limit?)` | The text, trimmed to `limit` tokens. |
| `dynamicWrapper(body)` | The body with the first model that fits. |
| `createClient(config)` | `{ chat, gpt, embed }`. |
| `getModelInfo(model)` | Full model info including the resolved name, or `null`. |
| `resolveModel(model)` | Model info, or `null`. |
| `listSupportedModels({ type?, includeDeprecated? })` | Model names. |
| `registerModel(name, info)` / `registerModels(map)` | Adds or overrides models. |
| `encode(text, model?)` / `decode(tokens, model?)` | Raw token ids. |
| `getEncodingName(model?)` | The tiktoken encoding for a model. |

## Supported models

Limits and standard-tier prices from OpenAI's [models](https://developers.openai.com/api/docs/models) and [pricing](https://developers.openai.com/api/docs/pricing) pages, as of December 2026. ⚠️ marks models OpenAI lists as deprecated or shut down; they are kept so existing code keeps working.

<details>
<summary>Show all models</summary>

| Model | Max input | Max output | Input $/1M | Cached $/1M | Output $/1M | Encoding |
|---|--:|--:|--:|--:|--:|---|
| `gpt-6.2-astra` | 922,000 | 128,000 | $8 | $0.4 | $40 | `o200k_base` |
| `gpt-6.2-sol` | 922,000 | 128,000 | $2 | $0.1 | $10 | `o200k_base` |
| `gpt-6.1-terra` | 922,000 | 128,000 | $1 | $0.05 | $5 | `o200k_base` |
| `gpt-6.1-sol` | 922,000 | 128,000 | $2 | $0.1 | $10 | `o200k_base` |
| `gpt-6-astra` | 922,000 | 128,000 | $10 | $1 | $50 | `o200k_base` |
| `gpt-6-sol` | 922,000 | 128,000 | $2 | $0.2 | $10 | `o200k_base` |
| `gpt-6-luna` | 922,000 | 128,000 | $0.1 | $0.01 | $0.5 | `o200k_base` |
| `gpt-5.6-sol` | 922,000 | 128,000 | $5 | $0.5 | $30 | `o200k_base` |
| `gpt-5.6-terra` | 922,000 | 128,000 | $2 | $0.2 | $12 | `o200k_base` |
| `gpt-5.6-luna` | 922,000 | 128,000 | $0.2 | $0.02 | $1.2 | `o200k_base` |
| `gpt-5.5` | 922,000 | 128,000 | $5 | $0.5 | $30 | `o200k_base` |
| `gpt-5.5-pro` | 922,000 | 128,000 | $30 | — | $180 | `o200k_base` |
| `gpt-5.4` | 922,000 | 128,000 | $2.5 | $0.25 | $15 | `o200k_base` |
| `gpt-5.4-pro` | 922,000 | 128,000 | $30 | — | $180 | `o200k_base` |
| `gpt-5.4-mini` | 272,000 | 128,000 | $0.75 | $0.075 | $4.5 | `o200k_base` |
| `gpt-5.4-nano` ⚠️ | 272,000 | 128,000 | $0.2 | $0.02 | $1.25 | `o200k_base` |
| `gpt-5.3-codex` ⚠️ | 272,000 | 128,000 | $1.75 | $0.175 | $14 | `o200k_base` |
| `gpt-5.2` | 272,000 | 128,000 | $1.75 | $0.175 | $14 | `o200k_base` |
| `gpt-5.2-pro` ⚠️ | 272,000 | 128,000 | $21 | — | $168 | `o200k_base` |
| `gpt-5.1` ⚠️ | 272,000 | 128,000 | $1.25 | $0.125 | $10 | `o200k_base` |
| `gpt-5` ⚠️ | 272,000 | 128,000 | $1.25 | $0.125 | $10 | `o200k_base` |
| `gpt-5-chat-latest` ⚠️ | 128,000 | 16,384 | $1.25 | $0.125 | $10 | `o200k_base` |
| `gpt-5-mini` ⚠️ | 272,000 | 128,000 | $0.25 | $0.025 | $2 | `o200k_base` |
| `gpt-5-nano` ⚠️ | 272,000 | 128,000 | $0.05 | $0.005 | $0.4 | `o200k_base` |
| `gpt-5-pro` ⚠️ | 272,000 | 272,000 | $15 | — | $120 | `o200k_base` |
| `gpt-4.1` ⚠️ | 1,047,576 | 32,768 | $2 | $0.5 | $8 | `o200k_base` |
| `gpt-4.1-mini` ⚠️ | 1,047,576 | 32,768 | $0.4 | $0.1 | $1.6 | `o200k_base` |
| `gpt-4.1-nano` ⚠️ | 1,047,576 | 32,768 | $0.1 | $0.025 | $0.4 | `o200k_base` |
| `gpt-4o` ⚠️ | 128,000 | 16,384 | $2.5 | $1.25 | $10 | `o200k_base` |
| `gpt-4o-mini` ⚠️ | 128,000 | 16,384 | $0.15 | $0.075 | $0.6 | `o200k_base` |
| `chatgpt-4o-latest` ⚠️ | 128,000 | 16,384 | $5 | — | $15 | `o200k_base` |
| `o1` ⚠️ | 200,000 | 100,000 | $15 | $7.5 | $60 | `o200k_base` |
| `o1-pro` ⚠️ | 200,000 | 100,000 | $150 | — | $600 | `o200k_base` |
| `o3` ⚠️ | 200,000 | 100,000 | $2 | $0.5 | $8 | `o200k_base` |
| `o3-pro` ⚠️ | 200,000 | 100,000 | $20 | — | $80 | `o200k_base` |
| `o3-mini` ⚠️ | 200,000 | 100,000 | $1.1 | $0.55 | $4.4 | `o200k_base` |
| `o4-mini` ⚠️ | 200,000 | 100,000 | $1.1 | $0.275 | $4.4 | `o200k_base` |
| `gpt-oss-120b` | 131,072 | 131,072 | $0 | — | $0 | `o200k_base` |
| `gpt-oss-20b` | 131,072 | 131,072 | $0 | — | $0 | `o200k_base` |
| `text-embedding-3-small` | 8,191 | — | $0.02 | — | — | `cl100k_base` |
| `text-embedding-3-large` | 8,191 | — | $0.13 | — | — | `cl100k_base` |
| `text-embedding-ada-002` | 8,191 | — | $0.1 | — | — | `cl100k_base` |
| `gpt-4-turbo` ⚠️ | 128,000 | 4,096 | $10 | — | $30 | `cl100k_base` |
| `gpt-4` ⚠️ | 8,192 | — | $30 | — | $60 | `cl100k_base` |
| `gpt-4-32k` ⚠️ | 32,768 | — | $60 | — | $120 | `cl100k_base` |
| `gpt-3.5-turbo` ⚠️ | 4,096 | — | $1.5 | — | $2 | `cl100k_base` |
| `gpt-3.5-turbo-16k` ⚠️ | 16,384 | — | $3 | — | $4 | `cl100k_base` |
| `gpt-3.5-turbo-instruct` ⚠️ | 4,096 | — | $1.5 | — | $2 | `cl100k_base` |
| `text-davinci-003` ⚠️ | 4,097 | — | $20 | — | $20 | `p50k_base` |
| `text-davinci-002` ⚠️ | 4,097 | — | $20 | — | $20 | `p50k_base` |
| `code-davinci-002` ⚠️ | 8,001 | — | $0 | — | $0 | `p50k_base` |

</details>

Missing a model, or has a price changed? Open a PR that edits [`src/model-data.js`](src/model-data.js), or call `registerModel` in your app in the meantime.

## Upgrading from 2.x

- **Client defaults** are now `gpt-6-luna` → `gpt-6.2-sol` for chat (previously GPT-3.5/4.1). Pass `gptModels` to keep the old behaviour.
- **Model limits** were corrected for several models. For example, `gpt-5` accepts 272,000 input tokens and `gpt-4.1` 1,047,576.
- **A custom `limit` no longer widens a model's window.** A `limit` above the model's maximum is capped.
- **No more `isomorphic-fetch`.** The client uses Node's built-in `fetch`. Pass `fetch` to `createClient` if you need another implementation.
- **`price` is unchanged.** It is still the input price per token; `inputPrice`, `cachedInputPrice` and `outputPrice` were added next to it.

## Contributing and releases

```sh
npm ci
npm run check   # lint + type check + tests (100% line coverage enforced)
```

Releases are fully automated. Every push to `main` runs CI. If the build passes, [semantic-release](https://github.com/semantic-release/semantic-release) reads the [Conventional Commit](https://www.conventionalcommits.org/) messages and:

- picks the next version (`fix:` → patch, `feat:` → minor, `BREAKING CHANGE:` → major)
- publishes to npm with provenance
- creates the GitHub release

Commits such as `chore:`, `docs:` and `test:` do not trigger a release.

Publishing uses [npm trusted publishing](https://docs.npmjs.com/trusted-publishers) (OIDC), so no long-lived npm token is stored. One-time setup on npmjs.com: open the package's **Settings → Trusted publishing**, then add GitHub Actions with repository `mrsteele/openai-tokens` and workflow `ci.yml`. If trusted publishing isn't set up, the workflow falls back to an `NPM_TOKEN` repository secret.

## License

MIT
