import { useLocalStorage } from "@vueuse/core";
import { defineStore } from "pinia";
import type { SearchFilters, TagCompletion, Storage } from "@better-eh/core";
import type { TagPick, TagPreferences } from "@better-eh/core/tag-picks";
import { usePreferencesStore } from "./preferences";

const month = 30 * 86400000;
function weight(choice: TagPick, now: number) {
  return choice.count * Math.pow(0.5, Math.max(0, now - choice.time) / month);
}
function prefix(text: string, caret: number) {
  return text.slice(0, caret).normalize("NFKC").trim().toLowerCase().replace(/^[-~]/, "");
}

/**
 * 按站点保存筛选偏好和用户确认的标签联想。
 *
 * @return 搜索设置和最近的选词权重。
 */
export const useSearchOptionsStore = defineStore("search-options", () => {
  const prefs = usePreferencesStore();
  const filters = useLocalStorage<SearchFilters>("better-eh-filters", {});
  const picks = useLocalStorage<TagPick[]>("better-eh-picks", [], { deep: false, flush: "sync" });
  const clearedAt = useLocalStorage("better-eh-picks-cleared", 0, { flush: "sync" });
  let sync: Storage["syncTagPicks"];
  function apply(value: TagPreferences) {
    clearedAt.value = value.clearedAt;
    if (JSON.stringify(picks.value) !== JSON.stringify(value.picks)) {
      picks.value = value.picks;
    }
  }
  function refresh() {
    // 离线时保留本机学习结果，回到前台再合并。
    void sync?.(() => ({ clearedAt: clearedAt.value, picks: picks.value }), apply).catch(() => undefined);
  }
  function initialize(repository: Storage["syncTagPicks"]) {
    sync = repository;
    refresh();
  }
  function clear() {
    clearedAt.value = Math.max(Date.now(), clearedAt.value, ...picks.value.map((item) => item.time));
    picks.value = [];
    refresh();
  }
  function choose(text: string, caret: number, key: string) {
    const input = prefix(text, caret);
    if (!prefs.options.learn || !input || input.length > 120) {
      return;
    }
    const time = Math.max(Date.now(), clearedAt.value + 1);
    const valid = picks.value.filter((item) => time - item.time < 3 * month);
    const choice = valid.find((item) => item.prefix === input && item.key === key);
    const count = choice ? weight(choice, time) + 1 : 1;
    picks.value = [{ prefix: input, time, key, count }, ...valid.filter((item) => item !== choice)].slice(0, 256);
    refresh();
  }
  function rank(text: string, caret: number, items: TagCompletion[]) {
    if (!prefs.options.learn || !picks.value.length) {
      return items;
    }
    const input = prefix(text, caret);
    const now = Date.now();
    const scores = new Map(
      picks.value
        .filter((item) => item.prefix === input && now - item.time < 3 * month)
        .map((item) => [item.key, weight(item, now)]),
    );
    return [...items].sort(
      (a, b) => (a.tier ?? 0) - (b.tier ?? 0) || (scores.get(b.key) ?? 0) - (scores.get(a.key) ?? 0),
    );
  }
  return { filters, picks, choose, rank, initialize, clear, refresh };
});
