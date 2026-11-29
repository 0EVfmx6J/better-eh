<script setup lang="ts">
import { computed } from 'vue'
import type { CatalogPage, GallerySummary } from '@better-eh/core'
import BookmarkButton from './BookmarkButton.vue'
import GalleryList from './GalleryList.vue'
import GalleryMoreButton from './GalleryMoreButton.vue'

const props = defineProps<{
  page: CatalogPage
  items: readonly (GallerySummary & { progressIndex?: number })[]
  featured?: { title: string; items: readonly (GallerySummary & { progressIndex?: number })[] }
  listKey: string
  savedHrefs: ReadonlySet<string>
  busy: boolean
  desktop: boolean
  pendingUrl?: string
  openActionHref?: string
}>()
const selecting = defineModel<boolean>('selecting', { required: true })
const emit = defineEmits<{
  navigate: [event: MouseEvent, href: string]
  changeFilters: [href: string | undefined, source: EventTarget | null]
  saveSelected: [items: GallerySummary[], event: MouseEvent]
  toggleReadLater: [event: MouseEvent, gallery: GallerySummary]
  openActions: [event: MouseEvent, gallery: GallerySummary]
}>()
const filtersPending = computed(() => Boolean(props.pendingUrl && props.pendingUrl === props.page.defaultFilters?.href))
const filtersDisabled = computed(() => {
  const disabled = props.page.defaultFilters?.disabled ?? false
  return filtersPending.value ? !disabled : disabled
})

function toggleFilters(event: MouseEvent): void {
  const filters = props.page.defaultFilters
  if (filters) emit('changeFilters', filtersPending.value ? undefined : filters.href, event.currentTarget)
}
</script>

<template>
  <GalleryList
    v-model:selecting="selecting"
    :title="page.title"
    :query="page.query"
    :items="items"
    :items-title="page.itemsTitle"
    :featured="featured"
    :list-key="listKey"
    bulk-action="save"
    :selection-busy="busy"
    @navigate="(event, href) => emit('navigate', event, href)"
    @apply-selection="(items, event) => emit('saveSelected', items, event)"
  >
    <template #view-options>
      <button
        v-if="page.defaultFilters"
        class="pill action-button filter-switch"
        type="button"
        role="switch"
        :aria-checked="filtersDisabled"
        :aria-busy="filtersPending"
        @click="toggleFilters"
      >
        忽略过滤
        <span class="filter-switch-track" aria-hidden="true"></span>
      </button>
    </template>
    <template #filters>
      <nav v-if="page.categories.length" class="filters flex" aria-label="画廊分类">
        <a
          v-for="category in page.categories"
          :key="category.label"
          class="pill"
          :aria-current="category.selected ? 'true' : undefined"
          :href="category.href"
          @click="emit('navigate', $event, category.href)"
          >{{ category.label }}</a
        >
      </nav>
    </template>
    <template #empty>
      <p class="empty">{{ page.emptyMessage ?? '没有找到画廊。可以试试其他关键词或分类。' }}</p>
    </template>
    <template #quickAction="{ item }">
      <BookmarkButton
        v-if="desktop"
        :catalog-title="item.title"
        :saved="savedHrefs.has(item.href)"
        :busy="busy"
        @toggle="emit('toggleReadLater', $event, item)"
      />
      <GalleryMoreButton
        v-else
        :title="item.title"
        :expanded="openActionHref === item.href"
        :busy="busy"
        @click="emit('openActions', $event, item)"
      />
    </template>
  </GalleryList>
</template>
