<script setup lang="ts">
import { storeToRefs } from "pinia";
import GalleryDetail from "../components/GalleryDetail.vue";
import { usePageContent } from "../composables/usePageContent";
import { t } from "../i18n";
import { useMessageStore } from "../stores/message";
import { useReadingLibraryStore } from "../stores/reading-library";

const { props, openLink } = usePageContent();
const { page, updateGalleryFavorite, loadGalleryComments, refreshGalleryComments, loadGalleryCommentTotal } =
  props.navigation;
const { galleryReadHref, openCommentLink, startGalleryReading } = props.routing;
const { readingGallery, galleryProgress, savedForLater, toggleReadLater } = props.library;
const { tagSearch, uploaderTag, openTagSearch } = props.gallerySearch;
const library = useReadingLibraryStore();
const messages = useMessageStore();
const { bookmarksBusy } = storeToRefs(library);
async function resetProgress() {
  const gallery = readingGallery.value;
  const href = galleryReadHref.value;
  if (!gallery || !href) {
    return;
  }
  const result = await library.changeLibrary({ type: "visit", gallery, progress: { href, index: 1 } });
  if (result && library.progressByGalleryHref[gallery.href]?.index === 1) {
    messages.success(t("gallery.reading.resetDone"));
  } else {
    messages.error(t("gallery.reading.resetFailed"));
  }
}
</script>

<template>
  <GalleryDetail
    v-if="page.kind === 'gallery'"
    :page="page"
    :gallery-progress="galleryProgress"
    :gallery-read-href="galleryReadHref"
    :saved-for-later="savedForLater"
    :bookmarks-busy="bookmarksBusy"
    :active-tag="tagSearch?.tag"
    :uploader-tag="uploaderTag"
    :active="props.active"
    :update-favorite="updateGalleryFavorite"
    :load-comments="loadGalleryComments"
    :refresh-comments="refreshGalleryComments"
    :load-comment-total="loadGalleryCommentTotal"
    @navigate="openLink"
    @open-comment-link="openCommentLink"
    @start-reading="startGalleryReading"
    @toggle-bookmark="toggleReadLater($event.currentTarget, readingGallery)"
    @tag="openTagSearch"
    @reset-progress="resetProgress"
  />
</template>
