<script setup lang="ts">
import { Check, ChevronDown, Pipette, X } from "@lucide/vue";
import { computed, shallowRef, useId, useTemplateRef } from "vue";
import { t } from "../i18n";
import Button from "./base/Button.vue";
import Dialog from "./base/Dialog.vue";
import Message from "./base/Message.vue";

const swatches = computed(() => [
  { name: t("tags.palette.red"), value: "#cc3d46" },
  { name: t("tags.palette.orange"), value: "#dc6a3a" },
  { name: t("tags.palette.gold"), value: "#d9a023" },
  { name: t("tags.palette.olive"), value: "#79a13b" },
  { name: t("tags.palette.green"), value: "#2b9461" },
  { name: t("tags.palette.teal"), value: "#229e99" },
  { name: t("tags.palette.sky"), value: "#368ebf" },
  { name: t("tags.palette.indigo"), value: "#4168cb" },
  { name: t("tags.palette.purple"), value: "#7956c5" },
  { name: t("tags.palette.rose"), value: "#c4558e" },
  { name: t("tags.palette.brown"), value: "#916749" },
  { name: t("tags.palette.slate"), value: "#697485" },
]);

const props = defineProps<{
  /**
   * 未单独指定标签颜色时使用的分组颜色。
   */
  defaultColor: string;
}>();
const color = defineModel<string>({ required: true });
const dialogId = useId();
const opened = shallowRef(false);
const trigger = useTemplateRef("trigger");
const draft = shallowRef("");

function normalize(value: string): string | undefined {
  const hex = value.trim().toLowerCase().replace(/^#/, "");
  if (!value.trim()) {
    return "";
  }
  if (/^[0-9a-f]{6}$/.test(hex)) {
    return "#" + hex;
  }
  if (/^[0-9a-f]{3}$/.test(hex)) {
    return "#" + [...hex].map((digit) => digit.repeat(2)).join("");
  }
}

const normalized = computed(() => normalize(draft.value));
const invalid = computed(() => normalized.value === undefined && draft.value !== color.value);
const previewColor = computed(
  () => normalized.value || (invalid.value ? color.value : draft.value) || props.defaultColor,
);
const nativeColor = computed(() => normalize(previewColor.value) || "#000000");

function open(): void {
  draft.value = color.value;
  opened.value = true;
}

function close(): void {
  opened.value = false;
}

function confirm(): void {
  if (invalid.value) {
    return;
  }
  if (draft.value !== color.value && normalized.value !== undefined) {
    color.value = normalized.value;
  }
  close();
}

function pickNative(event: Event): void {
  if (event.target instanceof HTMLInputElement) {
    draft.value = event.target.value;
  }
}
</script>

<template>
  <div class="tags-field">
    <span>{{ t("tags.color.label") }}</span>
    <Button
      appearance="plain"
      ref="trigger"
      class="tag-color-trigger"
      :label="t('tags.color.choose', { color: color || t('tags.color.default') })"
      aria-haspopup="dialog"
      :aria-controls="dialogId"
      @click="open"
    >
      <span class="tag-color" :style="{ backgroundColor: color || defaultColor }" aria-hidden="true" />
      <span>{{ color || t("tags.color.default") }}</span>
      <ChevronDown :size="15" aria-hidden="true" />
    </Button>
  </div>

  <Dialog
    :id="dialogId"
    v-model:open="opened"
    @closed="trigger?.focus({ preventScroll: true })"
    class="tag-color-dialog"
    :aria-labelledby="dialogId + '-title'"
  >
    <div class="tag-color-panel">
      <header class="tag-color-header">
        <h3 :id="dialogId + '-title'">{{ t("tags.color.title") }}</h3>
        <Button appearance="icon" autofocus :label="t('tags.color.close')" @click="close" :icon="X" />
      </header>

      <div class="tag-color-content">
        <fieldset class="tag-color-presets">
          <legend>{{ t("tags.color.presets") }}</legend>
          <div class="tag-color-swatches">
            <label v-for="swatch in swatches" :key="swatch.value" class="tag-color-swatch" :title="swatch.name">
              <input
                type="radio"
                :name="dialogId + '-preset'"
                :value="swatch.value"
                :checked="normalized === swatch.value"
                :aria-label="swatch.name"
                @change="draft = swatch.value"
              />
              <span class="tag-color-chip" :style="{ backgroundColor: swatch.value }" aria-hidden="true">
                <span class="tag-color-check"><Check :size="14" /></span>
              </span>
            </label>
          </div>
        </fieldset>

        <label class="tag-color-native">
          <span class="tag-color-preview" :style="{ backgroundColor: previewColor }" aria-hidden="true" />
          <span>{{ t("tags.color.systemPicker") }}</span>
          <Pipette :size="18" aria-hidden="true" />
          <input :value="nativeColor" type="color" @input="pickNative" @change="pickNative" />
        </label>

        <div class="tag-color-custom">
          <label class="tag-color-hex">
            <span>{{ t("tags.color.hex") }}</span>
            <input
              v-model="draft"
              type="text"
              placeholder="#RRGGBB"
              spellcheck="false"
              autocapitalize="off"
              :aria-invalid="invalid || undefined"
              :aria-describedby="invalid ? dialogId + '-error' : undefined"
              @keydown.enter.prevent="confirm"
            />
          </label>
          <Button appearance="compact" @click="draft = ''" :text="t('tags.color.reset')" />
        </div>
        <Message v-if="invalid" :id="dialogId + '-error'" class="tag-color-error" :text="t('tags.color.invalidHex')" />
      </div>

      <footer class="tag-color-footer">
        <Button appearance="compact" @click="close" :text="t('common.action.cancel')" />
        <Button
          appearance="compact"
          variant="primary"
          :disabled="invalid"
          @click="confirm"
          :text="t('tags.color.apply')"
        />
      </footer>
    </div>
  </Dialog>
</template>
