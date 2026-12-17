import { storeToRefs } from "pinia";
import { shallowRef, watch, type Ref } from "vue";
import type { CompleteTags, TagCompletion, TagDirectory } from "@better-eh/core";
import { useSearchOptionsStore } from "../stores/search-options";
import { useTagDirectoryStore } from "../stores/tag-directory";

/**
 * 优先使用本地联想，输入或光标变化时取消上一轮站点补全。
 *
 * @param query 当前输入文本。
 * @param caret 光标所在位置。
 * @param enabled 当前允许联想且未展示搜索历史。
 * @param completeTags 获取当前站点的补全方法。
 * @return 联想结果、联想等待状态与词库加载状态。
 */
export function useTagSuggestions(
  query: Readonly<Ref<string>>,
  caret: Readonly<Ref<number>>,
  enabled: Readonly<Ref<boolean>>,
  completeTags: () => CompleteTags | undefined,
) {
  const { suggestionsDirectory: directory, loading, failed } = storeToRefs(useTagDirectoryStore());
  const searchOptions = useSearchOptionsStore();
  const suggestions = shallowRef<TagCompletion[]>([]);
  const pending = shallowRef(false);

  let lookup: (() => void) | undefined;

  function flushSuggestions() {
    lookup?.();
  }

  // 输入值和光标在同一轮更新中先后变化。短暂保留上次的列表，避免每次按键都收起再展开。
  watch(
    [query, caret, enabled, directory, completeTags],
    ([text, position, active, tags, remote], _, onCleanup) => {
      if (!active || !tags || !text.trim()) {
        suggestions.value = [];
        return;
      }
      const request = new AbortController();
      const started = performance.now();
      pending.value = true;
      let timer = setTimeout(flushSuggestions, 40);
      lookup = () => {
        clearTimeout(timer);
        lookup = undefined;
        const local = tags.complete(text, position);
        suggestions.value = searchOptions.rank(text, position, local);
        if (local.length || !remote) {
          pending.value = false;
          return;
        }
        // 远程联想仍从最后一次输入开始计时。
        timer = setTimeout(() => fetchRemote(remote, tags), Math.max(0, 200 - (performance.now() - started)));
      };

      async function fetchRemote(complete: CompleteTags, dictionary: TagDirectory) {
        timer = setTimeout(() => {
          request.abort();
          pending.value = false;
        }, 8000);
        try {
          const options = await complete(text, position, request.signal);
          if (!request.signal.aborted) {
            suggestions.value = searchOptions.rank(text, position, options).map((option) => ({
              ...option,
              label: dictionary.translate(option.key) ?? option.label,
            }));
          }
        } catch {
          // 标签建议加载失败时，仍然允许用户提交搜索。
        } finally {
          clearTimeout(timer);
          if (!request.signal.aborted) {
            pending.value = false;
          }
        }
      }

      onCleanup(() => {
        clearTimeout(timer);
        lookup = undefined;
        request.abort();
        pending.value = false;
      });
    },
    { flush: "post" },
  );
  return { suggestions, pending, flushSuggestions, loading, failed };
}
