export function shuffle(items, random = Math.random) {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const other = Math.floor(random() * (index + 1));
    [result[index], result[other]] = [result[other], result[index]];
  }
  return result;
}

export function questionStatus(progress) {
  if (progress?.needsReview === true) return "incomplete";
  if (progress?.lastCorrect === true) return "right";
  if (progress?.lastCorrect === false) return "wrong";
  return "incomplete";
}

const LEGACY_STYLE_GROUPS = { exam: "Exam-style", practice: "Concept practice", unclassified: "Unclassified" };

export function questionGroup(question, bank) {
  return question.group
    ?? LEGACY_STYLE_GROUPS[question.style]
    ?? bank.defaultQuestionGroup
    ?? LEGACY_STYLE_GROUPS[bank.defaultQuestionStyle]
    ?? "Ungrouped";
}

export function questionGroups(bank) {
  return [...new Set(bank.questions.map((question) => questionGroup(question, bank)))]
    .sort((a, b) => a.localeCompare(b));
}

export function availableTopics(bank, groups) {
  return [...new Set(bank.questions
    .filter((question) => groups == null || groups.has(questionGroup(question, bank)))
    .map((question) => question.topic))].sort((a, b) => a.localeCompare(b));
}

export function availableModules(bank) {
  return [...new Set(bank.questions.map((q) => q.moduleId).filter(Boolean))].sort();
}

export function availableObjectives(bank) {
  return [...new Set(bank.questions.flatMap((q) => q.objectiveIds || []))].sort();
}

export function availableSkills(bank) {
  return [...new Set(bank.questions.map((q) => q.skill).filter(Boolean))].sort();
}

export function availableProvenance(bank) {
  return [...new Set(bank.questions.flatMap((q) => q.provenance || []))].sort();
}

export function availableDifficulties(bank) {
  return [...new Set(bank.questions.map((q) => q.difficulty).filter(Boolean))].sort();
}

export function availableExamFits(bank) {
  return [...new Set(bank.questions.map((q) => q.examFit).filter(Boolean))].sort();
}

export function buildQuestionDeck(bank, progress, filters, random = Math.random) {
  const result = [];
  const search = String(filters.search || "").trim().toLocaleLowerCase();
  for (const groupName of questionGroups(bank)) {
    if (filters.groups != null && !filters.groups.has(groupName)) continue;
    for (const status of ["incomplete", "wrong", "right"]) {
      if (filters.statuses != null && !filters.statuses.has(status)) continue;
      const questions = bank.questions.filter((question) => (
        questionGroup(question, bank) === groupName
        && questionStatus(progress[question.id]) === status
        && (filters.topics == null || filters.topics.has(question.topic))
        && (filters.modules === undefined || filters.modules === null || filters.modules.has(question.moduleId))
        && (filters.objectives === undefined || filters.objectives === null || (question.objectiveIds || []).some((id) => filters.objectives.has(id)))
        && (filters.skills === undefined || filters.skills === null || filters.skills.has(question.skill))
        && (filters.provenance === undefined || filters.provenance === null || (question.provenance || []).some((value) => filters.provenance.has(value)))
        && (filters.difficulties === undefined || filters.difficulties === null || filters.difficulties.has(question.difficulty))
        && (filters.examFits === undefined || filters.examFits === null || filters.examFits.has(question.examFit))
        && (!search || [question.title, question.topic, question.prompt, question.type]
          .filter((value) => value != null)
          .some((value) => String(value).toLocaleLowerCase().includes(search)))
      ));
      result.push(...(filters.randomize
        ? shuffle(questions, random)
        : questions.sort((a, b) => a.topic.localeCompare(b.topic))));
    }
  }
  return result;
}
