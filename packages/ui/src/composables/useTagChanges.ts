import { ref, shallowRef, watch } from "vue";
import type { TagChange } from "@better-eh/core";
import { t } from "../i18n";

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
 * @return 选择、确认状态、操作反馈及提交方法。
 */
export function useTagChanges(commit: (change: TagChange) => Promise<void>) {
  const selected = ref<string[]>([]);
  const target = ref("");
  const confirmRemove = ref(false);
  const saving = ref(false);
  const feedback = shallowRef<Feedback>();
  watch(
    selected,
    () => {
      confirmRemove.value = false;
    },
    { deep: true },
  );

  async function apply(change: TagChange, message: string): Promise<boolean> {
    if (saving.value) {
      return false;
    }
    saving.value = true;
    feedback.value = undefined;
    const tagId = change.kind === "edit" ? change.id : undefined;
    try {
      await commit(change);
      feedback.value = { type: "status", tagId, text: message };
      return true;
    } catch (reason) {
      feedback.value = {
        type: "error",
        tagId,
        text: reason instanceof Error ? reason.message : t("tags.list.actionError"),
      };
      return false;
    } finally {
      saving.value = false;
    }
  }

  async function move(): Promise<void> {
    const ids = [...selected.value];
    if (target.value && (await apply({ kind: "move", ids, target: target.value }, t("tags.list.moved")))) {
      selected.value = [];
    }
  }

  async function remove(): Promise<void> {
    if (await apply({ kind: "remove", ids: [...selected.value] }, t("tags.list.removed"))) {
      selected.value = [];
    }
  }
  return { selected, target, confirmRemove, saving, feedback, apply, move, remove };
}
