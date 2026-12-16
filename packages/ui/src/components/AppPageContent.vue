<script setup lang="ts">
import { storeToRefs } from "pinia";
import { computed, provide } from "vue";
import { RouterView } from "vue-router";
import { pageContentKey } from "../routing/pageContentKey";
import type { PageContentProps } from "../routing/types/page-content";
import { useReadingLibraryStore } from "../stores/reading-library";
import Button from "./base/Button.vue";
import Message from "./base/Message.vue";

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
  <Message
    as="div"
    type="error"
    v-if="failure && !readerSeekFailure"
    variant="notice"
    class="flex flex-wrap items-center gap-3"
  >
    <span class="grow">{{ failure.message }}</span>
    <Button appearance="compact" @click="retryNavigation" text="重试" />
    <Button appearance="compact" v-if="nativeLink" :href="nativeLink(failure.url)" text="打开原站" />
  </Message>
  <Message v-if="(page.kind === 'catalog' || readingGallery) && libraryError" variant="notice" :text="libraryError" />
  <RouterView />
</template>
