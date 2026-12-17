<script setup lang="ts">
import { BookmarkPlus, ListChecks, Trash2 } from "@lucide/vue";
import { computed } from "vue";
import type { ReadingGallery } from "@better-eh/core";
import { t } from "../i18n";
import Button from "./base/Button.vue";
import Message from "./base/Message.vue";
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
   * 目录加入稍后阅读，阅读库则删除所选记录。
   */
  action: "save" | "delete";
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
   * 保留原始按钮事件用于书签动画和确认框焦点恢复。
   */
  apply: [event: MouseEvent];
}>();
const covers = computed(() => props.items.slice(0, 2).flatMap(({ href, cover }) => (cover ? [{ href, cover }] : [])));
</script>

<template>
  <FloatingSelectionBar
    :open="open"
    :busy="busy"
    role="group"
    :aria-label="t('catalog.selection.label')"
    :exit-label="t('catalog.selection.exit')"
    @exit="emit('exit')"
  >
    <Message as="span" class="selection-summary" aria-atomic="true">
      <span class="selection-covers" aria-hidden="true">
        <ListChecks v-if="!covers.length" :size="22" />
        <GalleryCover v-for="item in covers" :key="item.href" :image="item.cover" lazy />
      </span>
      <span class="selection-count">{{ t("catalog.selection.selected", { count: items.length }) }}</span>
    </Message>
    <Button
      appearance="plain"
      class="selection-all"
      :text="allSelected ? t('common.selection.none') : t('common.selection.all')"
      :aria-pressed="allSelected"
      :disabled="busy || empty"
      @click="emit('toggleAll')"
    />
    <Button
      class="selection-apply"
      :variant="action === 'delete' ? 'danger-subtle' : 'primary'"
      :icon="action === 'delete' ? Trash2 : BookmarkPlus"
      :icon-size="17"
      :text="action === 'delete' ? t('common.action.delete') : t('library.section.later')"
      :label="action === 'delete' ? t('catalog.selection.delete') : t('catalog.selection.saveLater')"
      :aria-haspopup="action === 'delete' ? 'dialog' : undefined"
      tooltip
      :disabled="busy || !items.length"
      @click="emit('apply', $event)"
    />
  </FloatingSelectionBar>
</template>
