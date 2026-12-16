import { storeToRefs } from "pinia";
import { computed, shallowRef, watch, type Ref } from "vue";
import type { CompleteTags, TagCompletion } from "@better-eh/core";
import { useTagDirectoryStore } from "../stores/tag-directory";

/**
 * 优先使用本地联想，输入或光标变化时取消上一轮站点补全。
 *
 * @param query 当前输入文本。
 * @param caret 光标所在位置。
 * @param enabled 当前允许联想且未展示搜索历史。
 * @param completeTags 获取当前站点的补全方法。
 * @return 联想结果、远程等待状态与词库加载状态。
 */
export function useTagSuggestions(
  query: Readonly<Ref<string>>,
  caret: Readonly<Ref<number>>,
  enabled: Readonly<Ref<boolean>>,
  completeTags: () => CompleteTags | undefined,
) {
  const { directory, loading, failed } = storeToRefs(useTagDirectoryStore());
  const remoteOptions = shallowRef<TagCompletion[]>([]);
  const remotePending = shallowRef(false);
  const localOptions = computed(() =>
    enabled.value ? (directory.value?.complete(query.value, caret.value) ?? []) : [],
  );
  const suggestions = computed(() => {
    if (!enabled.value) {
      return [];
    }
    if (localOptions.value.length || !completeTags()) {
      return localOptions.value;
    }
    return remoteOptions.value.map((option) => ({
      ...option,
      label: directory.value?.translate(option.key) ?? option.label,
    }));
  });
  const canRequest = computed(() => enabled.value && Boolean(directory.value) && !localOptions.value.length);
  watch([query, caret, canRequest, completeTags], ([text, position, allowed, complete], _, onCleanup) => {
    remoteOptions.value = [];
    if (!complete || !allowed || !text.trim()) {
      return;
    }

    const request = new AbortController();
    let timeout: ReturnType<typeof setTimeout> | undefined;
    const timer = setTimeout(async () => {
      remotePending.value = true;
      timeout = setTimeout(() => {
        request.abort();
        remotePending.value = false;
      }, 8000);
      try {
        const options = await complete(text, position, request.signal);
        if (!request.signal.aborted) {
          remoteOptions.value = options;
        }
      } catch {
        // 标签建议加载失败时，仍然允许用户提交搜索。
      } finally {
        clearTimeout(timeout);
        if (!request.signal.aborted) {
          remotePending.value = false;
        }
      }
    }, 200);
    onCleanup(() => {
      clearTimeout(timer);
      clearTimeout(timeout);
      remotePending.value = false;
      request.abort();
    });
  });
  return { suggestions, remotePending, loading, failed };
}
