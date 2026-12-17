<script setup lang="ts">
import {
  ArrowUpRight,
  Bookmark,
  Compass,
  Cloud,
  Download,
  Eye,
  Flame,
  Heart,
  History,
  HardDriveDownload,
  House,
  Settings,
  SlidersHorizontal,
  Tags,
  Upload,
} from "@lucide/vue";
import type { Component } from "vue";
import type { SiteNavigationItem } from "@better-eh/core";
import { t, siteText } from "../i18n";

defineProps<{
  /**
   * 当前响应中已经解析出的条目。
   */
  items: SiteNavigationItem[];
  /**
   * 当前浏览中的页面地址，用来同步导航高亮。
   */
  currentUrl: URL;
}>();

const emit = defineEmits<{
  /**
   * 用户选中一个入口时将它交给上层处理。
   */
  select: [event: MouseEvent, item: SiteNavigationItem];
}>();

const icons: Record<string, Component> = {
  home: House,
  watched: Eye,
  popular: Flame,
  torrents: Download,
  favorites: Heart,
  settings: Settings,
  preferences: SlidersHorizontal,
  uploads: Upload,
  tags: Tags,
  history: History,
  books: HardDriveDownload,
  later: Bookmark,
  "sync-settings": Cloud,
};

function isCurrent(href: string, currentUrl: URL): boolean {
  const target = new URL(href);
  return (
    target.origin === currentUrl.origin &&
    target.pathname.replace(/\/$/, "") === currentUrl.pathname.replace(/\/$/, "") &&
    Array.from(target.searchParams).every(([key, value]) => (currentUrl.searchParams.get(key) ?? "") === value) &&
    (target.hash.startsWith("#better-eh-") || currentUrl.hash.startsWith("#better-eh-")
      ? target.hash === currentUrl.hash
      : true)
  );
}
</script>

<template>
  <nav class="site-nav grid gap-1" :aria-label="t('navigation.header.label')">
    <a
      v-for="item in items"
      :key="item.id"
      class="site-nav-link"
      :data-section="item.id"
      :href="item.href"
      :aria-current="isCurrent(item.href, currentUrl) ? 'page' : undefined"
      @click="emit('select', $event, item)"
    >
      <component :is="icons[item.id] ?? Compass" :size="18" aria-hidden="true" />
      <span>{{ siteText(item.label) }}</span>
      <ArrowUpRight v-if="item.native" class="site-nav-native opacity-[.72]" :size="14" aria-hidden="true" />
    </a>
  </nav>
</template>
