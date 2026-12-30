<script setup lang="ts">
import { ArrowLeft, ArrowRight, Calendar, ChevronDown, X } from "@lucide/vue";
import { computed, shallowRef } from "vue";
import type { CatalogJump } from "@better-eh/core";
import type { useNavigation } from "../composables/useNavigation";
import { locale, t } from "../i18n";
import Button from "./base/Button.vue";
import Dialog from "./base/Dialog.vue";
import PageJumpDialog from "./base/PageJumpDialog.vue";

const props = defineProps<{
  /**
   * 入口所在位置对应的一批结果。
   */
  jump: CatalogJump;
  /**
   * 复用站内导航的加载、取消与浏览历史。
   */
  navigation: ReturnType<typeof useNavigation>;
}>();
const { catalogTimeUrl, jumpCatalogPage, navigate } = props.navigation;
const autofocus = matchMedia("(pointer: fine)").matches;
const active = shallowRef<CatalogJump>();
const value = shallowRef("");
const presets = computed(() =>
  Object.entries({ day: 3, week: 2, month: 6, year: 2 }).flatMap(([unit, second]) => {
    const format = new Intl.NumberFormat(locale.value, { style: "unit", unit });
    return [1, second].map((n) => ({ value: n + unit.charAt(0), label: format.format(n) }));
  }),
);
const newer = computed(() => active.value && catalogTimeUrl?.(active.value, value.value, "previous"));
const older = computed(() => active.value && catalogTimeUrl?.(active.value, value.value, "next"));
const invalid = computed(() => Boolean(value.value && !newer.value && !older.value));

function open() {
  // 面板打开期间即使后台追加下一批，也从点击时看到的页码或游标跳转。
  active.value = props.jump;
  value.value = "";
}
function close() {
  active.value = undefined;
}
function go(href?: string) {
  if (href) {
    close();
    void navigate(href);
  }
}
</script>

<template>
  <Button
    class="catalog-jump"
    :icon="jump.kind === 'time' ? Calendar : ChevronDown"
    :class="{ 'flex-row-reverse': jump.kind === 'page' }"
    :icon-size="16"
    :text="jump.kind === 'page' ? t('common.page.ratio', jump) : t('common.action.go')"
    :label="jump.kind === 'page' ? t('reader.progress.jump', jump) : t('catalog.jump.title')"
    aria-haspopup="dialog"
    tooltip
    @click="open"
  />
  <PageJumpDialog
    v-if="active?.kind === 'page'"
    :page="active.page"
    :total="active.total"
    @jump="jumpCatalogPage"
    @dismiss="close"
  />
  <Dialog
    v-else-if="active"
    class="confirmation-dialog"
    :aria-label="t('catalog.jump.title')"
    @dismiss="close"
    @keydown.esc.stop
  >
    <div class="confirmation-content time-jump">
      <div class="flex items-center justify-between">
        <h2 tabindex="-1">{{ t("catalog.jump.title") }}</h2>
        <Button appearance="icon" :label="t('common.action.cancel')" :icon="X" @click="close" />
      </div>
      <div class="relative">
        <input
          v-model="value"
          class="form-field"
          :aria-label="t('catalog.jump.title')"
          :placeholder="t('catalog.jump.example')"
          :aria-invalid="invalid"
          :autofocus="autofocus"
          maxlength="10"
          autocomplete="off"
          autocapitalize="none"
          :spellcheck="false"
        />
        <label class="icon-button">
          <Calendar :size="19" aria-hidden="true" />
          <input
            type="date"
            :aria-label="t('search.filters.jumpDate')"
            :min="active.min"
            :max="active.max"
            :value="/^\d{4}-\d{2}-\d{2}$/.test(value) && !invalid ? value : ''"
            @input="value = ($event.target as HTMLInputElement).value"
          />
        </label>
      </div>
      <div class="text-[13px] text-muted">{{ t("catalog.jump.hint") }}</div>
      <div class="grid grid-cols-4 gap-2">
        <Button
          v-for="preset in presets"
          :key="preset.value"
          :aria-pressed="value === preset.value"
          :text="preset.label"
          @click="value = preset.value"
        />
      </div>
      <div class="mt-2 grid grid-cols-2 gap-2">
        <Button
          :icon="ArrowLeft"
          :icon-size="16"
          :disabled="!newer"
          :text="t('catalog.jump.newer')"
          @click="go(newer)"
        />
        <Button
          class="flex-row-reverse"
          variant="primary"
          :icon="ArrowRight"
          :icon-size="16"
          :disabled="!older"
          :text="t('catalog.jump.older')"
          @click="go(older)"
        />
      </div>
    </div>
  </Dialog>
</template>
