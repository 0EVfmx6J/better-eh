<script setup lang="ts">
import { storeToRefs } from "pinia";
import GalleryDetail from "../components/GalleryDetail.vue";
import { usePageContent } from "../composables/usePageContent";
import { useReadingLibraryStore } from "../stores/reading-library";

const { props, openLink } = usePageContent();
const { page, updateGalleryFavorite, loadGalleryComments, refreshGalleryComments, loadGalleryCommentTotal } =
  props.navigation;
const { galleryReadHref, openCommentLink, startGalleryReading } = props.routing;
const { readingGallery, galleryProgress, savedForLater, toggleReadLater } = props.library;
const { tagSearch, uploaderTag, openTagSearch } = props.gallerySearch;
const { bookmarksBusy } = storeToRefs(useReadingLibraryStore());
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
  />
</template>
