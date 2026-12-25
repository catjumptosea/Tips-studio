import type { TermColumnIndexes } from '../types'

const SOURCE_NAMES = ['source', 'src', '源', '原文', '中文', 'zh', 'chinese', 'term', 'word', 'key', 'label']
const TARGET_NAMES = ['target', 'dst', '译文', '英文', 'en', 'english', 'translation', 'value', 'meaning']

function pickColumn(lower: string[], names: string[]) {
  for (const name of names) {
    const index = lower.findIndex((cell) => cell === name)
    if (index >= 0) return index
  }
  for (const name of names) {
    const index = lower.findIndex((cell) => cell.includes(name))
    if (index >= 0) return index
  }
  return -1
}

export function resolveTermColumns(header: string[]): TermColumnIndexes {
  const lower = header.map((cell) => cell.toLowerCase().replace(/\s+/g, ''))
  if (lower[0]?.startsWith('pslcode') && lower.includes('sourceaccesskey') && lower.includes('targetaccesskey')) {
    return { hasHeader: true, source: 1, target: 2 }
  }
  const sourceIndex = pickColumn(lower, SOURCE_NAMES)
  const targetIndex = pickColumn(lower, TARGET_NAMES)

  if (sourceIndex >= 0 || targetIndex >= 0) {
    let source = sourceIndex >= 0 ? sourceIndex : 0
    let target = targetIndex >= 0 ? targetIndex : 1
    if (source === target) {
      target = source === 0 ? 1 : 0
    }
    return { hasHeader: true, source, target }
  }

  return { hasHeader: false, source: 0, target: 1 }
}

export function pickRowCells(cells: string[], indexes: TermColumnIndexes): string[] | null {
  if (cells.length < 2) return null
  const source = cells[indexes.source] ?? cells[0] ?? ''
  const target = cells[indexes.target] ?? cells[1] ?? ''
  if (!source && !target) return null
  return [source, target]
}
