<script setup lang="ts">
import Button from "../components/base/Button.vue";
import Message from "../components/base/Message.vue";
import { usePageContent } from "../composables/usePageContent";
import { t } from "../i18n";
import { librarySections, libraryUrl } from "../utils/reading-library-route";

const { props, openLink } = usePageContent();
const { home } = props.routing;
</script>

<template>
  <Message as="section" variant="notice">
    <h1>{{ t("navigation.limit.title") }}</h1>
    <p>{{ t("navigation.limit.help") }}</p>
    <div class="flex flex-wrap gap-2">
      <Button
        appearance="compact"
        v-for="(label, section) in librarySections"
        :key="section"
        :href="libraryUrl(home, section)"
        @click="openLink($event, libraryUrl(home, section))"
        :text="t(label)"
      />
    </div>
  </Message>
</template>
