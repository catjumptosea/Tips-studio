import type { GeneratedPrompt, PromptCategory, PromptWarning } from '../types'

function countChars(text: string) {
  return Array.from(text.trim()).length
}

function checkTrailingPeriod(text: string) {
  return /[。.!！?？]$/.test(text.trim())
}

function pushLengthWarning(warnings: PromptWarning[], label: string, text: string, limit: number) {
  const actual = countChars(text)
  if (actual > limit) {
    warnings.push({
      level: 'warn',
      code: 'too-long',
      message: `${label} ${actual} 字，超过建议 ${limit} 字`,
    })
  }
}

function validateEntry(input: {
  category: PromptCategory
  labelPrefix: string
  mode?: string
  zh: string
  en: string
  warnings: PromptWarning[]
}) {
  const { category, labelPrefix, mode, zh, en, warnings } = input

  if (category.maxChars && zh) {
    pushLengthWarning(warnings, `${labelPrefix}中文`, zh, category.maxChars)
  }

  if (category.maxCharsByMode && mode && zh) {
    const limit = category.maxCharsByMode[mode]
    if (typeof limit === 'number') {
      pushLengthWarning(warnings, `${labelPrefix}${mode}中文`, zh, limit)
    }
  }

  if (category.noTrailingPeriod && zh && checkTrailingPeriod(zh) && !/[?？!！]$/.test(zh.trim())) {
    warnings.push({
      level: 'warn',
      code: 'trailing-period',
      message: `${labelPrefix}中文结尾带了句号，建议去掉`,
    })
  }

  if (zh && en && zh === en) {
    warnings.push({
      level: 'warn',
      code: 'same-zh-en',
      message: `${labelPrefix}中英文内容一致，请确认是否未完成翻译`,
    })
  }
}

export function validatePrompt(result: GeneratedPrompt, category: PromptCategory): GeneratedPrompt {
  const warnings: PromptWarning[] = [...result.warnings]

  validateEntry({
    category,
    labelPrefix: '',
    zh: result.zh,
    en: result.en,
    warnings,
  })

  for (const entry of result.results ?? []) {
    validateEntry({
      category,
      labelPrefix: `${entry.mode}：`,
      mode: entry.mode,
      zh: entry.zh,
      en: entry.en,
      warnings,
    })
  }

  return { ...result, warnings }
}
