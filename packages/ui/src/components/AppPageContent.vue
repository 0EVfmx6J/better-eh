<script setup lang="ts">
import { storeToRefs } from "pinia";
import { computed, provide } from "vue";
import { RouterView } from "vue-router";
import { t } from "../i18n";
import { pageContentKey } from "../routing/pageContentKey";
import { pagePath } from "../routing/pagePath";
import type { PageContentProps } from "../routing/types/page-content";
import { useReadingLibraryStore } from "../stores/reading-library";
import Button from "./base/Button.vue";
import Message from "./base/Message.vue";
import RateLimitNotice from "./RateLimitNotice.vue";

const props = defineProps<PageContentProps>();
const emit = defineEmits<{
  /**
   * 将站内链接交给应用导航。
   */
  navigate: [event: MouseEvent, href: string];
}>();
const { page, currentUrl, failure, retryNavigation } = props.navigation;
const { readingGallery } = props.library;
const { readerSeekFailure } = props.readerUi;
const { sectionErrors } = storeToRefs(useReadingLibraryStore());
const libraryError = computed(() => sectionErrors.value.progress ?? sectionErrors.value.later);

/**
 * 站点数据先于内存路由切换，路径匹配后才把新数据交给对应的页面。
 */
const pageProps = computed(() => {
  const current = page.value;
  if (current.kind === "library") {
    return { section: current.section };
  }
  if (current.kind === "rate-limited") {
    return { limit: current.limit };
  }
  if (current.kind === "catalog" || current.kind === "gallery" || current.kind === "tags") {
    return { page: current };
  }
  return {};
});

provide(pageContentKey, { props, openLink: (event, href) => emit("navigate", event, href) });
</script>

<template>
  <Message
    as="div"
    type="error"
    v-if="failure && !readerSeekFailure && !(failure.rateLimit && page.kind === 'rate-limited')"
    variant="notice"
    class="flex flex-wrap items-center gap-3"
  >
    <RateLimitNotice v-if="failure.rateLimit?.retryAt" :limit="failure.rateLimit" inline @retry="retryNavigation" />
    <template v-else>
      <span class="grow">{{ failure.message }}</span>
      <Button appearance="compact" @click="retryNavigation" :text="t('common.action.retry')" />
    </template>
    <Button
      appearance="compact"
      v-if="nativeLink"
      :href="nativeLink(failure.url)"
      :text="t('navigation.header.openOriginal')"
    />
  </Message>
  <Message v-if="(page.kind === 'catalog' || readingGallery) && libraryError" variant="notice" :text="libraryError" />
  <RouterView v-slot="{ Component, route }">
    <component
      v-if="route.path === pagePath(page)"
      :is="Component"
      :key="page.kind === 'tags' ? currentUrl : route.path"
      v-bind="pageProps"
    />
  </RouterView>
</template>
