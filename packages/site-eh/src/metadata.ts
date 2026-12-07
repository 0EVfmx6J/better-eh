/**
 * 用户脚本要匹配的 E-Hentai、ExHentai 和上传站地址。
 */
export const ehMatchPatterns = ["*://e-hentai.org/*", "*://exhentai.org/*", "*://upld.e-hentai.org/*"];

/**
 * 获取 EH 标签频次的上游发布地址。
 */
export const ehTagCountUrl =
  "https://github.com/mokurin000/e-hentai-tag-count/releases/latest/download/tagname_count.csv.gz";

/**
 * 下载频次表时，用户脚本需要访问发布页和资源下载域名。
 */
export const ehTagCountHosts = [new URL(ehTagCountUrl).hostname, "release-assets.githubusercontent.com"];
