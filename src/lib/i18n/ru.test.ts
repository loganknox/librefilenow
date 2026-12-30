import { describe, expect, it } from "vitest";
import en from "./en.json";
import ru from "./ru.json";

type Tree = { [key: string]: string | Tree };

function flat(tree: Tree, path = ""): [string, string][] {
  return Object.entries(tree).flatMap(([key, value]) =>
    typeof value === "string" ? [[path + key, value] as [string, string]] : flat(value, `${path}${key}.`),
  );
}

const english = flat(en as Tree);
const russian = new Map(flat(ru as Tree));

// Brand names, formats, technical identifiers and sample placeholders shared with English.
const SAME = new Set([
  "tools.catalog.yt-sponsorblock.name",
  "tools.catalog.doc-scribd.name",
  "tools.catalog.x-grok.name",
  "tools.catalog.ctf-xor.name",
  "tools.catalog.pdf-ocr.name",
  "tools.catalog.img-ocr.name",
  "settings.cookies.title",
  "settings.cookies.paste_content_placeholder",
  "settings.cookies.paste_source_placeholder",
  "librebox.quality_1080p",
  "librebox.cookie_account_cookies",
  "librebox.referer_placeholder",
  "librebox.adv.url_label",
  "librebox.adv.url_placeholder",
  "librebox.adv.args_placeholder",
]);

describe("Russian", () => {
  it("translates core UI, downloads, librebox, tools catalog, cookies and advanced settings", () => {
    const left = english
      .filter(([key]) =>
        /^(error|errors|home|downloads|librebox|tools\.catalog|settings\.(cookies|advanced))\./.test(key),
      )
      .filter(([key, text]) => /[A-Za-z]{2,}/.test(text) && russian.get(key) === text && !SAME.has(key))
      .map(([key]) => key);
    expect(left).toEqual([]);
  });

  it("keeps every placeholder", () => {
    const marks = (text = "") => [...text.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort();
    // Russian phrasing ("Результатов: {{count}}") intentionally avoids English {{plural}}.
    const INTENTIONAL_NO_PLURAL = new Set(["telegram.global_search.results_count"]);
    const broken = english
      .filter(([key]) => !INTENTIONAL_NO_PLURAL.has(key))
      .filter(([key, text]) => marks(text).join() !== marks(russian.get(key)).join())
      .map(([key]) => key);
    expect(broken).toEqual([]);
  });
});
