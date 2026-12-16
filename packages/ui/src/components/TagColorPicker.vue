<script setup lang="ts">
import { Check, ChevronDown, Pipette, X } from "@lucide/vue";
import { computed, shallowRef, useId, useTemplateRef } from "vue";
import Button from "./base/Button.vue";
import Dialog from "./base/Dialog.vue";
import Message from "./base/Message.vue";

const swatches = [
  { name: "红色", value: "#cc3d46" },
  { name: "橙色", value: "#dc6a3a" },
  { name: "金黄", value: "#d9a023" },
  { name: "橄榄绿", value: "#79a13b" },
  { name: "翠绿", value: "#2b9461" },
  { name: "青绿", value: "#229e99" },
  { name: "天蓝", value: "#368ebf" },
  { name: "靛蓝", value: "#4168cb" },
  { name: "紫色", value: "#7956c5" },
  { name: "玫瑰粉", value: "#c4558e" },
  { name: "棕色", value: "#916749" },
  { name: "蓝灰", value: "#697485" },
];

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
    <span>颜色</span>
    <Button
      appearance="plain"
      ref="trigger"
      class="tag-color-trigger"
      :label="'选择标签颜色，当前：' + (color || '默认颜色')"
      aria-haspopup="dialog"
      :aria-controls="dialogId"
      @click="open"
    >
      <span class="tag-color" :style="{ backgroundColor: color || defaultColor }" aria-hidden="true" />
      <span>{{ color || "默认颜色" }}</span>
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
        <h3 :id="dialogId + '-title'">选择标签颜色</h3>
        <Button appearance="icon" autofocus label="关闭颜色面板" @click="close" :icon="X" />
      </header>

      <div class="tag-color-content">
        <fieldset class="tag-color-presets">
          <legend>预设颜色</legend>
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
          <span>打开系统取色器</span>
          <Pipette :size="18" aria-hidden="true" />
          <input :value="nativeColor" type="color" @input="pickNative" @change="pickNative" />
        </label>

        <div class="tag-color-custom">
          <label class="tag-color-hex">
            <span>色值</span>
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
          <Button appearance="compact" @click="draft = ''" text="恢复默认" />
        </div>
        <Message
          v-if="invalid"
          :id="dialogId + '-error'"
          class="tag-color-error"
          text="输入 3 位或 6 位十六进制色值。"
        />
      </div>

      <footer class="tag-color-footer">
        <Button appearance="compact" @click="close" text="取消" />
        <Button appearance="compact" variant="primary" :disabled="invalid" @click="confirm" text="应用颜色" />
      </footer>
    </div>
  </Dialog>
</template>
