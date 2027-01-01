import { sql } from "drizzle-orm";
import {
  DEFAULT_CHECKIN_ITEMS,
  type CheckinRecurrence,
} from "@/lib/checkin-rules";
import { formatJakartaDate, getJakartaDateString } from "@/lib/date-utils";
import { getDb } from "@/lib/db/client";
import { getSupabaseAdmin } from "@/lib/supabase/server";

export type ChecklistTask = {
  id: string;
  label: string;
  category: string;
  description: string;
  completed: boolean;
  color: string;
  window: string;
  recurrence?: CheckinRecurrence;
};

export type TemplateItem = Omit<ChecklistTask, "completed" | "color">;

export type TemplateDefinition = {
  id: string;
  name: string;
  description: string;
  focus: string;
  color: string;
  shortLabel: string;
  frequency: string;
  active: boolean;
  items: TemplateItem[];
};

const demoUserId = "demo-user";

const templateDefinitions: TemplateDefinition[] = [
  {
    id: "template-daily-routine",
    name: "Rutinitas Harian & Mingguan",
    description:
      "Check-in harian fleksibel (WIB), checklist kuliah mingguan dengan reset otomatis setiap Senin, dan Tahlil khusus hari Jumat.",
    focus: "Ritme Harian & Mingguan",
    color: "#47626c",
    shortLabel: "RT",
    frequency: "Every Day (WIB)",
    active: true,
    items: DEFAULT_CHECKIN_ITEMS.map((item) => ({
      id: item.id,
      label: item.label,
      category: item.category,
      description: item.description,
      window: item.window,
      recurrence: item.recurrence,
    })),
  },
  {
    id: "template-workday-focus",
    name: "Workday Focus",
    description:
      "Template opsional untuk menjaga ritme kerja produktif, meminimalkan context switching, dan mencatat blocker lebih awal.",
    focus: "Execution flow",
    color: "#a16f54",
    shortLabel: "WK",
    frequency: "Weekdays",
    active: false,
    items: [
      {
        id: "work-deep-focus",
        label: "90 minutes of deep work",
        category: "Work",
        description: "Reserve uninterrupted focus time for the most valuable work on your list.",
        window: "09.00 - 10.30",
        recurrence: "daily",
      },
      {
        id: "work-blocker-check",
        label: "Log blockers",
        category: "Work",
        description: "Capture obstacles early so they do not remain hidden until late in the day.",
        window: "11.00 - 11.15",
        recurrence: "daily",
      },
      {
        id: "work-team-sync",
        label: "Send team update",
        category: "Team",
        description:
          "Keep progress visible without creating repeated manual follow-ups.",
        window: "15.00 - 15.30",
        recurrence: "daily",
      },
    ],
  },
  {
    id: "template-weekend-reset",
    name: "Weekend Reset",
    description:
      "Template akhir pekan untuk pemulihan, refleksi mingguan, dan persiapan tenang sebelum Senin.",
    focus: "Reflection",
    color: "#5b7f68",
    shortLabel: "WE",
    frequency: "Weekend",
    active: false,
    items: [
      {
        id: "weekend-walk",
        label: "30-minute mindful walk",
        category: "Health",
        description:
          "Use light movement to release tension after a demanding week.",
        window: "Morning / Evening",
        recurrence: "daily",
      },
      {
        id: "weekend-reflect",
        label: "Reflect on the current week",
        category: "Personal",
        description:
          "Review what worked well and what should be simplified for next week.",
        window: "18.00 - 19.00",
        recurrence: "daily",
      },
      {
        id: "weekend-plan",
        label: "Plan next week",
        category: "Planning",
        description:
          "Start Monday with a calmer mind and a clearer sense of direction.",
        window: "19.00 - 19.30",
        recurrence: "daily",
      },
    ],
  },
];

const checklistTasks: ChecklistTask[] = DEFAULT_CHECKIN_ITEMS.map((item) => ({
  id: item.id,
  label: item.label,
  category: item.category,
  description: item.description,
  window: item.window,
  recurrence: item.recurrence,
  completed: false,
  color: item.color,
}));

function formatDate(date: Date, options: Intl.DateTimeFormatOptions) {
  return formatJakartaDate(date, options, "en-US");
}

function makeDateOffset(base: Date, offset: number) {
  const next = new Date(base);
  next.setDate(base.getDate() + offset);
  return next;
}

function toIsoDate(date: Date) {
  return getJakartaDateString(date);
}

function weekDays() {
  const now = new Date();
  const start = makeDateOffset(now, -3);

  return Array.from({ length: 7 }, (_, index) => {
    const day = makeDateOffset(start, index);

    return {
      label: formatDate(day, { weekday: "short" }).replace(".", ""),
      date: formatDate(day, { day: "2-digit" }),
      fullDate: day,
    };
  });
}

function monthlyBars() {
  return [
    { label: "W1", value: 46 },
    { label: "W2", value: 72 },
    { label: "W3", value: 88 },
    { label: "W4", value: 67 },
  ];
}

function monthlyHeatmap() {
  const now = new Date();
  const cells = [];
  const firstDay = new Date(now.getFullYear(), now.getMonth(), 1);
  const totalDays = new Date(
    now.getFullYear(),
    now.getMonth() + 1,
    0,
  ).getDate();
  const tones = ["#ece7df", "#dbe6ea", "#89a8b2", "#47626c"];

  for (let index = 0; index < totalDays; index += 1) {
    const day = makeDateOffset(firstDay, index);
    const tone = tones[(index * 7 + 3) % tones.length];

    cells.push({
      id: `heat-${index}`,
      tone,
      label: formatDate(day, {
        weekday: "long",
        day: "numeric",
        month: "long",
      }),
    });
  }

  return cells;
}

export function getHeaderDateLabel() {
  return formatJakartaDate(
    new Date(),
    {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
    },
    "id-ID",
  );
}

export function getDailyDashboardSnapshot() {
  const now = new Date();
  const total = checklistTasks.length;
  const completed = checklistTasks.filter((task) => task.completed).length;
  const progress = total > 0 ? Math.round((completed / total) * 100) : 0;

  return {
    heading: `${formatJakartaDate(
      now,
      {
        weekday: "long",
        day: "numeric",
        month: "long",
      },
      "id-ID",
    )}`,
    quote:
      '"Ritme harian yang konsisten dan fleksibel jauh lebih berkelanjutan daripada jadwal kaku yang melelahkan."',
    progress,
    progressLabel: `${progress}%`,
    streakDays: 12,
    checklist: checklistTasks,
    activeTemplate: {
      name: templateDefinitions[0].name,
      description: templateDefinitions[0].description,
      tags: ["Harian", "Mingguan (Senin)", "Jumat (WIB)"],
    },
    highlights: [
      { label: "Timezone aktif", value: "WIB (Asia/Jakarta)" },
      { label: "Reset mingguan kuliah", value: "Setiap Senin 00.00 WIB" },
      { label: "Template aktif", value: "Rutinitas Harian & Mingguan" },
    ],
    monthlyPreview: {
      title: "Ritme terjaga konsisten",
      description:
        "Checklist harian, mingguan kuliah, dan agenda khusus Jumat tersinkron otomatis dalam zona waktu WIB.",
    },
  };
}

export function getTemplateManagementSnapshot() {
  return {
    templates: templateDefinitions,
    focusTemplate: templateDefinitions[0],
    editorCards: [
      {
        title: "Objective",
        value: "Keep the start of the day stable and focused",
        description:
          "This template is well suited to personal productivity and daily self-regulation.",
      },
      {
        title: "Default cadence",
        value: "4 items per day",
        description:
          "The item count stays intentionally light so it feels manageable while still creating momentum.",
      },
      {
        title: "Recommended schedule",
        value: "Monday through Friday",
        description:
          "A strong default template for the daily dashboard during the workweek.",
      },
      {
        title: "Tone",
        value: "Calm, reflective, and actionable",
        description:
          "The checklist language stays concise so each item is easy to scan at the start of the day.",
      },
    ],
  };
}

export function getWeeklyReportSnapshot() {
  const days = weekDays();

  return {
    heading: `Weekly Tracking ${formatDate(days[0].fullDate, {
      day: "numeric",
      month: "long",
    })} - ${formatDate(days[6].fullDate, {
      day: "numeric",
      month: "long",
    })}`,
    days,
    metrics: [
      { label: "Completion rate", value: "82%" },
      { label: "Templates used", value: "3" },
      { label: "Longest streak", value: "6 days" },
      { label: "Recovery day", value: "Wednesday" },
    ],
    rows: [
      {
        name: "Tahlil & Doa Arwah Mingguan",
        color: "#0d9488",
        completion: [false, false, false, false, true, false, false],
      },
      {
        name: "Kuliah — Tugas, UTS & UAS Aktif",
        color: "#3f72af",
        completion: [true, true, false, true, true, false, false],
      },
    ],
    dailyNotes: [
      {
        day: "Monday",
        completion: "4/4 completed",
        note: "The week started strongly because the morning block remained protected and spacious.",
      },
      {
        day: "Wednesday",
        completion: "2/4 completed",
        note: "Unexpected meetings disrupted the rhythm, making it a useful day to review buffer time.",
      },
      {
        day: "Friday",
        completion: "4/4 completed",
        note: "The workday template kept focus steady even with a tightly packed schedule.",
      },
    ],
    insight: {
      title: "The strongest pattern appears when the morning checklist is completed before 8:30 AM",
      description:
        "When the first two items finish early, the likelihood of completing the rest of the checklist on the same day rises significantly.",
      items: [
        "Protect a calm morning block",
        "Reduce non-essential items on Wednesdays",
        "Activate the Workday template on heavy meeting days",
      ],
    },
  };
}

export function getMonthlyReportSnapshot() {
  const now = new Date();
  return {
    summary: {
      totalCompleted: 128,
      period: formatDate(now, { month: "long", year: "numeric" }),
      change: "+14% versus last month",
      dailyAverage: 4.2,
    },
    bars: monthlyBars(),
    heatmap: monthlyHeatmap(),
    wins: [
      {
        label: "Most consistent day",
        value: "Tuesday",
        description:
          "Tuesday delivered the highest and most stable checklist completion pattern.",
      },
      {
        label: "Best recovery template",
        value: "Weekend Reset",
        description:
          "This template helped restore momentum when midweek consistency started to dip.",
      },
      {
        label: "Dominant focus",
        value: "Morning clarity",
        description:
          "Most completed checklist items came from activities started before the formal workday.",
      },
    ],
    templateSpotlight: {
      name: "Morning Routine",
      description:
        "This template was used most often and delivered the highest completion rate this month.",
      tags: ["4 items", "Daily", "Best completion"],
    },
  };
}

export async function getDashboardStatus() {
  const supabase = getSupabaseAdmin();

  if (supabase) {
    try {
      const { error } = await supabase
        .from("allowed_users")
        .select("id")
        .limit(1);

      if (!error) {
        return {
          label: "Supabase Connected",
          description:
            "Workspace terhubung langsung ke Supabase untuk checklist, catatan, dan data kuliah.",
        };
      }
    } catch {
      // Fall through to check Drizzle DB
    }
  }

  const db = getDb();

  if (!db) {
    return {
      label: "Database Not Configured",
      description:
        "Configure SUPABASE_URL & SUPABASE_SECRET_KEY (or DATABASE_URL) to enable persistent storage.",
    };
  }

  try {
    await db.execute(sql`select 1`);

    return {
      label: "Supabase PostgreSQL Connected",
      description:
        "The project is connected to persistent PostgreSQL storage.",
    };
  } catch {
    return {
      label: "Connection Pending",
      description:
        "Database credentials are present, but the connection has not been validated successfully yet.",
    };
  }
}

export function buildDatabaseSeed() {
  const now = new Date();
  const templates = templateDefinitions.map((template) => ({
    id: template.id,
    userId: demoUserId,
    name: template.name,
    description: template.description,
    focus: template.focus,
    color: template.color,
    shortLabel: template.shortLabel,
    frequency: template.frequency,
    isActive: template.active,
  }));

  const templateItems = templateDefinitions.flatMap((template) =>
    template.items.map((item, index) => ({
      id: item.id,
      templateId: template.id,
      label: item.label,
      category: item.category,
      description: item.description,
      window: item.window,
      recurrence: item.recurrence ?? "daily",
      position: index,
    })),
  );

  const checklists = Array.from({ length: 14 }, (_, index) => {
    const template =
      index % 6 === 0 ? templateDefinitions[2] : templateDefinitions[0];
    const checklistDate = makeDateOffset(now, -index);
    const progress = [50, 100, 75, 100, 75, 50, 100][index % 7];

    return {
      id: `checklist-${index + 1}`,
      userId: demoUserId,
      templateId: template.id,
      title: `${formatDate(checklistDate, {
        weekday: "long",
      })} Checklist`,
      checklistDate: toIsoDate(checklistDate),
      progress,
      note:
        progress >= 75
          ? "The day stayed stable and the most important items were completed early."
          : "Extra buffer was needed because the daily rhythm was interrupted.",
    };
  });

  const entries = checklists.flatMap((checklist, checklistIndex) => {
    const template =
      checklist.templateId === templateDefinitions[2].id
        ? templateDefinitions[2]
        : templateDefinitions[0];

    return template.items.map((item, itemIndex) => {
      const completed = (checklistIndex + itemIndex) % 3 !== 0;

      return {
        id: `${checklist.id}-${item.id}`,
        checklistId: checklist.id,
        templateItemId: item.id,
        label: item.label,
        category: item.category,
        description: item.description,
        window: item.window,
        recurrence: item.recurrence ?? "daily",
        completed,
        position: itemIndex,
        completedAt: completed ? makeDateOffset(now, -checklistIndex) : null,
      };
    });
  });

  return { templates, templateItems, checklists, entries };
}
