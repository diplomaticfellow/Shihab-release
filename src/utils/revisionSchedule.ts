import type { PDFMark } from "./pdfMarks";

export type ReviewRating = "again" | "hard" | "good" | "easy";

export interface DueRevisionItem {
  fileId: string;
  fileName: string;
  mark: PDFMark;
}

const INTERVAL_DAYS = [1, 3, 7, 14, 30, 60] as const;
const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;

export function isReviewableMark(mark: PDFMark): boolean {
  return mark.type === "symbol" &&
    ["tick", "memorise", "square", "arrow", "optional-arrow", "star"].includes(mark.symbol || "");
}

export function getDueRevisionItems(
  files: readonly { id: string; name: string }[],
  marksByFile: Readonly<Record<string, readonly PDFMark[]>>,
  now = Date.now()
): DueRevisionItem[] {
  return files.flatMap(file => (marksByFile[file.id] ?? [])
    .filter(mark => isReviewableMark(mark) && (!Number.isFinite(mark.reviewNextAt) || Number(mark.reviewNextAt) <= now))
    .map(mark => ({ fileId: file.id, fileName: file.name, mark })))
    .sort((a, b) => {
      const aDue = Number(a.mark.reviewNextAt) || 0;
      const bDue = Number(b.mark.reviewNextAt) || 0;
      return aDue - bDue || a.fileName.localeCompare(b.fileName) || a.mark.page - b.mark.page;
    });
}

/**
 * A transparent Leitner-style schedule for revision marks.
 * "Again" returns the item to a short relearning interval; "hard", "good"
 * and "easy" advance through progressively longer review intervals.
 */
export function scheduleRevision(
  mark: PDFMark,
  rating: ReviewRating,
  now = Date.now()
): PDFMark {
  const currentStep = Math.max(0, Math.min(INTERVAL_DAYS.length - 1, Math.floor(Number(mark.reviewStep) || 0)));
  let nextStep = currentStep;
  let delay: number;

  if (rating === "again") {
    nextStep = 0;
    delay = 10 * MINUTE;
  } else if (rating === "hard") {
    delay = Math.max(12 * 60 * MINUTE, INTERVAL_DAYS[currentStep]! * DAY * .6);
  } else if (rating === "good") {
    nextStep = Math.min(INTERVAL_DAYS.length - 1, currentStep + 1);
    delay = INTERVAL_DAYS[nextStep]! * DAY;
  } else {
    nextStep = Math.min(INTERVAL_DAYS.length - 1, currentStep + 2);
    delay = INTERVAL_DAYS[nextStep]! * DAY;
  }

  return {
    ...mark,
    reviewStep: nextStep,
    reviewNextAt: now + delay,
    reviewLastAt: now,
    reviewCount: Math.max(0, Math.floor(Number(mark.reviewCount) || 0)) + 1,
    updatedAt: now
  };
}

export function revisionMarkTitle(mark: PDFMark): string {
  switch (mark.symbol) {
    case "tick": return "Must revise";
    case "memorise": return "Memorise";
    case "square": return "Important";
    case "arrow": return "Read passage";
    case "optional-arrow": return "Optional passage";
    case "star": return (mark.stars || 1) + "-star priority";
    default: return "Revision item";
  }
}

export function formatReviewDue(timestamp: number | undefined, now = Date.now()): string {
  if (!Number.isFinite(timestamp)) return "Due now";
  const remaining = Number(timestamp) - now;
  if (remaining <= 0) return "Due now";
  if (remaining < DAY) return "Due in " + Math.max(1, Math.round(remaining / (60 * MINUTE))) + "h";
  return "Due " + new Date(Number(timestamp)).toLocaleDateString();
}
