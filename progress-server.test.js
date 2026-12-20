import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createProgressMiddleware } from "./progress-server.js";

async function startServer(t) {
  const directory = mkdtempSync(join(tmpdir(), "studybench-progress-"));
  const file = join(directory, "progress.json");
  let server;
  let base;
  const restart = async () => {
    if (server) await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    const middleware = createProgressMiddleware(file);
    server = createServer((request, response) => middleware(request, response, () => {
      response.writeHead(404);
      response.end();
    }));
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    base = `http://127.0.0.1:${server.address().port}`;
  };
  await restart();
  t.after(async () => {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    rmSync(directory, { recursive: true });
  });
  const get = () => fetch(`${base}/api/progress?course=course`).then((response) => response.json());
  const post = (body, headers = {}) => fetch(`${base}/api/progress`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
  return { file, get, post, restart };
}

test("latest result and attempt counts survive a server restart", async (t) => {
  const { get, post, restart } = await startServer(t);
  assert.equal((await post({ action: "attempt", courseId: "course", questionId: "q1", correct: true })).status, 200);
  assert.equal((await post({ action: "attempt", courseId: "course", questionId: "q1", correct: false })).status, 200);
  await restart();
  assert.deepEqual((await get()).progress.q1, { attempts: 2, correct: 1, completed: false, lastCorrect: false });
});

test("manual incomplete survives restart, retains history, and clears on a later attempt", async (t) => {
  const { get, post, restart } = await startServer(t);
  await post({ action: "attempt", courseId: "course", questionId: "q1", correct: true });
  const manual = { action: "checkpoint", courseId: "course", progress: { q1: { needsReview: true } } };
  assert.equal((await post(manual)).status, 200);
  assert.equal((await post(manual)).status, 200);
  await restart();
  assert.deepEqual((await get()).progress.q1, {
    attempts: 1, correct: 1, completed: false, lastCorrect: true, needsReview: true,
  });
  await post({ action: "attempt", courseId: "course", questionId: "q1", correct: false });
  assert.deepEqual((await get()).progress.q1, {
    attempts: 2, correct: 1, completed: false, lastCorrect: false, needsReview: false,
  });
});

test("legacy checkpoints clear an override only when attempts actually change", async (t) => {
  const { get, post } = await startServer(t);
  await post({ action: "attempt", courseId: "course", questionId: "q1", correct: true });
  await post({ action: "checkpoint", courseId: "course", progress: { q1: { needsReview: true } } });
  await post({ action: "checkpoint", courseId: "course", progress: { q1: { attempts: 1, correct: 1 } } });
  assert.equal((await get()).progress.q1.needsReview, true);
  await post({ action: "checkpoint", courseId: "course", progress: { q1: { attempts: 2, correct: 1 } } });
  const entry = (await get()).progress.q1;
  assert.equal(entry.needsReview, false);
  assert.equal(Object.hasOwn(entry, "lastCorrect"), false);
});

test("saves completion and attempts independently across requests and courses", async (t) => {
  const { file, get, post } = await startServer(t);
  assert.deepEqual(await get(), { exists: false, progress: {} });
  assert.equal((await post({ action: "completion", courseId: "course", questionId: "q1", completed: true })).status, 200);
  assert.equal((await post({ action: "attempt", courseId: "course", questionId: "q1", correct: false })).status, 200);
  assert.equal((await post({ action: "attempt", courseId: "course", questionId: "q1", correct: true })).status, 200);
  await post({ action: "completion", courseId: "other", questionId: "q1", completed: true });
  assert.deepEqual((await get()).progress.q1, { attempts: 2, correct: 1, completed: true, lastCorrect: true });
  assert.equal(JSON.parse(readFileSync(file, "utf8")).courses.other.q1.completed, true);
  await post({ action: "completion", courseId: "course", questionId: "q1", completed: false });
  assert.deepEqual((await get()).progress.q1, { attempts: 2, correct: 1, completed: false, lastCorrect: true });
  const unusual = await post({ action: "completion", courseId: "course", questionId: "__proto__", completed: true });
  assert.equal(unusual.status, 200);
  assert.equal((await get()).progress.__proto__.completed, true);
});

test("imports old browser progress only if the course does not already exist", async (t) => {
  const { get, post } = await startServer(t);
  const old = { q1: { attempts: 3, correct: 1, completed: true } };
  const first = await post({ action: "import", courseId: "course", progress: old });
  assert.equal((await first.json()).imported, true);
  await post({ action: "completion", courseId: "course", questionId: "q1", completed: false });
  const again = await post({ action: "import", courseId: "course", progress: old });
  assert.equal((await again.json()).imported, false);
  assert.equal((await get()).progress.q1.completed, false);
});

test("checkpoints update only included questions and are safe to retry", async (t) => {
  const { get, post } = await startServer(t);
  await post({ action: "completion", courseId: "course", questionId: "other", completed: true });
  const checkpoint = {
    action: "checkpoint", courseId: "course",
    progress: { q1: { attempts: 2, correct: 1, completed: true } },
  };
  assert.equal((await post(checkpoint)).status, 200);
  assert.equal((await post(checkpoint)).status, 200);
  const progress = (await get()).progress;
  assert.deepEqual(progress.q1, checkpoint.progress.q1);
  assert.equal(progress.other.completed, true);
});

test("stale clients do not overwrite completion when saving attempts, or vice versa", async (t) => {
  const { get, post } = await startServer(t);
  await post({ action: "completion", courseId: "course", questionId: "q1", completed: true });
  const attempt = { action: "checkpoint", courseId: "course", progress: { q1: { attempts: 1, correct: 0 } } };
  assert.equal((await post(attempt)).status, 200);
  assert.equal((await post(attempt)).status, 200);
  assert.deepEqual((await get()).progress.q1, { attempts: 1, correct: 0, completed: true });
  await post({ action: "checkpoint", courseId: "course", progress: { q1: { completed: false } } });
  assert.deepEqual((await get()).progress.q1, { attempts: 1, correct: 0, completed: false });
});

test("rejects cross-origin writes and does not overwrite a corrupt progress file", async (t) => {
  const { file, post } = await startServer(t);
  const body = { action: "completion", courseId: "course", questionId: "q1", completed: true };
  assert.equal((await post(body, { Origin: "https://example.com" })).status, 403);
  writeFileSync(`${file}.lock`, "");
  const locked = await post(body);
  assert.equal(locked.status, 409);
  assert.match((await locked.json()).error, /locked/);
  rmSync(`${file}.lock`);
  writeFileSync(file, "not json");
  const response = await post(body);
  assert.equal(response.status, 500);
  assert.match((await response.json()).error, /Progress storage error/);
  assert.equal(readFileSync(file, "utf8"), "not json");
});

test("card ratings checkpoint alongside questions and survive a restart", async (t) => {
  const { get, post, restart } = await startServer(t);
  const card = {
    box: 2,
    reviews: 3,
    lapses: 0,
    lastRating: "easy",
    lastReviewedAt: "2026-12-18T12:00:00.000Z",
    dueAt: "2026-12-21T12:00:00.000Z",
  };
  const checkpoint = {
    action: "checkpoint",
    courseId: "course",
    progress: { cards: { "card-1": card } },
  };
  assert.equal((await post(checkpoint)).status, 200);
  assert.equal((await post(checkpoint)).status, 200);
  await post({ action: "attempt", courseId: "course", questionId: "q1", correct: true });
  await restart();
  const progress = (await get()).progress;
  assert.deepEqual(progress.cards["card-1"], card);
  assert.equal(progress.q1.attempts, 1);

  const later = { ...card, box: 1, reviews: 4, lastRating: "again", dueAt: "2026-12-18T12:05:00.000Z" };
  await post({ action: "checkpoint", courseId: "course", progress: { cards: { "card-1": later } } });
  const updated = (await get()).progress;
  assert.equal(updated.cards["card-1"].box, 1);
  assert.equal(updated.q1.attempts, 1);
});

test("invalid cards in a checkpoint are rejected without changing the file", async (t) => {
  const { get, post } = await startServer(t);
  const bad = await post({
    action: "checkpoint",
    courseId: "course",
    progress: { cards: { "card-1": { box: 7, lastRating: "perfect" } } },
  });
  assert.notEqual(bad.status, 200);
  assert.deepEqual((await get()).progress, {});
});
