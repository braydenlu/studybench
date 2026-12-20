import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { JSDOM } from "jsdom";
import { createServer } from "vite";

test("the demo course loads with questions, notes, and flashcards on first run", async (t) => {
  const root = fileURLToPath(new URL("..", import.meta.url));
  const dom = new JSDOM(readFileSync(new URL("../index.html", import.meta.url), "utf8"), {
    url: "http://studybench.test",
  });
  const { window } = dom;
  window.matchMedia = () => ({ matches: false, addEventListener() {} });
  const savedProgress = {};
  const json = (value) => new Response(JSON.stringify(value), {
    headers: { "content-type": "application/json" },
  });
  Object.assign(globalThis, {
    window,
    document: window.document,
    HTMLElement: window.HTMLElement,
    localStorage: window.localStorage,
    fetch: async (path, options = {}) => {
      if (path.startsWith("/api/progress?")) return json({ exists: true, progress: savedProgress });
      if (path === "/api/progress" && options.method === "POST") return json({ progress: savedProgress });
      const file = new URL(`../public${decodeURIComponent(path)}`, import.meta.url);
      try {
        const text = readFileSync(file, "utf8");
        if (path.endsWith(".json")) return json(JSON.parse(text));
        return new Response(text, { headers: { "content-type": "text/plain" } });
      } catch {
        return new Response("not found", { status: 404 });
      }
    },
  });

  const server = await createServer({
    root,
    configFile: false,
    server: { middlewareMode: true },
    logLevel: "silent",
  });
  t.after(async () => { await server.close(); window.close(); });
  await server.ssrLoadModule("/src/main.js");

  const $ = (selector) => window.document.querySelector(selector);
  const waitFor = async (condition, message) => {
    const deadline = Date.now() + 5000;
    while (!condition()) {
      if (Date.now() > deadline) throw new Error(message || `Timed out: ${$("#app-status").textContent}`);
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
  };

  await waitFor(() => $("#app-status").textContent.includes("questions ready"));
  assert.equal($("#course-title").textContent, "DEMO 101 · How to Study");
  assert.equal($("#overview-count").textContent, "6 questions");

  $("#resources-tab").click();
  assert.equal($("#resources-view").hidden, false);
  await waitFor(() => $("#resource-content").textContent.includes("How to study: demo notes"),
    "The demo note did not open");
  assert.match($("#resource-content").textContent, /Retrieval practice/);

  $("#flashcards-tab").click();
  assert.equal($("#card-overview-count").textContent, "3 cards");
  assert.ok($("#flashcards-summary").textContent.includes("3 of 3 cards · 3 new"));
  $("#card-start-button").click();
  assert.equal($("#flashcard-position").textContent, "Card 1 of 3");
  assert.match($("#flashcard-front").textContent, /retrieval practice/i);
});
