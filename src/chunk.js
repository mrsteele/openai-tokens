const { encode, decode } = require('./encoder')

// Tried in order: paragraphs, lines, sentences, clauses, words, then raw tokens.
const DEFAULT_SEPARATORS = ['\n\n', '\n', '. ', '? ', '! ', '; ', ', ', ' ']

// Splits on a separator, keeping it on the end of each piece so the pieces join back to the original text.
const splitKeep = (text, separator) => {
  const parts = text.split(separator)
  return parts
    .map((part, i) => (i < parts.length - 1 ? part + separator : part))
    .filter(part => part.length)
}

// Last resort: cut by token count. Can split a multi-byte character across chunks.
const splitByTokens = (text, model, maxTokens) => {
  const tokens = encode(text, model)
  const pieces = []
  for (let i = 0; i < tokens.length; i += maxTokens) {
    pieces.push(decode(tokens.slice(i, i + maxTokens), model))
  }
  return pieces
}

// Breaks text into pieces of at most maxTokens, preferring the earliest separator in the list.
const splitText = (text, count, separators, model, maxTokens) => {
  if (count(text) <= maxTokens) {
    return [text]
  }
  const index = separators.findIndex(sep => text.includes(sep))
  if (index === -1) {
    return splitByTokens(text, model, maxTokens)
  }
  const rest = separators.slice(index + 1)
  return splitKeep(text, separators[index]).flatMap(part => splitText(part, count, rest, model, maxTokens))
}

/**
 * Splits text into chunks of at most `maxTokens` tokens, for embeddings and retrieval.
 * Chunks break at the largest natural boundary that fits (paragraph, line, sentence, word),
 * and only cut mid-word when a single word is longer than `maxTokens`.
 * With `overlap: 0` the chunks join back to exactly the original text.
 * @param {string} text
 * @param {object} [options]
 * @param {string} [options.model='text-embedding-3-small'] - picks the tokenizer
 * @param {number} [options.maxTokens=512] - most tokens per chunk
 * @param {number} [options.overlap=0] - tokens of trailing context repeated at the start of the next chunk
 * @param {string[]} [options.separators] - boundaries to split on, largest first
 * @returns {string[]}
 */
const chunkText = (text = '', {
  model = 'text-embedding-3-small',
  maxTokens = 512,
  overlap = 0,
  separators = DEFAULT_SEPARATORS
} = {}) => {
  if (!Number.isInteger(maxTokens) || maxTokens < 1) {
    throw new Error('openai-tokens[chunk]: `maxTokens` must be a positive integer.')
  }
  if (!Number.isInteger(overlap) || overlap < 0 || overlap >= maxTokens) {
    throw new Error('openai-tokens[chunk]: `overlap` must be a whole number smaller than `maxTokens`.')
  }

  const source = String(text ?? '')
  if (!source) {
    return []
  }

  // pieces repeat a lot (words, separators), so cache their counts
  const cache = new Map()
  const count = (value) => {
    if (!cache.has(value)) {
      cache.set(value, encode(value, model).length)
    }
    return cache.get(value)
  }
  // joined text is measured directly: tokens do not add up across piece boundaries
  const measure = (parts) => encode(parts.join(''), model).length

  const pieces = splitText(source, count, separators, model, maxTokens)
  const chunks = []
  let current = []

  // the trailing pieces (or words) of a chunk that fit in `overlap` tokens
  const overlapOf = (parts) => {
    const carried = []
    let i = parts.length - 1
    for (; i >= 0 && measure([parts[i], ...carried]) <= overlap; i--) {
      carried.unshift(parts[i])
    }
    // the next piece back is too big to carry whole: carry its trailing words instead
    if (i >= 0) {
      const words = splitKeep(parts[i], ' ')
      for (let w = words.length - 1; w > 0 && measure([words[w], ...carried]) <= overlap; w--) {
        carried.unshift(words[w])
      }
    }
    return carried
  }

  for (const piece of pieces) {
    if (current.length && measure([...current, piece]) > maxTokens) {
      chunks.push(current.join(''))
      current = overlap ? overlapOf(current) : []
      // drop carried overlap if the piece does not fit beside it
      while (current.length && measure([...current, piece]) > maxTokens) {
        current.shift()
      }
    }
    current.push(piece)
  }
  chunks.push(current.join(''))

  return chunks
}

module.exports = { chunkText, DEFAULT_SEPARATORS }
