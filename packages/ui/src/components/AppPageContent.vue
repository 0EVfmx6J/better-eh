<script setup lang="ts">
import { storeToRefs } from "pinia";
import { computed, provide } from "vue";
import { RouterView } from "vue-router";
import { pageContentKey } from "../routing/pageContentKey";
import type { PageContentProps } from "../routing/types/page-content";
import { useReadingLibraryStore } from "../stores/reading-library";

const props = defineProps<PageContentProps>();
const emit = defineEmits<{
  /**
   * 将站内链接交给应用导航。
   */
  navigate: [event: MouseEvent, href: string];
}>();
const { page, failure, retryNavigation } = props.navigation;
const { readingGallery } = props.library;
const { readerSeekFailure } = props.readerUi;
const { sectionErrors } = storeToRefs(useReadingLibraryStore());
const libraryError = computed(() => sectionErrors.value.progress ?? sectionErrors.value.later);

provide(pageContentKey, { props, openLink: (event, href) => emit("navigate", event, href) });
</script>

<template>
  <div v-if="failure && !readerSeekFailure" class="notice flex flex-wrap items-center gap-3" role="alert">
    <span class="grow">{{ failure.message }}</span>
    <button type="button" class="pill" @click="retryNavigation">重试</button>
    <a v-if="nativeLink" class="pill" :href="nativeLink(failure.url)">打开原站</a>
  </div>
  <p v-if="(page.kind === 'catalog' || readingGallery) && libraryError" class="notice" role="status">
    {{ libraryError }}
  </p>
  <RouterView />
</template>
