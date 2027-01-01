import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { getAuthorizedUserId } from "@/lib/authorized-user";

export default async function MainAppLayout({
  children,
}: {
  children: ReactNode;
}) {
  // Defense-in-depth server-side authorization gate for all private (app) routes (F-14)
  const userId = await getAuthorizedUserId();
  if (!userId) {
    redirect("/sign-in");
  }

  return <AppShell>{children}</AppShell>;
}
