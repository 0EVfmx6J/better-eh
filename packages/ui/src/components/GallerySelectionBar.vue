<script setup lang="ts">
import { BookOpen, BookmarkPlus, ListChecks, Trash2 } from "@lucide/vue";
import { computed } from "vue";
import type { ReadingGallery } from "@better-eh/core";
import { t } from "../i18n";
import Button from "./base/Button.vue";
import FloatingSelectionBar from "./FloatingSelectionBar.vue";
import GalleryCover from "./GalleryCover.vue";

const props = defineProps<{
  /**
   * 列表是否处于多选模式。
   */
  open: boolean;
  /**
   * 当前列表中去重后选中的画廊，按列表顺序取前两本预览。
   */
  items: readonly ReadingGallery[];
  /**
   * 列表是否存在可选项。
   */
  empty: boolean;
  /**
   * 是否已选中全部加载的画廊。
   */
  allSelected: boolean;
  /**
   * 选中画廊后可加入稍后阅读或按列表顺序连读。
   */
  action?: "save" | "read";
  /**
   * 允许删除所选记录，整本缓存仅提供此操作。
   */
  removable?: boolean;
  /**
   * 批量操作提交期间锁定操作条。
   */
  busy: boolean;
}>();
const emit = defineEmits<{
  /**
   * 退出多选并清空当前选择。
   */
  exit: [];
  /**
   * 全选或取消全选。
   */
  toggleAll: [];
  /**
   * 保留原始按钮事件用于书签动画。
   */
  apply: [event: MouseEvent];
  /**
   * 请求删除并保留确认框的焦点来源。
   */
  remove: [event: MouseEvent];
}>();
const covers = computed(() => props.items.slice(0, 2).flatMap(({ href, cover }) => (cover ? [{ href, cover }] : [])));
</script>

<template>
  <FloatingSelectionBar
    :open="open"
    :class="{ 'library-selection': action && removable }"
    :busy="busy"
    :selection="{ summary: t('catalog.selection.selected', { count: items.length }), allSelected, empty }"
    role="group"
    :aria-label="t('catalog.selection.label')"
    :exit-label="t('catalog.selection.exit')"
    @exit="emit('exit')"
    @toggle-all="emit('toggleAll')"
  >
    <template #preview>
      <ListChecks v-if="!covers.length" :size="22" />
      <GalleryCover v-for="item in covers" :key="item.href" :image="item.cover" lazy />
    </template>
    <Button
      v-if="action"
      class="selection-apply"
      variant="primary"
      :icon="action === 'read' ? BookOpen : BookmarkPlus"
      :icon-size="17"
      :label="action === 'read' ? t('library.list.readSelected') : t('catalog.selection.saveLater')"
      tooltip
      :disabled="busy || !items.length"
      @click="emit('apply', $event)"
    >
      <span>{{ action === "read" ? t("library.list.readSelected") : t("library.section.later") }}</span>
    </Button>
    <Button
      v-if="removable"
      class="selection-apply"
      variant="danger-subtle"
      :icon="Trash2"
      :icon-size="17"
      :label="t('catalog.selection.delete')"
      aria-haspopup="dialog"
      tooltip
      :disabled="busy || !items.length"
      @click="emit('remove', $event)"
    >
      <span>{{ t("common.action.delete") }}</span>
    </Button>
  </FloatingSelectionBar>
</template>
