const CLOZE_PATTERN = /\{\{([^{}]*)\}\}/g;

function isString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function validStringList(value) {
  return Array.isArray(value) && value.length > 0
    && value.every(isString) && new Set(value).size === value.length;
}

export function clozeParts(text) {
  const parts = [];
  let lastIndex = 0;
  for (const match of text.matchAll(CLOZE_PATTERN)) {
    if (match.index > lastIndex) {
      parts.push({ type: "text", text: text.slice(lastIndex, match.index) });
    }
    parts.push({ type: "blank", answer: match[1] });
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < text.length) parts.push({ type: "text", text: text.slice(lastIndex) });
  return parts;
}

export function validClozeFront(front) {
  if (!isString(front)) return false;
  const blanks = front.match(CLOZE_PATTERN) || [];
  if (blanks.length === 0) return false;
  if (!blanks.every((blank) => isString(blank.slice(2, -2)))) return false;
  const remainder = front.replace(CLOZE_PATTERN, "");
  return !remainder.includes("{{") && !remainder.includes("}}");
}

export function validateCards(bank) {
  const errors = [];
  if (!bank || typeof bank !== "object" || !Array.isArray(bank.cards)) {
    return ["Flashcard file must contain a cards array."];
  }
  if (bank.schemaVersion !== undefined && bank.schemaVersion !== 1) {
    errors.push("Unsupported flashcard schema version.");
  }
  if (!isString(bank.courseId)) {
    errors.push("Flashcard file needs a courseId.");
  }

  const cardIds = new Set();
  for (const [index, card] of bank.cards.entries()) {
    let prefix = `Card ${index + 1}`;
    if (!card || typeof card !== "object" || Array.isArray(card)) {
      errors.push(`${prefix} must be an object.`);
      continue;
    }
    if (!isString(card.id) || cardIds.has(card.id)) {
      errors.push(`${prefix} needs a unique, non-empty id.`);
    } else {
      prefix = `Card ${card.id}`;
      cardIds.add(card.id);
    }
    if (!isString(card.front)) errors.push(`${prefix} needs a front.`);
    if (!isString(card.back)) errors.push(`${prefix} needs a back.`);
    if (!isString(card.topic)) errors.push(`${prefix} needs a topic.`);
    for (const field of ["moduleId", "group", "difficulty", "questionId"]) {
      if (card[field] !== undefined && !isString(card[field])) {
        errors.push(`${prefix} ${field} must be a non-empty string.`);
      }
    }
    if (!validStringList(card.sources)) {
      errors.push(`${prefix} needs one or more unique, non-empty sources.`);
    }
    if (card.objectiveIds !== undefined && !validStringList(card.objectiveIds)) {
      errors.push(`${prefix} objectiveIds must contain unique, non-empty ids.`);
    }
    if (card.cloze !== undefined && typeof card.cloze !== "boolean") {
      errors.push(`${prefix} cloze must be true or false.`);
    }
    if (card.cloze === true && !validClozeFront(card.front)) {
      errors.push(`${prefix} cloze cards need at least one non-empty {{blank}} on the front.`);
    }
  }
  return errors;
}
