<script setup lang="ts">
import { ArrowRight, RotateCcw } from "@lucide/vue";
import { computed, useId } from "vue";
import type {
  GalleryComments as Comments,
  GalleryFavorite,
  GalleryPage,
  GalleryTag,
  ReadingProgress,
} from "@better-eh/core";
import { provideGalleryResizePosition } from "../composables/provideGalleryResizePosition";
import { t } from "../i18n";
import { useTagDirectoryStore } from "../stores/tag-directory";
import Button from "./base/Button.vue";
import BookCacheButton from "./BookCacheButton.vue";
import BookCacheProgress from "./BookCacheProgress.vue";
import BookmarkButton from "./BookmarkButton.vue";
import GalleryComments from "./GalleryComments.vue";
import GalleryCover from "./GalleryCover.vue";
import GalleryFavoriteButton from "./GalleryFavoriteButton.vue";
import GalleryThumbnails from "./GalleryThumbnails.vue";

const props = defineProps<{
  /**
   * 解析后的页面数据。
   */
  page: GalleryPage;
  /**
   * 这本画廊可以续读的位置。
   */
  galleryProgress?: ReadingProgress;
  /**
   * 从这本画廊开头进入阅读器的地址。
   */
  galleryReadHref?: string;
  /**
   * 当前画廊是否已经在本地稍后阅读列表中。
   */
  savedForLater: boolean;
  /**
   * 本地书签正在写入，阻止重复提交。
   */
  bookmarksBusy: boolean;
  /**
   * 当前用于打开快捷搜索的画廊标签。
   */
  activeTag?: GalleryTag;
  /**
   * 当前站点支持按上传者搜索时，复用标签的快捷菜单。
   */
  uploaderTag?: GalleryTag;
  /**
   * 组件目前可见，可以加载或响应操作。
   */
  active: boolean;
  /**
   * 交给上层提交收藏，并返回站点确认的最新状态。
   */
  updateFavorite: (gallery: GalleryPage) => Promise<GalleryFavorite>;
  /**
   * 读取画廊评论，可指定是否绕过缓存。
   */
  loadComments: (href: string, signal: AbortSignal, refresh: boolean) => Promise<Comments>;
  /**
   * 强制重新读取当前画廊的评论。
   */
  refreshComments: (href: string, signal: AbortSignal) => Promise<Comments>;
  /**
   * 只查询评论总数，用于更新按钮计数。
   */
  loadCommentTotal?: (href: string, signal: AbortSignal) => Promise<number | undefined>;
}>();
const tags = useTagDirectoryStore();
const thumbnailsHeading = useId();
provideGalleryResizePosition();

const emit = defineEmits<{
  /**
   * 把用户点到的地址及原始事件交给站内导航。
   */
  navigate: [event: MouseEvent, href: string];
  /**
   * 由上层判断评论里的链接是否支持站内打开。
   */
  openCommentLink: [event: MouseEvent, href: string];
  /**
   * 用户从画廊详情发起的阅读操作。
   */
  startReading: [event: MouseEvent];
  /**
   * 请求切换当前画廊的稍后阅读状态。
   */
  toggleBookmark: [event: MouseEvent];
  /**
   * 当前选中或正在编辑的站点标签。
   */
  tag: [event: MouseEvent, tag: GalleryTag];
  /**
   * 从已读完恢复到第一张。
   */
  resetProgress: [];
}>();
const metadata = computed(() => {
  const gallery = props.page;
  return [
    { label: t("gallery.metadata.language"), value: gallery.language },
    { label: t("gallery.metadata.uploader"), value: gallery.uploader, tag: props.uploaderTag },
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
    "aria-expanded": hasMenu ? props.activeTag === tag : undefined,
    "aria-controls": props.activeTag === tag ? "gallery-tag-search" : undefined,
    onClick: (event: MouseEvent) => emit("tag", event, tag),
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
            @click="emit('navigate', $event, galleryProgress.href)"
          >
            {{ t("gallery.reading.resumeFrom", { page: galleryProgress.index }) }}
            <ArrowRight :size="17" aria-hidden="true" />
          </Button>
          <Button
            :variant="galleryProgress ? 'secondary' : 'primary'"
            :href="galleryReadHref"
            @click="emit('startReading', $event)"
          >
            {{ galleryProgress ? t("gallery.reading.fromStart") : t("gallery.reading.read") }}
            <ArrowRight :size="17" aria-hidden="true" />
          </Button>
        </div>
        <div class="detail-tools">
          <BookmarkButton :saved="savedForLater" :busy="bookmarksBusy" @toggle="emit('toggleBookmark', $event)" />
          <BookCacheButton :gallery="page" placement="detail" />
          <GalleryFavoriteButton
            v-if="page.favorite || page.favoriteNeedsRefresh"
            :key="page.href"
            :page="page"
            :favorite="page.favorite"
            :update-favorite="updateFavorite"
          />
        </div>
        <Button
          v-if="galleryReadHref && galleryProgress && galleryProgress.index === page.pages"
          appearance="plain"
          class="progress-reset"
          :icon="RotateCcw"
          :icon-size="16"
          :text="t('gallery.reading.reset')"
          @click="emit('resetProgress')"
        />
        <BookCacheProgress :href="page.href" />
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
      :active="active"
      :load-comments="loadComments"
      :refresh-comments="refreshComments"
      :load-comment-total="loadCommentTotal"
      @navigate="(event, href) => emit('openCommentLink', event, href)"
    />
  </div>
  <GalleryThumbnails
    v-if="page.thumbnails.length"
    :key="page.href"
    :page="page"
    :heading="thumbnailsHeading"
    @navigate="(event, href) => emit('navigate', event, href)"
  />
  <p v-else class="empty">{{ t("gallery.thumbnails.empty") }}</p>
</template>
