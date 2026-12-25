export type TermColumnIndexes = { hasHeader: boolean; source: number; target: number }

export type ParseStatus = 'ok' | 'fallback'

export type PromptWarning = {
  level: 'warn' | 'error'
  code: string
  message: string
}

export type PromptCategory = {
  id: string
  label: string
  short: string
  description: string
  purpose: string
  component: string
  rules: string[]
  examples: string[]
  modes?: string[]
  maxChars?: number
  maxCharsByMode?: Record<string, number>
  noTrailingPeriod?: boolean
}

export type ToneOption = {
  id: string
  label: string
  short: string
  description: string
  characteristics: string
  cases: string
  requirements: string[]
  examples: string[]
}

export type ProviderConfig = {
  provider: string
  baseUrl: string
  apiKey: string
  model: string
}

export type PromptResultContext = {
  mode?: string
  zh: string
  en: string
}

export type GenerateInput = {
  category: PromptCategory
  tone: ToneOption
  scene: string
  useSceneAsChinese: boolean
  useReference: boolean
  referenceText: string
  modes?: string[]
  followUp?: string
  currentResult?: PromptResultContext
  config: ProviderConfig
}

export type PromptLengthResult = {
  mode: string
  zh: string
  en: string
}

export type GeneratedPrompt = {
  zh: string
  en: string
  component: string
  tone: string
  category: string
  raw: string
  results?: PromptLengthResult[]
  other?: string
  parseStatus: ParseStatus
  warnings: PromptWarning[]
}

export type TermRow = {
  source: string
  target: string
}

export type TermTable = {
  id: string
  label: string
  enabled: boolean
  builtin: boolean
  rows: TermRow[]
}

export type TermMatch = {
  table: string
  source: string
  target: string
  score: number
}

export type HistoryItem = {
  id: string
  createdAt: string
  categoryLabel: string
  toneLabel: string
  scene: string
  useSceneAsChinese?: boolean
  useReference: boolean
  referenceText: string
  modes?: string[]
  result: GeneratedPrompt
}
