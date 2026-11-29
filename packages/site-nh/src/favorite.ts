import { readText, type GalleryFavorite, type SiteDocument } from '@better-eh/core'

function accessToken(): string | undefined {
  const cookie = document.cookie.match(/(?:^|;\s*)access_token=([^;]+)/)?.[1]
  if (cookie) return decodeURIComponent(cookie)
}

async function submitFavorite(url: URL, saved: boolean): Promise<boolean> {
  if (url.origin !== location.origin) throw new Error('请在原站操作收藏。')
  const method = saved ? 'POST' : 'DELETE'
  const options = { credentials: 'same-origin', redirect: 'error' } as const
  const send = (token: string) => fetch(url, { ...options, method, headers: { Authorization: 'User ' + token } })
  const token = accessToken()
  let response = token ? await send(token) : undefined
  if (!response || response.status === 401) {
    const refresh = await fetch(new URL('/auth/refresh', url), { ...options, method: 'POST' })
    const refreshedToken = refresh.ok && accessToken()
    if (!refreshedToken) throw new Error('请在原站登录后重试。')
    response = await send(refreshedToken)
  }
  if (response.status === 401 || response.status === 403) throw new Error('请在原站登录后重试。')
  if (!response.ok) throw new Error('收藏操作失败，站点返回 HTTP ' + response.status + '。')

  const result: unknown = await response.json()
  if (!result || typeof result !== 'object' || !('favorited' in result) || typeof result.favorited !== 'boolean') {
    throw new Error('无法确认收藏状态，请重试。')
  }
  return result.favorited
}

export function galleryFavorite(doc: SiteDocument, base: URL, id: string): GalleryFavorite | undefined {
  const control = doc.querySelector('button#favorite:not([disabled])')
  const label = readText(control?.querySelector('.text'))
  if (label !== 'Favorite' && label !== 'Unfavorite') return undefined
  const url = new URL(`/api/v2/galleries/${id}/favorite`, base)
  return { saved: label === 'Unfavorite', submit: (saved) => submitFavorite(url, saved) }
}
