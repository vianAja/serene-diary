import { and, asc, desc, eq, inArray, or } from "drizzle-orm";
import {
  isCheckinRecurrence,
  type CheckinRecurrence,
} from "@/lib/checkin-rules";
import {
  getTemplateManagementSnapshot,
  type TemplateDefinition,
  type TemplateItem,
} from "@/lib/mock-data";
import { getDb } from "@/lib/db/client";
import {
  checklistTemplates,
  templateChecklistItems,
} from "@/lib/db/schema";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { getDefaultOwnerEmail } from "@/lib/app-env";

const defaultUserId = getDefaultOwnerEmail();
const defaultTemplateColors = ["#47626c", "#a16f54", "#5b7f68", "#7d6a8b"];

function isInternalKuliahTemplate(id: string, focus?: string) {
  return (
    id.startsWith("kuliah-meta:") ||
    id.startsWith("kuliah-course:") ||
    focus === "kuliah_meta" ||
    focus === "kuliah_course"
  );
}

function cloneDefaultTemplates() {
  return structuredClone(getTemplateManagementSnapshot().templates);
}

function buildShortLabel(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean);

  if (words.length === 0) {
    return "NEW";
  }

  if (words.length === 1) {
    return words[0].slice(0, 3).toUpperCase();
  }

  return words
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase() ?? "")
    .join("");
}

function buildTemplateId(name: string, userId: string) {
  const slug = name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-");
  return `tpl-${userId.replace(/[^a-z0-9]/gi, "_")}-${slug || crypto.randomUUID().slice(0, 8)}`;
}

async function seedDefaultTemplatesSupabase(userId: string): Promise<TemplateDefinition[]> {
  const supabase = getSupabaseAdmin();
  const templates = cloneDefaultTemplates();
  if (!supabase) return templates;

  const timestamp = new Date().toISOString();

  for (const [index, template] of templates.entries()) {
    const templateId = `tpl-${userId.replace(/[^a-z0-9]/gi, "_")}-${template.id}`;

    const { error: tplErr } = await supabase.from("checklist_templates").upsert(
      {
        id: templateId,
        user_id: userId,
        position: index,
        name: template.name,
        description: template.description,
        focus: template.focus,
        color: template.color,
        short_label: template.shortLabel,
        frequency: template.frequency,
        is_active: template.active,
        created_at: timestamp,
        updated_at: timestamp,
      },
      { onConflict: "id", ignoreDuplicates: true },
    );

    if (tplErr) {
      console.error("seedDefaultTemplatesSupabase checklist_templates error:", tplErr.message);
      return templates;
    }

    if (template.items.length > 0) {
      const { error: itemErr } = await supabase.from("template_checklist_items").upsert(
        template.items.map((item, itemIdx) => ({
          id: `item-${userId.replace(/[^a-z0-9]/gi, "_")}-${template.id}-${item.id}`,
          template_id: templateId,
          label: item.label,
          category: item.category,
          description: item.description,
          window: item.window,
          position: itemIdx,
        })),
        { onConflict: "id", ignoreDuplicates: true },
      );

      if (itemErr) {
        console.error("seedDefaultTemplatesSupabase items error:", itemErr.message);
      }
    }
  }

  return getTemplateLibrary(userId, false);
}

async function seedDefaultTemplates(userId: string): Promise<TemplateDefinition[]> {
  const db = getDb();
  const templates = cloneDefaultTemplates();

  if (!db) {
    return templates;
  }

  const timestamp = new Date();

  try {
    const existing = await db
      .select({ id: checklistTemplates.id, focus: checklistTemplates.focus })
      .from(checklistTemplates)
      .where(eq(checklistTemplates.userId, userId));

    const visibleExisting = existing.filter(
      (row) => !isInternalKuliahTemplate(row.id, row.focus),
    );
    if (visibleExisting.length > 0) {
      return await getTemplateLibrary(userId);
    }

    for (const [index, template] of templates.entries()) {
      const templateId = `tpl-${userId.replace(/[^a-z0-9]/gi, "_")}-${template.id}`;

      await db
        .insert(checklistTemplates)
        .values({
          id: templateId,
          userId,
          position: index,
          name: template.name,
          description: template.description,
          focus: template.focus,
          color: template.color,
          shortLabel: template.shortLabel,
          frequency: template.frequency,
          isActive: template.active,
          createdAt: timestamp,
          updatedAt: timestamp,
        })
        .onConflictDoNothing();

      if (template.items.length > 0) {
        await db
          .insert(templateChecklistItems)
          .values(
            template.items.map((item, itemIdx) => ({
              id: `item-${userId.replace(/[^a-z0-9]/gi, "_")}-${template.id}-${item.id}`,
              templateId,
              label: item.label,
              category: item.category,
              description: item.description,
              window: item.window,
              position: itemIdx,
            })),
          )
          .onConflictDoNothing();
      }
    }

    return await getTemplateLibrary(userId);
  } catch (error) {
    console.error("Failed to seed default templates to DB:", error);
    return templates;
  }
}

function mapTemplates(
  templatesRows: typeof checklistTemplates.$inferSelect[],
  itemsRows: typeof templateChecklistItems.$inferSelect[],
): TemplateDefinition[] {
  const itemsByTemplateId = new Map<string, TemplateItem[]>();

  for (const item of itemsRows) {
    const currentItems = itemsByTemplateId.get(item.templateId) ?? [];
    currentItems.push({
      id: item.id,
      label: item.label,
      category: item.category,
      description: item.description,
      window: item.window,
      recurrence: isCheckinRecurrence(item.recurrence) ? item.recurrence : "daily",
    });
    itemsByTemplateId.set(item.templateId, currentItems);
  }

  return templatesRows.map((template) => ({
    id: template.id,
    name: template.name,
    description: template.description,
    focus: template.focus,
    color: template.color,
    shortLabel: template.shortLabel,
    frequency: template.frequency,
    active: template.isActive,
    items: itemsByTemplateId.get(template.id) ?? [],
  }));
}

export async function getTemplateLibrary(
  userId = defaultUserId,
  allowSeed = true,
): Promise<TemplateDefinition[]> {
  const supabase = getSupabaseAdmin();
  if (supabase) {
    try {
      const { data: rawTemplates, error } = await supabase
        .from("checklist_templates")
        .select("*")
        .eq("user_id", userId)
        .order("position", { ascending: true })
        .order("created_at", { ascending: false });

      if (error) {
        console.error("getTemplateLibrary Supabase error:", error.message);
        return cloneDefaultTemplates();
      }

      const templatesRows = (rawTemplates ?? []).filter(
        (row) => !isInternalKuliahTemplate(String(row.id), String(row.focus ?? "")),
      );

      if (templatesRows.length === 0) {
        return allowSeed
          ? await seedDefaultTemplatesSupabase(userId)
          : cloneDefaultTemplates();
      }

      const templateIds = templatesRows.map((row) => String(row.id));
      const { data: rawItems } = await supabase
        .from("template_checklist_items")
        .select("*")
        .in("template_id", templateIds)
        .order("position", { ascending: true });

      const itemsByTemplate = new Map<string, TemplateItem[]>();
      for (const item of rawItems ?? []) {
        const tid = String(item.template_id);
        const list = itemsByTemplate.get(tid) ?? [];
        list.push({
          id: String(item.id),
          label: String(item.label),
          category: String(item.category),
          description: String(item.description),
          window: String(item.window),
          recurrence: isCheckinRecurrence(item.recurrence)
            ? (item.recurrence as CheckinRecurrence)
            : "daily",
        });
        itemsByTemplate.set(tid, list);
      }

      return templatesRows.map((row) => ({
        id: String(row.id),
        name: String(row.name),
        description: String(row.description),
        focus: String(row.focus),
        color: String(row.color),
        shortLabel: String(row.short_label),
        frequency: String(row.frequency),
        active: Boolean(row.is_active),
        items: itemsByTemplate.get(String(row.id)) ?? [],
      }));
    } catch (error) {
      console.error("getTemplateLibrary Supabase exception:", error);
      return cloneDefaultTemplates();
    }
  }

  const db = getDb();
  if (!db) {
    return cloneDefaultTemplates();
  }

  try {
    const rawTemplatesRows = await db
      .select()
      .from(checklistTemplates)
      .where(eq(checklistTemplates.userId, userId))
      .orderBy(asc(checklistTemplates.position), desc(checklistTemplates.createdAt));

    const templatesRows = rawTemplatesRows.filter(
      (row) => !isInternalKuliahTemplate(row.id, row.focus),
    );

    if (templatesRows.length === 0) {
      return await seedDefaultTemplates(userId);
    }

    const templateIds = templatesRows.map((template) => template.id);
    const itemsRows =
      templateIds.length === 0
        ? []
        : await db
            .select()
            .from(templateChecklistItems)
            .where(inArray(templateChecklistItems.templateId, templateIds))
            .orderBy(
              asc(templateChecklistItems.templateId),
              asc(templateChecklistItems.position),
            );

    return mapTemplates(templatesRows, itemsRows);
  } catch (error) {
    console.error("Failed to fetch template library from DB:", error);
    return cloneDefaultTemplates();
  }
}

export async function createTemplate(
  {
    name,
    description,
  }: {
    name: string;
    description: string;
  },
  userId = defaultUserId,
) {
  const trimmedName = name.trim();
  const trimmedDescription = description.trim();
  const currentTemplates = await getTemplateLibrary(userId);
  const now = new Date();
  const id = buildTemplateId(trimmedName, userId);

  const supabase = getSupabaseAdmin();
  if (supabase) {
    await supabase.from("checklist_templates").insert({
      id,
      user_id: userId,
      position: -1,
      name: trimmedName,
      description:
        trimmedDescription || "A new template for structured daily checklist routines.",
      focus: "Custom",
      color: defaultTemplateColors[currentTemplates.length % defaultTemplateColors.length],
      short_label: buildShortLabel(trimmedName),
      frequency: "Daily",
      is_active: false,
      created_at: now.toISOString(),
      updated_at: now.toISOString(),
    });
    return getTemplateLibrary(userId);
  }

  const db = getDb();
  if (!db) {
    return getTemplateLibrary(userId);
  }

  try {
    await db.insert(checklistTemplates).values({
      id,
      userId,
      position: -1,
      name: trimmedName,
      description:
        trimmedDescription || "A new template for structured daily checklist routines.",
      focus: "Custom",
      color: defaultTemplateColors[currentTemplates.length % defaultTemplateColors.length],
      shortLabel: buildShortLabel(trimmedName),
      frequency: "Daily",
      isActive: false,
      createdAt: now,
      updatedAt: now,
    });
  } catch (error) {
    console.error("createTemplate error:", error);
  }

  return getTemplateLibrary(userId);
}

export async function updateTemplate(
  templateId: string,
  {
    name,
    description,
  }: {
    name: string;
    description: string;
  },
  userId = defaultUserId,
) {
  const trimmedName = name.trim();
  const trimmedDescription = description.trim();
  const altId = `tpl-${userId.replace(/[^a-z0-9]/gi, "_")}-${templateId}`;

  const supabase = getSupabaseAdmin();
  if (supabase) {
    await supabase
      .from("checklist_templates")
      .update({
        name: trimmedName,
        description: trimmedDescription,
        short_label: buildShortLabel(trimmedName),
        updated_at: new Date().toISOString(),
      })
      .eq("user_id", userId)
      .in("id", [templateId, altId]);
    return getTemplateLibrary(userId);
  }

  const db = getDb();
  if (!db) {
    return getTemplateLibrary(userId);
  }

  try {
    await db
      .update(checklistTemplates)
      .set({
        name: trimmedName,
        description: trimmedDescription,
        shortLabel: buildShortLabel(trimmedName),
        updatedAt: new Date(),
      })
      .where(
        and(
          or(eq(checklistTemplates.id, templateId), eq(checklistTemplates.id, altId)),
          eq(checklistTemplates.userId, userId),
        ),
      );
  } catch (error) {
    console.error("updateTemplate error:", error);
  }

  return getTemplateLibrary(userId);
}

export async function deleteTemplate(templateId: string, userId = defaultUserId) {
  const altId = `tpl-${userId.replace(/[^a-z0-9]/gi, "_")}-${templateId}`;

  const supabase = getSupabaseAdmin();
  if (supabase) {
    await supabase
      .from("checklist_templates")
      .delete()
      .eq("user_id", userId)
      .in("id", [templateId, altId]);
    return getTemplateLibrary(userId);
  }

  const db = getDb();
  if (!db) {
    return getTemplateLibrary(userId);
  }

  try {
    await db
      .delete(checklistTemplates)
      .where(
        and(
          or(eq(checklistTemplates.id, templateId), eq(checklistTemplates.id, altId)),
          eq(checklistTemplates.userId, userId),
        ),
      );
  } catch (error) {
    console.error("deleteTemplate error:", error);
  }

  return getTemplateLibrary(userId);
}

export async function toggleTemplateActive(
  templateId: string,
  active: boolean,
  userId = defaultUserId,
) {
  const altId = `tpl-${userId.replace(/[^a-z0-9]/gi, "_")}-${templateId}`;

  const supabase = getSupabaseAdmin();
  if (supabase) {
    await supabase
      .from("checklist_templates")
      .update({
        is_active: active,
        updated_at: new Date().toISOString(),
      })
      .eq("user_id", userId)
      .in("id", [templateId, altId]);
    return getTemplateLibrary(userId);
  }

  const db = getDb();
  if (!db) {
    return getTemplateLibrary(userId);
  }

  try {
    await db
      .update(checklistTemplates)
      .set({
        isActive: active,
        updatedAt: new Date(),
      })
      .where(
        and(
          or(eq(checklistTemplates.id, templateId), eq(checklistTemplates.id, altId)),
          eq(checklistTemplates.userId, userId),
        ),
      );
  } catch (error) {
    console.error("toggleTemplateActive DB error:", error);
  }

  return getTemplateLibrary(userId);
}

export async function createTemplateItem(
  templateId: string,
  {
    label,
    description,
  }: {
    label: string;
    description: string;
  },
  userId = defaultUserId,
) {
  const altId = `tpl-${userId.replace(/[^a-z0-9]/gi, "_")}-${templateId}`;

  const supabase = getSupabaseAdmin();
  if (supabase) {
    const { data: templates } = await supabase
      .from("checklist_templates")
      .select("id")
      .eq("user_id", userId)
      .in("id", [templateId, altId])
      .limit(1);

    if (!templates || templates.length === 0) {
      return getTemplateLibrary(userId);
    }

    const actualTemplateId = String(templates[0].id);
    const { data: items } = await supabase
      .from("template_checklist_items")
      .select("position")
      .eq("template_id", actualTemplateId)
      .order("position", { ascending: false })
      .limit(1);

    const nextPosition = (Number(items?.[0]?.position ?? -1)) + 1;

    await supabase.from("template_checklist_items").insert({
      id: `item-${actualTemplateId}-${crypto.randomUUID().slice(0, 8)}`,
      template_id: actualTemplateId,
      label: label.trim(),
      category: "Checklist",
      description: description.trim() || "Add a short supporting note for this task.",
      window: "Flexible",
      position: nextPosition,
    });

    await supabase
      .from("checklist_templates")
      .update({ updated_at: new Date().toISOString() })
      .eq("id", actualTemplateId);

    return getTemplateLibrary(userId);
  }

  const db = getDb();
  if (!db) {
    return getTemplateLibrary(userId);
  }

  try {
    const template = await db
      .select()
      .from(checklistTemplates)
      .where(
        and(
          or(eq(checklistTemplates.id, templateId), eq(checklistTemplates.id, altId)),
          eq(checklistTemplates.userId, userId),
        ),
      )
      .limit(1);

    if (template.length === 0) {
      return getTemplateLibrary(userId);
    }

    const actualTemplateId = template[0].id;

    const items = await db
      .select()
      .from(templateChecklistItems)
      .where(eq(templateChecklistItems.templateId, actualTemplateId))
      .orderBy(desc(templateChecklistItems.position))
      .limit(1);

    const nextPosition = (items[0]?.position ?? -1) + 1;

    await db.insert(templateChecklistItems).values({
      id: `item-${actualTemplateId}-${crypto.randomUUID().slice(0, 8)}`,
      templateId: actualTemplateId,
      label: label.trim(),
      category: "Checklist",
      description: description.trim() || "Add a short supporting note for this task.",
      window: "Flexible",
      position: nextPosition,
    });

    await db
      .update(checklistTemplates)
      .set({ updatedAt: new Date() })
      .where(eq(checklistTemplates.id, actualTemplateId));
  } catch (error) {
    console.error("createTemplateItem error:", error);
  }

  return getTemplateLibrary(userId);
}

export async function deleteTemplateItem(
  templateId: string,
  itemId: string,
  userId = defaultUserId,
) {
  const altId = `tpl-${userId.replace(/[^a-z0-9]/gi, "_")}-${templateId}`;

  const supabase = getSupabaseAdmin();
  if (supabase) {
    const { data: templates } = await supabase
      .from("checklist_templates")
      .select("id")
      .eq("user_id", userId)
      .in("id", [templateId, altId])
      .limit(1);

    if (!templates || templates.length === 0) {
      return getTemplateLibrary(userId);
    }

    const actualTemplateId = String(templates[0].id);
    await supabase
      .from("template_checklist_items")
      .delete()
      .eq("id", itemId)
      .eq("template_id", actualTemplateId);

    await supabase
      .from("checklist_templates")
      .update({ updated_at: new Date().toISOString() })
      .eq("id", actualTemplateId);

    return getTemplateLibrary(userId);
  }

  const db = getDb();
  if (!db) {
    return getTemplateLibrary(userId);
  }

  try {
    const template = await db
      .select()
      .from(checklistTemplates)
      .where(
        and(
          or(eq(checklistTemplates.id, templateId), eq(checklistTemplates.id, altId)),
          eq(checklistTemplates.userId, userId),
        ),
      )
      .limit(1);

    if (template.length === 0) {
      return getTemplateLibrary(userId);
    }

    const actualTemplateId = template[0].id;

    await db
      .delete(templateChecklistItems)
      .where(
        and(
          eq(templateChecklistItems.id, itemId),
          eq(templateChecklistItems.templateId, actualTemplateId),
        ),
      );

    await db
      .update(checklistTemplates)
      .set({ updatedAt: new Date() })
      .where(eq(checklistTemplates.id, actualTemplateId));
  } catch (error) {
    console.error("deleteTemplateItem error:", error);
  }

  return getTemplateLibrary(userId);
}
