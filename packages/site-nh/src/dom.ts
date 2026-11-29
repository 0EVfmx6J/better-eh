/**
 * 将原站返回的整数文本规范为正整数，无法识别时返回零。
 *
 * @param value 原站或浏览器提供的原始字段值。
 * @return 可安全表示的正整数，其他值返回零。
 */
export function positiveInteger(value: string | null | undefined): number {
  const number = Number(value?.trim().replace(/,/g, ""));
  return Number.isSafeInteger(number) && number > 0 ? number : 0;
}
