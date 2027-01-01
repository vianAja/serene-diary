import {
  DEFAULT_CHECKIN_ITEMS,
  isCheckinRecurrence,
  isLegacyDefaultCheckinLabel,
  type CheckinRecurrence,
} from "@/lib/checkin-rules";
import type { ChecklistTask, TemplateDefinition } from "@/lib/mock-data";

export const templateStorageKey = "serene-diary-template-library-v2";

function inferRecurrence(item: { id: string; label: string; recurrence?: CheckinRecurrence }): CheckinRecurrence {
  if (isCheckinRecurrence(item.recurrence)) {
    return item.recurrence;
  }
  const lowered = item.label.trim().toLowerCase();
  if (
    item.id.includes("kuliah-mingguan") ||
    lowered.includes("belum ada di pc")
  ) {
    return "weekly_monday_reset";
  }
  if (item.id.includes("tahlil") || lowered === "tahlil") {
    return "friday_only";
  }
  return "daily";
}

export function loadStoredTemplates(
  fallbackTemplates: TemplateDefinition[],
): TemplateDefinition[] {
  if (typeof window === "undefined") {
    return fallbackTemplates;
  }

  const storedValue = window.localStorage.getItem(templateStorageKey);

  if (!storedValue) {
    return fallbackTemplates;
  }

  try {
    const parsedTemplates = JSON.parse(storedValue) as TemplateDefinition[];

    if (!Array.isArray(parsedTemplates) || parsedTemplates.length === 0) {
      return fallbackTemplates;
    }

    return parsedTemplates;
  } catch {
    return fallbackTemplates;
  }
}

export function saveStoredTemplates(templates: TemplateDefinition[]) {
  if (typeof window === "undefined") {
    return;
  }

  window.localStorage.setItem(templateStorageKey, JSON.stringify(templates));
}

export function mergeActiveTemplateTasks(
  templates: TemplateDefinition[],
): ChecklistTask[] {
  const activeTemplates = templates.filter((template) => template.active);
  const sourceTemplates =
    activeTemplates.length > 0 ? activeTemplates : templates.slice(0, 1);

  const merged = sourceTemplates.flatMap((template) =>
    template.items
      .filter((item) => !isLegacyDefaultCheckinLabel(item.label))
      .map((item, index) => ({
        ...item,
        id: item.id.startsWith("checkin-")
          ? item.id
          : `${template.id}-${item.id}-${index}`,
        recurrence: inferRecurrence(item),
        completed: false,
        color: template.color,
      })),
  );

  // If an existing DB only had the 4 legacy default items, fall back gracefully to the new defaults
  // without destructively deleting historical DB records.
  if (merged.length === 0) {
    return DEFAULT_CHECKIN_ITEMS.map((item) => ({
      id: item.id,
      label: item.label,
      category: item.category,
      description: item.description,
      window: item.window,
      recurrence: item.recurrence,
      completed: false,
      color: item.color,
    }));
  }

  return merged;
}
