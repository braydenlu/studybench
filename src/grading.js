const QUESTION_TYPES = new Set([
  "single_choice",
  "multi_select",
  "true_false",
  "fill_blank",
  "numeric",
  "numeric_group",
  "matching",
  "ordering",
  "block_order",
  "trace_table",
]);

function isString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function uniqueIds(items) {
  if (!Array.isArray(items)) return false;
  const ids = items.map((item) => item && item.id);
  return ids.every(isString) && new Set(ids).size === ids.length;
}

function validExplanations(items) {
  return items.every((item) => item.explanation === undefined || isString(item.explanation));
}

function sameSet(left, right) {
  if (!Array.isArray(left) || !Array.isArray(right)) return false;
  return left.length === right.length
    && new Set(left).size === left.length
    && left.every((value) => right.includes(value));
}

function normalizeText(value, caseSensitive = false) {
  const normalized = String(value ?? "").trim().replace(/\s+/g, " ");
  return caseSensitive ? normalized : normalized.toLocaleLowerCase();
}

function validNumberAnswer(value, expected, tolerance = 0) {
  if ((typeof value !== "number" && typeof value !== "string")
    || (typeof value === "string" && value.trim() === "")) return false;
  const number = Number(value);
  return Number.isFinite(number) && Math.abs(number - expected) <= tolerance;
}

function validNumericDefinition(item) {
  return typeof item.answer === "number" && Number.isFinite(item.answer)
    && (item.tolerance === undefined || (typeof item.tolerance === "number"
      && Number.isFinite(item.tolerance) && item.tolerance >= 0));
}

export function choiceFeedback(selected, expected) {
  if (expected) return selected ? "Correct choice · selected" : "Correct choice · missed";
  return selected ? "Incorrect choice · selected" : "Incorrect choice · not selected";
}

export function gradeQuestion(question, answer) {
  switch (question.type) {
    case "single_choice":
      return { correct: answer === question.answer };

    case "multi_select":
      return { correct: sameSet(answer, question.answer) };

    case "true_false":
      return { correct: answer === question.answer };

    case "fill_blank": {
      const parts = Object.fromEntries(question.blanks.map((blank) => {
        const accepted = blank.answers.map((value) => normalizeText(value, blank.caseSensitive));
        return [blank.id, accepted.includes(normalizeText(answer && answer[blank.id], blank.caseSensitive))];
      }));
      return { correct: Object.values(parts).every(Boolean), parts };
    }

    case "numeric":
      return { correct: validNumberAnswer(answer, question.answer, question.tolerance) };

    case "numeric_group": {
      const parts = Object.fromEntries(question.parts.map((part) => [
        part.id, validNumberAnswer(answer?.[part.id], part.answer, part.tolerance),
      ]));
      return { correct: Object.values(parts).every(Boolean), parts };
    }

    case "matching": {
      const parts = Object.fromEntries(question.pairs.map((pair) => [
        pair.id, Boolean(answer && answer[pair.id] === question.answer[pair.id]),
      ]));
      return { correct: Object.values(parts).every(Boolean), parts };
    }

    case "ordering":
      return {
        correct: Array.isArray(answer)
          && answer.length === question.answer.length
          && answer.every((id, index) => id === question.answer[index]),
      };

    case "block_order": {
      const selected = Array.isArray(answer) ? answer : [];
      const exact = question.solutions.find((solution) => solution.length === selected.length
        && solution.every((id, index) => id === selected[index]));
      const reference = exact || question.solutions.reduce((best, solution) => {
        const score = (candidate) => candidate.filter((id, index) => selected[index] === id).length;
        return score(solution) > score(best) ? solution : best;
      });
      return { correct: Boolean(exact), reference };
    }

    case "trace_table": {
      const parts = Object.fromEntries(question.rows.flatMap((row) => row.cells.map((cell) => [
        cell.id,
        typeof cell.answer === "number"
          ? validNumberAnswer(answer?.[cell.id], cell.answer, cell.tolerance)
          : cell.answers.some((value) => normalizeText(value, cell.caseSensitive)
            === normalizeText(answer?.[cell.id], cell.caseSensitive)),
      ])));
      return { correct: Object.values(parts).every(Boolean), parts };
    }

    default:
      return { correct: false };
  }
}

export function validateBank(bank) {
  const errors = [];
  if (!bank || typeof bank !== "object" || !Array.isArray(bank.questions)) {
    return ["Question bank must contain a questions array."];
  }

  const questionIds = new Set();
  if (bank.defaultQuestionGroup !== undefined && !isString(bank.defaultQuestionGroup)) {
    errors.push("Default question group must be a non-empty string.");
  }
  if (bank.defaultQuestionStyle !== undefined && !["exam", "practice", "unclassified"].includes(bank.defaultQuestionStyle)) {
    errors.push("Invalid default question style.");
  }
  for (const [index, question] of bank.questions.entries()) {
    const prefix = `Question ${index + 1}`;
    if (!question || typeof question !== "object") {
      errors.push(`${prefix} must be an object.`);
      continue;
    }
    if (!isString(question.id) || questionIds.has(question.id)) {
      errors.push(`${prefix} needs a unique, non-empty id.`);
    }
    questionIds.add(question.id);
    if (!QUESTION_TYPES.has(question.type)) errors.push(`${prefix} has an unsupported type.`);
    if (!isString(question.prompt)) errors.push(`${prefix} needs a prompt.`);
    if (!isString(question.topic)) errors.push(`${prefix} needs a topic.`);
    if (question.title !== undefined && !isString(question.title)) errors.push(`${prefix} needs a non-empty title.`);
    if (question.group !== undefined && !isString(question.group)) errors.push(`${prefix} needs a non-empty group.`);
    if (question.style !== undefined && !["exam", "practice", "unclassified"].includes(question.style)) {
      errors.push(`${prefix} has an invalid question style.`);
    }

    const optionTypes = ["single_choice", "multi_select"];
    if (optionTypes.includes(question.type)) {
      if (!uniqueIds(question.options) || question.options.length < 2) {
        errors.push(`${prefix} needs at least two options with unique ids.`);
      } else if (!validExplanations(question.options)) {
        errors.push(`${prefix} option explanations must be non-empty strings.`);
      } else if (question.type === "single_choice" && !question.options.some((option) => option.id === question.answer)) {
        errors.push(`${prefix} answer must match an option id.`);
      } else if (question.type === "multi_select"
        && (!Array.isArray(question.answer)
          || question.answer.length === 0
          || !question.answer.every((id) => question.options.some((option) => option.id === id)))) {
        errors.push(`${prefix} answers must match one or more option ids.`);
      }
    }

    if (question.type === "true_false" && typeof question.answer !== "boolean") {
      errors.push(`${prefix} answer must be true or false.`);
    }
    if (question.type === "fill_blank") {
      if (!Array.isArray(question.blanks) || question.blanks.length === 0
        || !uniqueIds(question.blanks)
        || question.blanks.some((blank) => !Array.isArray(blank.answers) || blank.answers.length === 0)
        || !validExplanations(question.blanks)) {
        errors.push(`${prefix} needs blanks with ids and accepted answers.`);
      }
    }
    if (question.type === "numeric" && !validNumericDefinition(question)) {
      errors.push(`${prefix} needs a numeric answer and a non-negative tolerance.`);
    }
    if (question.type === "numeric_group"
      && (!uniqueIds(question.parts) || question.parts.length < 2
        || question.parts.some((part) => !isString(part.prompt) || !validNumericDefinition(part))
        || !validExplanations(question.parts))) {
      errors.push(`${prefix} needs numeric parts with unique ids, prompts, answers, and valid tolerances.`);
    }
    if (question.type === "matching") {
      if (!Array.isArray(question.pairs) || question.pairs.length < 2
        || !uniqueIds(question.pairs)
        || !uniqueIds(question.matchOptions)
        || question.pairs.some((pair) => !isString(pair.left))
        || !validExplanations(question.pairs)
        || question.pairs.some((pair) => !question.matchOptions.some((option) => option.id === question.answer?.[pair.id]))) {
        errors.push(`${prefix} needs matching pairs, options, and a valid answer mapping.`);
      }
    }
    if (question.type === "ordering") {
      const itemIds = question.items && question.items.map((item) => item.id);
      if (!uniqueIds(question.items) || question.items.length < 2
        || !Array.isArray(question.answer)
        || !sameSet(itemIds, question.answer)) {
        errors.push(`${prefix} needs items and an answer containing every item id once.`);
      }
    }
    if (question.type === "block_order") {
      const blockIds = Array.isArray(question.blocks) ? question.blocks.map((block) => block?.id) : [];
      if (!uniqueIds(question.blocks) || question.blocks.length < 2
        || question.blocks.some((block) => !isString(block.text))
        || !validExplanations(question.blocks)
        || !Array.isArray(question.solutions) || question.solutions.length === 0
        || question.solutions.some((solution) => !Array.isArray(solution) || solution.length === 0
          || new Set(solution).size !== solution.length || solution.some((id) => !blockIds.includes(id)))
        || !["code", "proof"].includes(question.blockMode)
        || (question.language !== undefined && !isString(question.language))) {
        errors.push(`${prefix} needs valid blocks, a mode, and one or more valid solution sequences.`);
      }
    }
    if (question.type === "trace_table") {
      const rows = question.rows;
      const columns = question.columns;
      const cells = Array.isArray(rows) ? rows.flatMap((row) => Array.isArray(row?.cells) ? row.cells : []) : [];
      if (!uniqueIds(columns) || columns.length === 0 || columns.some((column) => !isString(column.label))
        || !uniqueIds(rows) || rows.length === 0 || rows.some((row) => !isString(row.label)
          || !Array.isArray(row.cells) || row.cells.length !== columns.length
          || !sameSet(row.cells.map((cell) => cell?.columnId), columns.map((column) => column.id)))
        || !uniqueIds(cells) || !validExplanations(cells)
        || cells.some((cell) => (typeof cell.answer === "number"
          ? !validNumericDefinition(cell)
          : !Array.isArray(cell.answers) || cell.answers.length === 0 || !cell.answers.every(isString)))) {
        errors.push(`${prefix} needs labeled rows and columns with valid, uniquely identified cells.`);
      }
    }
    if (!isString(question.explanation)) errors.push(`${prefix} needs an explanation.`);
  }
  return errors;
}
