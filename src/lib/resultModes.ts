import type { PromptLengthResult, PromptWarning } from '../types'

type SanitizeModeResultsOptions = {
  requestedModes?: string[]
  overrideZh?: string | null
}

type SanitizedModeResults = {
  results: PromptLengthResult[] | undefined
  warnings: PromptWarning[]
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function trimmed(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}

export function hasCompleteResultPair(zh: unknown, en: unknown) {
  return trimmed(zh).length > 0 && trimmed(en).length > 0
}

export function getUsableModeResults(value: unknown): PromptLengthResult[] {
  if (!Array.isArray(value)) return []

  const usable: PromptLengthResult[] = []
  const seen = new Set<string>()

  for (const item of value) {
    if (!isRecord(item)) continue
    const mode = trimmed(item.mode)
    const zh = trimmed(item.zh)
    const en = trimmed(item.en)
    if (!mode || !zh || !en || seen.has(mode)) continue
    seen.add(mode)
    usable.push({ mode, zh, en })
  }

  return usable
}

export function sanitizeModeResults(
  value: unknown,
  options: SanitizeModeResultsOptions = {},
): SanitizedModeResults {
  const warnings: PromptWarning[] = []
  const requested = Array.from(
    new Set((options.requestedModes ?? []).map((mode) => mode.trim()).filter(Boolean)),
  )
  const overrideZh = typeof options.overrideZh === 'string' ? options.overrideZh.trim() : ''

  if (!requested.length) {
    if (Array.isArray(value) && value.length > 0) {
      warnings.push({
        level: 'warn',
        code: 'unexpected-mode-results',
        message: '本次未选择输出长度，已忽略模型返回的长度模式结果。',
      })
    }
    return { results: undefined, warnings }
  }

  if (!Array.isArray(value)) {
    if (value !== undefined && value !== null) {
      warnings.push({
        level: 'warn',
        code: 'invalid-mode-results',
        message: '模型返回的长度结果格式无效，已忽略。',
      })
    }
    for (const mode of requested) {
      warnings.push({
        level: 'warn',
        code: 'missing-mode-result',
        message: `本次生成没有可用的「${mode}」结果，请重新生成后再查看该模式。`,
      })
    }
    return { results: [], warnings }
  }

  const allowed = new Set(requested)
  const accepted = new Map<string, PromptLengthResult>()

  for (const item of value) {
    if (!isRecord(item)) {
      warnings.push({
        level: 'warn',
        code: 'invalid-mode-result',
        message: '模型返回了无法识别的长度结果条目，已忽略。',
      })
      continue
    }

    const mode = trimmed(item.mode)
    if (!mode) {
      warnings.push({
        level: 'warn',
        code: 'invalid-mode-result',
        message: '模型返回的长度结果缺少模式名称，已忽略。',
      })
      continue
    }

    if (!allowed.has(mode)) {
      warnings.push({
        level: 'warn',
        code: 'unknown-mode-result',
        message: `模型返回了未选择的模式「${mode}」，已忽略。`,
      })
      continue
    }

    const zh = overrideZh || trimmed(item.zh)
    const en = trimmed(item.en)
    if (!zh || !en) {
      warnings.push({
        level: 'warn',
        code: 'invalid-mode-result',
        message: `模型返回的「${mode}」结果内容为空或不完整，已忽略。`,
      })
      continue
    }

    if (accepted.has(mode)) {
      warnings.push({
        level: 'warn',
        code: 'duplicate-mode-result',
        message: `模型重复返回了「${mode}」结果，仅保留第一次出现的有效内容。`,
      })
      continue
    }

    accepted.set(mode, { mode, zh, en })
  }

  for (const mode of requested) {
    if (!accepted.has(mode)) {
      warnings.push({
        level: 'warn',
        code: 'missing-mode-result',
        message: `本次生成没有可用的「${mode}」结果，请重新生成后再查看该模式。`,
      })
    }
  }

  const results = requested.flatMap((mode) => {
    const result = accepted.get(mode)
    return result ? [result] : []
  })

  return { results, warnings }
}
