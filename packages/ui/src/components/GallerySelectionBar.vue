<script setup lang="ts">
import { BookmarkPlus, ListChecks, Trash2, X } from "@lucide/vue";
import { computed, onMounted, useTemplateRef } from "vue";
import type { ReadingGallery } from "@better-eh/core";
import Button from "./base/Button.vue";
import Message from "./base/Message.vue";
import GalleryCover from "./GalleryCover.vue";

const props = defineProps<{
  // 当前列表中去重后选中的画廊，按列表顺序取前两本预览。
  items: readonly ReadingGallery[];
  // 列表是否存在可选项。
  empty: boolean;
  // 是否已选中全部加载的画廊。
  allSelected: boolean;
  // 目录加入稍后阅读，阅读库则删除所选记录。
  action: "save" | "delete";
  // 批量操作提交期间锁定操作条。
  busy: boolean;
}>();
const emit = defineEmits<{
  // 退出多选并清空当前选择。
  exit: [];
  // 全选或取消全选。
  toggleAll: [];
  // 保留原始按钮事件用于书签动画和确认框焦点恢复。
  apply: [event: MouseEvent];
}>();
const covers = computed(() => props.items.slice(0, 2).flatMap(({ href, cover }) => (cover ? [{ href, cover }] : [])));
const exit = useTemplateRef("exit");
onMounted(() => exit.value?.focus({ preventScroll: true }));
</script>

<template>
  <div
    class="gallery-selection-bar"
    role="group"
    aria-label="批量操作"
    :aria-busy="busy"
    @keydown.esc.prevent="emit('exit')"
  >
    <Message as="span" class="selection-summary" aria-atomic="true">
      <span class="selection-covers" aria-hidden="true">
        <ListChecks v-if="!covers.length" :size="22" />
        <GalleryCover v-for="item in covers" :key="item.href" :image="item.cover" lazy />
      </span>
      <span>已选 <strong class="selection-count">{{ items.length }}</strong> 项</span>
    </Message>
    <Button
      appearance="plain"
      class="selection-all"
      :text="allSelected ? '取消全选' : '全选'"
      :aria-pressed="allSelected"
      :disabled="busy || empty"
      @click="emit('toggleAll')"
    />
    <Button
      class="selection-apply"
      :variant="action === 'delete' ? 'danger-subtle' : 'primary'"
      :icon="action === 'delete' ? Trash2 : BookmarkPlus"
      :icon-size="17"
      :text="action === 'delete' ? '删除' : '稍后阅读'"
      :label="action === 'delete' ? '批量删除' : '批量加入稍后阅读'"
      :aria-haspopup="action === 'delete' ? 'dialog' : undefined"
      tooltip
      :disabled="busy || !items.length"
      @click="emit('apply', $event)"
    />
    <Button
      ref="exit"
      appearance="icon"
      class="selection-exit"
      :icon="X"
      :icon-size="19"
      label="退出多选"
      tooltip
      :disabled="busy"
      @click="emit('exit')"
    />
  </div>
</template>
