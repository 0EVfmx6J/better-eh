<script setup lang="ts" generic="Item extends GalleryCardItem">
import { Grid2X2, List } from "@lucide/vue";
import { storeToRefs } from "pinia";
import { computed, nextTick, useId, useTemplateRef } from "vue";
import { provideGalleryResizePosition } from "../composables/provideGalleryResizePosition";
import { useGallerySelection } from "../composables/useGallerySelection";
import { t } from "../i18n";
import { usePreferencesStore } from "../stores/preferences";
import Button from "./base/Button.vue";
import GalleryCard from "./GalleryCard.vue";
import GalleryRows from "./GalleryRows.vue";
import GallerySelectionBar from "./GallerySelectionBar.vue";
import type { GalleryCardItem } from "./types/gallery-card";
import ViewSwitch from "./ViewSwitch.vue";

const props = defineProps<{
  /**
   * 当前页面标题。
   */
  title: string;
  /**
   * 当前搜索词。
   */
  query?: string;
  /**
   * 原站提供的匹配与过滤数量。
   */
  resultSummary?: string;
  /**
   * 主列表的画廊。
   */
  items: readonly Item[];
  /**
   * 主列表的分组标题。
   */
  itemsTitle?: string;
  /**
   * 原站额外返回的推荐分组。
   */
  featured?: {
    /**
     * 推荐分组标题。
     */
    title: string;
    /**
     * 可能和普通列表重复的推荐项。
     */
    items: readonly Item[];
  };
  /**
   * 切换列表时重建虚拟滚动区域的标识。
   */
  listKey: string;
  /**
   * 宽屏时直接展示卡片操作。
   */
  desktop: boolean;
  /**
   * 当前已打开操作面板的画廊地址。
   */
  openActionHref?: string;
  /**
   * 批量加入稍后阅读或移出当前分组。
   */
  bulkAction: "save" | "delete";
  /**
   * 批量写入时禁止重复提交。
   */
  selectionBusy: boolean;
}>();
const { layout } = storeToRefs(usePreferencesStore());
const layouts = computed(() => [
  { value: "grid", label: t("catalog.layout.grid"), icon: Grid2X2, size: 17 },
  { value: "list", label: t("catalog.layout.list"), icon: List, size: 18 },
]);
const selecting = defineModel<boolean>("selecting", { required: true });
const emit = defineEmits<{
  /**
   * 打开选中的画廊。
   */
  navigate: [event: MouseEvent, href: string];
  /**
   * 在窄屏上打开画廊的操作面板。
   */
  openActions: [event: MouseEvent, item: Item];
  /**
   * 提交所选画廊并允许上层解除已处理项的选中状态。
   */
  applySelection: [items: Item[], event: MouseEvent, deselect: (hrefs: readonly string[]) => void];
}>();
defineSlots<{
  /**
   * 列表标题旁的附加操作。
   */
  controls?: () => unknown;
  /**
   * 布局按钮旁的筛选开关。
   */
  "view-options"?: () => unknown;
  /**
   * 目录筛选项。
   */
  filters?: () => unknown;
  /**
   * 列表读取或保存反馈。
   */
  notice?: () => unknown;
  /**
   * 没有画廊时显示的内容。
   */
  empty: () => unknown;
  /**
   * 宽屏卡片上的收藏或移除操作。
   */
  quickAction?: (props: {
    /**
     * 保留目录或阅读库特有的条目字段。
     */
    item: Item;
  }) => unknown;
}>();
const headingId = useId();
const selectionStart = useTemplateRef("selectionStart");
const { allItems, selectedItems, selectedHrefs, allSelected, changeSelection, toggleAll, deselect } =
  useGallerySelection<Item>(props, selecting);
provideGalleryResizePosition();
const estimateRowSize = computed(() => {
  const listView = layout.value === "list";
  return (items: readonly Item[], cardWidth: number) => {
    // 封面宽高比为 4:5，卡片信息高度按实际显示的行数估算。
    let metaHeight = 68.4;
    for (const item of items) {
      const hasCategory = Boolean(item.category) || item.stars !== undefined;
      const lines = Number(hasCategory) + Number(item.recordedAt !== undefined || Boolean(item.posted));
      // 先为高亮标签预留一行，换行后由 GalleryRows 按实际高度校正。
      const tagHeight = item.highlightedTags?.length ? 26 : 0;
      metaHeight = Math.max(metaHeight, 68.4 + 16.5 * lines + tagHeight);
    }
    return 2 + (listView ? Math.max(102.5, metaHeight) : Math.max(0, cardWidth - 2) * 1.25 + metaHeight);
  };
});
const groups = computed(() => {
  const main = { id: "main", title: props.itemsTitle, items: props.items };
  return props.featured ? [{ id: "featured", ...props.featured }, main] : [main];
});

async function exitSelection() {
  if (!selecting.value || props.selectionBusy) {
    return;
  }
  selecting.value = false;
  await nextTick();
  selectionStart.value?.focus({ preventScroll: true });
}
</script>

<template>
  <section :aria-labelledby="headingId" @keydown.esc="exitSelection">
    <div class="catalog-title flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 :id="headingId" tabindex="-1">{{ title }}</h1>
        <p v-if="query" class="query">{{ query }}</p>
        <p v-if="resultSummary" class="catalog-result-summary" lang="en">{{ resultSummary }}</p>
      </div>
      <div class="catalog-controls">
        <span class="count">{{ t("catalog.list.count", { count: allItems.length }) }}</span>
        <slot name="controls" />
        <Button
          v-if="allItems.length"
          ref="selectionStart"
          :disabled="selectionBusy"
          :aria-expanded="selecting"
          :variant="selecting ? 'primary' : 'secondary'"
          @click="selecting = !selecting"
          :label="selecting ? t('catalog.selection.cancel') : undefined"
          :text="selecting ? t('common.action.cancel') : t('catalog.selection.enter')"
        />
        <div class="flex min-w-0 items-center gap-2">
          <slot name="view-options" />
          <ViewSwitch
            :model-value="layout === 'list' ? 'list' : 'grid'"
            :options="layouts"
            compact
            :aria-label="t('catalog.layout.label')"
            @update:model-value="layout = $event"
          />
        </div>
      </div>
    </div>
    <slot name="filters" />
    <slot name="notice" />
    <GallerySelectionBar
      :open="selecting"
      :items="selectedItems"
      :empty="!allItems.length"
      :all-selected="allSelected"
      :action="bulkAction"
      :busy="selectionBusy"
      @exit="exitSelection"
      @toggle-all="toggleAll"
      @apply="emit('applySelection', selectedItems, $event, deselect)"
    />

    <template v-for="group in groups" :key="group.id">
      <h2
        v-if="group.title && group.items.length"
        :id="headingId + '-' + group.id"
        class="mt-8 border-b border-(--line) pb-3 text-xl font-semibold"
      >
        {{ group.title }}
      </h2>
      <GalleryRows
        v-if="group.items.length"
        :key="listKey"
        v-slot="{ item, position }"
        class="catalog-grid"
        :class="{ 'list-view': layout === 'list' }"
        :items="group.items"
        :group="group.id"
        :estimate-row-size="estimateRowSize"
        :aria-labelledby="group.title ? headingId + '-' + group.id : headingId"
      >
        <GalleryCard
          :item="item"
          :grouped="Boolean(group.title)"
          :selecting="selecting"
          :selected="selectedHrefs.has(item.href)"
          :selection-busy="selectionBusy"
          :desktop="desktop"
          :expanded="openActionHref === item.href"
          :data-scroll-item="group.id === 'main' ? item.href : undefined"
          :aria-posinset="position"
          :aria-setsize="group.items.length"
          @navigate="emit('navigate', $event, item.href)"
          @open-actions="emit('openActions', $event, item)"
          @select="changeSelection(item.href, $event)"
        >
          <template v-if="$slots.quickAction" #default><slot name="quickAction" :item="item" /></template>
        </GalleryCard>
      </GalleryRows>
    </template>
    <div v-if="!allItems.length" class="catalog-empty">
      <slot name="empty" />
    </div>
  </section>
</template>
