/**
 * 站点适配器和已缓存页面共用的固定文案，界面展示时再翻译。
 */
export const siteLabels = {
  "site.menu.home": "首页",
  "site.menu.watched": "关注",
  "site.menu.popular": "热门",
  "site.menu.torrents": "种子",
  "site.menu.favorites": "收藏夹",
  "site.menu.settings": "设置",
  "site.menu.uploads": "我的上传",
  "site.menu.myTags": "我的标签",
  "site.menu.tagDirectory": "标签目录",
  "site.catalog.title": "画廊索引",
  "site.catalog.tagGalleries": "标签画廊",
  "site.catalog.results": "搜索结果",
  "site.catalog.emptyFavorites": "收藏夹暂无画廊。",
  "site.catalog.trending": "当前热门",
  "site.catalog.latest": "最新上传",
  "site.language.chinese": "中文",
  "site.language.english": "英文",
  "site.language.japanese": "日文",
} as const;

/**
 * 站点与存储层在无界面环境中使用的默认文案。
 */
export const defaultMessages = {
  "site.reader.title": "阅读器",
  "site.reader.gallery": "画廊 #{id}",
  "site.access.signIn": "请先在原站登录。",
  "site.access.signInRetry": "请在原站登录后重试。",
  "site.access.rateLimit": "站点触发了访问限流，请稍后重试。",
  "site.access.ipBanUntil": "当前 IP 已被临时封禁，预计 {time} 可重试。",
  "site.access.retryAt": "原站访问限流，预计 {time} 可重试。",
  "site.access.loginAgain": "请在原站完成登录后重试。",
  "site.access.http": "站点返回 HTTP {code}。",
  "site.access.useOriginal": "此链接需要在原站打开。",
  "site.access.parsePage": "无法读取此页面，可以从原站打开。",
  "site.tags.editOnSite": "请在原站编辑此标签。",
  "site.tags.saveHttp": "保存标签失败（HTTP {code}）。",
  "site.tags.saveUnconfirmed": "原站未确认保存。",
  "site.tags.cannotAdd": "此标签组无法添加标签。",
  "site.tags.reselect": "请重新选择要操作的标签。",
  "site.tags.otherGroup": "请选择其他标签组。",
  "site.tags.http": "标签操作失败（HTTP {code}）。",
  "site.tags.check": "无法确认操作结果，请在原站检查。",
  "site.tags.invalid": "原站未添加此标签，请检查标签名称。",
  "site.tags.partialMove": "部分标签仍在原分组，请检查后重试。",
  "site.comments.format": "评论响应格式有误。",
  "site.comments.unavailable": "无法读取评论。",
  "site.comments.invalidLink": "评论链接无效。",
  "site.comments.loadAllError": "无法读取完整评论。",
  "site.favorite.editOnSite": "请在原站操作收藏。",
  "site.favorite.http": "收藏操作失败，站点返回 HTTP {code}。",
  "site.favorite.check": "无法确认收藏状态，请重试。",
  "site.favorite.session": "当前原站会话无法操作收藏。",
  "site.favorite.refresh": "无法确认收藏状态，请刷新页面后重试。",
  "site.dictionary.format": "标签词库格式有误。",
  "site.dictionary.empty": "标签词库为空。",
  "site.dictionary.loadError": "标签词库加载失败。",
  "site.dictionary.suggestError": "标签联想请求失败。",
  "site.dictionary.invalidSuggestion": "标签联想响应格式有误。",
  "library.storage.invalid": "阅读记录格式有误。",
  "library.storage.changed": "记录已在其他设备修改，请重新操作。",
  "search.storage.invalid": "常用搜索的本地数据格式有误。",
  "search.storage.upgrade": "请更新同步服务以支持常用搜索。",
  "search.storage.retry": "常用搜索同步未完成，请重试。",
  "search.storage.conflict": "其他设备正在修改常用搜索，请重试。",
  "search.storage.otherTab": "常用搜索已在其他标签页更新，请重新操作。",
  "sync.transport.invalidPair": "同步配对码格式不正确。",
  "sync.transport.invalidReply": "同步响应密文不完整。",
  "sync.transport.invalidPacket": "同步请求密文格式不正确。",
  "sync.transport.pairFailed": "同步配对失败，请检查配对码和服务地址。",
  "sync.transport.http": "同步服务返回错误（{code}）。",
  "sync.transport.rejected": "同步服务拒绝了请求（{code}）。",
  "sync.transport.invalidData": "同步服务返回了无法识别的数据。",
  "sync.transport.incomplete": "同步未完成，请重试。",
  "cache.storage.quota": "本机空间不足，请清理缓存后重试。",
  "cache.storage.unknownPage": "无法识别要缓存的页面。",
  "cache.storage.removed": "本机缓存已被删除。",
  "cache.storage.otherTab": "其他标签页正在缓存这本画廊。",
  "cache.storage.write": "本机缓存写入失败。",
  "cache.storage.missingImage": "本机图片缺失，请重新缓存这本画廊。",
  "cache.storage.invalidUrl": "本机缓存的页面地址无效。",
  "cache.storage.missingPage": "本机页面缺失。",
  "cache.storage.checkSpace": "请检查缓存容量后重试。",
  "cache.inventory.missing": "本机缓存清单不完整，请重试。",
  "cache.inventory.wrongGallery": "画廊地址或页码不匹配，请刷新后重试。",
  "cache.inventory.wrongImage": "图片与画廊清单不匹配。",
  "cache.inventory.batchError": "无法读取第 {batch} 批详情。",
  "cache.inventory.noBatchThumbs": "第 {batch} 批详情缺少缩略图。",
  "cache.inventory.missingThumbnail": "第 {page} 页缩略图缺失。",
  "cache.inventory.nonconsecutive": "缩略图分页不连续。",
  "cache.inventory.thumbCount": "只找到 {count} 张缩略图，画廊共 {total} 页。",
  "cache.inventory.locatePages": "无法定位画廊页码，请刷新详情后重试。",
  "cache.inventory.outOfRange": "指定页码超出画廊范围。",
  "cache.inventory.recache": "本机缓存清单不完整，请重新缓存。",
  "cache.server.verifyError": "服务器缓存校验失败。",
  "cache.server.invalidInventory": "服务器返回的画廊资源清单无效。",
  "cache.server.noAck": "未收到服务器确认，请检查连接和同步服务版本。",
  "cache.server.clearFailed": "未确认服务器缓存已清除，本机缓存已保留。请检查连接并更新同步服务后重试。",
  "cache.server.limit": "文件超出服务器缓存容量或单文件限制。",
  "cache.server.rejected": "服务器未接受缓存请求（{code}）。",
  "cache.server.badVerification": "服务器未返回有效的校验结果。",
  "cache.server.invalidMissing": "服务器返回的缺失项无效。",
  "cache.server.changed": "校验时服务器缓存发生变化，请重新校验。",
  "cache.server.fillFailed": "文件补传失败。",
  "cache.server.missingFiles": "服务器仍缺 {count} 个文件。{reason}",
  "cache.server.reverify": "服务器清单仍有缺失，请重新校验。",
};

type Translate = (key: keyof typeof defaultMessages, values?: Record<string, unknown>) => string;
let translate: Translate | undefined;

/**
 * 设置当前客户端使用的翻译方法。
 *
 * @param translator 由界面提供的翻译方法。
 * @return 无返回值。
 */
export function setMessageTranslator(translator?: Translate): void {
  translate = translator;
}

/**
 * 按当前界面语言生成站点文案和操作提示。
 *
 * @param key 文案标识。
 * @param values 消息中的页码、状态码等参数。
 * @return 适合直接展示的错误提示。
 */
export function t(key: keyof typeof defaultMessages, values?: Record<string, unknown>): string {
  return (
    translate?.(key, values) ??
    defaultMessages[key].replace(/\{(\w+)\}/g, (_, name: string) => String(values?.[name] ?? ""))
  );
}
