/**
 * Flattens message content to plain text.
 * Supports strings, null/undefined, and content-part arrays
 * (Chat Completions `{ type: 'text', text }` and Responses API `{ type: 'input_text' | 'output_text', text }`).
 * Non-text parts (images, audio, files) contribute no text.
 */
const contentToText = (content) => {
  if (content == null) {
    return ''
  }
  if (typeof content === 'string') {
    return content
  }
  if (Array.isArray(content)) {
    return content.map((part) => {
      if (typeof part === 'string') {
        return part
      }
      return typeof part?.text === 'string' ? part.text : ''
    }).join('')
  }
  return String(content)
}

module.exports = { contentToText }
