<script setup lang="ts">
import ReadingLibraryPage from "../../components/ReadingLibraryPage.vue";
import { usePageContent } from "../../composables/usePageContent";

const { props, openLink } = usePageContent();
const { page, pending } = props.navigation;
const { selectingGalleries, cardActionSheet, openCardActionSheet, requestRemoval, readAll } = props.library;
</script>

<template>
  <ReadingLibraryPage
    v-if="page.kind === 'library'"
    :key="page.section"
    v-model:selecting="selectingGalleries"
    :section="page.section"
    :starting-reading="Boolean(pending)"
    :desktop="props.desktop"
    :open-action-href="cardActionSheet?.gallery.href"
    @navigate="openLink"
    @open-actions="openCardActionSheet"
    @remove="(change, event, title) => requestRemoval(change, event.currentTarget, title)"
    @read-all="readAll"
  />
</template>
