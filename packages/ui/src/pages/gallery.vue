<script setup lang="ts">
import { ArrowRight, RotateCcw } from "@lucide/vue";
import { storeToRefs } from "pinia";
import { computed, useId } from "vue";
import type { GalleryPage, GalleryTag } from "@better-eh/core";
import Button from "../components/base/Button.vue";
import BookCacheButton from "../components/BookCacheButton.vue";
import BookCacheProgress from "../components/BookCacheProgress.vue";
import BookmarkButton from "../components/BookmarkButton.vue";
import GalleryComments from "../components/GalleryComments.vue";
import GalleryCover from "../components/GalleryCover.vue";
import GalleryFavoriteButton from "../components/GalleryFavoriteButton.vue";
import GalleryThumbnails from "../components/GalleryThumbnails.vue";
import RebuildBookButton from "../components/RebuildBookButton.vue";
import { provideGalleryResizePosition } from "../composables/provideGalleryResizePosition";
import { usePageContent } from "../composables/usePageContent";
import { t } from "../i18n";
import { useMessageStore } from "../stores/message";
import { useReadingLibraryStore } from "../stores/reading-library";
import { useTagDirectoryStore } from "../stores/tag-directory";

const props = defineProps<{
  /**
   * 当前画廊详情。
   */
  page: GalleryPage;
}>();
const { props: context, openLink } = usePageContent();
const { updateGalleryFavorite, loadGalleryComments, refreshGalleryComments, loadGalleryCommentTotal } =
  context.navigation;
const { galleryReadHref, openCommentLink, startGalleryReading } = context.routing;
const { readingGallery, galleryProgress, savedForLater, toggleReadLater } = context.library;
const { tagSearch, uploaderTag, openTagSearch } = context.gallerySearch;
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

const tags = useTagDirectoryStore();
const thumbnailsHeading = useId();
provideGalleryResizePosition();

const metadata = computed(() => {
  const gallery = props.page;
  return [
    { label: t("gallery.metadata.language"), value: gallery.language },
    { label: t("gallery.metadata.uploader"), value: gallery.uploader, tag: uploaderTag.value },
    { label: t("gallery.metadata.rating"), value: gallery.rating },
    { label: t("gallery.metadata.posted"), value: gallery.posted },
  ].filter((item) => item.value);
});

function tagLink(tag: GalleryTag) {
  const hasMenu = tag.href && tag.searchTerm;
  return {
    href: tag.href,
    title: tag.key ?? tag.searchTerm ?? tag.label,
    "aria-haspopup": hasMenu ? "dialog" : undefined,
    "aria-expanded": hasMenu ? tagSearch.value?.tag === tag : undefined,
    "aria-controls": tagSearch.value?.tag === tag ? "gallery-tag-search" : undefined,
    onClick: (event: MouseEvent) => openTagSearch(event, tag),
  } as const;
}

const tagGroupLabels = computed(
  () =>
    new Map([
      ["language", t("gallery.metadata.language")],
      ["parody", t("gallery.tags.parody")],
      ["character", t("gallery.tags.character")],
      ["group", t("gallery.tags.group")],
      ["artist", t("gallery.tags.artist")],
      ["category", t("gallery.tags.category")],
      ["tag", t("gallery.metadata.tags")],
      ["cosplayer", t("gallery.tags.cosplayer")],
      ["female", t("gallery.tags.female")],
      ["male", t("gallery.tags.male")],
      ["mixed", t("gallery.tags.mixed")],
      ["other", t("gallery.tags.other")],
      ["location", t("gallery.tags.location")],
      ["reclass", t("gallery.tags.reclass")],
      ["misc", t("gallery.tags.misc")],
    ]),
);
const galleryTagGroups = computed(() => {
  const gallery = props.page;
  const groups = new Map<string | undefined, GalleryTag[]>();
  for (const tag of gallery.tags) {
    const tags = groups.get(tag.namespace);
    if (tags) {
      tags.push(tag);
    } else {
      groups.set(tag.namespace, [tag]);
    }
  }
  return Array.from(groups, ([namespace, tags]) => ({
    namespace,
    label: namespace ? (tagGroupLabels.value.get(namespace) ?? namespace) : t("gallery.tags.uncategorized"),
    tags,
  }));
});
</script>

<template>
  <section class="detail" :class="{ 'detail-with-cover': page.cover }">
    <div class="detail-copy">
      <p class="category">
        {{ page.category
        }}<span v-if="page.pages"
          >{{ page.category ? " / " : "" }}{{ t("common.page.count", { count: page.pages }) }}</span
        >
      </p>
      <h1>{{ page.title }}</h1>
      <p v-if="page.subtitle && page.subtitle !== page.title" class="subtitle">{{ page.subtitle }}</p>
      <dl v-if="metadata.length" class="details-grid">
        <div v-for="item in metadata" :key="item.label">
          <dt>{{ item.label }}</dt>
          <dd>
            <Button v-if="item.tag" appearance="plain" v-bind="tagLink(item.tag)" :text="item.value" />
            <template v-else>{{ item.value }}</template>
          </dd>
        </div>
      </dl>
    </div>
    <div class="detail-media">
      <div v-if="page.cover" class="detail-cover"><GalleryCover :image="page.cover" :gallery-href="page.href" /></div>
      <div class="reading-actions detail-actions">
        <div v-if="galleryReadHref || galleryProgress" class="detail-reading">
          <Button
            v-if="galleryProgress"
            variant="primary"
            :href="galleryProgress.href"
            @click="openLink($event, galleryProgress.href)"
          >
            {{ t("gallery.reading.resumeFrom", { page: galleryProgress.index }) }}
            <ArrowRight :size="17" aria-hidden="true" />
          </Button>
          <Button
            :variant="galleryProgress ? 'secondary' : 'primary'"
            :href="galleryReadHref"
            @click="startGalleryReading($event)"
          >
            {{ galleryProgress ? t("gallery.reading.fromStart") : t("gallery.reading.read") }}
            <ArrowRight :size="17" aria-hidden="true" />
          </Button>
        </div>
        <div class="detail-tools">
          <BookmarkButton
            :saved="savedForLater"
            :busy="bookmarksBusy"
            @toggle="toggleReadLater($event.currentTarget, readingGallery)"
          />
          <BookCacheButton :gallery="page" placement="detail" />
          <GalleryFavoriteButton
            v-if="page.favorite || page.favoriteNeedsRefresh"
            :key="page.href"
            :page="page"
            :favorite="page.favorite"
            :update-favorite="updateGalleryFavorite"
          />
        </div>
        <Button
          v-if="galleryReadHref && galleryProgress && galleryProgress.index === page.pages"
          appearance="plain"
          class="progress-reset"
          :icon="RotateCcw"
          :icon-size="16"
          :text="t('gallery.reading.reset')"
          @click="resetProgress()"
        />
        <BookCacheProgress :href="page.href">
          <RebuildBookButton v-if="readingGallery" :key="readingGallery.href" :gallery="readingGallery" />
        </BookCacheProgress>
      </div>
    </div>
    <dl v-if="galleryTagGroups.length" class="detail-tag-groups" :aria-label="t('gallery.tags.title')">
      <div v-for="group in galleryTagGroups" :key="group.namespace ?? ''" class="detail-tag-group">
        <dt>{{ group.label }}</dt>
        <dd>
          <component
            :is="tag.href ? Button : 'span'"
            :appearance="tag.href ? 'compact' : undefined"
            v-for="tag in group.tags"
            :key="tag.key ?? tag.href ?? tag.label"
            :class="{ pill: !tag.href }"
            v-bind="tagLink(tag)"
          >
            {{ (tag.key && tags.translate?.(tag.key)) || tag.label }}
          </component>
        </dd>
      </div>
    </dl>
  </section>
  <div class="section-title flex items-center justify-between gap-2">
    <div class="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
      <h2 :id="thumbnailsHeading">{{ t("gallery.thumbnails.title") }}</h2>
      <span v-if="page.thumbnails.length" class="count whitespace-nowrap">
        {{ t("common.page.range", { first: page.thumbnails[0]?.index, last: page.thumbnails.at(-1)?.index }) }}
      </span>
    </div>
    <GalleryComments
      :key="page.href"
      :gallery-href="page.href"
      :comments="page.comments"
      :active="context.active"
      :load-comments="loadGalleryComments"
      :refresh-comments="refreshGalleryComments"
      :load-comment-total="loadGalleryCommentTotal"
      @navigate="openCommentLink"
    />
  </div>
  <GalleryThumbnails
    v-if="page.thumbnails.length"
    :key="page.href"
    :page="page"
    :heading="thumbnailsHeading"
    @navigate="openLink"
  />
  <p v-else class="empty">{{ t("gallery.thumbnails.empty") }}</p>
</template>
