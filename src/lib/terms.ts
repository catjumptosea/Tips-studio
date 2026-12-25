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
    if (source && target) {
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

const EXACT_MATCH_WEIGHT = 1
const PREFIX_MATCH_WEIGHT = 0.95
const CONTAINS_MATCH_WEIGHT = 0.85
const CJK_CHAR_WEIGHT = 2
const PRIMARY_DIRECTION_WEIGHT = 1
const SECONDARY_DIRECTION_WEIGHT = 0.7
const NATURAL_PAIR_RATIO = 0.75

type QueryLanguage = 'zh' | 'en'

type NormalizedTerm = {
  norm: string
  length: number
  weightedLength: number
  cjkCount: number
  latinCount: number
}

type TermCacheItem = {
  row: TermRow
  source: NormalizedTerm
  target: NormalizedTerm
}

type QuerySpec = {
  term: NormalizedTerm
  language: QueryLanguage
}

const termCacheByRows = new WeakMap<TermRow[], TermCacheItem[]>()

function isCjkCodePoint(char: string) {
  const code = char.codePointAt(0) ?? 0
  return (
    (code >= 0x3400 && code <= 0x4dbf) ||
    (code >= 0x4e00 && code <= 0x9fff) ||
    (code >= 0xf900 && code <= 0xfaff)
  )
}

function buildNormalizedTerm(value: string): NormalizedTerm {
  const norm = normalizeTerm(value)
  let weightedLength = 0
  let cjkCount = 0
  let latinCount = 0

  for (const char of norm) {
    if (/\s/.test(char)) continue
    if (isCjkCodePoint(char)) {
      cjkCount += 1
      weightedLength += CJK_CHAR_WEIGHT
    } else {
      weightedLength += 1
      if (/[A-Za-z]/.test(char)) latinCount += 1
    }
  }

  return {
    norm,
    length: Array.from(norm).length,
    weightedLength,
    cjkCount,
    latinCount,
  }
}

function isChineseField(term: NormalizedTerm) {
  return term.cjkCount > 0 && term.cjkCount * CJK_CHAR_WEIGHT >= term.latinCount
}

function getDirectionWeight(field: NormalizedTerm, language: QueryLanguage) {
  if (language === 'zh') {
    return isChineseField(field) ? PRIMARY_DIRECTION_WEIGHT : SECONDARY_DIRECTION_WEIGHT
  }
  return field.latinCount > 0 && !isChineseField(field)
    ? PRIMARY_DIRECTION_WEIGHT
    : SECONDARY_DIRECTION_WEIGHT
}

function getFieldMatchWeight(query: NormalizedTerm, field: NormalizedTerm) {
  if (query.norm === '' || field.norm === '' || !field.norm.includes(query.norm)) return 0
  if (query.norm === field.norm) return EXACT_MATCH_WEIGHT

  const modeWeight = field.norm.startsWith(query.norm)
    ? PREFIX_MATCH_WEIGHT
    : CONTAINS_MATCH_WEIGHT
  return (query.length / field.length) * modeWeight
}

function getPairQuality(source: NormalizedTerm, target: NormalizedTerm) {
  const shorter = Math.min(source.weightedLength, target.weightedLength)
  const longer = Math.max(source.weightedLength, target.weightedLength)
  if (shorter <= 0 || longer <= 0) return 0
  return Math.min(1, shorter / longer / NATURAL_PAIR_RATIO)
}

function scoreAgainstQuery(
  query: QuerySpec,
  source: NormalizedTerm,
  target: NormalizedTerm,
) {
  const sourceMatch = getFieldMatchWeight(query.term, source)
  const targetMatch = getFieldMatchWeight(query.term, target)
  if (sourceMatch === 0 && targetMatch === 0) return 0

  let weightedMatch = 0
  let directionTotal = 0
  if (sourceMatch > 0) {
    const directionWeight = getDirectionWeight(source, query.language)
    weightedMatch += sourceMatch * directionWeight
    directionTotal += directionWeight
  }
  if (targetMatch > 0) {
    const directionWeight = getDirectionWeight(target, query.language)
    weightedMatch += targetMatch * directionWeight
    directionTotal += directionWeight
  }

  const textRelevance = weightedMatch / directionTotal
  const pairQuality = getPairQuality(source, target)
  const score = Math.round(textRelevance * pairQuality * 100)
  return Math.min(100, Math.max(1, score))
}

function getTermCache(rows: TermRow[]): TermCacheItem[] {
  const cached = termCacheByRows.get(rows)
  if (cached) return cached

  const items: TermCacheItem[] = []
  rows.forEach((row) => {
    const source = buildNormalizedTerm(row.source)
    const target = buildNormalizedTerm(row.target)
    if (source.weightedLength === 0 || target.weightedLength === 0) return
    items.push({ row, source, target })
  })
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
  const queries: QuerySpec[] = []
  if (zhTerm.norm !== '') queries.push({ term: zhTerm, language: 'zh' })
  if (enTerm.norm !== '') queries.push({ term: enTerm, language: 'en' })
  if (queries.length === 0) return []

  const total = enabledTables.reduce(
    (sum, table) => sum + getTermCache(table.rows).length,
    0,
  )
  let processed = 0

  for (const table of enabledTables) {
    for (const item of getTermCache(table.rows)) {
      if (signal?.aborted) return []

      let bestScore = 0
      for (const query of queries) {
        const score = scoreAgainstQuery(query, item.source, item.target)
        if (score > bestScore) bestScore = score
      }
      if (bestScore > 0) {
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
