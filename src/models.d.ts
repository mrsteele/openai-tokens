import type { ModelInfo, ResolvedModelInfo, RegisterModelInfo, ModelType } from './index'

declare function getModel(model?: string): ModelInfo

declare namespace getModel {
  const defaultModel: string
  function getModel(model?: string): ModelInfo
  function getModelInfo(model?: string): ResolvedModelInfo | null
  function resolveModel(model?: string): ModelInfo | null
  function resolveModelName(model?: string): string | null
  function normalizeModel(model?: string): string
  function listSupportedModels(filter?: { type?: ModelType, includeDeprecated?: boolean }): string[]
  function registerModel(model: string, info: RegisterModelInfo): ModelInfo
  function registerModels(entries: Record<string, RegisterModelInfo>): string[]
}

export = getModel
