<script setup lang="ts">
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
  loadReaderThumbnails,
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
  brokenImages,
  imageRetryErrors,
  retryingImages,
  markBroken,
  rememberImage,
  retryImage,
  loadOriginalImage,
} = props.readerUi;
</script>

<template>
  <ReaderPages
    v-if="activeReader"
    :key="readerRevision"
    ref="readerPages"
    :title="activeReader.title"
    :frames="readerFrames"
    :viewport="props.viewport"
    :preserve-edge-position="props.preserveEdgePosition"
    :active="props.active"
    :load-thumbnails="loadReaderThumbnails"
    :load-reader-image="props.loadReaderImage"
    :scroll-top="scrollY"
    :track-position="!pending && !restoringReader"
    :returning-to-top="returningToTop"
    :pages-ahead="readerPagesAhead"
    :pages-behind="readerPagesBehind"
    :preload-paused="readerProgressDragging"
    :buffer="readerBuffer"
    :busy="props.busy"
    :broken-images="brokenImages"
    :image-retry-errors="imageRetryErrors"
    :retrying-images="retryingImages"
    :load-previous-failure="loadPreviousFailure"
    :native-link="props.nativeLink"
    @retry-previous="retryLoadMore('previous')"
    @image-error="markBroken"
    @image-load="rememberImage"
    @retry-image="retryImage"
    @load-original-image="loadOriginalImage"
    @show-page="showReaderFrame"
  />
</template>
