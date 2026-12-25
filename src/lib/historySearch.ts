function textValue(value: unknown) {
  return typeof value === 'string' ? value : ''
}

export function historySearchText(item: unknown) {
  if (!item || typeof item !== 'object' || Array.isArray(item)) return ''
  const history = item as Record<string, unknown>
  const result = history.result
  if (!result || typeof result !== 'object' || Array.isArray(result)) return ''
  const prompt = result as Record<string, unknown>
  const lengthTexts = (Array.isArray(prompt.results) ? prompt.results : [])
    .map((entry) => {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return ''
      const itemEntry = entry as Record<string, unknown>
      return [itemEntry.mode, itemEntry.zh, itemEntry.en]
        .map(textValue)
        .filter(Boolean)
        .join(' ')
    })
    .filter(Boolean)
    .join(' ')

  return [
    history.categoryLabel,
    history.toneLabel,
    history.scene,
    history.referenceText,
    prompt.zh,
    prompt.en,
    prompt.other,
    prompt.raw,
    lengthTexts,
  ]
    .map(textValue)
    .filter(Boolean)
    .join('\n')
    .toLowerCase()
}
