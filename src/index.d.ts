export type Encoding = 'gpt2' | 'r50k_base' | 'p50k_base' | 'p50k_edit' | 'cl100k_base' | 'o200k_base'
export type ModelType = 'chat' | 'embedding' | 'completion'

export interface ModelInfo {
  /** Most input (prompt) tokens the model accepts. */
  tokens: number
  /** Total context window (input + output). */
  context: number
  /** Most output tokens the model can produce. */
  maxOutput: number | null
  /** Input price in USD per token (same as inputPrice). */
  price: number
  inputPrice: number
  cachedInputPrice: number | null
  outputPrice: number | null
  encoding: Encoding
  type: ModelType
  deprecated: boolean
  vision?: { base: number, tile: number }
  /** Surcharge when input exceeds `threshold`: the whole request costs `input`x (input and cached) and `output`x (output). */
  longContext?: { threshold: number, input: number, output: number }
  /** false when the batch/flex tiers give no cache discount. */
  batchCachedInput?: false
}

export interface ResolvedModelInfo extends ModelInfo {
  /** The catalog name the input resolved to. */
  model: string
}

export interface RegisterModelInfo {
  tokens: number
  price?: number
  inputPrice?: number
  cachedInputPrice?: number | null
  outputPrice?: number | null
  context?: number
  maxOutput?: number | null
  encoding?: Encoding
  type?: ModelType
  deprecated?: boolean
}

export type RequestKind = 'chat' | 'responses' | 'embedding'
export type PricingTier = 'standard' | 'batch' | 'flex'

export interface TextPart { type: 'text' | 'input_text' | string, text: string }
export interface ImagePart {
  type: 'image_url' | 'input_image'
  image_url?: string | { url: string, detail?: 'low' | 'high' | 'auto', width?: number, height?: number }
  detail?: 'low' | 'high' | 'auto'
  width?: number
  height?: number
}
export type ContentPart = TextPart | ImagePart | { type: string, [key: string]: unknown }
export type MessageContent = string | null | Array<string | ContentPart>

export interface ToolCall {
  id?: string
  type?: 'function'
  function: { name: string, arguments: string }
}

export interface Message {
  role: string
  content: MessageContent
  name?: string
  tool_calls?: ToolCall[]
  [key: string]: unknown
}

export interface FunctionDefinition {
  name: string
  description?: string
  parameters?: {
    type?: string
    properties?: Record<string, { type?: string, description?: string, enum?: Array<string | number>, [key: string]: unknown }>
    [key: string]: unknown
  }
}

export type Tool =
  | { type: 'function', function: FunctionDefinition }
  | ({ type: 'function' } & FunctionDefinition)
  | { type: string, [key: string]: unknown }

export interface TokenOpts {
  limit?: number
  buffer?: number
  stringify?: boolean
  /**
   * Count Chat Completions bodies as billed: message overhead, tool definitions, and keep
   * `max_tokens`/`max_completion_tokens` free when no buffer is set. Always on for Responses API bodies.
   */
  exact?: boolean
}

export interface CompletionBody {
  model: string | string[]
  messages: Message[]
  opts?: TokenOpts
  [key: string]: unknown
}

export interface EmbeddingBody {
  model: string | string[]
  input: string | string[] | number[] | Array<string | number[]>
  opts?: TokenOpts
  [key: string]: unknown
}

/** A Responses API input item. Messages, function calls and their outputs are counted; other items are kept but not counted. */
export type ResponseInputItem =
  | string
  | { role: string, content: MessageContent, type?: 'message', [key: string]: unknown }
  | { type: 'function_call' | 'custom_tool_call', call_id: string, name: string, arguments?: string, input?: string, [key: string]: unknown }
  | { type: 'function_call_output' | 'custom_tool_call_output', call_id: string, output: unknown, [key: string]: unknown }
  | { type: string, [key: string]: unknown }

export interface ResponsesBody {
  model: string | string[]
  input: string | ResponseInputItem[]
  instructions?: string
  tools?: Tool[]
  max_output_tokens?: number
  opts?: TokenOpts
  [key: string]: unknown
}

export type RequestBody = CompletionBody | ResponsesBody | EmbeddingBody

export interface ValidateResult {
  kind: RequestKind
  tokenLimit: number
  tokenTotal: number
  valid: boolean
  cost: number
}

export interface Usage {
  inputTokens?: number
  cachedInputTokens?: number
  outputTokens?: number
  prompt_tokens?: number
  completion_tokens?: number
  prompt_tokens_details?: { cached_tokens?: number }
  input_tokens?: number
  output_tokens?: number
  input_tokens_details?: { cached_tokens?: number }
  [key: string]: unknown
}

export interface CostEstimate {
  model: string
  tier: PricingTier
  /** true when long-context rates applied. */
  longContext: boolean
  inputTokens: number
  cachedInputTokens: number
  outputTokens: number
  /** USD for uncached input tokens. */
  input: number
  /** USD for cached input tokens. */
  cachedInput: number
  /** USD for output tokens. */
  output: number
  total: number
}

export interface ChunkOptions {
  /** Picks the tokenizer. Default 'text-embedding-3-small'. */
  model?: string
  /** Most tokens per chunk. Default 512. */
  maxTokens?: number
  /** Tokens of trailing context repeated at the start of the next chunk. Default 0. */
  overlap?: number
  /** Boundaries to split on, largest first. */
  separators?: string[]
}

export interface ImageSize {
  width?: number
  height?: number
  detail?: 'low' | 'high' | 'auto'
}

export interface ClientConfig {
  json?: boolean
  truncate?: boolean
  buffer?: number | null
  limit?: number | null
  key?: string | null
  baseURL?: string
  fetch?: typeof fetch | null
  headers?: Record<string, string>
  gptModels?: string[]
  embeddingModels?: string[]
}

export interface RequestOpts {
  limit?: number
  buffer?: number
}

export interface GPTRequestObject {
  model?: string | string[]
  messages: Message[]
  opts?: RequestOpts
  [key: string]: unknown
}

export interface EmbedRequestObject {
  model?: string | string[]
  input: string | string[]
  opts?: RequestOpts
  [key: string]: unknown
}

export interface OpenAITokensClient {
  gpt<T = any>(args?: string | Message[] | GPTRequestObject): Promise<T>
  chat<T = any>(args?: string | Message[] | GPTRequestObject): Promise<T>
  embed<T = any>(args?: string | string[] | EmbedRequestObject): Promise<T>
}

// wrappers
export function validateWrapper(body: RequestBody): ValidateResult
export function validateMessage(content?: string, model?: string): boolean
export function truncateWrapper<T extends RequestBody>(body: T): Omit<T, 'opts'> | string
export function truncateMessage(content: string, model?: string, limit?: number): string
export function dynamicWrapper<T extends RequestBody>(body: T): Omit<T, 'opts' | 'model'> & { model: string } | string
export function createClient(config?: ClientConfig): OpenAITokensClient

// counters
export function countTokens(text?: MessageContent, model?: string): number
export function countMessageTokens(messages?: Message[], model?: string, options?: { tools?: Tool[] }): number
export function countToolTokens(tools?: Tool[], model?: string): number
export function countImageTokens(image?: ImageSize, model?: string): number
export function countRequestTokens(body: RequestBody): number
export function getRequestKind(body: RequestBody): RequestKind
export function estimateCost(model: string, usage?: Usage, options?: { tier?: PricingTier }): CostEstimate
export function chunkText(text: string, options?: ChunkOptions): string[]

// tokenizer
export function encode(text: string, model?: string): number[]
export function decode(tokens: number[], model?: string): string
export function getEncodingName(model?: string): Encoding

// model registry
export function listSupportedModels(filter?: { type?: ModelType, includeDeprecated?: boolean }): string[]
export function resolveModel(model?: string): ModelInfo | null
export function getModelInfo(model?: string): ResolvedModelInfo | null
export function registerModel(model: string, info: RegisterModelInfo): ModelInfo
export function registerModels(entries: Record<string, RegisterModelInfo>): string[]
export const defaultModel: string
