import type { GeneratedPrompt, HistoryItem, ProviderConfig, PromptWarning } from '../types'

const CONFIG_KEY = 'tips-studio:provider-config'
const HISTORY_KEY = 'tips-studio:history'

export const STORAGE_SCHEMA_VERSION = 1

type Envelope<T> = {
  schemaVersion: number
  data: T
}

function isEnvelope(value: unknown): value is Envelope<unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    typeof (value as Record<string, unknown>).schemaVersion === 'number' &&
    'data' in (value as Record<string, unknown>)
  )
}

export function readJson<T>(key: string, fallback: T, validate?: (value: unknown) => value is T): T {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return fallback
    const parsed: unknown = JSON.parse(raw)
    if (isEnvelope(parsed) && parsed.schemaVersion === STORAGE_SCHEMA_VERSION) {
      const data = parsed.data
      if (validate && !validate(data)) return fallback
      return data as T
    }
    if (isEnvelope(parsed)) return fallback
    if (validate && !validate(parsed)) return fallback
    return parsed as T
  } catch {
    return fallback
  }
}

export function writeJson<T>(key: string, value: T): boolean {
  try {
    localStorage.setItem(key, JSON.stringify({ schemaVersion: STORAGE_SCHEMA_VERSION, data: value }))
    return true
  } catch {
    return false
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function hasText(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0
}

export function isProviderConfig(value: unknown): value is ProviderConfig {
  if (!isRecord(value)) return false
  return (
    typeof value.provider === 'string' &&
    typeof value.baseUrl === 'string' &&
    typeof value.apiKey === 'string' &&
    typeof value.model === 'string'
  )
}

function isPromptWarning(value: unknown): value is PromptWarning {
  if (!isRecord(value)) return false
  return (
    (value.level === 'warn' || value.level === 'error') &&
    typeof value.code === 'string' &&
    typeof value.message === 'string'
  )
}

function isGeneratedPrompt(value: unknown): value is GeneratedPrompt {
  if (!isRecord(value)) return false
  if (typeof value.zh !== 'string' || typeof value.en !== 'string') return false
  if (!hasText(value.component) || !hasText(value.tone) || !hasText(value.category)) return false
  if (typeof value.raw !== 'string') return false
  if (value.parseStatus !== 'ok' && value.parseStatus !== 'fallback') return false
  if (!Array.isArray(value.warnings) || !value.warnings.every(isPromptWarning)) return false
  if (value.other !== undefined && typeof value.other !== 'string') return false

  let validModeCount = 0
  if (value.results !== undefined) {
    if (!Array.isArray(value.results)) return false
    const validResults = value.results.every(
      (item) =>
        isRecord(item) &&
        hasText(item.mode) &&
        hasText(item.zh) &&
        hasText(item.en),
    )
    if (!validResults) return false
    validModeCount = value.results.length
  }

  if (!hasText(value.zh) && !hasText(value.en) && validModeCount === 0) return false
  return true
}

function isHistoryItem(value: unknown): value is HistoryItem {
  if (!isRecord(value)) return false
  if (!hasText(value.id) || !hasText(value.createdAt)) return false
  if (!hasText(value.categoryLabel) || !hasText(value.toneLabel)) return false
  if (!hasText(value.scene) || typeof value.useReference !== 'boolean') return false
  if (typeof value.referenceText !== 'string') return false
  if (value.useSceneAsChinese !== undefined && typeof value.useSceneAsChinese !== 'boolean') return false
  if (value.modes !== undefined && (!Array.isArray(value.modes) || !value.modes.every((mode) => typeof mode === 'string'))) {
    return false
  }
  return isGeneratedPrompt(value.result)
}

export function sanitizeHistoryList(value: unknown): HistoryItem[] {
  if (!Array.isArray(value)) return []
  return value.filter(isHistoryItem)
}

export function isHistoryList(value: unknown): value is HistoryItem[] {
  return Array.isArray(value) && value.every(isHistoryItem)
}

export const loadProviderConfig = () => readJson<ProviderConfig | null>(CONFIG_KEY, null, isProviderConfig)
export const saveProviderConfig = (value: ProviderConfig) => writeJson(CONFIG_KEY, value)

export function loadHistory(): HistoryItem[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (isEnvelope(parsed)) {
      if (parsed.schemaVersion !== STORAGE_SCHEMA_VERSION) return []
      return sanitizeHistoryList(parsed.data)
    }
    return sanitizeHistoryList(parsed)
  } catch {
    return []
  }
}

export const saveHistory = (value: HistoryItem[]) => writeJson(HISTORY_KEY, value)
