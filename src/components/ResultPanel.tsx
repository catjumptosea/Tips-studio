import { useState } from 'react'
import { Check, Clipboard, Copy, MessageCircle, RefreshCcw, SendHorizontal, Sparkles, TriangleAlert } from 'lucide-react'
import type { GeneratedPrompt, PromptResultContext, PromptWarning } from '../types'
import { getUsableModeResults, hasCompleteResultPair } from '../lib/resultModes'
import { countTextChars, MAX_FOLLOW_UP_CHARS } from '../lib/textLimits'

type ResultPanelProps = {
  result?: GeneratedPrompt
  loading: boolean
  error?: string
  onRegenerate: () => void
  onFollowUp: (text: string, source: PromptResultContext) => void
}

export function ResultPanel({ result, loading, error, onRegenerate, onFollowUp }: ResultPanelProps) {
  const [copied, setCopied] = useState('')
  const [activeTabId, setActiveTab] = useState('')
  const [followUpOpen, setFollowUpOpen] = useState(false)
  const [followUpText, setFollowUpText] = useState('')
  const followUpLength = countTextChars(followUpText.trim())
  const followUpTooLong = followUpLength > MAX_FOLLOW_UP_CHARS

  async function copy(text: string, id: string) {
    await navigator.clipboard.writeText(text)
    setCopied(id)
    window.setTimeout(() => setCopied(''), 1400)
  }

  function buildCardCopy(result: GeneratedPrompt, activeTab: string, activeResult?: PromptResultContext) {
    if (activeTab === '原始结果') return result.raw || ''

    if (!activeResult) return ''
    return `中文提示词：${activeResult.zh}\nEnglish prompt: ${activeResult.en}`
  }

  function renderLanguagePair(id: string, zh: string, en: string) {
    return (
      <>
        <div className="language-block">
          <div className="language-head">
            <span>中文提示词</span>
            <button type="button" className="icon-button small" onClick={() => copy(zh, `${id}-zh`)}>
              {copied === `${id}-zh` ? <Check size={16} /> : <Clipboard size={16} />}
            </button>
          </div>
          <p className="copy-body">{zh}</p>
        </div>

        <div className="language-block">
          <div className="language-head">
            <span>English prompt</span>
            <button type="button" className="icon-button small" onClick={() => copy(en, `${id}-en`)}>
              {copied === `${id}-en` ? <Check size={16} /> : <Clipboard size={16} />}
            </button>
          </div>
          <p className="copy-body">{en}</p>
        </div>
      </>
    )
  }

  if (loading) {
    return (
      <section className="result-panel loading-state">
        <div className="loader-ring" aria-hidden="true" />
        <h2>正在生成双语提示词</h2>
        <p>模型返回后会同步展示中文与英文版本。</p>
      </section>
    )
  }

  if (error) {
    return (
      <section className="result-panel error-state">
        <div className="error-glyph">!</div>
        <h2>生成失败</h2>
        <p>{error}</p>
        <button type="button" className="ghost-button" onClick={onRegenerate}>
          <RefreshCcw size={16} />
          重试
        </button>
      </section>
    )
  }

  if (!result) {
    return (
      <section className="result-panel empty-result">
        <div className="empty-mark">
          <Sparkles size={22} />
        </div>
        <h2>生成你的第一条提示词</h2>
        <p>选择类型与语气，再填写场景描述，右侧会输出中英文对照文案。</p>
      </section>
    )
  }

  const modeResults = getUsableModeResults(result.results)
  const tabs = modeResults.length ? [...modeResults.map((item) => item.mode), '原始结果'] : ['结果', '原始结果']
  const activeTab = tabs.includes(activeTabId) ? activeTabId : (tabs[0] ?? '')
  const activeRaw = activeTab === '原始结果'
  const activeModeResult = activeRaw ? undefined : modeResults.find((item) => item.mode === activeTab)
  const activeResult: PromptResultContext | undefined = activeRaw
    ? undefined
    : activeModeResult
      ? { mode: activeModeResult.mode, zh: activeModeResult.zh, en: activeModeResult.en }
      : activeTab === '结果' && hasCompleteResultPair(result.zh, result.en)
        ? { zh: result.zh.trim(), en: result.en.trim() }
        : undefined
  const canCopyCard = activeRaw ? Boolean(result.raw) : Boolean(activeResult)
  const followUpHint = activeRaw
    ? '原始结果仅用于核对，请先切换到具体文案再追问'
    : !activeResult
      ? '当前没有完整的中英文结果，暂时无法追问'
      : ''
  const warnings: PromptWarning[] = result.warnings ?? []
  const errorWarnings = warnings.filter((item) => item.level === 'error')
  const warnWarnings = warnings.filter((item) => item.level === 'warn')

  return (
    <section className="result-panel">
      <div className="result-toolbar">
        <div>
          <div className="result-eyebrow">{result.category}</div>
          <h2>双语提示词</h2>
        </div>
      </div>

      {errorWarnings.length ? (
        <div className="result-banner error" role="alert">
          <TriangleAlert size={16} />
          <div>
            {errorWarnings.map((item, index) => (
              <p key={`${item.code}-${index}`}>{item.message}</p>
            ))}
          </div>
        </div>
      ) : null}

      {warnWarnings.length ? (
        <div className="result-banner warn" role="status">
          <TriangleAlert size={16} />
          <div>
            {warnWarnings.map((item, index) => (
              <p key={`${item.code}-${index}`}>{item.message}</p>
            ))}
          </div>
        </div>
      ) : null}

      {tabs.length ? (
        <div className="result-tabs-row">
          <div className="result-tabs" role="tablist" aria-label="生成结果">
          {tabs.map((tab) => (
            <button
              type="button"
              key={tab}
              className={activeTab === tab ? 'result-tab active' : 'result-tab'}
              role="tab"
              aria-selected={activeTab === tab}
              onClick={() => setActiveTab(tab)}
            >
              {tab}
            </button>
          ))}
          </div>
          <button
            type="button"
            className="ghost-button card-copy-button"
            disabled={!canCopyCard}
            onClick={() => copy(buildCardCopy(result, activeTab, activeResult), 'card')}
          >
            {copied === 'card' ? <Check size={16} /> : <Copy size={16} />}
            复制完整卡片
          </button>
        </div>
      ) : null}

      {activeRaw ? (
        <div className="raw-block">
          <div className="language-head">
            <span>原始结果</span>
            <button type="button" className="icon-button small" onClick={() => copy(result.raw, 'raw')}>
              {copied === 'raw' ? <Check size={16} /> : <Clipboard size={16} />}
            </button>
          </div>
          <p className="copy-body">{result.raw || '暂无原始内容'}</p>
        </div>
      ) : activeResult ? (
        renderLanguagePair(activeResult.mode ?? 'default', activeResult.zh, activeResult.en)
      ) : (
        <div className="result-banner warn" role="status">
          <TriangleAlert size={16} />
          <div>
            <p>
              {activeTab === '结果'
                ? '本次生成没有可用的默认结果，请重新生成后再查看。'
                : `本次生成没有返回可用的「${activeTab}」结果，请重新生成后再查看。`}
            </p>
          </div>
        </div>
      )}

      <div className="result-footer-actions">
        <button
          type="button"
          className="ghost-button"
          disabled={!activeResult}
          title={!activeResult ? followUpHint : undefined}
          onClick={() => setFollowUpOpen((value) => !value)}
        >
          <MessageCircle size={16} />
          继续追问
        </button>
        <button type="button" className="primary-button" onClick={onRegenerate}>
          <RefreshCcw size={16} />
          重新生成
        </button>
      </div>

      {followUpOpen && activeResult ? (
        <form
          className="follow-up-panel"
          onSubmit={(event) => {
            event.preventDefault()
            const value = followUpText.trim()
            if (!value || !activeResult || followUpTooLong) return
            onFollowUp(value, activeResult)
            setFollowUpText('')
            setFollowUpOpen(false)
          }}
        >
          <div className="follow-up-label-row">
            <label className="follow-up-label" htmlFor="follow-up-input">
              继续追问
            </label>
            <span className={followUpTooLong ? 'follow-up-count over-limit' : 'follow-up-count'}>
              {followUpLength}/{MAX_FOLLOW_UP_CHARS}
            </span>
          </div>
          <textarea
            id="follow-up-input"
            className="follow-up-input"
            rows={3}
            value={followUpText}
            onChange={(event) => setFollowUpText(event.target.value)}
            placeholder="例如：把这版文案改得更简洁，语气再正式一点。"
            aria-invalid={followUpTooLong}
            aria-describedby={followUpTooLong ? 'follow-up-length-error' : undefined}
          />
          {followUpTooLong ? (
            <p className="follow-up-error" id="follow-up-length-error" role="alert">
              追问内容共 {followUpLength} 字，超过上限 {MAX_FOLLOW_UP_CHARS} 字，请精简后再发送。
            </p>
          ) : null}
          <div className="follow-up-actions">
            <button
              type="button"
              className="ghost-button"
              onClick={() => {
                setFollowUpOpen(false)
                setFollowUpText('')
              }}
            >
              取消
            </button>
            <button
              type="submit"
              className="primary-button"
              disabled={!followUpText.trim() || followUpTooLong}
            >
              <SendHorizontal size={16} />
              发送并重新生成
            </button>
          </div>
        </form>
      ) : null}
    </section>
  )
}
