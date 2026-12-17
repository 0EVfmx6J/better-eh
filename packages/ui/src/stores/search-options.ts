import { useLocalStorage } from "@vueuse/core";
import { defineStore } from "pinia";
import type { SearchFilters, TagCompletion } from "@better-eh/core";
import { usePreferencesStore } from "./preferences";

interface Choice {
  /**
   * 输入时的前缀和命名空间。
   */
  prefix: string;
  /**
   * 实际选择的标签。
   */
  key: string;
  /**
   * 上次选中时间。
   */
  time: number;
  /**
   * 随时间递减的次数。
   */
  count: number;
}
const month = 30 * 86400000;
function weight(choice: Choice, now: number) {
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
  const picks = useLocalStorage<Choice[]>("better-eh-picks", [], { deep: false });
  function choose(text: string, caret: number, key: string) {
    const input = prefix(text, caret);
    if (!prefs.options.learn || !input || input.length > 120) {
      return;
    }
    const time = Date.now();
    const valid = picks.value.filter((item) => time - item.time < 3 * month);
    const choice = valid.find((item) => item.prefix === input && item.key === key);
    const count = choice ? weight(choice, time) + 1 : 1;
    picks.value = [{ prefix: input, time, key, count }, ...valid.filter((item) => item !== choice)].slice(0, 256);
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
  return { filters, picks, choose, rank };
});
