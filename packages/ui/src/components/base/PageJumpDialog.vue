<script setup lang="ts">
import { computed, shallowRef, useTemplateRef } from "vue";
import { t } from "../../i18n";
import Dialog from "./Dialog.vue";
import DialogActions from "./DialogActions.vue";
import NumberField from "./NumberField.vue";

const props = defineProps<{
  /**
   * 打开时选中的页码。
   */
  page: number;
  /**
   * 可跳转的最后一页。
   */
  total: number;
}>();
const emit = defineEmits<{
  /**
   * 关闭跳页窗口。
   */
  dismiss: [];
  /**
   * 提交已校验的目标页。
   */
  jump: [page: number];
}>();
const input = useTemplateRef("input");
const number = shallowRef(String(props.page));
const valid = computed(() => /^\d+$/.test(number.value) && +number.value >= 1 && +number.value <= props.total);

function submit() {
  if (valid.value) {
    emit("jump", Number(number.value));
    emit("dismiss");
  }
}
</script>

<template>
  <Dialog
    class="confirmation-dialog"
    :aria-label="t('reader.navigation.jump')"
    @dismiss="emit('dismiss')"
    @opened="input?.select()"
    @keydown.esc.stop
  >
    <form class="rail-jump grid gap-[18px] p-[20px] text-[16px]" @submit.prevent="submit">
      <label class="grid gap-[10px] font-semibold"
        >{{ t("reader.progress.range", { total })
        }}<NumberField autofocus class="font-normal" ref="input" v-model="number" required :max="total"
      /></label>
      <DialogActions submit :disabled="!valid" :confirm="t('common.action.go')" @cancel="emit('dismiss')" />
    </form>
  </Dialog>
</template>
