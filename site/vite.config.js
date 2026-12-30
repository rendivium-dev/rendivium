// Several pages, one header and one footer: <!--header--> and <!--footer--> in a page are filled from src/parts/.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
const part = (n) => readFileSync(resolve(import.meta.dirname, "src/parts", n + ".html"), "utf8");
const pages = ["index", "film/index", "agents/index", "chain/index", "docs/index", "stats/index", "changelog/index"];
export default {
  plugins: [{ name: "parts", transformIndexHtml: { order: "pre", handler: (html) => html.replace("<!--header-->", part("header")).replace("<!--footer-->", part("footer")) } }],
  build: { rolldownOptions: { input: Object.fromEntries(pages.map((p) => [p.replace("/index", ""), resolve(import.meta.dirname, p + ".html")])) } },
};
