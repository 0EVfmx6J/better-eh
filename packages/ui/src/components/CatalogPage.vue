<script setup lang="ts">
import { useLocalStorage } from "@vueuse/core";
import { computed, shallowRef, watch } from "vue";
import type { CatalogPage, GallerySummary } from "@better-eh/core";
import { t, siteText } from "../i18n";
import { usePreferencesStore } from "../stores/preferences";
import Button from "./base/Button.vue";
import BookmarkButton from "./BookmarkButton.vue";
import GalleryList from "./GalleryList.vue";

const props = defineProps<{
  /**
   * 解析后的页面数据。
   */
  page: CatalogPage;
  /**
   * 当前响应中已经解析出的条目。
   */
  items: readonly (GallerySummary & {
    /**
     * 存在历史记录时，卡片显示的上次阅读页码。
     */
    progressIndex?: number;
  })[];
  /**
   * 当前站点单独展示的推荐或热门画廊列表。
   */
  featured?: {
    /**
     * 界面显示的标题。
     */
    title: string;
    /**
     * 当前响应中已经解析出的条目。
     */
    items: readonly (GallerySummary & {
      /**
       * 存在历史记录时，卡片显示的上次阅读页码。
       */
      progressIndex?: number;
    })[];
  };
  /**
   * 帮助虚拟列表区分不同查询或分页会话。
   */
  listKey: string;
  /**
   * 已加入稍后阅读的画廊地址集合。
   */
  savedHrefs: ReadonlySet<string>;
  /**
   * 相关操作进行中，界面暂时阻止重复触发。
   */
  busy: boolean;
  /**
   * 当前窗口是否采用桌面布局。
   */
  desktop: boolean;
  /**
   * 正在加载的目标地址，用来显示请求中的选择状态。
   */
  pendingUrl?: string;
  /**
   * 当前已经打开操作面板的画廊地址。
   */
  openActionHref?: string;
}>();
const selecting = defineModel<boolean>("selecting", { required: true });
const emit = defineEmits<{
  /**
   * 把用户点到的地址及原始事件交给站内导航。
   */
  navigate: [event: MouseEvent, href: string];
  /**
   * 用户切换默认过滤时提交目标地址，传空值则撤回待处理切换。
   */
  changeFilters: [href: string | undefined, source: EventTarget | null];
  /**
   * 提交批量选中、需要加入稍后阅读的画廊。
   */
  saveSelected: [items: GallerySummary[], event: MouseEvent, deselect: (hrefs: readonly string[]) => void];
  /**
   * 用户要求加入或移除本地稍后阅读。
   */
  toggleReadLater: [event: MouseEvent, gallery: GallerySummary];
  /**
   * 请求打开当前画廊的操作菜单。
   */
  openActions: [event: MouseEvent, gallery: GallerySummary];
}>();
const preferences = usePreferencesStore();
const seen = useLocalStorage<string[]>("better-eh-watched-seen", [], { deep: false });
const watching = computed(() => props.page.watched && preferences.options.watched);
const baseline = shallowRef(new Set<string>());
watch(
  [() => props.listKey, watching],
  () => {
    baseline.value = new Set(seen.value);
  },
  { immediate: true },
);
watch(
  [watching, () => props.page.items],
  ([enabled, items]) => {
    if (enabled && items.length) {
      seen.value = [...new Set([...items.map((item) => item.href), ...seen.value])].slice(0, 3000);
    }
  },
  { immediate: true },
);
const mainItems = computed(() =>
  watching.value && baseline.value.size
    ? props.items.map((item) => ({ ...item, fresh: !baseline.value.has(item.href) }))
    : props.items,
);
const filtersPending = computed(() =>
  Boolean(props.pendingUrl && props.pendingUrl === props.page.defaultFilters?.href),
);
const filtersDisabled = computed(() => {
  const disabled = props.page.defaultFilters?.disabled ?? false;
  return filtersPending.value ? !disabled : disabled;
});

function toggleFilters(event: MouseEvent): void {
  const filters = props.page.defaultFilters;
  if (filters) {
    emit("changeFilters", filtersPending.value ? undefined : filters.href, event.currentTarget);
  }
}
</script>

<template>
  <GalleryList
    v-model:selecting="selecting"
    :desktop="desktop"
    :open-action-href="openActionHref"
    @open-actions="(event, item) => emit('openActions', event, item)"
    :title="siteText(page.title)"
    :query="page.query"
    :result-summary="page.resultSummary"
    :items="mainItems"
    :items-title="page.itemsTitle && siteText(page.itemsTitle)"
    :featured="featured && { ...featured, title: siteText(featured.title) }"
    :list-key="listKey"
    bulk-action="save"
    :selection-busy="busy"
    @navigate="(event, href) => emit('navigate', event, href)"
    @apply-selection="(items, event, deselect) => emit('saveSelected', items, event, deselect)"
  >
    <template #view-options>
      <Button
        v-if="page.defaultFilters"
        class="filter-switch"
        role="switch"
        :aria-checked="filtersDisabled"
        :aria-busy="filtersPending"
        @click="toggleFilters"
      >
        {{ t("search.scope.ignoreFilters") }}
        <span class="filter-switch-track" aria-hidden="true"></span>
      </Button>
    </template>
    <template #filters>
      <nav v-if="page.categories.length" class="filters flex" :aria-label="t('catalog.list.categories')">
        <Button
          appearance="compact"
          v-for="category in page.categories"
          :key="category.label"
          :aria-current="category.selected ? 'true' : undefined"
          :href="category.href"
          @click="emit('navigate', $event, category.href)"
          :text="category.label"
        />
      </nav>
    </template>
    <template #empty>
      <p class="empty">{{ page.emptyMessage ? siteText(page.emptyMessage) : t("catalog.list.empty") }}</p>
    </template>
    <template #quickAction="{ item }">
      <BookmarkButton
        :catalog-title="item.title"
        :saved="savedHrefs.has(item.href)"
        :busy="busy"
        @toggle="emit('toggleReadLater', $event, item)"
      />
    </template>
  </GalleryList>
</template>
