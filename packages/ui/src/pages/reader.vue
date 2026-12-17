<script setup lang="ts">
import PagedReader from "../components/PagedReader.vue";
import ReaderPages from "../components/ReaderPages.vue";
import { usePageContent } from "../composables/usePageContent";

const { props } = usePageContent();
const {
  activeReader,
  readerPages,
  readerRevision,
  pending,
  restoringReader,
  loadPreviousFailure,
  retryLoadMore,
  showReaderFrame,
} = props.navigation;
const {
  readerFrames,
  scrollY,
  returningToTop,
  readerPagesAhead,
  readerPagesBehind,
  readerProgressDragging,
  readerBuffer,
} = props.readerUi;
</script>

<template>
  <PagedReader v-if="activeReader && props.readerUi.paged.value" ref="readerPages" :key="readerRevision" />
  <ReaderPages
    v-else-if="activeReader"
    :key="readerRevision"
    ref="readerPages"
    :title="activeReader.title"
    :frames="readerFrames"
    :active-position="props.readerUi.activeFramePosition.value"
    :viewport="props.viewport"
    :preserve-edge-position="props.preserveEdgePosition"
    :scroll-top="scrollY"
    :track-position="!pending && !restoringReader"
    :returning-to-top="returningToTop"
    :pages-ahead="readerPagesAhead"
    :pages-behind="readerPagesBehind"
    :preload-paused="readerProgressDragging || props.readerUi.visibility.value !== 'visible' || !props.active"
    :buffer="readerBuffer"
    :busy="props.busy"
    :load-previous-failure="loadPreviousFailure"
    @retry-previous="retryLoadMore('previous')"
    @show-page="showReaderFrame"
  />
</template>
