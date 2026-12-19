import { countDistinct, gte } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { checklistTemplates } from "@/lib/db/schema";
import { getViewerProfile } from "@/lib/viewer-profile";
import { listAllowedUsers } from "@/lib/allowed-users";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { getAppEnv, isPasswordAuthEnabled } from "@/lib/app-env";

export async function getSettingsOverview() {
  const profile = await getViewerProfile();
  const allowedUsers = await listAllowedUsers();
  const appEnv = getAppEnv();
  const passwordAuthEnabled = isPasswordAuthEnabled();

  const supabase = getSupabaseAdmin();
  if (supabase) {
    try {
      const { data: rows, error } = await supabase
        .from("checklist_templates")
        .select("user_id, updated_at");

      if (!error && rows) {
        const sevenDaysAgoMs = Date.now() - 7 * 24 * 60 * 60 * 1000;
        const allUserIds = new Set(rows.map((r) => String(r.user_id)));
        const activeUserIds = new Set(
          rows
            .filter((r) => Date.parse(String(r.updated_at)) >= sevenDaysAgoMs)
            .map((r) => String(r.user_id)),
        );

        return {
          profile,
          totalUsers: Math.max(allUserIds.size, allowedUsers.length),
          activeUsers: Math.max(activeUserIds.size, profile.signedIn ? 1 : 0),
          allowedUsers,
          dbStatus: "Supabase Connected",
          appEnv,
          passwordAuthEnabled,
        };
      }
    } catch (error) {
      console.error("Failed to get settings overview from Supabase:", error);
    }
  }

  const db = getDb();
  if (!db) {
    return {
      profile,
      totalUsers: Math.max(1, allowedUsers.length),
      activeUsers: profile.signedIn ? 1 : 0,
      allowedUsers,
      dbStatus: "Not Connected",
      appEnv,
      passwordAuthEnabled,
    };
  }

  try {
    const allUsers = await db
      .select({
        value: countDistinct(checklistTemplates.userId),
      })
      .from(checklistTemplates);

    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

    const activeUsers = await db
      .select({
        value: countDistinct(checklistTemplates.userId),
      })
      .from(checklistTemplates)
      .where(gte(checklistTemplates.updatedAt, sevenDaysAgo));

    return {
      profile,
      totalUsers: allUsers[0]?.value ?? 0,
      activeUsers: activeUsers[0]?.value ?? 0,
      allowedUsers,
      dbStatus: "PostgreSQL Connected",
      appEnv,
      passwordAuthEnabled,
    };
  } catch (error) {
    console.error("Failed to get settings overview from DB:", error);
    return {
      profile,
      totalUsers: 1,
      activeUsers: profile.signedIn ? 1 : 0,
      allowedUsers,
      dbStatus: "Connection Pending",
      appEnv,
      passwordAuthEnabled,
    };
  }
}
