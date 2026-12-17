import type { ManagedTag, SiteDocument, TagChange, TagsPage } from "@better-eh/core";
import { siteLabels, t } from "@better-eh/core/messages";

interface TagSource {
  /**
   * 用于读取或恢复该记录的页面地址。
   */
  url: URL;
  /**
   * 提交原站标签表单时必须原样带回的隐藏字段。
   */
  hiddenFields: [string, string][];
  /**
   * 支持就地编辑标签时，从原页读出的地址和账号上下文。
   */
  api?: {
    /**
     * 用于读取或恢复该记录的页面地址。
     */
    url: string;
    /**
     * 原站当前操作账号的用户编号。
     */
    userId: number;
    /**
     * 用于查词或标记这条记录的稳定键。
     */
    key: string;
  };
}

function tagsUrl(base: URL, group: string): URL {
  const url = new URL("/mytags", base);
  if (group !== "1") {
    url.searchParams.set("tagset", group);
  }
  return url;
}

function readApi(doc: SiteDocument, url: URL): TagSource["api"] {
  if (url.hostname !== "e-hentai.org" && url.hostname !== "exhentai.org") {
    return undefined;
  }
  const host = url.hostname === "exhentai.org" ? "s.exhentai.org" : "api.e-hentai.org";
  for (const script of doc.querySelectorAll("script:not([src])")) {
    const code = script.textContent ?? "";
    const userId = Number(code.match(/\bapiuid\s*=\s*(\d+)/)?.[1]);
    const key = code.match(/\bapikey\s*=\s*["']([a-z0-9_-]+)["']/i)?.[1];
    if (userId > 0 && key) {
      return { url: "https://" + host + "/api.php", userId, key };
    }
  }
}

function readTag(row: HTMLElement): ManagedTag | undefined {
  const id = row.id.match(/^usertag_([1-9]\d*)$/)?.[1];
  if (!id) {
    return undefined;
  }
  const preview = row.querySelector("[id^='tagpreview_']");
  const name = preview?.getAttribute("title")?.trim() || row.querySelector("a[href*='/tag/']")?.textContent?.trim();
  if (!name) {
    return undefined;
  }
  const input = (prefix: string) => row.querySelector<HTMLInputElement>("input[id^='" + prefix + "_']");
  const weight = Number(input("tagweight")?.value ?? 10);
  return {
    id,
    name,
    watched: input("tagwatch")?.checked ?? false,
    hidden: input("taghide")?.checked ?? false,
    weight: Number.isFinite(weight) ? weight : 10,
    color: input("tagcolor")?.value.trim() ?? "",
  };
}

function buildTagsPage(data: Omit<TagsPage, "submit">, source: TagSource): TagsPage {
  return {
    ...data,
    async submit(change) {
      if (change.kind === "edit") {
        if (!source.api || !data.tags.some((tag) => tag.id === change.id)) {
          throw new Error(t("site.tags.editOnSite"));
        }
        await saveTag(source.api, change);
        const { kind: _kind, ...preferences } = change;
        return buildTagsPage(
          {
            ...data,
            tags: data.tags.map((tag) => (tag.id === change.id ? { ...tag, ...preferences } : tag)),
          },
          source,
        );
      }
      return submitTagForm(data, source, change);
    },
  };
}

async function saveTag(
  api: NonNullable<TagSource["api"]>,
  change: Extract<
    TagChange,
    {
      /**
       * 区分页面类型或要执行的操作。
       */
      kind: "edit";
    }
  >,
): Promise<void> {
  const response = await fetch(api.url, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      method: "setusertag",
      apiuid: api.userId,
      apikey: api.key,
      tagid: Number(change.id),
      tagwatch: Number(change.watched),
      taghide: Number(change.hidden),
      tagcolor: change.color,
      tagweight: String(change.weight),
    }),
  });
  if (!response.ok) {
    throw new Error(t("site.tags.saveHttp", { code: response.status }));
  }
  const result: unknown = await response.json();
  if (!result || typeof result !== "object") {
    throw new Error(t("site.tags.saveUnconfirmed"));
  }
  if ("login" in result && result.login) {
    throw new Error(t("site.access.signIn"));
  }
  if ("error" in result && typeof result.error === "string" && result.error) {
    throw new Error(result.error);
  }
  if (!("tagid" in result) || Number(result.tagid) !== Number(change.id)) {
    throw new Error(t("site.tags.saveUnconfirmed"));
  }
}

/**
 * EH 的新增、移动和删除标签共用一个原生表单。
 */
function tagFormBody(
  page: Omit<TagsPage, "submit">,
  source: TagSource,
  change: Exclude<
    TagChange,
    {
      /**
       * 区分页面类型或要执行的操作。
       */
      kind: "edit";
    }
  >,
): URLSearchParams {
  const body = new URLSearchParams(source.hiddenFields);
  body.set("tagname_new", "");
  body.set("tagcolor_new", "");
  body.set("tagweight_new", "10");
  if (change.kind === "add") {
    if (!page.canAdd) {
      throw new Error(t("site.tags.cannotAdd"));
    }
    body.set("usertag_action", "add");
    body.set("tagname_new", change.name);
    body.set("tagcolor_new", change.color);
    body.set("tagweight_new", String(change.weight));
    if (change.watched) {
      body.set("tagwatch_new", "on");
    }
    if (change.hidden) {
      body.set("taghide_new", "on");
    }
  } else {
    if (!change.ids.length || change.ids.some((id) => !page.tags.some((tag) => tag.id === id))) {
      throw new Error(t("site.tags.reselect"));
    }
    const target = change.kind === "move" ? change.target : "0";
    if (change.kind === "move" && !page.groups.some((group) => group.id === target && group.id !== page.activeGroup)) {
      throw new Error(t("site.tags.otherGroup"));
    }
    body.set("usertag_action", "mass");
    body.set("usertag_target", target);
    for (const id of change.ids) {
      body.append("modify_usertags[]", id);
    }
  }
  return body;
}

async function submitTagForm(
  page: Omit<TagsPage, "submit">,
  source: TagSource,
  change: Exclude<
    TagChange,
    {
      /**
       * 区分页面类型或要执行的操作。
       */
      kind: "edit";
    }
  >,
): Promise<TagsPage> {
  const body = tagFormBody(page, source, change);
  const response = await fetch(source.url, { method: "POST", credentials: "same-origin", body });
  if (!response.ok) {
    throw new Error(t("site.tags.http", { code: response.status }));
  }
  const url = new URL(response.url || source.url.href);
  const template = document.createElement("template");
  template.innerHTML = await response.text();
  const updated = url.origin === source.url.origin && parseTags(template.content, url);
  if (!updated || updated.activeGroup !== page.activeGroup) {
    throw new Error(t("site.tags.check"));
  }
  if (change.kind === "add") {
    const name = change.name.trim().toLowerCase();
    const matchingTag = updated.tags.some((tag) => tag.name.toLowerCase() === name);
    const addedTag = updated.tags.some((tag) => !page.tags.some((saved) => saved.id === tag.id));
    if (!matchingTag && !addedTag) {
      throw new Error(t("site.tags.invalid"));
    }
  } else if (updated.tags.some((tag) => change.ids.includes(tag.id))) {
    throw new Error(t("site.tags.partialMove"));
  }
  return updated;
}

/**
 * 读取 EH 的标签管理页，并提供保存变更的入口。
 *
 * @param doc 当前原站文档或从同源请求得到的 DOM 片段。
 * @param url 站点解析、导航或命令对应的页面地址。
 * @return 可用的标签管理页面，路径或表单不匹配时返回空值。
 */
export function parseTags(doc: SiteDocument, url: URL): TagsPage | undefined {
  if (url.pathname.replace(/\/$/, "") !== "/mytags") {
    return undefined;
  }
  const form = doc.querySelector("#usertag_form");
  const tagList = doc.querySelector("#usertags_outer");
  if (!form || !tagList) {
    return undefined;
  }

  const select = doc.querySelector<HTMLSelectElement>("#tagset_outer select");
  const activeGroup = select?.value || url.searchParams.get("tagset") || "1";
  const groups = Array.from(select?.options ?? [], (option) => ({
    id: option.value,
    label: (option.textContent ?? "").trim() || option.value,
    href: tagsUrl(url, option.value).href,
  }));
  const tags = Array.from(tagList.querySelectorAll<HTMLElement>(":scope > [id^='usertag_']")).flatMap(
    (row) => readTag(row) ?? [],
  );
  const api = readApi(doc, url);
  const hiddenFields = Array.from(form.querySelectorAll<HTMLInputElement>("input[type='hidden'][name]:enabled"))
    .filter((input) => !["usertag_action", "usertag_target", "modify_usertags[]"].includes(input.name))
    .map<[string, string]>((input) => [input.name, input.value]);
  return buildTagsPage(
    {
      kind: "tags",
      title: siteLabels["site.menu.myTags"],
      groups,
      activeGroup,
      groupEnabled: doc.querySelector<HTMLInputElement>("#tagset_enable")?.checked ?? true,
      defaultColor: doc.querySelector<HTMLInputElement>("#tagcolor")?.value.trim() ?? "",
      tags,
      canAdd: Boolean(form.querySelector("#tagname_new:enabled")),
      canEdit: Boolean(api),
    },
    { url: tagsUrl(url, activeGroup), hiddenFields, api },
  );
}
