<script setup lang="ts">
import { Heart } from "@lucide/vue";
import { shallowRef } from "vue";
import type { GalleryFavorite, GalleryPage } from "@better-eh/core";
import { isPrimaryClick } from "../utils/is-primary-click";
import ActionButton from "./ActionButton.vue";
import LoadingSpinner from "./LoadingSpinner.vue";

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
      message.value = updated.saved ? "已加入收藏夹" : "已取消收藏";
    } else if ("submit" in favorite) {
      message.value = "站点未更新收藏状态，请重试。";
    }
  } catch (error) {
    message.value = error instanceof Error ? error.message : "收藏操作失败，请重试。";
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <ActionButton
    class="favorite-button"
    :href="favorite && 'href' in favorite ? favorite.href : undefined"
    :target="favorite && 'href' in favorite ? '_blank' : undefined"
    :rel="favorite && 'href' in favorite ? 'noopener' : undefined"
    :disabled="busy && (!favorite || 'submit' in favorite) ? true : undefined"
    :aria-busy="busy"
    :title="favorite?.saved ? ('href' in favorite ? '管理收藏' : '取消收藏') : undefined"
    @click="changeFavorite"
  >
    <LoadingSpinner v-if="busy" :size="17" aria-hidden="true" />
    <Heart v-else :size="17" :fill="favorite?.saved ? 'currentColor' : 'none'" aria-hidden="true" />
    {{ !favorite ? "查看收藏状态" : favorite.saved ? ("href" in favorite ? "已收藏" : "取消收藏") : "加入收藏" }}
  </ActionButton>
  <p v-if="message" class="col-span-full basis-full text-[13px] text-muted" role="status">{{ message }}</p>
</template>
