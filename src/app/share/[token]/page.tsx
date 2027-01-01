import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Calendar, Eye, FileText, User } from "lucide-react";
import { MarkdownRenderer } from "@/components/markdown-renderer";
import { formatJakartaDate } from "@/lib/date-utils";
import {
  getPublicNoteByShareToken,
  isValidPublicShareToken,
  NoteStorageError,
} from "@/lib/notes";

export const dynamic = "force-dynamic";

export async function generateMetadata(props: {
  params: Promise<{ token: string }>;
}): Promise<Metadata> {
  const { token } = await props.params;
  if (!isValidPublicShareToken(token)) {
    return {
      title: "Shared Note Not Found | SereneDiary",
      robots: { index: false, follow: false },
    };
  }

  try {
    const note = await getPublicNoteByShareToken(token);
    if (!note) {
      return {
        title: "Shared Note Not Found | SereneDiary",
        robots: { index: false, follow: false },
      };
    }

    return {
      title: `${note.title} | Shared Note`,
      description: "Read-only public Markdown preview.",
      robots: { index: false, follow: false },
    };
  } catch {
    return {
      title: "Shared Note | SereneDiary",
      robots: { index: false, follow: false },
    };
  }
}

export default async function PublicSharedNotePage(props: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await props.params;
  if (!isValidPublicShareToken(token)) {
    notFound();
  }

  let note = null;
  try {
    note = await getPublicNoteByShareToken(token);
  } catch (error) {
    if (error instanceof NoteStorageError) {
      return (
        <main className="min-h-screen bg-background px-4 py-16 text-foreground">
          <div className="mx-auto max-w-2xl rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-950">
            Catatan publik sedang tidak dapat dimuat sementara. Silakan coba lagi nanti.
          </div>
        </main>
      );
    }
    throw error;
  }

  if (!note) {
    notFound();
  }

  const formattedUpdatedAt = formatJakartaDate(
    new Date(note.updatedAt),
    {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
    },
    "id-ID",
  );

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b border-outline/70 bg-surface/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-3xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-2 text-primary">
            <FileText className="h-5 w-5" />
            <span className="text-base font-bold tracking-[-0.02em]">
              SereneDiary
            </span>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800">
            <Eye className="h-3.5 w-3.5" />
            Read-Only Preview
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
        <article className="surface-card overflow-hidden rounded-2xl shadow-sm">
          <div className="border-b border-outline/60 px-6 pb-5 pt-6 sm:px-8">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-lg bg-surface-soft px-3 py-1 text-xs font-medium text-muted">
                {note.category}
              </span>
              <span className="rounded-lg bg-primary/10 px-2.5 py-1 text-xs font-semibold text-primary">
                Markdown (.md)
              </span>
            </div>

            <h1 className="mt-4 text-2xl font-extrabold leading-snug tracking-tight text-foreground sm:text-3xl">
              {note.title}
            </h1>

            <div className="mt-3 flex flex-wrap items-center gap-4 text-xs text-muted">
              <div className="flex items-center gap-1.5">
                <User className="h-3.5 w-3.5" />
                <span>{note.authorName}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <Calendar className="h-3.5 w-3.5" />
                <span>Diperbarui {formattedUpdatedAt} (WIB)</span>
              </div>
            </div>
          </div>

          <div className="px-6 py-8 sm:px-8">
            {note.content.trim() ? (
              <MarkdownRenderer content={note.content} />
            ) : (
              <p className="text-sm italic text-muted">
                Catatan ini belum memiliki konten.
              </p>
            )}
          </div>
        </article>
      </main>
    </div>
  );
}
