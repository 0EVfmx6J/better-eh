import type { PageCache, PageEntry, SitePage } from "@better-eh/core";

const pageLimit = 48;
const groupLimit = 12;
type CachedPages = Map<string, PageEntry>;
type CacheGroups = Map<string, CachedPages>;

function touch<K, V>(map: Map<K, V>, key: K, value: V): void {
  map.delete(key);
  map.set(key, value);
}

function trim<K, V>(map: Map<K, V>, limit: number): void {
  if (map.size <= limit) {
    return;
  }
  const oldest = map.keys().next();
  if (!oldest.done) {
    map.delete(oldest.value);
  }
}

/**
 * 保存当前标签页的已解析页面，并按组限制容量。
 *
 * @return 页面缓存。
 */
export function createLocalPageCache(): PageCache {
  const groupsByKind = new Map<SitePage["kind"], CacheGroups>();
  const get: PageCache["get"] = ({ kind, key }, href) => {
    const groups = groupsByKind.get(kind);
    const pages = groups?.get(key);
    const entry = pages?.get(href);
    if (groups && pages && entry) {
      touch(groups, key, pages);
      touch(pages, href, entry);
    }
    return entry;
  };

  const set: PageCache["set"] = ({ kind, key }, href, entry) => {
    const groups = groupsByKind.get(kind) ?? new Map();
    const pages = groups.get(key) ?? new Map();
    touch(pages, href, entry);
    trim(pages, pageLimit);
    touch(groups, key, pages);
    trim(groups, groupLimit);
    groupsByKind.set(kind, groups);
  };

  const update: PageCache["update"] = (kind, updateEntry) => {
    const groups = groupsByKind.get(kind);
    if (!groups) {
      return;
    }
    for (const [key, pages] of groups) {
      for (const [href, entry] of pages) {
        const updated = updateEntry(entry);
        if (updated) {
          pages.set(href, updated);
        } else {
          pages.delete(href);
        }
      }
      if (!pages.size) {
        groups.delete(key);
      }
    }
    if (!groups.size) {
      groupsByKind.delete(kind);
    }
  };
  return { get, set, update };
}
