<script setup lang="ts">
import { X } from "@lucide/vue";
import type { SiteNavigationItem } from "@better-eh/core";
import { t } from "../i18n";
import Button from "./base/Button.vue";
import Dialog from "./base/Dialog.vue";
import SiteNavLinks from "./SiteNavLinks.vue";

defineProps<{
  /**
   * 当前响应中已经解析出的条目。
   */
  items: SiteNavigationItem[];
  /**
   * 当前站点菜单是否展开。
   */
  open: boolean;
  /**
   * 当前浏览中的页面地址，用来同步导航高亮。
   */
  currentUrl: URL;
}>();
const emit = defineEmits<{
  /**
   * 关闭对话框或操作部件时通知上层。
   */
  close: [];
  /**
   * 用户选中一个入口时将它交给上层处理。
   */
  select: [event: MouseEvent, item: SiteNavigationItem];
}>();
</script>

<template>
  <Dialog
    id="better-eh-site-menu"
    :open="open"
    class="site-menu"
    aria-labelledby="better-eh-site-menu-title"
    @dismiss="emit('close')"
  >
    <div class="site-menu-panel">
      <div class="site-menu-header">
        <h2 id="better-eh-site-menu-title" class="text-[16px] font-[650]">{{ t("navigation.header.label") }}</h2>
        <Button
          appearance="icon"
          :label="t('navigation.header.closeMenu')"
          autofocus
          @click="emit('close')"
          :icon="X"
        />
      </div>
      <SiteNavLinks :items="items" :current-url="currentUrl" @select="(event, item) => emit('select', event, item)" />
    </div>
  </Dialog>
</template>
