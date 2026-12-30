import type { LicenseTexts } from "@better-eh/ui";
import { readResource } from "./unpack-text";
import pullStyles from "./native-pull.css?inline";
import appStyles from "@better-eh/ui/style.css?inline";

/**
 * 增强界面和原站拉环各自注入自己的 Shadow DOM。
 */
export const styles = { app: appStyles, pull: pullStyles };

const licenses: LicenseTexts | string | undefined = import.meta.env.BETTER_EH_LICENSES;

/**
 * 运行库直接提供可读的许可正文，单文件版在展开面板时才解压。
 */
export const readLicenses = licenses ? () => readResource<LicenseTexts>(licenses) : undefined;
