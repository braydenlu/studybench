import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { validateBank } from "../src/grading.js";
import { validateCards } from "../src/flashcards.js";

const isNonEmptyString = (value) => typeof value === "string" && value.trim().length > 0;
const normalizeText = (value) => String(value ?? "").trim().replace(/\s+/g, " ").toLocaleLowerCase();

function readJson(file, label, errors) {
  if (!existsSync(file)) {
    errors.push(`${label} is missing.`);
    return null;
  }
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch (error) {
    errors.push(`${label} is not valid JSON: ${error.message}`);
    return null;
  }
}

function resolveResourceFile(courseDir, relativePath) {
  if (!isNonEmptyString(relativePath)) return null;
  if (relativePath.startsWith("/") || /^[a-zA-Z]:/.test(relativePath)) return null;
  if (relativePath.split(/[\\/]/).includes("..")) return null;
  const fullPath = path.resolve(courseDir, relativePath);
  const relative = path.relative(path.resolve(courseDir), fullPath);
  if (!relative || relative.startsWith("..") || path.isAbsolute(relative)) return null;
  return fullPath;
}

function validateResources(courseDir, errors) {
  const resources = new Map();
  const index = readJson(path.join(courseDir, "resources", "index.json"), "resources/index.json", errors);
  if (!index) return resources;
  if (!Array.isArray(index.resources)) {
    errors.push("resources/index.json must contain a resources array.");
    return resources;
  }
  for (const resource of index.resources) {
    if (!resource || typeof resource !== "object") {
      errors.push("Each resource must be an object.");
      continue;
    }
    if (!isNonEmptyString(resource.id)) {
      errors.push("A resource needs a non-empty id.");
      continue;
    }
    if (resources.has(resource.id)) {
      errors.push(`Duplicate resource id ${resource.id}.`);
      continue;
    }
    if (!isNonEmptyString(resource.title)) errors.push(`Resource ${resource.id} needs a title.`);
    if (!isNonEmptyString(resource.category)) errors.push(`Resource ${resource.id} needs a category.`);
    const file = resolveResourceFile(courseDir, resource.path);
    if (!file) {
      errors.push(`Resource ${resource.id} has an invalid path.`);
    } else if (!existsSync(file) || !statSync(file).isFile()) {
      errors.push(`Resource ${resource.id} file is missing: ${resource.path}.`);
    } else if (readFileSync(file, "utf8").length === 0) {
      errors.push(`Resource ${resource.id} file is empty: ${resource.path}.`);
    }
    resources.set(resource.id, resource);
  }
  return resources;
}

function readObjectiveIds(courseDir, errors) {
  const file = path.join(courseDir, "resources", "refined", "learning-objectives.json");
  if (!existsSync(file)) return null;
  const objectives = readJson(file, "resources/refined/learning-objectives.json", errors);
  if (!objectives) return null;
  if (!Array.isArray(objectives.modules)) {
    errors.push("learning-objectives.json must contain a modules array.");
    return null;
  }
  return new Set(objectives.modules.flatMap((module) =>
    Array.isArray(module?.objectives) ? module.objectives.map((objective) => objective?.id) : []));
}

function checkSources(ownerLabel, sources, resources, errors) {
  if (!Array.isArray(sources) || sources.length === 0) {
    errors.push(`${ownerLabel} needs at least one source.`);
    return;
  }
  for (const source of sources) {
    if (!isNonEmptyString(source)) {
      errors.push(`${ownerLabel} has an empty source id.`);
    } else if (!resources.has(source)) {
      errors.push(`${ownerLabel} cites unknown source ${source}.`);
    }
  }
}

function checkObjectives(ownerLabel, objectiveIds, objectives, errors) {
  if (!objectives || objectiveIds === undefined) return;
  if (!Array.isArray(objectiveIds)) {
    errors.push(`${ownerLabel} objectiveIds must be an array.`);
    return;
  }
  for (const objectiveId of objectiveIds) {
    if (!objectives.has(objectiveId)) {
      errors.push(`${ownerLabel} cites unknown objective ${objectiveId}.`);
    }
  }
}

function validateCourse(coursesDir, courseId) {
  const errors = [];
  const courseDir = path.join(coursesDir, courseId);
  const result = { id: courseId, questionCount: 0, cardCount: 0, errors };
  if (!existsSync(courseDir) || !statSync(courseDir).isDirectory()) {
    errors.push(`Course folder is missing: ${courseDir}`);
    return result;
  }

  const course = readJson(path.join(courseDir, "course.json"), "course.json", errors);
  if (course) {
    if (course.id !== courseId) errors.push(`course.json id "${course.id}" does not match folder name "${courseId}".`);
    for (const field of ["code", "title", "description"]) {
      if (!isNonEmptyString(course[field])) errors.push(`course.json needs a non-empty ${field}.`);
    }
  }

  const resources = validateResources(courseDir, errors);
  const objectives = readObjectiveIds(courseDir, errors);

  const bank = readJson(path.join(courseDir, "questions.json"), "questions.json", errors);
  const questions = new Map();
  if (bank) {
    if (bank.schemaVersion !== undefined && bank.schemaVersion !== 1) {
      errors.push("questions.json has an unsupported schemaVersion.");
    }
    if (bank.courseId !== courseId) {
      errors.push(`questions.json courseId "${bank.courseId}" does not match folder name "${courseId}".`);
    }
    for (const error of validateBank(bank)) errors.push(error);
    if (Array.isArray(bank.questions)) {
      result.questionCount = bank.questions.length;
      const prompts = new Map();
      for (const question of bank.questions) {
        if (!question || typeof question !== "object") continue;
        const id = isNonEmptyString(question.id) ? question.id : "(missing id)";
        if (!questions.has(id)) questions.set(id, question);
        checkSources(`Question ${id}`, question.sources, resources, errors);
        checkObjectives(`Question ${id}`, question.objectiveIds, objectives, errors);
        if (isNonEmptyString(question.prompt)) {
          const normalized = normalizeText(question.prompt);
          if (prompts.has(normalized)) {
            errors.push(`Duplicate prompt: ${prompts.get(normalized)} and ${id}.`);
          } else {
            prompts.set(normalized, id);
          }
        }
      }
    }
  }

  const cardsFile = path.join(courseDir, "flashcards.json");
  if (existsSync(cardsFile)) {
    const flashcardBank = readJson(cardsFile, "flashcards.json", errors);
    if (flashcardBank) {
      if (flashcardBank.courseId !== courseId) {
        errors.push(`flashcards.json courseId "${flashcardBank.courseId}" does not match folder name "${courseId}".`);
      }
      for (const error of validateCards(flashcardBank)) errors.push(error);
      if (Array.isArray(flashcardBank.cards)) {
        result.cardCount = flashcardBank.cards.length;
        const fronts = new Map();
        for (const card of flashcardBank.cards) {
          if (!card || typeof card !== "object" || Array.isArray(card)) continue;
          const id = isNonEmptyString(card.id) ? card.id : "(missing id)";
          checkSources(`Card ${id}`, card.sources, resources, errors);
          checkObjectives(`Card ${id}`, card.objectiveIds, objectives, errors);
          if (isNonEmptyString(card.front)) {
            const normalized = normalizeText(card.front);
            if (fronts.has(normalized)) {
              errors.push(`Duplicate card front: ${fronts.get(normalized)} and ${id}.`);
            } else {
              fronts.set(normalized, id);
            }
          }
          if (card.questionId !== undefined) {
            const question = questions.get(card.questionId);
            if (!question) {
              errors.push(`Card ${id} links to unknown question ${card.questionId}.`);
            } else if (card.moduleId && question.moduleId && card.moduleId !== question.moduleId) {
              errors.push(`Card ${id} links to question ${card.questionId} from another module.`);
            }
          }
        }
      }
    }
  }

  return result;
}

export function validateCourses(coursesDir = fileURLToPath(new URL("../public/courses/", import.meta.url))) {
  const indexErrors = [];
  const courses = [];
  const index = readJson(path.join(coursesDir, "index.json"), "courses/index.json", indexErrors);
  if (index) {
    if (!Array.isArray(index.courses) || index.courses.length === 0) {
      indexErrors.push("courses/index.json must list at least one course.");
    } else {
      const seen = new Set();
      for (const entry of index.courses) {
        if (!entry || typeof entry !== "object" || !isNonEmptyString(entry.id)) {
          indexErrors.push("Each course in courses/index.json needs a non-empty id.");
          continue;
        }
        if (seen.has(entry.id)) {
          indexErrors.push(`Duplicate course id in courses/index.json: ${entry.id}.`);
          continue;
        }
        seen.add(entry.id);
        courses.push(validateCourse(coursesDir, entry.id));
      }
    }
  }
  const errors = [
    ...indexErrors,
    ...courses.flatMap((course) => course.errors.map((error) => `${course.id}: ${error}`)),
  ];
  return { ok: errors.length === 0, errors, indexErrors, courses };
}

function main() {
  const coursesDir = process.argv[2]
    ? path.resolve(process.argv[2])
    : fileURLToPath(new URL("../public/courses/", import.meta.url));
  const result = validateCourses(coursesDir);
  for (const error of result.indexErrors) console.log(`✘ ${error}`);
  for (const course of result.courses) {
    if (course.errors.length === 0) {
      console.log(`✔ ${course.id} (${course.questionCount} questions, ${course.cardCount} cards)`);
      continue;
    }
    console.log(`✘ ${course.id} (${course.errors.length} ${course.errors.length === 1 ? "error" : "errors"})`);
    for (const error of course.errors) console.log(`  - ${error}`);
  }
  if (!result.ok) {
    console.error(`Validation failed with ${result.errors.length} ${result.errors.length === 1 ? "error" : "errors"}.`);
    process.exitCode = 1;
    return;
  }
  console.log(`All checks passed for ${result.courses.length} ${result.courses.length === 1 ? "course" : "courses"}.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main();
}
