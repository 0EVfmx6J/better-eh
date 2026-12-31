<script setup lang="ts">
import { RefreshCcw } from "@lucide/vue";
import { computed, shallowRef } from "vue";
import type { ReadingGallery } from "@better-eh/core";
import { t } from "../i18n";
import { useBookCacheStore } from "../stores/book-cache";
import { useMessageStore } from "../stores/message";
import { isBookBusy } from "../utils/book-cache-status";
import Button from "./base/Button.vue";
import ConfirmationDialog from "./ConfirmationDialog.vue";

const props = defineProps<{
  /**
   * 详情页正在展示的画廊。
   */
  gallery: ReadingGallery;
}>();
const cache = useBookCacheStore();
const messages = useMessageStore();
const confirming = shallowRef(false);
const busy = computed(() => isBookBusy(cache.lookup(props.gallery.href)) || cache.removing === props.gallery.href);
const prompt = computed(() => {
  const scope = cache.serverScope;
  const target = scope ? t(`cache.rebuild.${scope}`) : t("cache.rebuild.local");
  return t("cache.rebuild.message", { title: props.gallery.title, target });
});

function rebuild() {
  if (!confirming.value) {
    return;
  }
  confirming.value = false;
  if (cache.rebuild(props.gallery)) {
    messages.success(t("cache.rebuild.queued"));
  } else {
    messages.error(t("cache.error.pauseFirst"));
  }
}
</script>

<template>
  <Button
    v-if="cache.available"
    class="mt-2 w-full"
    appearance="compact"
    :text="t('cache.rebuild.action')"
    :icon="RefreshCcw"
    :icon-size="15"
    aria-haspopup="dialog"
    :disabled="busy"
    @click="confirming = true"
  />
  <ConfirmationDialog
    v-if="confirming"
    :title="t('cache.rebuild.title')"
    :message="prompt"
    :confirm-label="t('cache.rebuild.action')"
    @confirm="rebuild"
    @cancel="confirming = false"
  />
</template>
