<script setup lang="ts">
import { usePageContent } from "../composables/usePageContent";
import { librarySections, libraryUrl } from "../utils/reading-library-route";

const { props, openLink } = usePageContent();
const { page } = props.navigation;
const { home } = props.routing;
</script>

<template>
  <section class="notice">
    <h1>{{ page.title }}</h1>
    <p>你仍可从浏览历史或稍后阅读打开已缓存的画廊和阅读页。</p>
    <div class="flex flex-wrap gap-2">
      <a
        v-for="(label, section) in librarySections"
        :key="section"
        class="pill"
        :href="libraryUrl(home, section)"
        @click="openLink($event, libraryUrl(home, section))"
      >
        {{ label }}
      </a>
    </div>
  </section>
</template>
