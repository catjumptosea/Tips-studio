const LOOPBACK_HOSTS = ['localhost', '127.0.0.1', '[::1]']

export type BaseUrlCheck = { ok: true; origin: string; secure: boolean } | { ok: false; reason: string }

export function isLoopbackHost(hostname: string) {
  return LOOPBACK_HOSTS.includes(hostname.toLowerCase())
}

export function checkBaseUrl(raw: string): BaseUrlCheck {
  const value = raw.trim()
  if (!value) return { ok: false, reason: '请填写 API Base URL' }

  let url: URL
  try {
    url = new URL(value)
  } catch {
    return { ok: false, reason: 'Base URL 格式不正确，需要包含协议，例如 https://api.openai.com/v1' }
  }

  if (url.protocol === 'https:') {
    return { ok: true, origin: url.origin, secure: true }
  }
  if (url.protocol === 'http:' && isLoopbackHost(url.hostname)) {
    return { ok: true, origin: url.origin, secure: false }
  }
  if (url.protocol === 'http:') {
    return { ok: false, reason: '仅允许 https，本地调试仅放行 localhost / 127.0.0.1' }
  }
  return { ok: false, reason: `不支持的协议：${url.protocol.replace(':', '')}` }
}
