import assert from "node:assert/strict";
import { test } from "node:test";
import { JSDOM } from "jsdom";
import createDOMPurify from "dompurify";
import { CONTENT_SANITIZE_OPTIONS, createContentRenderer } from "./content.js";

const window = new JSDOM("").window;
const purify = createDOMPurify(window);
const { renderMarkdown, renderInline } = createContentRenderer((html) => purify.sanitize(html, CONTENT_SANITIZE_OPTIONS));

function documentFor(html) {
  const element = window.document.createElement("div");
  element.innerHTML = html;
  return element;
}

test("renders inline and display math with accessible LaTeX annotations", () => {
  const result = documentFor(renderMarkdown("Speedup $S_P = T_1/T_P$.\n\n$$\nT_P = \\frac{T_1}{P}\n$$\n\nInline display: $$x^2$$."));
  assert.equal(result.querySelectorAll(".katex").length, 3);
  assert.equal(result.querySelectorAll(".katex-display").length, 2);
  assert.equal(result.querySelector("annotation").textContent, "S_P = T_1/T_P");
  assert.ok(result.querySelector("math"));
});

test("preserves code and currency while highlighting known fenced languages", () => {
  const result = documentFor(renderMarkdown("Cost $0.20/request and $120/month.\n\n`$x$`\n\n```erlang\nf(X) -> X + 1.\n```\n\n```unknown\n<a>$x$</a>\n```"));
  assert.match(result.textContent, /\$0\.20\/request and \$120\/month/);
  assert.equal(result.querySelectorAll(".katex").length, 0);
  assert.equal(result.querySelector("p code").textContent, "$x$");
  assert.ok(result.querySelector("pre code.language-erlang .hljs-title"));
  assert.match(result.querySelectorAll("pre code")[1].textContent, /<a>\$x\$<\/a>/);
  assert.equal(result.querySelector("pre a"), null);
});

test("sanitizes markdown, math and inline fields without discarding malformed expressions", () => {
  const result = documentFor(renderInline("`x` and $\\frac{$ <img src=x onerror=alert(1)> <script>alert(2)</script>"));
  assert.equal(result.querySelector("script"), null);
  assert.equal(result.querySelector("img").hasAttribute("onerror"), false);
  assert.ok(result.querySelector(".katex-error"));
  assert.match(result.textContent, /\\frac/);
  const unsafeMath = documentFor(renderInline("$\\href{javascript:alert(1)}{click}$"));
  assert.equal(unsafeMath.querySelector("a"), null);
});
