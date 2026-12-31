import { z } from "zod";
import type { ReadingHistoryEntry, ReadLaterEntry, SyncChange } from "@better-eh/core";
import { siteHosts } from "../sites.ts";

// 允许使用浏览器跨域请求的 Better EH 站点。
export const siteOrigins = siteHosts.map((site) => `https://${site}`);

const revision = z.number().int().nonnegative();
const timestamp = z.number().int().nonnegative().max(8_640_000_000_000_000);
const term = z.string().trim().min(1).max(1_024);
const sourceDevice = z.enum(["desktop", "mobile"]).optional();
const webUrl = z
  .string()
  .max(2_048)
  .refine((value) => {
    const url = URL.parse(value);
    return url && /^https?:$/.test(url.protocol) && !url.username && !url.password;
  }, "Expected an HTTP or HTTPS URL without credentials");

const gallery = z.object({
  href: webUrl,
  title: z.string().max(2_048),
  cover: webUrl.optional(),
  pages: z.number().int().nonnegative(),
});

const progress = z.object({ href: webUrl, index: z.number().int().positive() });
const historyEntry = z.object({
  gallery,
  visitedAt: timestamp,
  sourceDevice,
  progress: progress.optional(),
}) satisfies z.ZodType<ReadingHistoryEntry>;

const laterEntry = z.object({ gallery, savedAt: timestamp, sourceDevice }) satisfies z.ZodType<ReadLaterEntry>;
const change = z.object({ id: z.uuid(), baseRevision: revision });
const put = change.extend({ initial: z.boolean().optional() });

const savedSearches = z
  .array(z.object({ name: z.string().trim().min(1).max(40), query: z.string().trim().min(1) }))
  .refine((groups) => new Set(groups.map((item) => item.name)).size === groups.length);

const picks = z
  .array(
    z.object({
      prefix: z.string().min(1).max(120),
      key: z.string().min(1).max(512),
      time: timestamp,
      count: z.number().positive(),
    }),
  )
  .max(256)
  .refine((items) => new Set(items.map((item) => JSON.stringify([item.prefix, item.key]))).size === items.length);

const changes = z.discriminatedUnion("type", [
  put.extend({ type: z.literal("put-search"), term, searchedAt: timestamp, sourceDevice }),
  change.extend({ type: z.literal("clear-search") }),
  change.extend({ type: z.literal("put-tag-picks"), entry: z.object({ clearedAt: timestamp, picks }) }),
  change.extend({ type: z.literal("put-saved-searches"), entry: z.object({ groups: savedSearches }) }),
  put.extend({ type: z.literal("put-history"), entry: historyEntry }),
  change.extend({ type: z.literal("delete-history"), href: webUrl, keepProgress: z.boolean().optional() }),
  change.extend({
    type: z.literal("put-progress"),
    href: webUrl,
    entry: z.object({ progress, progressAt: timestamp }),
  }),
  change.extend({ type: z.literal("delete-progress"), href: webUrl }),
  put.extend({ type: z.literal("put-later"), entry: laterEntry }),
  change.extend({ type: z.literal("delete-later"), href: webUrl }),
]) satisfies z.ZodType<SyncChange>;

function getSiteLinks(change: z.infer<typeof changes>): string[] {
  switch (change.type) {
    case "put-history":
      return change.entry.progress
        ? [change.entry.gallery.href, change.entry.progress.href]
        : [change.entry.gallery.href];
    case "put-later":
      return [change.entry.gallery.href];
    case "put-progress":
      return [change.href, change.entry.progress.href];
    case "delete-history":
    case "delete-progress":
    case "delete-later":
      return [change.href];
    default:
      return [];
  }
}

// 校验同步请求、游标与站内地址。
export const syncRequestSchema = z
  .object({
    site: z.enum(siteHosts),
    cursor: revision,
    changes: z.array(changes).max(100),
    scope: z
      .object({
        searchHistory: z.boolean(),
        tagPicks: z.boolean().optional(),
        savedSearches: z.boolean().optional(),
        readingHistory: z.boolean(),
        readingProgress: z.boolean(),
        readLater: z.boolean(),
      })
      .optional(),
  })
  .superRefine(({ site, cursor, changes, scope }, context) => {
    const preferences = changes.filter((item) => item.type === "put-tag-picks");
    if (preferences.length > 1 || (preferences.length && !scope?.tagPicks)) {
      context.addIssue({ code: "custom", path: ["changes"], message: "Expected one enabled tag preference list" });
    }
    const lists = changes.filter((change) => change.type === "put-saved-searches");
    if (lists.length > 1 || (lists.length && !scope?.savedSearches)) {
      context.addIssue({ code: "custom", path: ["changes"], message: "Expected one enabled saved search list" });
    }
    const ids = new Set<string>();
    for (const [index, change] of changes.entries()) {
      if (
        ids.has(change.id) ||
        change.baseRevision > cursor ||
        getSiteLinks(change).some((link) => URL.parse(link)?.origin !== `https://${site}`)
      ) {
        context.addIssue({
          code: "custom",
          path: ["changes", index],
          message: "Expected a unique id, a base revision within the cursor and links from the selected site",
        });
      }
      ids.add(change.id);
    }
  });
