import { computed, shallowReactive, shallowRef, watch } from "vue";
import type { ManagedTag, TagChange } from "@better-eh/core";
import { t } from "../i18n";
import { useMessageStore } from "../stores/message";

type Feedback = {
  /**
   * 区分标签变更成功提示和失败提示。
   */
  type: "status" | "error";
  /**
   * 这段内容应显示的文字。
   */
  text: string;
  /**
   * 这次编辑或确认操作对应的站点标签编号。
   */
  tagId?: string;
};

/**
 * 串行提交标签编辑和批量操作，保存失败时保留选择和编辑内容。
 *
 * @param commit 把变更提交给当前站点。
 * @param visible 当前筛选结果，不含因保留编辑草稿而隐藏的行。
 * @return 选择、确认状态、操作反馈及提交方法。
 */
export function useTagChanges(commit: (change: TagChange) => Promise<void>, visible: () => readonly ManagedTag[]) {
  const messages = useMessageStore();
  const selecting = shallowRef(false);
  const selected = shallowReactive(new Set<string>());
  const allSelected = computed(() => visible().length > 0 && visible().every((tag) => selected.has(tag.id)));
  const action = shallowRef<"move" | "remove">();
  const target = shallowRef("");
  const actionError = shallowRef("");
  const saving = shallowRef(false);
  const feedback = shallowRef<Feedback>();

  watch(selecting, (active) => {
    if (!active) {
      selected.clear();
      setAction();
    }
  });

  function toggleAll(): void {
    // 全选和取消全选只处理筛选结果，保留先前勾选的其他标签。
    const clear = allSelected.value;
    for (const { id } of visible()) {
      if (clear) {
        selected.delete(id);
      } else {
        selected.add(id);
      }
    }
  }

  function setAction(next?: "move" | "remove"): void {
    action.value = next;
    target.value = "";
    actionError.value = "";
  }

  async function apply(change: TagChange, message: string): Promise<boolean> {
    if (saving.value) {
      return false;
    }
    saving.value = true;
    feedback.value = undefined;
    actionError.value = "";
    const tagId = change.kind === "edit" ? change.id : undefined;
    const bulk = change.kind === "move" || change.kind === "remove";
    try {
      await commit(change);
      if (bulk) {
        selecting.value = false;
        messages.success(message, { duration: 2200 });
      } else {
        feedback.value = { type: "status", tagId, text: message };
      }
      return true;
    } catch (reason) {
      const text = reason instanceof Error ? reason.message : t("tags.list.actionError");
      if (bulk) {
        actionError.value = text;
      } else {
        feedback.value = { type: "error", tagId, text };
      }
      return false;
    } finally {
      saving.value = false;
    }
  }

  function submitSelection(): void {
    const ids = [...selected];
    if (!ids.length || saving.value) {
      return;
    }
    if (action.value === "move" && target.value) {
      void apply({ kind: "move", ids, target: target.value }, t("tags.list.moved"));
    } else if (action.value === "remove") {
      void apply({ kind: "remove", ids }, t("tags.list.removed"));
    }
  }
  return {
    selecting,
    selected,
    allSelected,
    toggleAll,
    action,
    setAction,
    target,
    actionError,
    submitSelection,
    saving,
    feedback,
    apply,
  };
}
