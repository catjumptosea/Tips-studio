export const MAX_SCENE_CHARS = 2000
export const MAX_REFERENCE_CHARS = 4000
export const MAX_FOLLOW_UP_CHARS = 1000

type GraphemeSegmenter = {
  segment(input: string): Iterable<{ segment: string }>
}

type SegmenterConstructor = new (
  locales?: string | string[],
  options?: { granularity: 'grapheme' },
) => GraphemeSegmenter

const Segmenter = (Intl as unknown as { Segmenter?: SegmenterConstructor }).Segmenter
const graphemeSegmenter = Segmenter ? new Segmenter(undefined, { granularity: 'grapheme' }) : null

function splitText(value: string) {
  if (!graphemeSegmenter) return Array.from(value)
  return Array.from(graphemeSegmenter.segment(value), (entry) => entry.segment)
}

export function countTextChars(value: string) {
  return splitText(value).length
}

export function limitText(value: string, max: number) {
  const trimmed = value.trim()
  const parts = splitText(trimmed)
  return parts.length > max ? parts.slice(0, max).join('') : trimmed
}
