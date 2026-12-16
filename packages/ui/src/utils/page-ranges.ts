/**
 * 读取以逗号分隔的页码与闭区间，检查范围后再展开去重。
 *
 * @param text 输入框中的页码。
 * @param total 画廊当前已知的总页数。
 * @return 合法页码集合，格式或范围错误时返回空值。
 */
export function parsePageRanges(text: string, total: number) {
  const pages = new Set<number>();
  if (!text.trim()) {
    return pages;
  }
  for (const part of text.normalize("NFKC").split(/[,、]/)) {
    const range = /^(\d+)(?:\s*[-–—~至]\s*(\d+))?$/.exec(part.trim());
    if (!range) {
      return;
    }
    const first = Number(range[1]);
    const last = Number(range[2] ?? range[1]);
    if (first < 1 || last < first || last > total || !Number.isSafeInteger(last)) {
      return;
    }
    for (let page = first; page <= last; page++) {
      pages.add(page);
    }
  }
  return pages;
}

/**
 * 勾选缩略图后，将连续页码合并为便于修改的区间。
 *
 * @param pages 已选且去重的页码。
 * @return 可直接回填到选页输入框中的文本。
 */
export function formatPageRanges(pages: ReadonlySet<number>) {
  const sorted = [...pages].sort((a, b) => a - b);
  const ranges: string[] = [];
  for (let i = 0; i < sorted.length; i++) {
    const start = sorted[i];
    while (i + 1 < sorted.length && sorted[i + 1] === Number(sorted[i]) + 1) {
      i++;
    }
    ranges.push(start === sorted[i] ? String(start) : `${start}-${sorted[i]}`);
  }
  return ranges.join(", ");
}
