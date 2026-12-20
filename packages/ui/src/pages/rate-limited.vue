<script setup lang="ts">
import type { RateLimit } from "@better-eh/core";
import Button from "../components/base/Button.vue";
import Message from "../components/base/Message.vue";
import RateLimitNotice from "../components/RateLimitNotice.vue";
import { usePageContent } from "../composables/usePageContent";
import { t } from "../i18n";
import { librarySections, libraryUrl } from "../utils/reading-library-route";

defineProps<{
  /**
   * 首屏限流响应提供的重试时间。
   */
  limit: RateLimit;
}>();
const { props, openLink } = usePageContent();
const { home, refreshPage } = props.routing;
const { pending, failure, retryNavigation } = props.navigation;
</script>

<template>
  <Message as="section" variant="notice" class="mx-auto grid max-w-[680px] gap-3">
    <RateLimitNotice
      :limit="limit"
      :busy="Boolean(pending)"
      @retry="failure?.rateLimit ? retryNavigation() : refreshPage()"
    />
    <p class="border-t border-line pt-3 text-[15px]">{{ t("navigation.limit.help") }}</p>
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
