import { Marked } from "marked";
import { markedHighlight } from "marked-highlight";
import katex from "katex";
import hljs from "highlight.js/lib/core";
import bash from "highlight.js/lib/languages/bash";
import c from "highlight.js/lib/languages/c";
import cpp from "highlight.js/lib/languages/cpp";
import erlang from "highlight.js/lib/languages/erlang";
import java from "highlight.js/lib/languages/java";
import javascript from "highlight.js/lib/languages/javascript";
import json from "highlight.js/lib/languages/json";
import plaintext from "highlight.js/lib/languages/plaintext";
import python from "highlight.js/lib/languages/python";
import sql from "highlight.js/lib/languages/sql";
import typescript from "highlight.js/lib/languages/typescript";

for (const [name, language] of Object.entries({
  bash, c, cpp, erlang, java, javascript, json, plaintext, python, sql, typescript,
})) {
  hljs.registerLanguage(name, language);
}
hljs.registerAliases(["cuda"], { languageName: "cpp" });

export const CONTENT_SANITIZE_OPTIONS = { ADD_TAGS: ["semantics", "annotation"], ADD_ATTR: ["encoding"] };

function mathToken(src, display) {
  const pattern = display
    ? /^\$\$([\s\S]+?)\$\$(?!\$)/
    : /^\$(?![\s$])((?:\\.|[^\\$\n])+?)\$(?![\d$])/;
  const match = pattern.exec(src);
  if (!match || !match[1].trim() || (!display && /\s$/.test(match[1]))) return;
  return { type: display ? "displayMath" : "inlineMath", raw: match[0], text: match[1].trim() };
}

function mathRenderer(token, displayMode) {
  return katex.renderToString(token.text, { displayMode, throwOnError: false, trust: false });
}

const parser = new Marked(
  markedHighlight({
    emptyLangClass: "hljs",
    langPrefix: "hljs language-",
    highlight(code, language) {
      return hljs.getLanguage(language)
        ? hljs.highlight(code, { language }).value
        : hljs.highlight(code, { language: "plaintext" }).value;
    },
  }),
  {
    gfm: true,
    breaks: false,
    extensions: [
      {
        name: "displayMath",
        level: "block",
        tokenizer(src) {
          if (!src.startsWith("$$")) return;
          return mathToken(src, true);
        },
        renderer(token) { return `${mathRenderer(token, true)}\n`; },
      },
      {
        name: "inlineMath",
        level: "inline",
        start(src) { return src.indexOf("$"); },
        tokenizer(src) {
          if (src.startsWith("$$")) {
            const token = mathToken(src, true);
            return token && { ...token, type: "inlineMath", displayMode: true };
          }
          return mathToken(src, false);
        },
        renderer(token) { return mathRenderer(token, Boolean(token.displayMode)); },
      },
    ],
  },
);

export function createContentRenderer(sanitize) {
  return {
    renderMarkdown: (text) => sanitize(parser.parse(text)),
    renderInline: (text) => sanitize(parser.parseInline(text)),
  };
}
