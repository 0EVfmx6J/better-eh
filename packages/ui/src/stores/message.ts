import { defineStore } from "pinia";
import { useToast } from "../composables/useToast";

/**
 * 应用内各页面共用一条悬浮提示。
 *
 * @return 当前提示及其显示、清除和计时控制方法。
 */
export const useMessageStore = defineStore("message", useToast);
