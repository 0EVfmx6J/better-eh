<script setup lang="ts">
import { useLocalStorage } from "@vueuse/core";
import { storeToRefs } from "pinia";
import { computed, shallowRef, watch } from "vue";
import type { CatalogPage } from "@better-eh/core";
import Button from "../components/base/Button.vue";
import BookmarkButton from "../components/BookmarkButton.vue";
import CatalogJumpButton from "../components/CatalogJumpButton.vue";
import GalleryList from "../components/GalleryList.vue";
import { usePageContent } from "../composables/usePageContent";
import { t, siteText } from "../i18n";
import { usePreferencesStore } from "../stores/preferences";
import { useReadingLibraryStore } from "../stores/reading-library";

const props = defineProps<{
  /**
   * 解析后的页面数据。
   */
  page: CatalogPage;
}>();
const { props: context, openLink } = usePageContent();
const { navigate, currentUrl, pending } = context.navigation;
const {
  selectingGalleries,
  catalogLists,
  savedCatalogHrefs,
  cardActionSheet,
  openCardActionSheet,
  toggleReadLater,
  saveSelectedForLater,
} = context.library;
const { bookmarksBusy } = storeToRefs(useReadingLibraryStore());

const featured = computed(() => catalogLists.value.featured);
const preferences = usePreferencesStore();
const seen = useLocalStorage<string[]>("better-eh-watched-seen", [], { deep: false });
const watching = computed(() => props.page.watched && preferences.options.watched);
const baseline = shallowRef(new Set<string>());
watch(
  [currentUrl, watching],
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
    ? catalogLists.value.items.map((item) => ({ ...item, fresh: !baseline.value.has(item.href) }))
    : catalogLists.value.items,
);
const filtersPending = computed(() => Boolean(pending.value && pending.value === props.page.defaultFilters?.href));
const filtersDisabled = computed(() => {
  const disabled = props.page.defaultFilters?.disabled ?? false;
  return filtersPending.value ? !disabled : disabled;
});

function toggleFilters(event: MouseEvent): void {
  const filters = props.page.defaultFilters;
  if (filters) {
    void navigate(
      filtersPending.value ? currentUrl.value : filters.href,
      "push",
      undefined,
      undefined,
      event.currentTarget,
    );
  }
}
</script>

<template>
  <GalleryList
    v-model:selecting="selectingGalleries"
    :desktop="context.desktop"
    :open-action-href="cardActionSheet?.gallery.href"
    @open-actions="openCardActionSheet"
    :title="siteText(page.title)"
    :query="page.query"
    :result-summary="page.resultSummary"
    :items="mainItems"
    :items-title="page.itemsTitle && siteText(page.itemsTitle)"
    :featured="featured && { ...featured, title: siteText(featured.title) }"
    :list-key="currentUrl"
    bulk-action="save"
    :selection-busy="bookmarksBusy"
    @navigate="openLink"
    @apply-selection="saveSelectedForLater"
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
    <template #controls>
      <nav v-if="page.searchSort?.length" class="catalog-sort" :aria-label="t('catalog.sort.label')">
        <Button
          v-for="option in page.searchSort"
          :key="option.order"
          appearance="plain"
          :href="option.href"
          :aria-current="option.selected ? 'page' : undefined"
          :text="t(`catalog.sort.${option.order}`)"
          @click="openLink($event, option.href)"
        />
      </nav>
      <CatalogJumpButton v-if="page.jump" :key="currentUrl" :jump="page.jump" :navigation="context.navigation" />
    </template>
    <template #filters>
      <nav v-if="page.categories.length" class="filters flex" :aria-label="t('catalog.list.categories')">
        <Button
          appearance="compact"
          v-for="category in page.categories"
          :key="category.label"
          :aria-current="category.selected ? 'true' : undefined"
          :href="category.href"
          @click="openLink($event, category.href)"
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
        :saved="savedCatalogHrefs.has(item.href)"
        :busy="bookmarksBusy"
        @toggle="toggleReadLater($event.currentTarget, item)"
      />
    </template>
  </GalleryList>
</template>
