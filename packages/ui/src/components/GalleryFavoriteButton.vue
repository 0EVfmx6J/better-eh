<script setup lang="ts">
import { Heart } from "@lucide/vue";
import { shallowRef } from "vue";
import type { GalleryFavorite, GalleryPage } from "@better-eh/core";
import { t } from "../i18n";
import { isPrimaryClick } from "../utils/is-primary-click";
import Button from "./base/Button.vue";
import Message from "./base/Message.vue";

const props = defineProps<{
  /**
   * 解析后的页面数据。
   */
  page: GalleryPage;
  /**
   * 这个画廊可用的原站收藏操作。
   */
  favorite?: GalleryFavorite;
  /**
   * 交给上层提交收藏，并返回站点确认的最新状态。
   */
  updateFavorite: (page: GalleryPage) => Promise<GalleryFavorite>;
}>();
const busy = shallowRef(false);
const message = shallowRef("");

async function changeFavorite(event: MouseEvent): Promise<void> {
  if (!isPrimaryClick(event)) {
    return;
  }
  if (busy.value) {
    event.preventDefault();
    return;
  }
  const { page, favorite } = props;
  message.value = "";
  busy.value = true;
  try {
    if (favorite && "href" in favorite) {
      const popup = window.open(favorite.href, "_blank", "popup,width=675,height=415");
      if (!popup) {
        // 弹窗不可用时保留链接的默认行为，让浏览器仍能尝试在新标签页打开原站。
        return;
      }
      event.preventDefault();
      await new Promise<void>((resolve) => {
        const timer = window.setInterval(() => {
          if (!popup.closed) {
            return;
          }
          window.clearInterval(timer);
          resolve();
        }, 400);
      });
    }

    const updated = await props.updateFavorite(page);
    if (!favorite) {
      return;
    }
    if (updated.saved !== favorite.saved) {
      message.value = updated.saved ? t("gallery.favorite.added") : t("gallery.favorite.removed");
    } else if ("submit" in favorite) {
      message.value = t("gallery.favorite.unchanged");
    }
  } catch (error) {
    message.value = error instanceof Error ? error.message : t("gallery.favorite.failed");
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <Button
    class="favorite-button"
    :href="favorite && 'href' in favorite ? favorite.href : undefined"
    :target="favorite && 'href' in favorite ? '_blank' : undefined"
    :rel="favorite && 'href' in favorite ? 'noopener' : undefined"
    :loading="busy"
    :icon-size="17"
    :title="
      favorite?.saved ? ('href' in favorite ? t('gallery.favorite.manage') : t('gallery.favorite.remove')) : undefined
    "
    @click="changeFavorite"
  >
    <Heart v-if="!busy" :size="17" :fill="favorite?.saved ? 'currentColor' : 'none'" aria-hidden="true" />
    {{
      !favorite
        ? t("gallery.favorite.check")
        : favorite.saved
          ? "href" in favorite
            ? t("gallery.favorite.active")
            : t("gallery.favorite.remove")
          : t("gallery.favorite.add")
    }}
  </Button>
  <Message v-if="message" class="col-span-full basis-full text-[13px] text-muted" :text="message" />
</template>
