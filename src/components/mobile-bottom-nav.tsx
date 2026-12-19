"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BookCheck,
  CalendarClock,
  CalendarRange,
  NotebookPen,
  BookOpenText,
} from "lucide-react";

const links = [
  {
    href: "/dashboard",
    label: "Check-in",
    icon: BookCheck,
  },
  {
    href: "/reports/weekly",
    label: "Weekly",
    icon: CalendarRange,
  },
  {
    href: "/schedule",
    label: "Schedule",
    icon: CalendarClock,
  },
  {
    href: "/tahlil",
    label: "Tahlil",
    icon: BookOpenText,
  },
  {
    href: "/notes",
    label: "Notes",
    icon: NotebookPen,
  },
];

export function MobileBottomNav() {
  const pathname = usePathname();

  return (
    <nav className="fixed bottom-0 left-0 z-40 flex w-full items-center justify-around rounded-t-[20px] border-t border-outline/70 bg-surface/95 px-2 py-3 shadow-[0_-4px_16px_rgba(17,45,78,0.06)] backdrop-blur md:hidden">
      {links.map((link) => {
        const Icon = link.icon;
        const active =
          pathname === link.href ||
          pathname.startsWith(`${link.href}/`) ||
          (link.href === "/schedule" && pathname === "/calendar");

        return (
          <Link
            key={link.href}
            href={link.href}
            className={`flex min-w-[56px] flex-col items-center justify-center rounded-xl px-2 py-1.5 text-[11px] font-semibold ${
              active
                ? "bg-secondary text-accent"
                : "text-muted hover:bg-surface-soft hover:text-primary"
            }`}
          >
            <Icon className={`h-4 w-4 ${active ? "stroke-[2.3]" : ""}`} />
            <span className="mt-1">{link.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
