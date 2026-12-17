<script setup lang="ts">
import { ArrowLeft, ExternalLink, LibraryBig, Menu, Moon, RefreshCw, Search, Sun } from "@lucide/vue";
import { useMediaQuery } from "@vueuse/core";
import { storeToRefs } from "pinia";
import { computed, shallowRef, useTemplateRef, watch } from "vue";
import type { CompleteTags, SiteNavigationItem } from "@better-eh/core";
import type { useAppRouting } from "../composables/useAppRouting";
import type { useGallerySearch } from "../composables/useGallerySearch";
import { t } from "../i18n";
import { usePreferencesStore } from "../stores/preferences";
import { isPrimaryClick } from "../utils/is-primary-click";
import Button from "./base/Button.vue";
import BookmarkButton from "./BookmarkButton.vue";
import GallerySearchPanel from "./GallerySearchPanel.vue";
import SiteMenu from "./SiteMenu.vue";
import SiteNavLinks from "./SiteNavLinks.vue";

const props = defineProps<{
  /**
   * 站点链接以及返回和刷新动作。
   */
  routing: Pick<
    ReturnType<typeof useAppRouting>,
    "home" | "back" | "nativeHref" | "navigationItems" | "activeUrl" | "goBack" | "refreshPage"
  >;
  /**
   * 当前查询和搜索面板操作。
   */
  searchPanel: Pick<
    ReturnType<typeof useGallerySearch>,
    | "search"
    | "conditions"
    | "appliedQuery"
    | "searchOpen"
    | "openSearch"
    | "closeSearch"
    | "loadTags"
    | "submitSearch"
    | "filters"
    | "initialFilters"
    | "optional"
  >;
  /**
   * 当前站点可选的远程标签补全方法。
   */
  completeTags?: CompleteTags;
  /**
   * 阅读器收起工具栏时，同时隐藏顶部和侧边导航。
   */
  visible: boolean;
  /**
   * 当前窗口是否使用桌面导航。
   */
  desktop: boolean;
  /**
   * 当前是否进入阅读器。
   */
  isReader: boolean;
  /**
   * 阅读器标题，普通页面没有此项。
   */
  readerTitle?: string;
  /**
   * 是否有换页或连续加载正在进行。
   */
  busy: boolean;
  /**
   * 当前是否禁止刷新。
   */
  refreshBlocked: boolean;
  /**
   * 是否正在刷新当前页面或本地阅读库。
   */
  refreshing: boolean;
  /**
   * 是否正在打开原站。
   */
  openingNative?: boolean;
  /**
   * 当前页面是否有可加入稍后阅读的画廊。
   */
  canBookmark: boolean;
  /**
   * 当前画廊是否已加入稍后阅读。
   */
  savedForLater: boolean;
  /**
   * 阅读库忙时禁止重复操作。
   */
  bookmarksBusy: boolean;
}>();
const emit = defineEmits<{
  /**
   * 交给根组件处理普通站内点击。
   */
  navigate: [event: MouseEvent, href: string];
  /**
   * 切换当前画廊的稍后阅读状态。
   */
  toggleBookmark: [event: MouseEvent];
}>();
const { search, conditions, appliedQuery, searchOpen, openSearch, closeSearch, loadTags, submitSearch } =
  props.searchPanel;
const { home, nativeHref, navigationItems, activeUrl, back, goBack, refreshPage } = props.routing;
const menuOpen = shallowRef(false);
const smallReaderHeader = useMediaQuery("(max-width: 480px)");
const wideReader = computed(() => props.desktop && props.isReader);
const compactSearch = computed(() => !props.desktop);

function closeSiteMenu(): void {
  menuOpen.value = false;
}

function selectSection(event: MouseEvent, item: SiteNavigationItem): void {
  if (!isPrimaryClick(event)) {
    return;
  }
  closeSiteMenu();
  if (!item.native) {
    emit("navigate", event, item.href);
  }
}

watch([() => props.isReader, () => props.desktop], closeSiteMenu);

const preferences = usePreferencesStore();
const { theme, readerFit } = storeToRefs(preferences);
const searchToggle = useTemplateRef("searchToggle");
const brand = useTemplateRef("brand");
const readerActionsTarget = useTemplateRef("readerActionsTarget");
const readerToolsTarget = useTemplateRef("readerToolsTarget");
defineExpose({
  searchIcon: () => searchToggle.value?.element?.querySelector("svg") ?? undefined,
  focusSearchToggle: () => searchToggle.value?.focus({ preventScroll: true }),
  focusNavigation: () => (searchToggle.value ?? brand.value)?.focus({ preventScroll: true }),
});
</script>

<template>
  <header v-show="visible" id="better-eh-masthead" class="masthead">
    <div
      class="shell header-inner"
      :inert="!compactSearch && searchOpen"
      :class="{
        'header-with-back': back,
        'header-compact-search': compactSearch,
        'reader-header': wideReader,
        invisible: !compactSearch && searchOpen,
      }"
    >
      <div class="header-brand">
        <Button
          appearance="icon"
          v-if="navigationItems.length"
          class="site-nav-toggle"
          :label="t('navigation.header.openMenu')"
          aria-haspopup="dialog"
          aria-controls="better-eh-site-menu"
          :aria-expanded="menuOpen"
          @click="menuOpen = true"
          :icon="Menu"
          :icon-size="21"
        />
        <a
          ref="brand"
          class="brand"
          :href="home"
          :aria-label="t('navigation.header.home')"
          @click="emit('navigate', $event, home)"
        >
          <span class="brand-symbol"><LibraryBig :size="19" /></span>
          <strong v-if="!isReader">Better EH</strong>
        </a>
        <Button
          appearance="icon"
          :icon="ArrowLeft"
          :icon-size="21"
          v-if="back"
          class="header-back"
          :href="back.href"
          :label="back.label"
          tooltip
          @click="goBack($event)"
        />
        <Button
          appearance="icon"
          :icon="Search"
          :icon-size="20"
          v-if="compactSearch && (isReader || back)"
          ref="searchToggle"
          :label="t('navigation.header.search')"
          tooltip
          aria-haspopup="dialog"
          :aria-controls="searchOpen ? 'better-eh-gallery-search' : undefined"
          :aria-expanded="searchOpen"
          @click="openSearch()"
        />
        <p v-if="isReader" class="reader-header-title" :title="readerTitle">{{ readerTitle }}</p>
      </div>
      <Button
        appearance="plain"
        v-if="!compactSearch || (!isReader && !back)"
        ref="searchToggle"
        class="search-form flex min-h-[44px] w-full items-center gap-[10px] rounded-[12px] text-left"
        :label="t('navigation.header.search')"
        aria-haspopup="dialog"
        :aria-controls="searchOpen ? 'better-eh-gallery-search' : undefined"
        :aria-expanded="searchOpen"
        @click="openSearch()"
      >
        <Search :size="18" class="shrink-0 text-muted" aria-hidden="true" />
        <span class="truncate" :class="{ 'text-muted': !search }">{{ search || t("navigation.header.search") }}</span>
      </Button>
      <div class="header-actions flex items-center gap-2">
        <div v-if="isReader" v-show="wideReader" ref="readerActionsTarget" class="reader-header-actions"></div>
        <Teleport :to="readerToolsTarget" :disabled="!isReader || !smallReaderHeader || !readerToolsTarget">
          <div class="header-tools flex items-center">
            <Button
              appearance="icon"
              :label="t('navigation.header.refresh')"
              tooltip
              :disabled="refreshBlocked"
              @click="refreshPage()"
              :loading="refreshing"
              :icon="RefreshCw"
              :icon-size="18"
            />
            <Button
              appearance="icon"
              class="theme-button"
              :label="theme === 'dark' ? t('navigation.header.lightMode') : t('navigation.header.darkMode')"
              @click="preferences.toggleTheme"
              :icon="theme !== 'dark' ? Moon : Sun"
              :icon-size="19"
            />
            <Button
              appearance="icon"
              :loading="openingNative"
              :icon="ExternalLink"
              :icon-size="18"
              v-if="nativeHref"
              class="native-button"
              :href="nativeHref"
              :label="t('navigation.header.openOriginal')"
              tooltip
            />
          </div>
        </Teleport>
      </div>
    </div>
    <GallerySearchPanel
      v-if="searchOpen"
      v-model:conditions="conditions"
      :has-applied-query="Boolean(appliedQuery)"
      :optional="searchPanel.optional"
      :filters="searchPanel.filters ? searchPanel.initialFilters() : undefined"
      :desktop="!compactSearch"
      :complete-tags="completeTags"
      @close="closeSearch"
      @load-tags="loadTags"
      @search="submitSearch"
    />

    <div v-if="isReader" v-show="!wideReader" class="shell reader-controls">
      <div v-show="smallReaderHeader" ref="readerToolsTarget" class="reader-controls-tools"></div>
      <Teleport :to="readerActionsTarget" :disabled="!wideReader || !readerActionsTarget">
        <div class="reading-actions">
          <BookmarkButton
            v-if="canBookmark"
            compact
            :saved="savedForLater"
            :busy="bookmarksBusy"
            @toggle="emit('toggleBookmark', $event)"
          />
          <Button
            appearance="compact"
            class="library-action"
            @click="preferences.toggleReaderFit"
            :text="readerFit === 'screen' ? t('reader.display.fitWidth') : t('reader.display.fitScreen')"
          />
        </div>
      </Teleport>
    </div>
    <div v-if="busy" class="progress-bar" role="progressbar" :aria-label="t('common.page.loading')" />
  </header>

  <aside v-if="navigationItems.length" v-show="visible" class="site-sidebar">
    <SiteNavLinks :items="navigationItems" :current-url="activeUrl" @select="selectSection" />
  </aside>

  <SiteMenu
    v-if="navigationItems.length"
    :open="menuOpen"
    :items="navigationItems"
    :current-url="activeUrl"
    @close="closeSiteMenu"
    @select="selectSection"
  />
</template>
