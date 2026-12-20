import type { InjectionKey } from "vue";

/**
 * 在用户打开许可面板时读取随当前安装包分发的协议和第三方声明。
 */
export const licenseKey: InjectionKey<() => Record<"notice" | "agpl" | "mitnc" | "thirdParty", string>> =
  Symbol("licenses");
