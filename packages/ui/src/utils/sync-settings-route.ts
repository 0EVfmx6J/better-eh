/**
 * 同步设置在当前站点首页上的本地路由地址。
 *
 * @param home 当前站点的首页地址。
 * @return 可在脚本内打开同步设置的地址。
 * @throws 首页地址无效时抛出。
 */
export function syncSettingsUrl(home: string): string {
  const url = new URL(home);
  url.hash = "better-eh-sync-settings";
  return url.href;
}
