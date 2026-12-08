<script setup lang="ts">
import TagsPanel from "../components/TagsPanel.vue";
import { usePageContent } from "../composables/usePageContent";

const { props, openLink } = usePageContent();
const { page, currentUrl, commitTagChange } = props.navigation;
</script>

<template>
  <TagsPanel
    v-if="page.kind === 'tags'"
    :key="currentUrl"
    :page="page"
    :commit="commitTagChange"
    @navigate="openLink"
  />
</template>
