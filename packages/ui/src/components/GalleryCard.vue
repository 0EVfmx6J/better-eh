<script setup lang="ts">
import { Image, Star } from "@lucide/vue";
import { computed, shallowRef } from "vue";
import { t, formatDate, siteText } from "../i18n";
import { usePreferencesStore } from "../stores/preferences";
import BookCacheButton from "./BookCacheButton.vue";
import DeviceSourceIcon from "./DeviceSourceIcon.vue";
import GalleryCover from "./GalleryCover.vue";
import GalleryMoreButton from "./GalleryMoreButton.vue";
import ReadLaterCover from "./ReadLaterCover.vue";
import type { GalleryCardItem } from "./types/gallery-card";

const props = defineProps<{
  /**
   * 当前卡片的画廊及阅读进度。
   */
  item: GalleryCardItem;
  /**
   * 有分组标题时卡片标题下移一级。
   */
  grouped: boolean;
  /**
   * 多选期间暂停普通导航和快捷操作。
   */
  selecting: boolean;
  /**
   * 是否选中了当前画廊。
   */
  selected: boolean;
  /**
   * 操作进行中时锁定复选框。
   */
  selectionBusy: boolean;
  /**
   * 宽屏直接显示快捷操作，窄屏通过菜单展开。
   */
  desktop: boolean;
  /**
   * 当前画廊的操作面板是否打开。
   */
  expanded: boolean;
}>();
const emit = defineEmits<{
  /**
   * 用户点击画廊链接。
   */
  navigate: [event: MouseEvent];
  /**
   * 请求显示当前卡片的操作。
   */
  openActions: [event: MouseEvent];
  /**
   * 用户改变复选框状态。
   */
  select: [event: Event];
}>();
const preferences = usePreferencesStore();
const failedFlag = shallowRef<string>();
const pageCount = computed(() => {
  const { progressIndex, pages } = props.item;
  if (preferences.options.finished && pages && progressIndex === pages) {
    return t("catalog.card.finished", { count: pages });
  }
  if (progressIndex) {
    return pages >= progressIndex
      ? t("catalog.card.progress", { index: progressIndex, count: pages })
      : t("common.page.number", { page: progressIndex });
  }
  return pages ? t("common.page.count", { count: pages }) : "";
});
</script>

<template>
  <article
    class="gallery-card"
    :class="{ 'is-selected': selecting && selected }"
    :data-gallery-href="item.href"
    role="listitem"
  >
    <label v-if="selecting" class="card-selector">
      <input
        type="checkbox"
        :aria-label="t('common.selection.item', { name: item.title })"
        :checked="selected"
        :disabled="selectionBusy"
        @change="emit('select', $event)"
      />
    </label>
    <!-- 切换多选时只移除链接目标，复用已解码的封面。 -->
    <a class="card-link" :href="selecting ? undefined : item.href" @click="!selecting && emit('navigate', $event)">
      <div class="poster">
        <GalleryCover v-if="item.cover" :image="item.cover" lazy />
        <ReadLaterCover v-else-if="item.recoverCover" :href="item.href" />
        <Image v-else :size="24" class="muted" aria-hidden="true" />
        <DeviceSourceIcon v-if="item.sourceDevice" class="card-device-source" :device="item.sourceDevice" />
        <span v-if="pageCount" class="page-count">{{ pageCount }}</span>
      </div>
      <div class="card-meta">
        <div v-if="item.highlightedTags?.length" class="card-tags">
          <span
            v-for="tag in item.highlightedTags"
            :key="tag.key ?? tag.label"
            :title="tag.key ?? tag.label"
            :style="{ color: tag.color, backgroundColor: tag.backgroundColor }"
          >
            {{ tag.label }}
          </span>
        </div>
        <div v-if="item.category || item.stars !== undefined" class="card-category category">
          <span class="truncate">{{ item.category }}</span>
          <span
            v-if="item.stars !== undefined"
            class="card-stars"
            :style="{ opacity: item.starOpacity }"
            role="img"
            :aria-label="t('catalog.card.rating', { stars: item.stars })"
            :title="`${item.stars} / 5`"
          >
            <Star
              v-for="index in 5"
              :key="index"
              :size="13"
              fill="currentColor"
              :class="{ 'star-empty': index > item.stars }"
            />
            <Star
              v-if="item.stars % 1"
              :size="13"
              fill="currentColor"
              class="star-half"
              :style="{ left: Math.floor(item.stars) * 20 + '%' }"
            />
          </span>
        </div>
        <component :is="grouped ? 'h3' : 'h2'" class="card-title">
          <span
            v-if="item.languageFlag"
            class="card-language"
            role="img"
            :aria-label="siteText(item.languageFlag.label)"
            :title="siteText(item.languageFlag.label)"
          >
            <img
              v-if="failedFlag !== item.languageFlag.src"
              :src="item.languageFlag.src"
              alt=""
              @error="failedFlag = item.languageFlag.src"
            />
            <span v-else>{{ siteText(item.languageFlag.label)[0] }}</span>
          </span>
          <span
            v-if="item.fresh"
            class="mr-[5px] rounded-[5px] bg-ink px-[6px] py-[2px] align-middle text-[12px] font-medium text-surface"
            >{{ t("catalog.card.new") }}</span>{{ item.title }}
        </component>
        <time v-if="item.recordedAt !== undefined" class="posted" :datetime="new Date(item.recordedAt).toISOString()">
          {{ formatDate(item.recordedAt) }}
        </time>
        <p v-else-if="item.posted" class="posted">{{ item.posted }}</p>
      </div>
    </a>
    <div v-if="$slots.default" v-show="!selecting" class="card-quick-action">
      <template v-if="desktop">
        <slot />
        <BookCacheButton :gallery="item" placement="card" />
      </template>
      <GalleryMoreButton v-else :title="item.title" :expanded="expanded" @click="emit('openActions', $event)" />
    </div>
  </article>
</template>
