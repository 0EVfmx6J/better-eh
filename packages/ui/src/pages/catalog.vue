<script setup lang="ts">
import { storeToRefs } from "pinia";
import CatalogPage from "../components/CatalogPage.vue";
import { usePageContent } from "../composables/usePageContent";
import { useReadingLibraryStore } from "../stores/reading-library";

const { props, openLink } = usePageContent();
const { page, navigate, currentUrl, pending } = props.navigation;
const {
  selectingGalleries,
  catalogLists,
  savedCatalogHrefs,
  cardActionSheet,
  openCardActionSheet,
  toggleReadLater,
  saveSelectedForLater,
} = props.library;
const { bookmarksBusy } = storeToRefs(useReadingLibraryStore());
</script>

<template>
  <CatalogPage
    v-if="page.kind === 'catalog'"
    v-model:selecting="selectingGalleries"
    :page="page"
    :items="catalogLists.items"
    :featured="catalogLists.featured"
    :list-key="currentUrl"
    :saved-hrefs="savedCatalogHrefs"
    :busy="bookmarksBusy"
    :desktop="props.desktop"
    :pending-url="pending"
    :open-action-href="cardActionSheet?.gallery.href"
    @navigate="openLink"
    @change-filters="(href, source) => navigate(href ?? currentUrl, 'push', undefined, undefined, source)"
    @save-selected="saveSelectedForLater"
    @toggle-read-later="(event, gallery) => toggleReadLater(event.currentTarget, gallery)"
    @open-actions="openCardActionSheet"
  />
</template>
