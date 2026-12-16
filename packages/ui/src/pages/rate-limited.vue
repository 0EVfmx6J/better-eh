<script setup lang="ts">
import Button from "../components/base/Button.vue";
import Message from "../components/base/Message.vue";
import { usePageContent } from "../composables/usePageContent";
import { librarySections, libraryUrl } from "../utils/reading-library-route";

const { props, openLink } = usePageContent();
const { page } = props.navigation;
const { home } = props.routing;
</script>

<template>
  <Message as="section" variant="notice">
    <h1>{{ page.title }}</h1>
    <p>你仍可从浏览历史或稍后阅读打开已缓存的画廊和阅读页。</p>
    <div class="flex flex-wrap gap-2">
      <Button
        appearance="compact"
        v-for="(label, section) in librarySections"
        :key="section"
        :href="libraryUrl(home, section)"
        @click="openLink($event, libraryUrl(home, section))"
        :text="label"
      />
    </div>
  </Message>
</template>
