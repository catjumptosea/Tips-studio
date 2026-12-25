import type { TermRow } from '../types'
import { parseTermText } from './terms'
import { resolveTermColumns } from './termColumns'

type TermRecord = Record<string, unknown>

const SOURCE_KEYS = [
  'source',
  'zh',
  '中文',
  '源',
  '源语言',
  'src',
  'chinese',
  'cn',
  'term',
  'word',
  'key',
  'label',
  '原文',
]

const TARGET_KEYS = [
  'target',
  'en',
  '英文',
  '目标',
  '目标语言',
  'dst',
  'english',
  'translation',
  'value',
  'meaning',
  '译文',
  'description',
]

function cleanCell(value: unknown): string | null {
  if (typeof value === 'string') {
    const cleaned = value.replace(/\s+/g, ' ').trim()
    return cleaned === '[object Object]' ? null : cleaned
  }
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : null
  if (typeof value === 'boolean') return String(value)
  return null
}

function rowFromObject(item: TermRecord): TermRow | null {
  const sourceKey = SOURCE_KEYS.find((key) => Object.prototype.hasOwnProperty.call(item, key))
  const targetKey = TARGET_KEYS.find((key) => Object.prototype.hasOwnProperty.call(item, key))
  if (!sourceKey || !targetKey) return null

  const source = cleanCell(item[sourceKey])
  const target = cleanCell(item[targetKey])
  if (!source || !target) return null

  return { source, target }
}

function normalizeArray(items: unknown[]): TermRow[] {
  return items.flatMap((item): TermRow[] => {
    if (Array.isArray(item)) {
      const source = cleanCell(item[0])
      const target = cleanCell(item[1])
      if (!source || !target) return []
      return [{ source, target }]
    }

    if (item && typeof item === 'object') {
      const row = rowFromObject(item as TermRecord)
      return row ? [row] : []
    }

    return []
  })
}

function normalizeRoot(data: unknown): TermRow[] {
  if (Array.isArray(data)) return normalizeArray(data)
  if (data && typeof data === 'object') {
    const root = data as TermRecord & { rows?: unknown; terms?: unknown; data?: unknown }
    if (Array.isArray(root.rows)) return normalizeArray(root.rows)
    if (Array.isArray(root.terms)) return normalizeArray(root.terms)
    if (Array.isArray(root.data)) return normalizeArray(root.data)

    const single = rowFromObject(data as TermRecord)
    return single ? [single] : []
  }
  return []
}

export function parseStoredRows(rows: unknown): TermRow[] {
  return normalizeRoot(rows)
}

export function parseJsonTerms(text: string): TermRow[] {
  try {
    return normalizeRoot(JSON.parse(text) as unknown)
  } catch {
    return []
  }
}

const initHeader = resolveTermColumns

function normalizeMatrix(matrix: unknown[][]) {
  const firstRow = Array.isArray(matrix[0]) ? matrix[0] : []
  const header = firstRow.map((cell) => cleanCell(cell) ?? '')
  const indexes = initHeader(header)
  const data = indexes.hasHeader ? matrix.slice(1) : matrix

  return data.flatMap((row) => {
    if (!Array.isArray(row)) return []
    const cells = row.map((cell) => cleanCell(cell) ?? '')
    const source = cells[indexes.source] ?? cells[0] ?? ''
    const target = cells[indexes.target] ?? cells[1] ?? ''
    if (!source || !target) return []
    return [{ source, target }]
  })
}

function hasUnescapedPipe(line: string) {
  let escaped = false
  for (const char of line) {
    if (escaped) {
      escaped = false
    } else if (char === '\\') {
      escaped = true
    } else if (char === '|') {
      return true
    }
  }
  return false
}

function splitMarkdownRow(line: string): string[] {
  const trimmed = line.trim()
  const cells: string[] = []
  let current = ''
  let escaped = false

  for (const char of trimmed) {
    if (escaped) {
      current += char === '|' ? '|' : `\\${char}`
      escaped = false
    } else if (char === '\\') {
      escaped = true
    } else if (char === '|') {
      cells.push(current)
      current = ''
    } else {
      current += char
    }
  }

  if (escaped) current += '\\'
  cells.push(current)

  if (cells.length > 1 && trimmed.startsWith('|') && cells[0].trim() === '') cells.shift()
  if (cells.length > 1 && trimmed.endsWith('|') && cells[cells.length - 1].trim() === '') cells.pop()
  return cells.map((cell) => cleanCell(cell) ?? '')
}

export function parseMarkdownTerms(text: string): TermRow[] {
  const lines = text.split(/\r?\n/)
  const pipeRows = lines.map((line) => line.trim()).filter((line) => hasUnescapedPipe(line))

  if (pipeRows.length === 0) return parseTermText(text)

  const table = pipeRows.map((line) => splitMarkdownRow(line))

  const indexes = initHeader(table[0] || [])
  const headerColumnCount = table[0]?.length ?? 0
  const isSeparator = (row: string[]) => row.every((cell) => /^:?-{1,}:?$/.test(cell))
  const dataRows = table
    .slice(1)
    .filter((row) => row.length === headerColumnCount && !isSeparator(row))

  const markdownRows = dataRows.flatMap((row) => {
    const source = row[indexes.source] ?? row[0] ?? ''
    const target = row[indexes.target] ?? row[1] ?? ''
    if (!source || !target) return []
    return [{ source, target }]
  })

  return markdownRows
}

async function parseXlsxTerms(file: File): Promise<TermRow[]> {
  const buffer = await file.arrayBuffer()
  const XLSX = await import('xlsx')
  const workbook = XLSX.read(buffer, { type: 'array' })
  const sheetName = workbook.SheetNames[0]
  if (!sheetName) return []

  const sheet = workbook.Sheets[sheetName]
  const matrix = XLSX.utils.sheet_to_json(sheet, {
    header: 1,
    defval: '',
    raw: false,
  }) as unknown[][]

  return normalizeMatrix(matrix)
}

export function detectUploadFormat(file: File) {
  const name = file.name.toLowerCase()
  if (name.endsWith('.xlsx') || name.endsWith('.xls')) return 'xlsx'
  if (name.endsWith('.json') || name.endsWith('.jsonl')) return 'json'
  if (name.endsWith('.md') || name.endsWith('.markdown')) return 'markdown'
  return 'csv'
}

export async function parseUploadedTermFile(file: File): Promise<TermRow[]> {
  const format = detectUploadFormat(file)
  if (format === 'xlsx') return parseXlsxTerms(file)

  const text = await file.text()
  const normalizedText = text.replace(/^\uFEFF/, '')
  if (format === 'json') return parseJsonTerms(normalizedText)
  if (format === 'markdown') return parseMarkdownTerms(normalizedText)
  return parseTermText(normalizedText)
}
