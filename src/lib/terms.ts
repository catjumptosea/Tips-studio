import type { TermMatch, TermRow, TermTable } from '../types'
import { readJson, writeJson } from './storage'
import { resolveTermColumns } from './termColumns'

export type UploadedTermFile = {
  id: string
  label: string
  enabled: boolean
  format?: string
  text?: string
  rows?: TermRow[]
}

export type TermLibraryPrefs = {
  disabled: string[]
  deleted: string[]
  uploaded: UploadedTermFile[]
}

const TERM_PREFS_KEY = 'tips-studio:term-library'

export const MAX_UPLOADED_TERM_FILES = 20
export const MAX_UPLOADED_TERM_ROWS = 50000

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string')
}

function isUploadedTermRow(value: unknown): value is TermRow {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const row = value as Record<string, unknown>
  return typeof row.source === 'string' && typeof row.target === 'string'
}

function isUploadedTermFile(value: unknown): value is UploadedTermFile {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const item = value as Record<string, unknown>
  if (typeof item.id !== 'string' || typeof item.label !== 'string') return false
  if (typeof item.enabled !== 'boolean') return false
  if (item.format !== undefined && typeof item.format !== 'string') return false
  if (item.text !== undefined && typeof item.text !== 'string') return false
  if (item.rows !== undefined && (!Array.isArray(item.rows) || !item.rows.every(isUploadedTermRow))) {
    return false
  }
  return true
}

function isTermLibraryPrefs(value: unknown): value is TermLibraryPrefs {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const prefs = value as Record<string, unknown>
  return (
    isStringArray(prefs.disabled) &&
    isStringArray(prefs.deleted) &&
    Array.isArray(prefs.uploaded) &&
    prefs.uploaded.every(isUploadedTermFile)
  )
}

export function getUploadedTermRowCount(prefs: TermLibraryPrefs): number {
  return prefs.uploaded.reduce((sum, item) => sum + (item.rows?.length ?? 0), 0)
}

export const BUILTIN_TERM_FILES = [
  { id: 'cws', label: 'cws_zh-CN' },
  { id: 'aui', label: 'AUI-Continuous_zh-CN' },
  { id: 'phantom', label: 'PhantomPDF-Continuous_zh-CN' },
]

type BuiltinImporter = () => Promise<string>

const BUILTIN_RAW_IMPORTERS: Record<string, BuiltinImporter> = {
  cws: () => import('../assets/tm/cws_zh-CN.csv?raw').then((module) => module.default),
  aui: () => import('../assets/tm/AUI-Continuous_zh-CN.csv?raw').then((module) => module.default),
  phantom: () =>
    import('../assets/tm/PhantomPDF-Continuous_zh-CN.csv?raw').then((module) => module.default),
}

const builtinRowsPromiseCache = new Map<string, Promise<TermRow[]>>()

function getBuiltinRows(id: string): Promise<TermRow[]> {
  const cached = builtinRowsPromiseCache.get(id)
  if (cached) return cached

  const promise = BUILTIN_RAW_IMPORTERS[id]()
    .then((text) => parseTermText(text))
    .catch(() => [])
  builtinRowsPromiseCache.set(id, promise)
  return promise
}

export async function loadBuiltinTermTables(deleted: string[], disabled: string[]): Promise<TermTable[]> {
  const included = BUILTIN_TERM_FILES.filter((item) => !deleted.includes(item.id))
  return Promise.all(
    included.map(async (item) => ({
      id: item.id,
      label: item.label,
      enabled: !disabled.includes(item.id),
      builtin: true,
      rows: await getBuiltinRows(item.id),
    })),
  )
}

export function loadTermLibraryPrefs(): TermLibraryPrefs {
  return readJson<TermLibraryPrefs>(
    TERM_PREFS_KEY,
    { disabled: [], deleted: [], uploaded: [] },
    isTermLibraryPrefs,
  )
}

export function saveTermLibraryPrefs(prefs: TermLibraryPrefs): boolean {
  return writeJson(TERM_PREFS_KEY, prefs)
}

function detectDelimiter(text: string) {
  const counts: Record<string, number> = { '\t': 0, ';': 0, ',': 0 }
  let inQuotes = false
  let hasContent = false

  for (let i = 0; i < text.length; i += 1) {
    const char = text[i]
    if (inQuotes) {
      if (char === '"') {
        if (text[i + 1] === '"') i += 1
        else inQuotes = false
      }
      continue
    }

    if (char === '"') {
      inQuotes = true
      hasContent = true
      continue
    }

    if (char === '\r' || char === '\n') {
      if (char === '\r' && text[i + 1] === '\n') i += 1
      if (hasContent) break
      continue
    }

    if (char === '\t' || char === ';' || char === ',') {
      counts[char] += 1
      hasContent = true
      continue
    }

    if (char.trim()) hasContent = true
  }

  if (counts['\t'] > 0) return '\t'
  if (counts[';'] > 0) return ';'
  return ','
}

function parseDelimitedRecords(text: string, delimiter: string): string[][] {
  const records: string[][] = []
  let record: string[] = []
  let current = ''
  let quoted = false

  const pushField = () => {
    record.push(current)
    current = ''
  }

  const pushRecord = () => {
    pushField()
    records.push(record)
    record = []
  }

  for (let i = 0; i < text.length; i += 1) {
    const char = text[i]
    if (quoted) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          current += '"'
          i += 1
        } else {
          quoted = false
        }
      } else {
        current += char
      }
      continue
    }

    if (char === '"' && current.trim() === '') {
      quoted = true
      current = ''
    } else if (char === delimiter) {
      pushField()
    } else if (char === '\r' || char === '\n') {
      if (char === '\r' && text[i + 1] === '\n') i += 1
      pushRecord()
    } else {
      current += char
    }
  }

  if (current.length > 0 || record.length > 0) pushRecord()
  return records
}

function cleanCell(value: string) {
  return value
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .join('\n')
    .trim()
}

export function parseTermText(text: string): TermRow[] {
  const normalizedText = text.replace(/^\uFEFF/, '')
  const delimiter = detectDelimiter(normalizedText)
  const table = parseDelimitedRecords(normalizedText, delimiter)
    .map((cells) => cells.map(cleanCell))
    .filter((cells) => cells.some(Boolean))
  if (table.length < 2) return []
  const rows: TermRow[] = []
  const columns = resolveTermColumns(table[0] ?? [])
  const data = columns.hasHeader ? table.slice(1) : table

  data.forEach((cells) => {
    if (cells.length < 2) return
    if (cells.some((cell) => /PSLCODE|Source Access Key|Target Access Key/i.test(cell))) return

    const source = cells[columns.source] ?? cells[0] ?? ''
    const target = cells[columns.target] ?? cells[1] ?? ''
    if (source || target) {
      rows.push({ source, target })
    }
  })

  return rows
}

function normalizeTerm(value: string) {
  return value
    .toLowerCase()
    .replace(/[.,!?;:，。！？；：'"“”‘’()（）[\]·/-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

type NormalizedTerm = {
  norm: string
}

type TermCacheItem = {
  row: TermRow
  source: NormalizedTerm
  target: NormalizedTerm
}

const termCacheByRows = new WeakMap<TermRow[], TermCacheItem[]>()

function buildNormalizedTerm(value: string): NormalizedTerm {
  return { norm: normalizeTerm(value) }
}

function getTermCache(rows: TermRow[]): TermCacheItem[] {
  const cached = termCacheByRows.get(rows)
  if (cached) return cached

  const items = rows.map((row) => ({
    row,
    source: buildNormalizedTerm(row.source),
    target: buildNormalizedTerm(row.target),
  }))
  termCacheByRows.set(rows, items)
  return items
}

export async function searchTerms(
  tables: TermTable[],
  zh: string,
  en: string,
  onProgress?: (done: number, total: number) => void,
  signal?: AbortSignal,
): Promise<TermMatch[]> {
  const enabledTables = tables.filter((table) => table.enabled)
  if (enabledTables.length === 0) return []

  const matches: TermMatch[] = []
  const zhTerm = buildNormalizedTerm(zh)
  const enTerm = buildNormalizedTerm(en)
  const total = enabledTables.reduce(
    (sum, table) => sum + getTermCache(table.rows).length,
    0,
  )
  let processed = 0

  for (const table of enabledTables) {
    for (const item of getTermCache(table.rows)) {
      if (signal?.aborted) return []

      const sourceNorm = item.source.norm
      const targetNorm = item.target.norm
      const containsZh =
        zhTerm.norm !== '' &&
        (sourceNorm.includes(zhTerm.norm) || targetNorm.includes(zhTerm.norm))
      const containsEn =
        enTerm.norm !== '' &&
        (sourceNorm.includes(enTerm.norm) || targetNorm.includes(enTerm.norm))

      if (containsZh || containsEn) {
        let bestScore = 0
        const considerScore = (queryLength: number, targetLength: number) => {
          if (!targetLength) return
          const score = Math.min(100, Math.round((queryLength / targetLength) * 100))
          if (score > bestScore) bestScore = score
        }

        if (zhTerm.norm !== '' && sourceNorm.includes(zhTerm.norm)) {
          considerScore(zhTerm.norm.length, sourceNorm.length)
        }
        if (zhTerm.norm !== '' && targetNorm.includes(zhTerm.norm)) {
          considerScore(zhTerm.norm.length, targetNorm.length)
        }
        if (enTerm.norm !== '' && sourceNorm.includes(enTerm.norm)) {
          considerScore(enTerm.norm.length, sourceNorm.length)
        }
        if (enTerm.norm !== '' && targetNorm.includes(enTerm.norm)) {
          considerScore(enTerm.norm.length, targetNorm.length)
        }

        matches.push({
          table: table.label,
          source: item.row.source,
          target: item.row.target,
          score: bestScore,
        })
      }

      processed += 1
      if (processed % 100 === 0) {
        onProgress?.(processed, total)
        await new Promise((resolve) => setTimeout(resolve, 0))
      }
    }
    onProgress?.(processed, total)
  }

  onProgress?.(total, total)
  return matches.sort((a, b) => b.score - a.score)
}
