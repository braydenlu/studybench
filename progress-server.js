import { randomUUID } from "node:crypto";
import { closeSync, mkdirSync, openSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { validCardPatch, validProgressPatch } from "./src/progress-patch.js";

const MAX_BODY_BYTES = 1024 * 1024;

function validId(id) {
  return typeof id === "string" && id.trim().length > 0;
}

function normalizeProgress(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Progress must be an object.");
  }
  const result = Object.create(null);
  for (const [id, entry] of Object.entries(value)) {
    if (id === "cards") {
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
        throw new Error("Invalid card progress.");
      }
      const cards = Object.create(null);
      for (const [cardId, card] of Object.entries(entry)) {
        if (!validId(cardId) || !validCardPatch(card)) {
          throw new Error(`Invalid card progress for ${cardId}.`);
        }
        cards[cardId] = { ...card };
      }
      if (Object.keys(cards).length > 0) result.cards = cards;
      continue;
    }
    if (!validId(id) || !entry || typeof entry !== "object" || Array.isArray(entry)
      || !Number.isSafeInteger(entry.attempts) || entry.attempts < 0
      || !Number.isSafeInteger(entry.correct) || entry.correct < 0 || entry.correct > entry.attempts
      || (entry.completed !== undefined && typeof entry.completed !== "boolean")
      || (entry.needsReview !== undefined && typeof entry.needsReview !== "boolean")
      || (entry.lastCorrect !== undefined && (typeof entry.lastCorrect !== "boolean"
        || (entry.lastCorrect ? entry.correct === 0 : entry.correct === entry.attempts)))) {
      throw new Error(`Invalid progress for question ${id}.`);
    }
    result[id] = { attempts: entry.attempts, correct: entry.correct, completed: entry.completed === true };
    if (entry.lastCorrect !== undefined) result[id].lastCorrect = entry.lastCorrect;
    if (entry.needsReview !== undefined) result[id].needsReview = entry.needsReview;
  }
  return result;
}

function normalizeCheckpoint(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Checkpoint must be an object.");
  }
  const result = Object.create(null);
  for (const [id, entry] of Object.entries(value)) {
    if (id === "cards") {
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
        throw new Error("Invalid card checkpoint.");
      }
      const cards = Object.create(null);
      for (const [cardId, cardPatch] of Object.entries(entry)) {
        if (!validId(cardId) || !validCardPatch(cardPatch)) {
          throw new Error(`Invalid checkpoint for card ${cardId}.`);
        }
        cards[cardId] = { ...cardPatch };
      }
      result.cards = cards;
      continue;
    }
    if (!validId(id) || !validProgressPatch(entry)) throw new Error(`Invalid checkpoint for question ${id}.`);
    result[id] = { ...entry };
  }
  return result;
}

function readStore(file) {
  let contents;
  try {
    contents = readFileSync(file, "utf8");
  } catch (error) {
    if (error.code === "ENOENT") return { version: 1, courses: Object.create(null) };
    throw error;
  }
  const store = JSON.parse(contents);
  if (!store || store.version !== 1 || !store.courses
    || typeof store.courses !== "object" || Array.isArray(store.courses)) {
    throw new Error("Invalid progress file format.");
  }
  const courses = Object.create(null);
  for (const [courseId, progress] of Object.entries(store.courses)) {
    if (!validId(courseId)) throw new Error("Invalid course ID in progress file.");
    courses[courseId] = normalizeProgress(progress);
  }
  return { version: 1, courses };
}

function writeStore(file, store) {
  mkdirSync(dirname(file), { recursive: true });
  const temporary = join(dirname(file), `.progress-${randomUUID()}.tmp`);
  try {
    writeFileSync(temporary, `${JSON.stringify(store, null, 2)}\n`, { flag: "wx" });
    renameSync(temporary, file);
  } finally {
    try {
      unlinkSync(temporary);
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
  }
}

function withLock(file, operation) {
  mkdirSync(dirname(file), { recursive: true });
  const lock = `${file}.lock`;
  const descriptor = openSync(lock, "wx");
  try {
    closeSync(descriptor);
    return operation();
  } finally {
    unlinkSync(lock);
  }
}

function send(response, status, value) {
  response.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
  response.end(JSON.stringify(value));
}

export function createProgressMiddleware(file) {
  return async (request, response, next) => {
    const url = new URL(request.url, "http://localhost");
    if (url.pathname !== "/api/progress") return next();

    try {
      if (request.method === "GET") {
        const courseId = url.searchParams.get("course");
        if (!validId(courseId)) return send(response, 400, { error: "Invalid course ID." });
        const store = readStore(file);
        const exists = Object.hasOwn(store.courses, courseId);
        return send(response, 200, { exists, progress: exists ? store.courses[courseId] : {} });
      }

      if (request.method !== "POST") return send(response, 405, { error: "Method not allowed." });
      let sameOrigin = true;
      if (request.headers.origin) {
        try {
          sameOrigin = new URL(request.headers.origin).host === request.headers.host;
        } catch {
          sameOrigin = false;
        }
      }
      if (!request.headers["content-type"]?.toLowerCase().startsWith("application/json") || !sameOrigin) {
        return send(response, 403, { error: "Progress requests must be same-origin JSON." });
      }
      const chunks = [];
      let size = 0;
      for await (const chunk of request) {
        size += chunk.length;
        if (size > MAX_BODY_BYTES) return send(response, 413, { error: "Progress request is too large." });
        chunks.push(chunk);
      }
      let data;
      try {
        data = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      } catch {
        return send(response, 400, { error: "Invalid JSON." });
      }
      if (!data || !validId(data.courseId)) return send(response, 400, { error: "Invalid course ID." });

      let updates;
      if (data.action === "import") {
        updates = normalizeProgress(data.progress);
      } else if (data.action === "checkpoint") {
        updates = normalizeCheckpoint(data.progress);
      } else if (!validId(data.questionId)
        || (data.action === "attempt" && typeof data.correct !== "boolean")
        || (data.action === "completion" && typeof data.completed !== "boolean")
        || !["attempt", "completion"].includes(data.action)) {
        return send(response, 400, { error: "Invalid progress update." });
      }
      const result = withLock(file, () => {
        const store = readStore(file);
        const exists = Object.hasOwn(store.courses, data.courseId);
        if (data.action === "import") {
          if (!exists) {
            store.courses[data.courseId] = updates;
            writeStore(file, store);
          }
          return { imported: !exists, progress: store.courses[data.courseId] };
        }
        const progress = exists ? store.courses[data.courseId] : Object.create(null);
        if (data.action === "checkpoint") {
          for (const [id, patch] of Object.entries(updates)) {
            if (id === "cards") {
              const cards = progress.cards && typeof progress.cards === "object"
                ? progress.cards : Object.create(null);
              for (const [cardId, cardPatch] of Object.entries(patch)) {
                const previous = Object.hasOwn(cards, cardId) ? cards[cardId] : {};
                cards[cardId] = { ...previous, ...cardPatch };
              }
              progress.cards = cards;
              continue;
            }
            const previous = Object.hasOwn(progress, id)
              ? progress[id] : { attempts: 0, correct: 0, completed: false };
            const next = { ...previous, ...patch };
            if (Object.hasOwn(patch, "attempts") && !Object.hasOwn(patch, "lastCorrect")
              && (patch.attempts !== previous.attempts || patch.correct !== previous.correct)) {
              delete next.lastCorrect;
            }
            if (previous.needsReview === true && Object.hasOwn(patch, "attempts") && !Object.hasOwn(patch, "needsReview")
              && (patch.attempts !== previous.attempts || patch.correct !== previous.correct)) {
              next.needsReview = false;
            }
            progress[id] = next;
          }
          store.courses[data.courseId] = progress;
          writeStore(file, store);
          return { progress };
        }
        const entry = Object.hasOwn(progress, data.questionId)
          ? progress[data.questionId] : { attempts: 0, correct: 0, completed: false };
        if (data.action === "attempt") {
          if (entry.attempts === Number.MAX_SAFE_INTEGER) throw new Error("Attempt count is too large.");
          entry.attempts += 1;
          if (data.correct) entry.correct += 1;
          entry.lastCorrect = data.correct;
          if (entry.needsReview === true) entry.needsReview = false;
        } else {
          entry.completed = data.completed;
        }
        progress[data.questionId] = entry;
        store.courses[data.courseId] = progress;
        writeStore(file, store);
        return { progress };
      });
      return send(response, 200, result);
    } catch (error) {
      if (error.code === "EEXIST") {
        return send(response, 409, { error: "Progress is locked by another save. Retry; if it remains locked, see the README." });
      }
      console.error("Progress storage error:", error);
      return send(response, 500, { error: `Progress storage error: ${error.message}` });
    }
  };
}
