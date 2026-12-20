import DOMPurify from "dompurify";
import { CONTENT_SANITIZE_OPTIONS, createContentRenderer } from "./content.js";
import { choiceFeedback, gradeQuestion, validateBank } from "./grading.js";
import { availableTopics, availableModules, availableObjectives, availableSkills, availableProvenance, availableDifficulties, availableExamFits, buildQuestionDeck, questionGroup, questionGroups, questionStatus, shuffle } from "./deck.js";
import { clozeParts, validateCards } from "./flashcards.js";
import { CARD_STATUS_LABELS, NO_MODULE_FILTER, cardCounts, cardGroup, cardQueue, cardStatus, filterCards, rateCard } from "./cards.js";
import { createProgressTracker } from "./progress.js";
import { readProgressJournal, writeProgressJournal } from "./progress-journal.js";
import "@fontsource-variable/ibm-plex-sans";
import "@fontsource-variable/ibm-plex-sans/wght-italic.css";
import "katex/dist/katex.min.css";
import "highlight.js/styles/github.css";
import "./styles.css";

const elements = {
  courseSelect: document.querySelector("#course-select"),
  shuffleToggle: document.querySelector("#shuffle-toggle"),
  moduleFilter: document.querySelector("#module-filter"),
  topicFilter: document.querySelector("#topic-filter"),
  statusFilter: document.querySelector("#status-filter"),
  advancedFiltersButton: document.querySelector("#advanced-filters-button"),
  questionSearch: document.querySelector("#question-search"),
  clearFilters: document.querySelector("#clear-filters"),
  moreFilters: document.querySelector("#more-filters"),
  activeFilterCount: document.querySelector("#active-filter-count"),
  practiceTab: document.querySelector("#practice-tab"),
  flashcardsTab: document.querySelector("#flashcards-tab"),
  resourcesTab: document.querySelector("#resources-tab"),
  practiceView: document.querySelector("#practice-view"),
  flashcardsView: document.querySelector("#flashcards-view"),
  resourcesView: document.querySelector("#resources-view"),
  flashcardsSummary: document.querySelector("#flashcards-summary"),
  flashcardEmpty: document.querySelector("#flashcard-empty"),
  cardOverview: document.querySelector("#card-overview"),
  cardOverviewHeading: document.querySelector("#card-overview-heading"),
  cardOverviewCount: document.querySelector("#card-overview-count"),
  cardStartButton: document.querySelector("#card-start-button"),
  cardShuffleToggle: document.querySelector("#card-shuffle-toggle"),
  cardModuleFilter: document.querySelector("#card-module-filter"),
  cardTopicFilter: document.querySelector("#card-topic-filter"),
  cardGroupFilter: document.querySelector("#card-group-filter"),
  cardStatusFilter: document.querySelector("#card-status-filter"),
  cardDueFilter: document.querySelector("#card-due-filter"),
  cardClearFilters: document.querySelector("#card-clear-filters"),
  cardOverviewList: document.querySelector("#card-overview-list"),
  cardOverviewButton: document.querySelector("#card-overview-button"),
  flashcardDetail: document.querySelector("#flashcard-detail"),
  flashcardTopic: document.querySelector("#flashcard-topic"),
  flashcardModule: document.querySelector("#flashcard-module"),
  flashcardClozeBadge: document.querySelector("#flashcard-cloze-badge"),
  flashcardPosition: document.querySelector("#flashcard-position"),
  flashcardFront: document.querySelector("#flashcard-front"),
  flashcardBack: document.querySelector("#flashcard-back"),
  flashcardHint: document.querySelector("#flashcard-hint"),
  flashcardRevealButton: document.querySelector("#flashcard-reveal-button"),
  flashcardRating: document.querySelector("#flashcard-rating"),
  flashcardReview: document.querySelector("#flashcard-review"),
  flashcardComplete: document.querySelector("#flashcard-complete"),
  flashcardCompleteText: document.querySelector("#flashcard-complete-text"),
  flashcardRestartButton: document.querySelector("#flashcard-restart-button"),
  courseKicker: document.querySelector("#course-kicker"),
  courseTitle: document.querySelector("#course-title"),
  masteryCount: document.querySelector("#mastery-count"),
  questionOverview: document.querySelector("#question-overview"),
  overviewCount: document.querySelector("#overview-count"),
  startPracticeButton: document.querySelector("#start-practice-button"),
  overviewList: document.querySelector("#overview-list"),
  overviewButton: document.querySelector("#overview-button"),
  questionDetail: document.querySelector("#question-detail"),
  progressBar: document.querySelector("#progress-bar"),
  questionType: document.querySelector("#question-type"),
  questionTopic: document.querySelector("#question-topic"),
  questionObjective: document.querySelector("#question-objective"),
  questionSkill: document.querySelector("#question-skill"),
  questionPosition: document.querySelector("#question-position"),
  questionPrompt: document.querySelector("#question-prompt"),
  answerForm: document.querySelector("#answer-form"),
  feedback: document.querySelector("#feedback"),
  previousButton: document.querySelector("#previous-button"),
  checkButton: document.querySelector("#check-button"),
  nextButton: document.querySelector("#next-button"),
  appStatus: document.querySelector("#app-status"),
  progressStatus: document.querySelector("#progress-status"),
  saveCheckpoint: document.querySelector("#save-checkpoint"),
  resourceList: document.querySelector("#resource-list"),
  resourceContent: document.querySelector("#resource-content"),
};
const progressTrackers = new Map();
const journalErrors = new Map();

const appState = {
  courses: [],
  course: null,
  bank: null,
  resources: [],
  flashcards: [],
  cardSession: [],
  cardQueue: [],
  cardIndex: 0,
  cardRevealed: false,
  cardView: "overview",
  cardFilters: { moduleId: "", topic: "", group: "", status: "", due: "" },
  learningObjectives: null,
  deck: [],
  questionIndex: 0,
  submitted: false,
  answer: null,
  blockOrder: null,
  activeResourceId: null,
  progress: {},
  deckNeedsRefresh: false,
  drafts: new Map(),
  filterSelections: { modules: null, topics: null, statuses: null, objectives: null, skills: null, provenance: null, difficulties: null, examFits: null },
};

const TYPE_LABELS = {
  single_choice: "Single choice",
  multi_select: "Select all that apply",
  true_false: "True / false",
  fill_blank: "Fill in the blank",
  numeric: "Numeric",
  numeric_group: "Multi-part numeric",
  matching: "Matching",
  ordering: "Ordering",
  block_order: "Code / proof blocks",
  trace_table: "Trace table",
};
const STATUS_LABELS = { incomplete: "Incomplete", wrong: "Incorrect", right: "Correct" };
const FILTER_KINDS = ["modules", "topics", "statuses", "objectives", "skills", "provenance", "difficulties", "examFits"];
const ADVANCED_FILTER_KINDS = ["objectives", "skills", "provenance", "difficulties", "examFits"];

const TYPE_ICONS = {
  single_choice: "○",
  multi_select: "☑",
  true_false: "T/F",
  fill_blank: "_",
  numeric: "#",
  numeric_group: "#+",
  matching: "↔",
  ordering: "1–3",
  block_order: "</>",
  trace_table: "▦",
};

function createElement(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function statusMarker(status, label) {
  const marker = createElement("span", `overview-status is-${status}`);
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
  svg.classList.add("status-icon");
  svg.setAttribute("aria-hidden", "true");
  use.setAttribute("href", `#status-${status}`);
  svg.append(use);
  marker.append(svg);
  if (label) {
    marker.title = label;
    marker.setAttribute("role", "img");
    marker.setAttribute("aria-label", label);
  } else {
    marker.setAttribute("aria-hidden", "true");
  }
  return marker;
}

const { renderMarkdown, renderInline } = createContentRenderer((html) => DOMPurify.sanitize(html, CONTENT_SANITIZE_OPTIONS));

function richText(text, className = "") {
  const element = createElement("span", className);
  element.innerHTML = renderInline(text);
  return element;
}

function plainText(text, inline = true) {
  const template = document.createElement("template");
  template.innerHTML = inline ? renderInline(text) : renderMarkdown(text);
  template.content.querySelectorAll(".katex").forEach((math) => {
    math.replaceWith(document.createTextNode(math.querySelector("annotation")?.textContent || math.textContent));
  });
  return template.content.textContent.replace(/\s+/g, " ").trim();
}

async function fetchJson(path) {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`Could not load ${path} (${response.status}).`);
  return response.json();
}

async function fetchOptionalJson(path) {
  const response = await fetch(path);
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Could not load ${path} (${response.status}).`);
  return response.json();
}

function setStatus(message, kind = "") {
  elements.appStatus.textContent = message;
  elements.appStatus.className = `app-status${kind ? ` ${kind}` : ""}`;
}

async function progressRequest(path, options = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3000);
  let response;
  try {
    response = await fetch(path, { ...options, signal: controller.signal });
  } catch {
    throw new Error("Cannot reach the local progress server. Start or restart npm run dev.");
  } finally {
    clearTimeout(timeout);
  }
  if (!response.headers.get("content-type")?.includes("application/json")) {
    throw new Error("Local progress service unavailable. Restart npm run dev or Vite preview.");
  }
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || `Progress request failed (${response.status}).`);
  return result;
}

async function loadProgress(courseId) {
  const stored = await progressRequest(`/api/progress?course=${encodeURIComponent(courseId)}`);
  if (stored.exists) return { progress: stored.progress, message: "" };

  let saved;
  try {
    saved = localStorage.getItem(`studybench-progress:${courseId}`);
  } catch (error) {
    return { progress: stored.progress, message: `Could not check for older browser progress: ${error.message}` };
  }
  if (!saved) return { progress: stored.progress, message: "" };
  let legacy;
  try {
    legacy = JSON.parse(saved);
  } catch {
    throw new Error("Older browser progress is invalid JSON; it was not overwritten or imported.");
  }
  if (!legacy || typeof legacy !== "object" || Array.isArray(legacy)) {
    throw new Error("Older browser progress has an invalid format; it was not overwritten or imported.");
  }
  if (Object.keys(legacy).length === 0) return { progress: stored.progress, message: "" };
  const result = await progressRequest("/api/progress", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "import", courseId, progress: legacy }),
  });
  return {
    progress: result.progress,
    message: result.imported
      ? "Existing browser progress imported into the local file."
      : "Local file progress already exists; older browser progress was not imported.",
  };
}

function renderProgressStatus() {
  const entries = [...progressTrackers.entries()];
  const failed = entries.find(([, tracker]) => tracker.state.error);
  const journalFailure = journalErrors.entries().next().value;
  const pending = entries.some(([, tracker]) => tracker.state.pending.length > 0);
  const saving = entries.some(([, tracker]) => tracker.state.saving);
  let message;
  let kind = "";
  if (failed) {
    const [courseId, tracker] = failed;
    const prefix = tracker.state.pending.length ? "Checkpoint not saved" : "Progress could not be loaded";
    message = `${prefix} for ${courseId}: ${tracker.state.error} Retrying automatically; keep this page open.`;
    if (journalFailure) message += ` Recovery storage is also unavailable for ${journalFailure[0]}: ${journalFailure[1]}`;
    kind = "status-error";
  } else if (journalFailure) {
    message = `Recovery storage unavailable for ${journalFailure[0]}: ${journalFailure[1]} Unsaved changes may be lost if this page closes before saving.`;
    kind = "status-warning";
  } else if (saving) {
    message = "Saving checkpoint…";
  } else if (pending) {
    message = "Changes not yet saved. Saving shortly.";
  } else {
    message = "Progress is up to date on this computer.";
  }
  elements.progressStatus.textContent = message;
  elements.progressStatus.className = `app-status${kind ? ` ${kind}` : ""}`;
  elements.saveCheckpoint.disabled = entries.every(([, tracker]) => tracker.state.saving
    || (tracker.state.loaded && tracker.state.pending.length === 0));
}

function onProgressChange(courseId, state, details = {}) {
  if (appState.course) renderProgressStatus();
  if (appState.course?.id !== courseId) return;
  appState.progress = state.progress;
  if (!elements.flashcardsView.hidden) renderFlashcards();
  if (details.rebased) {
    appState.deckNeedsRefresh = true;
    if (!elements.questionOverview.hidden) startDeck();
    else {
      updateMastery();
      updateMastery();
    }
    if (details.message) setStatus(details.message, "status-warning");
  }
}

async function getProgressTracker(courseId) {
  if (progressTrackers.has(courseId)) return { tracker: progressTrackers.get(courseId), message: "" };
  let initialUpdates = [];
  let journalBlocked = false;
  try {
    initialUpdates = readProgressJournal(localStorage, courseId);
  } catch (error) {
    journalBlocked = true;
    journalErrors.set(courseId, `${error.message} Existing recovery data was not overwritten.`);
  }
  let saved;
  let initialError = "";
  try {
    saved = await loadProgress(courseId);
  } catch (error) {
    initialError = error.message;
  }
  const tracker = createProgressTracker({
    initialProgress: saved?.progress,
    initialUpdates,
    loaded: Boolean(saved),
    initialError,
    load: () => loadProgress(courseId),
    save: (progress) => progressRequest("/api/progress", {
      method: "POST",
      keepalive: true,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "checkpoint", courseId, progress }),
    }),
    onChange: (state, details) => {
      if (!journalBlocked) {
        try {
          writeProgressJournal(localStorage, courseId, state);
          journalErrors.delete(courseId);
        } catch (error) {
          journalErrors.set(courseId, error.message);
        }
      }
      onProgressChange(courseId, state, details);
    },
  });
  progressTrackers.set(courseId, tracker);
  return { tracker, message: saved?.message || "" };
}

function initialOrdering(question) {
  const itemIds = question.items.map((item) => item.id);
  let order = shuffle(itemIds);
  while (order.every((id, index) => id === question.answer[index])) {
    order = shuffle(itemIds);
  }
  return order;
}

function cloneDraftValue(value) {
  return value == null ? value : structuredClone(value);
}

function saveCurrentDraft() {
  const question = appState.deck[appState.questionIndex];
  if (!question) return;
  if (appState.answer !== null || appState.blockOrder !== null || appState.submitted) {
    appState.drafts.set(question.id, {
      answer: cloneDraftValue(appState.answer),
      blockOrder: cloneDraftValue(appState.blockOrder),
      submitted: appState.submitted,
    });
  }
}

function populatePrimaryFilters() {
  if (!appState.bank) return;
  const moduleNames = {
    "message-passing": "Message passing",
    primitives: "Parallel primitives",
    algorithms: "Algorithms and performance",
    architectures: "Architectures",
    "data-parallel": "Data-parallel CUDA",
  };
  elements.moduleFilter.replaceChildren(createElement("option", "", "All modules"));
  elements.moduleFilter.firstElementChild.value = "";
  availableModules(appState.bank).forEach((moduleId) => {
    const option = createElement("option", "", moduleNames[moduleId] || moduleId);
    option.value = moduleId;
    elements.moduleFilter.append(option);
  });
  elements.topicFilter.value = "";
  elements.statusFilter.value = "";
  populateTopicOptions();
}

function populateTopicOptions() {
  if (!appState.bank) return;
  const moduleId = elements.moduleFilter.value;
  const topics = [...new Set(appState.bank.questions
    .filter((question) => !moduleId || question.moduleId === moduleId)
    .map((question) => question.topic))].sort((a, b) => a.localeCompare(b));
  elements.topicFilter.replaceChildren(createElement("option", "", "All topics"));
  elements.topicFilter.firstElementChild.value = "";
  topics.forEach((topic) => elements.topicFilter.append(createElement("option", "", topic)));
  elements.topicFilter.options[0].selected = true;
}

function filteredQuestions() {
  return buildQuestionDeck(appState.bank, appState.progress, {
    ...appState.filterSelections,
    search: elements.questionSearch.value,
    randomize: elements.shuffleToggle.checked,
  });
}

function filterValues(kind) {
  if (kind === "modules") return availableModules(appState.bank);
  if (kind === "topics") return availableTopics(appState.bank, null);
  if (kind === "objectives") return availableObjectives(appState.bank);
  if (kind === "skills") return availableSkills(appState.bank);
  if (kind === "provenance") return availableProvenance(appState.bank);
  if (kind === "difficulties") return availableDifficulties(appState.bank);
  if (kind === "examFits") return availableExamFits(appState.bank);
  return Object.keys(STATUS_LABELS);
}

function updateFilterDisplay(kind) {
  const values = filterValues(kind);
  const selected = appState.filterSelections[kind];
  const selectedValues = selected === null ? values : values.filter((value) => selected.has(value));
  const selectedCount = selectedValues.length;
  const summary = document.querySelector(`#${kind}-count`);
  const displayValues = selectedValues.map((value) => kind === "statuses" ? STATUS_LABELS[value] : value);
  summary.textContent = values.length === 0 ? "None available"
    : selectedCount === values.length ? `All ${values.length}`
    : selectedCount === 0 ? "None selected"
    : selectedCount <= 2 ? displayValues.join(", ") : `${selectedCount} of ${values.length}`;
  summary.title = summary.textContent;
  document.querySelectorAll(`#${kind}-options input`).forEach((input) => {
    input.checked = selected === null || selected.has(input.value);
  });
  return selectedCount !== values.length;
}

function renderFilterOptions(kind) {
  const container = document.querySelector(`#${kind}-options`);
  const values = filterValues(kind);
  container.replaceChildren();
  if (values.length === 0) {
    container.append(createElement("p", "filter-empty", "No options available."));
  }
  values.forEach((value) => {
    const label = createElement("label", "filter-option");
    const input = document.createElement("input");
    input.type = "checkbox";
    input.value = value;
    input.addEventListener("change", () => {
      const current = appState.filterSelections[kind];
      const selected = current === null ? new Set(filterValues(kind)) : new Set(current);
      if (input.checked) selected.add(value);
      else selected.delete(value);
      appState.filterSelections[kind] = selected;
      startDeck();
    });
    label.append(input, document.createTextNode(kind === "statuses" ? STATUS_LABELS[value] : value));
    container.append(label);
  });
  updateFilterDisplay(kind);
}

function startDeck() {
  const currentId = appState.deck[appState.questionIndex]?.id;
  saveCurrentDraft();
  const activeFilters = ADVANCED_FILTER_KINDS.map(updateFilterDisplay).filter(Boolean).length
    + Number(elements.shuffleToggle.checked);
  elements.activeFilterCount.textContent = activeFilters ? `· ${activeFilters} active` : "";
  appState.deck = filteredQuestions();
  const matchingIndex = currentId ? appState.deck.findIndex((question) => question.id === currentId) : -1;
  appState.questionIndex = matchingIndex >= 0 ? matchingIndex : 0;
  appState.deckNeedsRefresh = false;
  elements.startPracticeButton.disabled = appState.deck.length === 0;
  elements.startPracticeButton.textContent = appState.deck.length
    ? `Start practicing · ${appState.deck.length}`
    : "No matching questions";
  renderOverview();
  renderQuestion();
}

function renderOverview() {
  elements.overviewList.replaceChildren();
  const count = appState.deck.length;
  elements.overviewCount.textContent = `${count} ${count === 1 ? "question" : "questions"}`;

  if (appState.course?.overview === "objectives") {
    renderObjectiveDashboard();
    return;
  }

  if (count === 0) {
    elements.overviewList.append(createElement("p", "empty-state", "No questions match the selected filters."));
    return;
  }

  for (const name of questionGroups(appState.bank)) {
    const groupQuestions = appState.deck.filter((question) => questionGroup(question, appState.bank) === name);
    if (!groupQuestions.length) continue;
    const group = createElement("details", "overview-group");
    group.open = true;
    group.append(createElement("summary", "overview-group-heading", `${name} · ${groupQuestions.length}`));
    for (const status of ["incomplete", "wrong", "right"]) {
      const statusQuestions = groupQuestions.filter((question) => questionStatus(appState.progress[question.id]) === status);
      if (!statusQuestions.length) continue;
      group.append(renderOverviewStatus(status, statusQuestions));
    }
    elements.overviewList.append(group);
  }
}

function renderObjectiveDashboard() {
  const moduleNames = new Map();
  const objectiveMap = new Map();
  if (appState.learningObjectives) {
    appState.learningObjectives.modules.forEach((module) => {
      moduleNames.set(module.id, module.title || module.id);
      module.objectives.forEach((objective) => objectiveMap.set(objective.id, objective.text));
    });
  }

  const selectedModule = appState.filterSelections.modules;
  const selectedTopic = appState.filterSelections.topics;
  const selectedStatus = appState.filterSelections.statuses;
  const moduleIds = selectedModule === null
    ? availableModules(appState.bank)
    : [...selectedModule].filter((id) => availableModules(appState.bank).includes(id));

  let practiced = 0;
  let mastered = 0;
  let visibleObjectiveCount = 0;

  moduleIds.forEach((moduleId) => {
    const moduleQuestions = appState.bank.questions.filter((question) => question.moduleId === moduleId);
    const objectiveIds = [...new Set(moduleQuestions.flatMap((question) => question.objectiveIds || []))].sort();
    if (!objectiveIds.length) return;

    const moduleCard = createElement("details", "objective-module");
    moduleCard.open = true;
    const moduleTitle = createElement("summary", "objective-module-heading");
    moduleTitle.textContent = `${moduleNames.get(moduleId) || moduleId}`;
    moduleCard.append(moduleTitle);

    const objectiveList = createElement("div", "objective-list");
    objectiveIds.forEach((objectiveId) => {
      const questions = appState.bank.questions.filter((question) =>
        question.moduleId === moduleId
        && (question.objectiveIds || []).includes(objectiveId)
        && (selectedTopic == null || selectedTopic.has(question.topic))
        && (selectedStatus == null || selectedStatus.has(questionStatus(appState.progress[question.id])))
      );
      if (!questions.length) return;

      visibleObjectiveCount += 1;
      const attempted = questions.filter((question) => (appState.progress[question.id]?.attempts || 0) > 0);
      const correct = questions.filter((question) => questionStatus(appState.progress[question.id]) === "right");
      const needsReview = questions.filter((question) => questionStatus(appState.progress[question.id]) === "incomplete" && appState.progress[question.id]?.needsReview);
      if (attempted.length) practiced += 1;
      if (questions.length === correct.length) mastered += 1;

      const card = createElement("article", "objective-card");
      const title = createElement("h4", "objective-title", objectiveMap.get(objectiveId) || objectiveId);
      const meta = createElement("div", "objective-meta");
      meta.append(createElement("span", "", `${correct.length} correct · ${attempted.length} attempted · ${questions.length} questions`));
      if (needsReview.length) meta.append(createElement("span", "objective-review", `${needsReview.length} review`));

      const progress = createElement("div", "objective-progress");
      const fill = createElement("span", "objective-progress-fill");
      fill.style.width = `${questions.length ? (correct.length / questions.length) * 100 : 0}%`;
      progress.append(fill);

      const practiceButton = createElement("button", "button objective-practice", "Practice objective");
      practiceButton.type = "button";
      practiceButton.addEventListener("click", () => {
        appState.filterSelections.modules = new Set([moduleId]);
        appState.filterSelections.objectives = new Set([objectiveId]);
        appState.filterSelections.topics = null;
        appState.filterSelections.statuses = selectedStatus;
        elements.moduleFilter.value = moduleId;
        populateTopicOptions();
        ADVANCED_FILTER_KINDS.forEach(renderFilterOptions);
        startDeck();
        openFirstDeckQuestion();
      });

      card.append(title, meta, progress, practiceButton);
      objectiveList.append(card);
    });

    if (objectiveList.children.length) {
      moduleCard.append(objectiveList);
      elements.overviewList.append(moduleCard);
    }
  });

  const count = appState.deck.length;
  const summary = createElement("div", "objective-summary");
  const summaryText = createElement("div", "objective-summary-text");
  summaryText.append(createElement("strong", "", `${practiced} of ${visibleObjectiveCount} objectives practiced`));
  summaryText.append(createElement("span", "", `${mastered} mastered · ${count} matching questions`));
  const practiceAll = createElement("button", "button button-primary objective-practice-all", `Practice ${count} matching ${count === 1 ? "question" : "questions"}`);
  practiceAll.type = "button";
  practiceAll.disabled = count === 0;
  practiceAll.addEventListener("click", openFirstDeckQuestion);
  summary.append(summaryText, practiceAll);
  elements.overviewList.prepend(summary);

  if (!visibleObjectiveCount) elements.overviewList.append(createElement("p", "empty-state", "No objectives match the selected filters."));
}

function renderOverviewStatus(status, statusQuestions) {
  const statusGroup = createElement("details", "overview-status-group");
  statusGroup.open = true;
  const statusSummary = createElement("summary", "overview-status-heading");
  statusSummary.append(statusMarker(status), createElement("span", "", `${STATUS_LABELS[status]} · ${statusQuestions.length}`));
  statusGroup.append(statusSummary);
  const list = createElement("div", "overview-grid");
  statusQuestions.forEach((question) => {
    const index = appState.deck.indexOf(question);
    const button = createElement("button", "overview-item");
    button.type = "button";
    const progress = appState.progress[question.id];
    const statusLabel = status === "incomplete" && progress?.needsReview
      ? "Incomplete: marked for review"
      : status === "incomplete" && progress?.attempts > 0
      ? "Incomplete: previous result unavailable" : STATUS_LABELS[status];
    const meta = createElement("span", "overview-item-meta");
    meta.append(createElement("span", "overview-topic", question.topic), statusMarker(status, statusLabel));
    const preview = plainText(question.prompt, false);
    const fallback = preview.split(/(?<=[.!?])\s/)[0];
    const title = question.title || (fallback.length > 78 ? `${fallback.slice(0, 75).trimEnd()}…` : fallback);
    const type = createElement("span", "overview-type");
    type.append(createElement("span", "type-icon", TYPE_ICONS[question.type] || "•"), document.createTextNode(` ${TYPE_LABELS[question.type] || question.type}`));
    button.append(meta, createElement("span", "overview-title", title), type);
    button.addEventListener("click", () => {
      saveCurrentDraft();
      appState.questionIndex = index;
      elements.questionOverview.hidden = true;
      elements.questionDetail.hidden = false;
      renderQuestion();
      elements.questionPrompt.focus();
    });
    list.append(button);
  });
  statusGroup.append(list);
  return statusGroup;
}

function openResourceView(resourceId) {
  setTab("resources");
  renderResource(resourceId);
}

function openPracticeQuestion(questionId) {
  const question = appState.bank?.questions.find((entry) => entry.id === questionId);
  if (!question) return;
  appState.filterSelections = Object.fromEntries(FILTER_KINDS.map((kind) => [kind, null]));
  elements.moduleFilter.value = "";
  populatePrimaryFilters();
  ADVANCED_FILTER_KINDS.forEach(renderFilterOptions);
  elements.shuffleToggle.checked = false;
  elements.questionSearch.value = "";
  startDeck();
  const index = appState.deck.findIndex((entry) => entry.id === questionId);
  if (index === -1) return;
  appState.questionIndex = index;
  setTab("practice");
  elements.questionOverview.hidden = true;
  elements.questionDetail.hidden = false;
  renderQuestion();
  elements.questionPrompt.focus();
}

function openFirstDeckQuestion() {
  if (!appState.deck.length) return;
  appState.questionIndex = 0;
  appState.submitted = false;
  appState.answer = null;
  appState.blockOrder = null;
  elements.questionOverview.hidden = true;
  elements.questionDetail.hidden = false;
  renderQuestion();
  elements.questionPrompt.focus();
}

function showOverview() {
  saveCurrentDraft();
  if (appState.deckNeedsRefresh) startDeck();
  else renderOverview();
  elements.questionDetail.hidden = true;
  elements.questionOverview.hidden = false;
  document.querySelector("#overview-heading").focus();
}

function cardModuleLabel(moduleId) {
  if (!moduleId) return "";
  const match = /^ch(\d+)$/.exec(moduleId);
  if (match && appState.learningObjectives) {
    const chapter = Number(match[1]);
    const module = appState.learningObjectives.modules.find((entry) => entry.chapter === chapter);
    if (module?.title) return module.title;
  }
  return moduleId;
}

function filteredCards() {
  return filterCards(appState.flashcards, appState.progress.cards, appState.cardFilters);
}

function cardOptionCount(kind, value) {
  return filterCards(appState.flashcards, appState.progress.cards, {
    ...appState.cardFilters,
    [kind]: value,
  }).length;
}

function setCardSelect(select, allLabel, entries, current) {
  select.replaceChildren(createElement("option", "", allLabel));
  select.firstElementChild.value = "";
  for (const [value, label, count] of entries) {
    const option = createElement("option", "", `${label} (${count})`);
    option.value = value;
    select.append(option);
  }
  const valid = entries.some(([value]) => value === current);
  select.value = valid ? current : "";
  return valid ? current : "";
}

function populateCardFilters() {
  const cards = appState.flashcards;
  const moduleEntries = [...new Set(cards.map((card) => card.moduleId || NO_MODULE_FILTER))]
    .map((moduleId) => [
      moduleId,
      moduleId === NO_MODULE_FILTER ? "No module" : cardModuleLabel(moduleId),
      cardOptionCount("moduleId", moduleId),
    ]);
  const moduleScoped = filterCards(cards, appState.progress.cards, {
    moduleId: appState.cardFilters.moduleId,
    topic: "",
    group: "",
    status: "",
    due: "",
  });
  const topicEntries = [...new Set(moduleScoped.map((card) => card.topic))]
    .sort((a, b) => a.localeCompare(b))
    .map((topic) => [topic, topic, cardOptionCount("topic", topic)]);
  const groupEntries = [...new Set(cards.map(cardGroup))]
    .sort((a, b) => a.localeCompare(b))
    .map((group) => [group, group, cardOptionCount("group", group)]);
  const statusEntries = Object.entries(CARD_STATUS_LABELS)
    .map(([value, label]) => [value, label, cardOptionCount("status", value)]);
  const dueEntries = [["due", "Due now", cardOptionCount("due", "due")]];

  appState.cardFilters.moduleId = setCardSelect(elements.cardModuleFilter, "All modules", moduleEntries, appState.cardFilters.moduleId);
  appState.cardFilters.topic = setCardSelect(elements.cardTopicFilter, "All topics", topicEntries, appState.cardFilters.topic);
  appState.cardFilters.group = setCardSelect(elements.cardGroupFilter, "All groups", groupEntries, appState.cardFilters.group);
  appState.cardFilters.status = setCardSelect(elements.cardStatusFilter, "All statuses", statusEntries, appState.cardFilters.status);
  appState.cardFilters.due = setCardSelect(elements.cardDueFilter, "All cards", dueEntries, appState.cardFilters.due);
}

function openCardSession(cards, startIndex = 0, pin = false) {
  const shuffled = elements.cardShuffleToggle.checked;
  appState.cardSession = [...cards];
  appState.cardQueue = cardQueue(cards, { pinIndex: pin ? startIndex : null, shuffled });
  appState.cardIndex = shuffled && pin ? 0 : startIndex;
  appState.cardRevealed = false;
  appState.cardView = "session";
  renderFlashcards();
  elements.flashcardFront.focus();
}

function renderFlashcardsSummary() {
  const total = appState.flashcards.length;
  if (!total) {
    elements.flashcardsSummary.textContent = "";
    return;
  }
  const cards = filteredCards();
  const counts = cardCounts(cards, appState.progress.cards);
  elements.flashcardsSummary.textContent = `${cards.length} of ${total} cards · ${counts.new} new · ${counts.learning} learning · ${counts.known} known`;
}

function renderClozeFront(front) {
  const fragment = document.createDocumentFragment();
  for (const part of clozeParts(front)) {
    if (part.type === "text") {
      fragment.append(richText(part.text));
    } else {
      const blank = createElement("span", "cloze-blank", "_____");
      blank.setAttribute("aria-label", "Hidden answer");
      fragment.append(blank);
    }
  }
  return fragment;
}

function renderMarkdownBlock(markdown) {
  const block = createElement("div");
  block.innerHTML = renderMarkdown(markdown);
  return block;
}

function renderCardOverview() {
  const hasCards = appState.flashcards.length > 0;
  elements.cardOverview.hidden = !hasCards;
  elements.flashcardEmpty.hidden = hasCards;
  elements.cardOverviewButton.hidden = true;
  elements.flashcardDetail.hidden = true;
  elements.flashcardComplete.hidden = true;
  if (!hasCards) {
    renderFlashcardsSummary();
    return;
  }
  populateCardFilters();
  renderFlashcardsSummary();
  const cards = filteredCards();
  const total = appState.flashcards.length;
  elements.cardOverviewCount.textContent = cards.length === total
    ? `${total} ${total === 1 ? "card" : "cards"}`
    : `${cards.length} of ${total} cards`;
  elements.cardStartButton.disabled = cards.length === 0;
  elements.cardStartButton.textContent = cards.length
    ? `Study ${cards.length} ${cards.length === 1 ? "card" : "cards"}`
    : "No matching cards";
  elements.cardOverviewList.replaceChildren();
  if (cards.length === 0) {
    elements.cardOverviewList.append(createElement("p", "empty-state", "No cards match the selected filters."));
    return;
  }
  const modules = new Map();
  for (const card of cards) {
    const moduleId = card.moduleId || NO_MODULE_FILTER;
    if (!modules.has(moduleId)) modules.set(moduleId, []);
    modules.get(moduleId).push(card);
  }
  for (const [moduleId, moduleCards] of modules) {
    const counts = cardCounts(moduleCards, appState.progress.cards);
    const label = moduleId === NO_MODULE_FILTER ? "No module" : cardModuleLabel(moduleId);
    const group = createElement("details", "overview-group");
    group.open = true;
    group.append(createElement("summary", "overview-group-heading",
      `${label} · ${moduleCards.length} ${moduleCards.length === 1 ? "card" : "cards"} · ${counts.new} new · ${counts.learning} learning · ${counts.known} known`));
    const grid = createElement("div", "overview-grid");
    moduleCards.forEach((card) => {
      const status = cardStatus(appState.progress.cards?.[card.id]);
      const button = createElement("button", "overview-item card-overview-item");
      button.type = "button";
      const meta = createElement("span", "overview-item-meta");
      meta.append(
        createElement("span", "overview-topic", card.topic),
        createElement("span", `card-status is-${status}`, CARD_STATUS_LABELS[status]),
      );
      const front = plainText(card.front, false);
      const preview = front.length > 78 ? `${front.slice(0, 75).trimEnd()}…` : front;
      const labels = createElement("span", "card-overview-labels");
      labels.append(createElement("span", "overview-title", preview));
      const cardGroupLabel = cardGroup(card);
      labels.append(createElement("span", "overview-type", `${cardGroupLabel}${card.cloze ? " · Cloze" : ""}`));
      button.append(meta, labels);
      button.addEventListener("click", () => openCardSession(filteredCards(), cards.indexOf(card), true));
      grid.append(button);
    });
    group.append(grid);
    elements.cardOverviewList.append(group);
  }
}

function showCardOverview() {
  appState.cardView = "overview";
  renderFlashcards();
  elements.cardOverviewHeading.focus();
}

function renderCardReview(card) {
  elements.flashcardReview.replaceChildren();
  if (!card || !appState.cardRevealed) {
    elements.flashcardReview.hidden = true;
    return;
  }
  const noteButtons = [];
  for (const sourceId of card.sources || []) {
    const resource = appState.resources.find((entry) => entry.id === sourceId);
    if (!resource) continue;
    const button = createElement("button", "text-button", resource.title);
    button.type = "button";
    button.addEventListener("click", () => openResourceView(resource.id));
    noteButtons.push(button);
  }
  let questionButton = null;
  if (card.questionId && appState.bank?.questions.some((entry) => entry.id === card.questionId)) {
    questionButton = createElement("button", "text-button", "Practice a matching question");
    questionButton.type = "button";
    questionButton.addEventListener("click", () => openPracticeQuestion(card.questionId));
  }
  if (!noteButtons.length && !questionButton) {
    elements.flashcardReview.hidden = true;
    return;
  }
  elements.flashcardReview.append(createElement("span", "", "Review this card:"), ...noteButtons);
  if (questionButton) elements.flashcardReview.append(questionButton);
  elements.flashcardReview.hidden = false;
}

function renderFlashcards() {
  const hasCards = appState.flashcards.length > 0;
  if (!hasCards || appState.cardView === "overview") {
    renderCardOverview();
    return;
  }
  renderFlashcardsSummary();
  const card = appState.cardQueue[appState.cardIndex];
  elements.cardOverview.hidden = true;
  elements.flashcardEmpty.hidden = true;
  elements.cardOverviewButton.hidden = false;
  elements.flashcardDetail.hidden = !card;
  if (!card) {
    elements.flashcardReview.hidden = true;
    elements.flashcardComplete.hidden = false;
    elements.flashcardCompleteText.textContent = `You reviewed all ${appState.cardSession.length} cards in this session.`;
    return;
  }
  elements.flashcardComplete.hidden = true;
  elements.flashcardTopic.textContent = card.topic || "";
  elements.flashcardModule.textContent = cardModuleLabel(card.moduleId);
  elements.flashcardModule.hidden = !card.moduleId;
  elements.flashcardClozeBadge.hidden = !card.cloze;
  elements.flashcardPosition.textContent = `Card ${appState.cardIndex + 1} of ${appState.cardQueue.length}`;
  if (card.cloze) elements.flashcardFront.replaceChildren(renderClozeFront(card.front));
  else elements.flashcardFront.replaceChildren(renderMarkdownBlock(card.front));
  elements.flashcardBack.replaceChildren(renderMarkdownBlock(card.back));
  elements.flashcardBack.hidden = !appState.cardRevealed;
  elements.flashcardRevealButton.hidden = appState.cardRevealed;
  elements.flashcardRating.hidden = !appState.cardRevealed;
  renderCardReview(card);
  elements.flashcardHint.textContent = appState.cardRevealed
    ? "Rate your recall: 1 Again · 2 Hard · 3 Good · 4 Easy"
    : "Press Space to show the answer.";
}

function revealCard() {
  if (appState.cardRevealed || !appState.cardQueue[appState.cardIndex]) return;
  appState.cardRevealed = true;
  renderFlashcards();
}

function rateCurrentCard(rating) {
  if (!appState.cardRevealed) return;
  const card = appState.cardQueue[appState.cardIndex];
  if (!card || !appState.course) return;
  const previous = appState.progress.cards?.[card.id];
  const entry = rateCard(previous, rating, new Date().toISOString());
  progressTrackers.get(appState.course.id)?.recordCard(card.id, entry);
  if (rating === "again") {
    const insertAt = Math.min(appState.cardIndex + 4, appState.cardQueue.length);
    appState.cardQueue.splice(insertAt, 0, card);
  }
  appState.cardIndex += 1;
  appState.cardRevealed = false;
  renderFlashcards();
}

function setTab(tab) {
  const tabs = {
    practice: { tab: elements.practiceTab, view: elements.practiceView },
    flashcards: { tab: elements.flashcardsTab, view: elements.flashcardsView },
    resources: { tab: elements.resourcesTab, view: elements.resourcesView },
  };
  for (const [name, entry] of Object.entries(tabs)) {
    const active = name === tab;
    entry.tab.classList.toggle("is-active", active);
    entry.tab.setAttribute("aria-selected", String(active));
    entry.tab.tabIndex = active ? 0 : -1;
    entry.view.hidden = !active;
  }
  if (tab === "flashcards" && appState.course) renderFlashcards();
}

function updateMastery() {
  const counts = { incomplete: 0, wrong: 0, right: 0 };
  appState.bank.questions.forEach((question) => { counts[questionStatus(appState.progress[question.id])] += 1; });
  elements.masteryCount.replaceChildren(
    createElement("span", "completion-count", `${counts.right} correct · ${counts.wrong} incorrect`),
    createElement("span", "correct-count", `${counts.incomplete} incomplete`),
  );
}

function appendPartFeedback(container, correct, message, explanation, richMessage = false) {
  const feedback = createElement("div", `part-feedback ${correct ? "is-correct" : "is-incorrect"}`);
  const status = createElement("strong", "part-feedback-status");
  if (richMessage) status.innerHTML = renderInline(message);
  else status.textContent = message;
  feedback.append(status);
  if (explanation) {
    const reason = createElement("div", "part-feedback-reason");
    const label = createElement("strong", "", "Why: ");
    const body = createElement("div", "part-feedback-markdown");
    body.innerHTML = renderMarkdown(explanation);
    reason.append(label, body);
    feedback.append(reason);
  }
  container.append(feedback);
  return feedback;
}

function appendRadioOptions(question, multiple) {
  const groupName = `answer-${question.id}`;
  question.options.forEach((option) => {
    const item = createElement("div", "answer-item");
    const label = createElement("label", "option-row");
    const input = document.createElement("input");
    input.type = multiple ? "checkbox" : "radio";
    input.name = groupName;
    input.value = option.id;
    input.checked = multiple
      ? Array.isArray(appState.answer) && appState.answer.includes(option.id)
      : appState.answer === option.id;
    input.disabled = appState.submitted;
    input.addEventListener("change", () => {
      if (multiple) {
        const selected = new Set(Array.isArray(appState.answer) ? appState.answer : []);
        if (input.checked) selected.add(option.id);
        else selected.delete(option.id);
        appState.answer = [...selected];
      } else {
        appState.answer = option.id;
      }
    });
    label.append(input, richText(option.text));
    item.append(label);
    if (appState.submitted) {
      const expected = multiple ? question.answer.includes(option.id) : question.answer === option.id;
      const selected = multiple ? appState.answer.includes(option.id) : appState.answer === option.id;
      const feedback = appendPartFeedback(item, selected === expected, choiceFeedback(selected, expected), option.explanation);
      feedback.id = `choice-feedback-${question.options.indexOf(option)}`;
      input.setAttribute("aria-describedby", feedback.id);
    }
    elements.answerForm.append(item);
  });
}

function renderBlockOrder(question, result) {
  if (!Array.isArray(appState.answer)) appState.answer = [];
  if (!appState.blockOrder) appState.blockOrder = shuffle(question.blocks.map((block) => block.id));
  const selected = appState.answer;

  function move(id, target, index = selected.length) {
    const next = [...selected];
    const previous = next.indexOf(id);
    if (previous !== -1) next.splice(previous, 1);
    if (target === "selected") {
      if (previous !== -1 && previous < index) index -= 1;
      next.splice(Math.max(0, Math.min(index, next.length)), 0, id);
    }
    appState.answer = next;
    renderAnswerForm(question);
    const action = target === "selected" ? "Remove" : "Add";
    [...elements.answerForm.querySelectorAll("button[data-block-id]")].find((button) => (
      button.dataset.blockId === id && button.dataset.action === action
    ))?.focus();
  }

  function group(title, ids, target) {
    const section = createElement("section", "block-group");
    section.append(createElement("h4", "", title));
    const list = createElement("div", "block-list");
    list.setAttribute("aria-label", title);
    list.addEventListener("dragover", (event) => {
      if (!appState.submitted) {
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
      }
    });
    list.addEventListener("drop", (event) => {
      event.preventDefault();
      event.stopPropagation();
      const id = event.dataTransfer.getData("text/plain");
      if (!appState.submitted && question.blocks.some((block) => block.id === id)) {
        move(id, target);
      }
    });
    if (ids.length === 0) list.append(createElement("p", "block-empty", target === "selected" ? "Drop blocks here to build the answer." : "All blocks have been used."));
    ids.forEach((id, index) => {
      const block = question.blocks.find((entry) => entry.id === id);
      const row = createElement("div", "block-row");
      row.draggable = !appState.submitted;
      row.addEventListener("dragstart", (event) => {
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/plain", id);
        row.classList.add("is-dragging");
      });
      row.addEventListener("dragend", () => {
        row.classList.remove("is-dragging");
        list.querySelectorAll(".drop-before, .drop-after").forEach((item) => item.classList.remove("drop-before", "drop-after"));
      });
      row.addEventListener("dragover", (event) => {
        if (appState.submitted) return;
        event.preventDefault();
        event.stopPropagation();
        event.dataTransfer.dropEffect = "move";
        list.querySelectorAll(".drop-before, .drop-after").forEach((item) => item.classList.remove("drop-before", "drop-after"));
        const rect = row.getBoundingClientRect();
        row.classList.add(event.clientY < rect.top + rect.height / 2 ? "drop-before" : "drop-after");
      });
      row.addEventListener("drop", (event) => {
        event.preventDefault();
        event.stopPropagation();
        const dragged = event.dataTransfer.getData("text/plain");
        if (appState.submitted || !question.blocks.some((entry) => entry.id === dragged)) return;
        const rect = row.getBoundingClientRect();
        const insertIndex = index + (event.clientY >= rect.top + rect.height / 2 ? 1 : 0);
        move(dragged, target, insertIndex);
        row.classList.remove("drop-before", "drop-after");
      });

      if (target === "selected") {
        const handle = createElement("span", "block-drag-handle", "⋮⋮");
        handle.setAttribute("aria-hidden", "true");
        row.append(handle);
      }

      const content = createElement("div", "block-content");
      if (question.blockMode === "code") {
        const pre = createElement("pre", "block-code");
        pre.append(createElement("code", "", block.text));
        content.append(pre);
      } else {
        content.append(richText(block.text, "block-text"));
      }
      row.append(content);

      const controls = createElement("span", "block-controls");
      const actions = target === "selected"
        ? [{ label: "Remove", display: "×", title: "Remove" }, { label: "Move up", display: "↑", title: "Move up" }, { label: "Move down", display: "↓", title: "Move down" }]
        : [{ label: "Add", display: "+ Add", title: "Add" }];
      actions.forEach((action) => {
        const button = createElement("button", "block-action", action.display);
        button.type = "button";
        button.dataset.blockId = id;
        button.dataset.action = action.label;
        button.title = action.title;
        button.setAttribute("aria-label", `${action.label}: ${plainText(block.text)}`);
        button.disabled = appState.submitted || (action.label === "Move up" && index === 0)
          || (action.label === "Move down" && index === ids.length - 1);
        button.addEventListener("click", () => {
          if (action.label === "Add") move(id, "selected");
          else if (action.label === "Remove") move(id, "available");
          else move(id, "selected", action.label === "Move up" ? index - 1 : index + 1);
        });
        controls.append(button);
      });
      row.append(controls);
      if (result && target === "selected") {
        const expected = result.reference[index];
        const message = result.correct ? "Correct position" : expected === id ? "Matches the shown solution at this position"
          : "Different from the shown solution at this position";
        appendPartFeedback(row, expected === id, message, block.explanation);
      }
      list.append(row);
    });
    section.append(list);
    return section;
  }
  const builder = createElement("div", "block-builder");
  builder.append(
    group("Available blocks", appState.blockOrder.filter((id) => !selected.includes(id)), "available"),
    group("Your sequence", selected, "selected"),
  );
  elements.answerForm.append(
    createElement("p", "block-instructions", "Drag blocks between areas or use the inline buttons. Drag the sequence rows to reorder them."),
    builder,
  );
}

function renderTraceTable(question, result) {
  const wrapper = createElement("div", "trace-table-wrap");
  const table = createElement("table", "trace-table");
  const header = document.createElement("thead");
  const heading = document.createElement("tr");
  heading.append(createElement("th", "", "Step"));
  question.columns.forEach((column) => {
    const cell = document.createElement("th");
    cell.scope = "col";
    cell.append(richText(column.label));
    heading.append(cell);
  });
  header.append(heading);
  const body = document.createElement("tbody");
  question.rows.forEach((row) => {
    const tr = document.createElement("tr");
    const label = document.createElement("th");
    label.scope = "row";
    label.append(richText(row.label));
    tr.append(label);
    question.columns.forEach((column) => {
      const cell = row.cells.find((entry) => entry.columnId === column.id);
      const td = document.createElement("td");
      const input = document.createElement("input");
      input.type = typeof cell.answer === "number" ? "number" : "text";
      if (input.type === "number") input.step = "any";
      input.setAttribute("aria-label", `${plainText(row.label)}, ${plainText(column.label)}`);
      input.value = appState.answer?.[cell.id] ?? "";
      input.disabled = appState.submitted;
      input.addEventListener("input", () => { appState.answer = { ...appState.answer, [cell.id]: input.value }; });
      td.append(input);
      if (result) {
        const correct = result.parts[cell.id];
        const expected = typeof cell.answer === "number" ? String(cell.answer) : cell.answers.join(" / ");
        const feedback = appendPartFeedback(td, correct, `${correct ? "Correct" : "Incorrect"}. Answer: ${expected}`, cell.explanation);
        feedback.id = `trace-feedback-${cell.id}`;
        input.setAttribute("aria-describedby", feedback.id);
      }
      tr.append(td);
    });
    body.append(tr);
  });
  table.append(header, body);
  wrapper.append(table);
  elements.answerForm.append(wrapper);
}

function renderAnswerForm(question, result = null) {
  elements.answerForm.replaceChildren();

  if (question.type === "block_order") {
    renderBlockOrder(question, result);
  } else if (question.type === "trace_table") {
    renderTraceTable(question, result);
  } else if (question.type === "single_choice") {
    appendRadioOptions(question, false);
  } else if (question.type === "multi_select") {
    appendRadioOptions(question, true);
  } else if (question.type === "true_false") {
    ["True", "False"].forEach((value) => {
      const answer = value === "True";
      const item = createElement("div", "answer-item");
      const label = createElement("label", "option-row");
      const input = document.createElement("input");
      input.type = "radio";
      input.name = `answer-${question.id}`;
      input.value = value;
      input.checked = appState.answer === answer;
      input.disabled = appState.submitted;
      input.addEventListener("change", () => { appState.answer = answer; });
      label.append(input, createElement("span", "", value));
      item.append(label);
      if (appState.submitted) {
        const selected = appState.answer === answer;
        const expected = question.answer === answer;
        const feedback = appendPartFeedback(item, selected === expected, choiceFeedback(selected, expected));
        feedback.id = `boolean-feedback-${value.toLowerCase()}`;
        input.setAttribute("aria-describedby", feedback.id);
      }
      elements.answerForm.append(item);
    });
  } else if (question.type === "fill_blank") {
    question.blanks.forEach((blank, index) => {
      const item = createElement("div", "answer-item");
      const label = createElement("label", "text-answer-row");
      label.append(richText(blank.prompt));
      const input = document.createElement("input");
      input.type = "text";
      input.autocomplete = "off";
      input.placeholder = "Type your answer";
      input.value = (appState.answer && appState.answer[blank.id]) || "";
      input.disabled = appState.submitted;
      input.addEventListener("input", () => {
        appState.answer = { ...appState.answer, [blank.id]: input.value };
      });
      label.append(input);
      item.append(label);
      if (result) {
        const correct = result.parts[blank.id];
        const feedback = appendPartFeedback(
          item, correct, `${correct ? "Correct" : "Incorrect"}. Accepted answer${blank.answers.length === 1 ? "" : "s"}: ${blank.answers.join(" / ")}`,
          blank.explanation,
        );
        feedback.id = `blank-feedback-${index}`;
        input.setAttribute("aria-describedby", feedback.id);
      }
      elements.answerForm.append(item);
    });
  } else if (question.type === "numeric_group") {
    question.parts.forEach((part, index) => {
      const item = createElement("div", "answer-item");
      const label = createElement("label", "text-answer-row");
      label.append(richText(`${part.prompt}${part.unit ? ` (${part.unit})` : ""}`));
      const input = document.createElement("input");
      input.type = "number";
      input.step = "any";
      input.value = appState.answer?.[part.id] ?? "";
      input.disabled = appState.submitted;
      input.addEventListener("input", () => {
        appState.answer = { ...appState.answer, [part.id]: input.value };
      });
      label.append(input);
      item.append(label);
      if (result) {
        const correct = result.parts[part.id];
        const tolerance = part.tolerance ? ` (tolerance ±${part.tolerance})` : "";
        const feedback = appendPartFeedback(
          item, correct, `${correct ? "Correct" : "Incorrect"}. Answer: ${part.answer}${part.unit ? ` ${part.unit}` : ""}${tolerance}`,
          part.explanation,
        );
        feedback.id = `numeric-part-feedback-${index}`;
        input.setAttribute("aria-describedby", feedback.id);
      }
      elements.answerForm.append(item);
    });
  } else if (question.type === "numeric") {
    const item = createElement("div", "answer-item");
    const label = createElement("label", "text-answer-row");
    label.append(richText(question.inputLabel || "Your answer"));
    const input = document.createElement("input");
    input.type = "number";
    input.step = "any";
    input.value = appState.answer ?? "";
    input.disabled = appState.submitted;
    input.addEventListener("input", () => { appState.answer = input.value; });
    label.append(input);
    item.append(label);
    if (result) {
      const tolerance = question.tolerance ? ` (tolerance ±${question.tolerance})` : "";
      const feedback = appendPartFeedback(
        item, result.correct, `${result.correct ? "Correct" : "Incorrect"}. Answer: ${question.answer}${question.unit ? ` ${question.unit}` : ""}${tolerance}`,
      );
      feedback.id = "numeric-feedback";
      input.setAttribute("aria-describedby", feedback.id);
    }
    elements.answerForm.append(item);
  } else if (question.type === "matching") {
    question.pairs.forEach((pair, index) => {
      const item = createElement("div", "answer-item");
      const label = createElement("label", "match-row");
      label.append(richText(pair.left, "match-prompt"));
      const select = document.createElement("select");
      select.setAttribute("aria-label", `Match for ${plainText(pair.left)}`);
      select.disabled = appState.submitted;
      const placeholder = createElement("option", "", "Choose a match…");
      placeholder.value = "";
      select.append(placeholder);
      question.matchOptions.forEach((option) => {
        const entry = createElement("option", "", plainText(option.text));
        entry.value = option.id;
        select.append(entry);
      });
      select.value = (appState.answer && appState.answer[pair.id]) || "";
      select.addEventListener("change", () => {
        appState.answer = { ...appState.answer, [pair.id]: select.value };
      });
      label.append(select);
      item.append(label);
      if (result) {
        const correct = result.parts[pair.id];
        const correctOption = question.matchOptions.find((option) => option.id === question.answer[pair.id]);
        const feedback = appendPartFeedback(
          item, correct, `${correct ? "Correct" : "Incorrect"}. Correct answer: ${correctOption.text}`,
          pair.explanation, true,
        );
        feedback.id = `match-feedback-${index}`;
        select.setAttribute("aria-describedby", feedback.id);
      }
      elements.answerForm.append(item);
    });
  } else if (question.type === "ordering") {
    if (!Array.isArray(appState.answer)) appState.answer = initialOrdering(question);
    const list = createElement("ol", "ordering-list");
    appState.answer.forEach((id, index) => {
      const item = question.items.find((candidate) => candidate.id === id);
      const row = createElement("li", "ordering-row");
      const content = createElement("div", "ordering-content");
      content.append(richText(item ? item.text : id));
      const controls = createElement("span", "order-controls");
      for (const [label, offset] of [["Move up", -1], ["Move down", 1]]) {
        const button = createElement("button", "icon-button", offset < 0 ? "↑" : "↓");
        button.type = "button";
        button.title = label;
        button.setAttribute("aria-label", `${label}: ${plainText(item ? item.text : id)}`);
        button.disabled = appState.submitted || index + offset < 0 || index + offset >= appState.answer.length;
        button.addEventListener("click", () => {
          const next = [...appState.answer];
          [next[index], next[index + offset]] = [next[index + offset], next[index]];
          appState.answer = next;
          renderAnswerForm(question);
        });
        controls.append(button);
      }
      content.append(controls);
      row.append(content);
      if (result) {
        const correct = question.answer[index] === id;
        const expected = question.items.find((entry) => entry.id === question.answer[index]);
        appendPartFeedback(row, correct, correct ? "Correct position" : `Incorrect position. Expected here: ${expected.text}`, null, true);
      }
      list.append(row);
    });
    elements.answerForm.append(list);
  }
}

function hasAnswer(question) {
  if (question.type === "multi_select") return Array.isArray(appState.answer) && appState.answer.length > 0;
  if (question.type === "fill_blank") {
    return question.blanks.every((blank) => String(appState.answer?.[blank.id] ?? "").trim().length > 0);
  }
  if (question.type === "numeric") return String(appState.answer ?? "").trim().length > 0;
  if (question.type === "numeric_group") {
    return question.parts.every((part) => String(appState.answer?.[part.id] ?? "").trim().length > 0);
  }
  if (question.type === "matching") return question.pairs.every((pair) => appState.answer?.[pair.id]);
  if (question.type === "block_order") return Array.isArray(appState.answer) && appState.answer.length > 0;
  if (question.type === "trace_table") {
    return question.rows.every((row) => row.cells.every((cell) => String(appState.answer?.[cell.id] ?? "").trim().length > 0));
  }
  if (question.type === "ordering") return Array.isArray(appState.answer);
  return appState.answer !== null && appState.answer !== undefined;
}

function correctAnswerText(question) {
  if (question.type === "single_choice") {
    return question.options.find((option) => option.id === question.answer)?.text ?? question.answer;
  }
  if (question.type === "multi_select") {
    return question.answer.map((id) => question.options.find((option) => option.id === id)?.text ?? id).join("; ");
  }
  if (question.type === "true_false") return question.answer ? "True" : "False";
  if (question.type === "fill_blank") {
    return question.blanks.map((blank) => `${blank.prompt}: ${blank.answers.join(" / ")}`).join("; ");
  }
  if (question.type === "numeric") return `${question.answer}${question.unit ? ` ${question.unit}` : ""}`;
  if (question.type === "numeric_group") {
    return question.parts.map((part) => `${part.prompt}: ${part.answer}${part.unit ? ` ${part.unit}` : ""}`).join("; ");
  }
  if (question.type === "matching") {
    return question.pairs.map((pair) => {
      const option = question.matchOptions.find((entry) => entry.id === question.answer[pair.id]);
      return `${pair.left} → ${option ? option.text : question.answer[pair.id]}`;
    }).join("; ");
  }
  if (question.type === "trace_table") {
    return question.rows.map((row) => `${row.label}: ${row.cells.map((cell) => (
      typeof cell.answer === "number" ? cell.answer : cell.answers.join(" / ")
    )).join(", ")}`).join("; ");
  }
  return question.answer.map((id, index) => {
    const item = question.items.find((entry) => entry.id === id);
    return `${index + 1}. ${item ? item.text : id}`;
  }).join("; ");
}

function showFeedback(question, correct, result) {
  elements.feedback.replaceChildren();
  elements.feedback.className = `feedback is-visible ${correct ? "is-correct" : "is-incorrect"}`;
  elements.feedback.append(createElement("strong", "feedback-title", correct ? "That's right." : "Not quite yet."));
  const explanation = createElement("div", "feedback-explanation");
  explanation.innerHTML = renderMarkdown(question.explanation);
  elements.feedback.append(explanation);
  if (!correct) {
    const answer = createElement("p", "correct-answer");
    if (question.type === "block_order") {
      answer.textContent = "One valid sequence:";
      const list = document.createElement("ol");
      result.reference.forEach((id) => {
        const block = question.blocks.find((entry) => entry.id === id);
        list.append(createElement("li", "solution-block", block.text));
      });
      elements.feedback.append(answer, list);
    } else if (question.type === "fill_blank") {
      answer.append("Answer: ");
      question.blanks.forEach((blank, index) => {
        if (index) answer.append("; ");
        answer.append(richText(blank.prompt), `: ${blank.answers.join(" / ")}`);
      });
    } else {
      answer.innerHTML = renderInline(`Answer: ${correctAnswerText(question)}`);
    }
    if (question.type !== "block_order") elements.feedback.append(answer);
  }

  if (Array.isArray(question.sources) && question.sources.length > 0) {
    const sourceRow = createElement("div", "source-row");
    sourceRow.append(createElement("span", "", "Review:"));
    question.sources.forEach((sourceId) => {
      const resource = appState.resources.find((entry) => entry.id === sourceId);
      if (!resource) return;
      const button = createElement("button", "text-button", resource.title);
      button.type = "button";
      button.addEventListener("click", () => {
        setTab("resources");
        renderResource(resource.id);
      });
      sourceRow.append(button);
    });
    elements.feedback.append(sourceRow);
  }
}

function renderQuestion() {
  const question = appState.deck[appState.questionIndex];
  elements.feedback.replaceChildren();
  elements.feedback.className = "feedback";
  elements.answerForm.replaceChildren();

  if (!question) {
    elements.questionPosition.textContent = "0 questions";
    elements.questionType.textContent = "No questions";
    elements.questionTopic.textContent = "";
    elements.questionObjective.textContent = "";
    elements.questionSkill.textContent = "";
    elements.questionPrompt.textContent = "No questions match the selected filters.";
    elements.progressBar.style.width = "0%";
    elements.previousButton.disabled = true;
    elements.checkButton.disabled = true;
    elements.nextButton.disabled = true;
    updateMastery();
    return;
  }

  const draft = appState.drafts.get(question.id);
  appState.submitted = Boolean(draft?.submitted);
  appState.answer = cloneDraftValue(draft?.answer ?? null);
  appState.blockOrder = cloneDraftValue(draft?.blockOrder ?? null);
  elements.questionType.textContent = TYPE_LABELS[question.type] || question.type;
  elements.questionTopic.textContent = question.topic;
  elements.questionObjective.textContent = (question.objectiveIds || []).join(" · ");
  elements.questionSkill.textContent = question.skill ? `${question.skill} · ${question.difficulty || "unrated"}` : "";
  elements.questionPosition.textContent = `${appState.questionIndex + 1} of ${appState.deck.length}`;
  elements.questionPrompt.innerHTML = renderMarkdown(question.prompt);
  const progressPercent = appState.deck.length ? ((appState.questionIndex + 1) / appState.deck.length) * 100 : 0;
  elements.progressBar.style.width = `${progressPercent}%`;
  const progressTrack = elements.progressBar.parentElement;
  progressTrack.setAttribute("aria-valuemin", "1");
  progressTrack.setAttribute("aria-valuemax", String(appState.deck.length));
  progressTrack.setAttribute("aria-valuenow", String(appState.questionIndex + 1));
  progressTrack.setAttribute("aria-valuetext", `Question ${appState.questionIndex + 1} of ${appState.deck.length}`);
  elements.previousButton.disabled = appState.questionIndex === 0;
  elements.checkButton.disabled = false;
  elements.checkButton.textContent = appState.submitted ? "Try again" : "Check answer";
  elements.nextButton.disabled = appState.questionIndex === appState.deck.length - 1;
  renderAnswerForm(question);
  if (appState.submitted && appState.answer !== null) {
    const result = gradeQuestion(question, appState.answer);
    showFeedback(question, result.correct, result);
  }
  updateMastery();
}

function checkAnswer() {
  const question = appState.deck[appState.questionIndex];
  if (!question) return;
  if (appState.submitted) {
    retryQuestion();
    return;
  }
  if (!hasAnswer(question)) {
    setStatus("Add an answer before checking.", "status-warning");
    return;
  }

  const result = gradeQuestion(question, appState.answer);
  progressTrackers.get(appState.course.id).recordAttempt(question.id, result.correct);
  appState.deckNeedsRefresh = true;
  appState.submitted = true;
  saveCurrentDraft();
  renderAnswerForm(question, result);
  showFeedback(question, result.correct, result);
  updateMastery();
  elements.checkButton.textContent = "Try again";
}

function retryQuestion() {
  const question = appState.deck[appState.questionIndex];
  if (!question) return;
  progressTrackers.get(appState.course.id).markIncomplete(question.id);
  appState.deckNeedsRefresh = true;
  appState.drafts.delete(question.id);
  appState.submitted = false;
  appState.answer = null;
  appState.blockOrder = null;
  renderQuestion();
  updateMastery();
}

const RESOURCE_GROUP_LABELS = {
  refined: "QUICK REVIEW",
  raw: "SOURCE MATERIAL",
};

function resourceGroupLabel(category) {
  if (RESOURCE_GROUP_LABELS[category]) return RESOURCE_GROUP_LABELS[category];
  return category.replace(/[-_]+/g, " ").toUpperCase();
}

function renderQuestionList() {
  const grouped = new Map([
    ["refined", []],
    ["raw", []],
  ]);
  appState.resources.forEach((resource) => {
    const category = resource.category || "raw";
    if (!grouped.has(category)) grouped.set(category, []);
    grouped.get(category).push(resource);
  });
  elements.resourceList.replaceChildren();

  for (const [category, entries] of grouped) {
    if (entries.length === 0) continue;
    elements.resourceList.append(createElement("p", "resource-group-label", resourceGroupLabel(category)));
    entries.forEach((resource) => {
      const button = createElement("button", "resource-link", resource.title);
      button.type = "button";
      button.classList.toggle("is-selected", resource.id === appState.activeResourceId);
      button.addEventListener("click", () => renderResource(resource.id));
      elements.resourceList.append(button);
    });
  }
}

async function renderResource(resourceId) {
  const resource = appState.resources.find((entry) => entry.id === resourceId);
  if (!resource) return;
  appState.activeResourceId = resourceId;
  renderQuestionList();
  elements.resourceContent.replaceChildren(createElement("p", "empty-state", "Loading resource…"));

  try {
    if (resource.path.split(/[\\/]/).includes("..") || resource.path.startsWith("/")) {
      throw new Error("Resource paths must stay inside their course folder.");
    }
    const coursePath = `/courses/${encodeURIComponent(appState.course.id)}/${resource.path.split("/").map(encodeURIComponent).join("/")}`;
    const response = await fetch(coursePath);
    if (!response.ok) throw new Error(`Could not load resource (${response.status}).`);
    const markdown = await response.text();
    const heading = createElement("div", "resource-document-heading");
    heading.append(
      createElement("span", `resource-category ${resource.category}`, resource.category === "refined" ? "REFINED NOTES" : resourceGroupLabel(resource.category || "raw")),
      createElement("h3", "", resource.title),
      createElement("p", "", resource.summary || ""),
    );
    const body = createElement("div", "markdown-body");
    body.innerHTML = renderMarkdown(markdown);
    elements.resourceContent.replaceChildren(heading, body);
  } catch (error) {
    elements.resourceContent.replaceChildren(createElement("p", "error-message", error.message));
  }
}

function populateCourseOptions() {
  elements.courseSelect.replaceChildren();
  appState.courses.forEach((course) => {
    const option = createElement("option", "", course.title);
    option.value = course.id;
    elements.courseSelect.append(option);
  });
}

async function loadCourse(courseId) {
  saveCurrentDraft();
  setStatus("Loading course materials…");
  const filters = [elements.courseSelect, elements.moduleFilter, elements.topicFilter, elements.statusFilter,
    elements.advancedFiltersButton, elements.shuffleToggle, elements.questionSearch, elements.clearFilters,
    ...document.querySelectorAll(".filter-panel fieldset")];
  filters.forEach((filter) => { filter.disabled = true; });
  elements.practiceView.inert = true;
  try {
    const [course, bank, resourceIndex, learningObjectives, flashcardBank] = await Promise.all([
      fetchJson(`/courses/${encodeURIComponent(courseId)}/course.json`),
      fetchJson(`/courses/${encodeURIComponent(courseId)}/questions.json`),
      fetchJson(`/courses/${encodeURIComponent(courseId)}/resources/index.json`),
      fetchJson(`/courses/${encodeURIComponent(courseId)}/resources/refined/learning-objectives.json`).catch(() => null),
      fetchOptionalJson(`/courses/${encodeURIComponent(courseId)}/flashcards.json`),
    ]);
    const errors = validateBank(bank);
    if (errors.length > 0) throw new Error(`Question bank validation failed:\n${errors.join("\n")}`);
    if (course.id !== courseId || bank.courseId !== courseId) throw new Error("Course IDs do not match the library index.");
    if (flashcardBank) {
      const cardErrors = validateCards(flashcardBank);
      if (cardErrors.length > 0) throw new Error(`Flashcard validation failed:\n${cardErrors.join("\n")}`);
      if (flashcardBank.courseId !== courseId) throw new Error("Flashcard course IDs do not match the library index.");
    }
    const savedProgress = await getProgressTracker(courseId);
    appState.course = course;
    appState.bank = bank;
    appState.flashcards = flashcardBank?.cards || [];
    appState.progress = savedProgress.tracker.state.progress;
    appState.resources = resourceIndex.resources;
    appState.learningObjectives = learningObjectives;
    appState.activeResourceId = appState.resources.find((resource) => resource.category === "refined")?.id
      ?? appState.resources[0]?.id
      ?? null;
    elements.courseKicker.textContent = course.code || course.title;
    elements.courseTitle.textContent = course.title;
    appState.filterSelections = Object.fromEntries(FILTER_KINDS.map((kind) => [kind, null]));
    populatePrimaryFilters();
    ADVANCED_FILTER_KINDS.forEach(renderFilterOptions);
    startDeck();
    appState.cardFilters = { moduleId: "", topic: "", group: "", status: "", due: "" };
    appState.cardView = "overview";
    appState.cardSession = [];
    appState.cardQueue = [];
    appState.cardIndex = 0;
    appState.cardRevealed = false;
    renderProgressStatus();
    renderQuestionList();
    renderFlashcards();
    if (appState.activeResourceId) renderResource(appState.activeResourceId);
    setStatus(savedProgress.message || `${bank.questions.length} questions ready.`, savedProgress.message ? "status-warning" : "");
  } catch (error) {
    setStatus(error.message, "status-error");
    if (appState.course) {
      elements.courseSelect.value = appState.course.id;
    } else {
      elements.courseTitle.textContent = "Could not load course";
      elements.questionPrompt.textContent = error.message;
      elements.answerForm.replaceChildren();
    }
  } finally {
    filters.forEach((filter) => { filter.disabled = false; });
    elements.practiceView.inert = false;
  }
}

async function init() {
  try {
    const library = await fetchJson("/courses/index.json");
    if (!Array.isArray(library.courses) || library.courses.length === 0) {
      throw new Error("Add at least one course to public/courses/index.json.");
    }
    appState.courses = library.courses;
    populateCourseOptions();
    elements.courseSelect.addEventListener("change", () => loadCourse(elements.courseSelect.value));
    document.querySelectorAll(".filter-actions button").forEach((button) => {
      button.addEventListener("click", () => {
        const kind = button.dataset.filter;
        appState.filterSelections[kind] = button.dataset.selection === "all" ? null : new Set();
        startDeck();
      });
    });
    elements.moduleFilter.addEventListener("change", () => {
      appState.filterSelections.modules = elements.moduleFilter.value ? new Set([elements.moduleFilter.value]) : null;
      populateTopicOptions();
      startDeck();
    });
    elements.topicFilter.addEventListener("change", () => {
      appState.filterSelections.topics = elements.topicFilter.value ? new Set([elements.topicFilter.value]) : null;
      startDeck();
    });
    elements.statusFilter.addEventListener("change", () => {
      appState.filterSelections.statuses = elements.statusFilter.value ? new Set([elements.statusFilter.value]) : null;
      startDeck();
    });
    elements.advancedFiltersButton.addEventListener("click", () => {
      elements.moreFilters.open = !elements.moreFilters.open;
      elements.advancedFiltersButton.setAttribute("aria-expanded", String(elements.moreFilters.open));
    });
    elements.moreFilters.addEventListener("toggle", () => {
      elements.advancedFiltersButton.setAttribute("aria-expanded", String(elements.moreFilters.open));
    });
    elements.shuffleToggle.addEventListener("change", startDeck);
    elements.questionSearch.addEventListener("input", startDeck);
    elements.startPracticeButton.addEventListener("click", openFirstDeckQuestion);
    elements.clearFilters.addEventListener("click", () => {
      appState.filterSelections = Object.fromEntries(FILTER_KINDS.map((kind) => [kind, null]));
      elements.moduleFilter.value = "";
      populatePrimaryFilters();
      ADVANCED_FILTER_KINDS.forEach(renderFilterOptions);
      elements.shuffleToggle.checked = false;
      elements.questionSearch.value = "";
      startDeck();
      elements.questionSearch.focus();
    });
    elements.practiceTab.addEventListener("click", () => setTab("practice"));
    elements.flashcardsTab.addEventListener("click", () => setTab("flashcards"));
    elements.resourcesTab.addEventListener("click", () => setTab("resources"));
    const tabEntries = [
      { name: "practice", element: elements.practiceTab },
      { name: "flashcards", element: elements.flashcardsTab },
      { name: "resources", element: elements.resourcesTab },
    ];
    tabEntries.forEach(({ element }, index) => {
      element.addEventListener("keydown", (event) => {
        if (!["ArrowLeft", "ArrowRight"].includes(event.key)) return;
        event.preventDefault();
        const offset = event.key === "ArrowRight" ? 1 : -1;
        const next = tabEntries[(index + offset + tabEntries.length) % tabEntries.length];
        setTab(next.name);
        next.element.focus();
      });
    });
    elements.flashcardRevealButton.addEventListener("click", revealCard);
    elements.flashcardRating.addEventListener("click", (event) => {
      const button = event.target.closest("[data-rating]");
      if (button) rateCurrentCard(button.dataset.rating);
    });
    elements.flashcardRestartButton.addEventListener("click", () => openCardSession(appState.cardSession));
    elements.cardOverviewButton.addEventListener("click", showCardOverview);
    elements.cardStartButton.addEventListener("click", () => openCardSession(filteredCards()));
    elements.cardModuleFilter.addEventListener("change", () => {
      appState.cardFilters.moduleId = elements.cardModuleFilter.value;
      appState.cardFilters.topic = "";
      renderCardOverview();
    });
    elements.cardTopicFilter.addEventListener("change", () => {
      appState.cardFilters.topic = elements.cardTopicFilter.value;
      renderCardOverview();
    });
    elements.cardGroupFilter.addEventListener("change", () => {
      appState.cardFilters.group = elements.cardGroupFilter.value;
      renderCardOverview();
    });
    elements.cardStatusFilter.addEventListener("change", () => {
      appState.cardFilters.status = elements.cardStatusFilter.value;
      renderCardOverview();
    });
    elements.cardDueFilter.addEventListener("change", () => {
      appState.cardFilters.due = elements.cardDueFilter.value;
      renderCardOverview();
    });
    elements.cardClearFilters.addEventListener("click", () => {
      appState.cardFilters = { moduleId: "", topic: "", group: "", status: "", due: "" };
      renderCardOverview();
      elements.cardModuleFilter.focus();
    });
    document.addEventListener("keydown", (event) => {
      if (elements.flashcardsView.hidden || appState.cardView !== "session"
        || event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target;
      if (target instanceof HTMLElement
        && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))) return;
      const card = appState.cardQueue[appState.cardIndex];
      if (!card) return;
      if (!appState.cardRevealed) {
        if (event.key !== " " && event.key !== "Enter") return;
        if (target instanceof HTMLElement && target.tagName === "BUTTON") return;
        event.preventDefault();
        revealCard();
        return;
      }
      const rating = { "1": "again", "2": "hard", "3": "good", "4": "easy" }[event.key];
      if (!rating) return;
      event.preventDefault();
      rateCurrentCard(rating);
    });
    elements.checkButton.addEventListener("click", checkAnswer);
    elements.saveCheckpoint.addEventListener("click", () => {
      for (const tracker of progressTrackers.values()) {
        if (!tracker.state.loaded || tracker.state.pending.length > 0) tracker.checkpoint();
      }
    });
    window.addEventListener("pagehide", () => {
      for (const tracker of progressTrackers.values()) {
        if (tracker.state.pending.length > 0) tracker.checkpoint();
      }
    });
    window.addEventListener("beforeunload", (event) => {
      if (journalErrors.size > 0 && [...progressTrackers.values()].some((tracker) => tracker.state.pending.length > 0)) {
        event.preventDefault();
        event.returnValue = "";
      }
    });
    elements.overviewButton.addEventListener("click", showOverview);
    elements.previousButton.addEventListener("click", () => {
      if (appState.questionIndex > 0) {
        saveCurrentDraft();
        appState.questionIndex -= 1;
        renderQuestion();
        elements.questionPrompt.focus();
      }
    });
    elements.nextButton.addEventListener("click", () => {
      if (appState.questionIndex < appState.deck.length - 1) {
        saveCurrentDraft();
        appState.questionIndex += 1;
        renderQuestion();
        elements.questionPrompt.focus();
      }
    });
    await loadCourse(appState.courses[0].id);
  } catch (error) {
    setStatus(error.message, "status-error");
    elements.courseTitle.textContent = "Studybench could not start";
    elements.questionPrompt.textContent = error.message;
  }
}

const compactFilters = window.matchMedia("(max-width: 700px)");
elements.moreFilters.open = !compactFilters.matches;
compactFilters.addEventListener("change", (event) => {
  elements.moreFilters.open = !event.matches;
});

init();
