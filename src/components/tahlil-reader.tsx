"use client";

import { Minus, Plus, Settings2, X } from "lucide-react";
import { useMemo, useState } from "react";
import type { TahlilReading, TahlilSectionKey } from "@/lib/tahlil-data";

export type { TahlilReading };

type TextKind = "arabic" | "latin" | "meaning";

type SectionMeta = {
  key: TahlilSectionKey;
  label: string;
  subtitle: string;
};

function TextSizeControl({
  label,
  size,
  baseSize,
  min,
  max,
  step,
  onChange,
}: {
  label: string;
  size: number;
  baseSize: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
}) {
  const percent = Math.round((size / baseSize) * 100);

  return (
    <div className="rounded-xl border border-outline bg-surface p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="text-sm font-semibold text-foreground">{label}</span>
        <span className="rounded-md bg-surface-soft px-2 py-1 text-xs font-bold tabular-nums text-primary">
          {percent}%
        </span>
      </div>
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => onChange(Math.max(min, size - step))}
          disabled={size <= min}
          aria-label={`Perkecil tulisan ${label}`}
          className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-outline text-foreground hover:bg-surface-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-40"
        >
          <Minus className="h-4 w-4" aria-hidden="true" />
        </button>
        <span className="sr-only">Ukuran {percent}%</span>
        <button
          type="button"
          onClick={() => onChange(Math.min(max, size + step))}
          disabled={size >= max}
          aria-label={`Perbesar tulisan ${label}`}
          className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-outline text-foreground hover:bg-surface-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-40"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

function VisibilityButton({
  label,
  visible,
  onToggle,
}: {
  label: string;
  visible: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      role="switch"
      aria-checked={visible}
      aria-label={`Tampilkan ${label}`}
      className="flex min-h-11 w-full items-center justify-between rounded-lg border border-outline px-3 text-sm font-medium text-foreground hover:bg-surface-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
    >
      <span>{label}</span>
      <span
        className={`relative h-5 w-9 rounded-full transition-colors duration-200 ${
          visible ? "bg-[#0d9488]" : "bg-surface-strong"
        }`}
        aria-hidden="true"
      >
        <span
          className={`absolute left-1 top-[3px] h-3.5 w-3.5 rounded-full bg-white transition-transform duration-200 ${
            visible ? "translate-x-[18px]" : "translate-x-0"
          }`}
        />
      </span>
    </button>
  );
}

function ReadingBlock({
  reading,
  indexNumber,
  sizes,
  showLatin,
  showMeaning,
}: {
  reading: TahlilReading;
  indexNumber: number;
  sizes: Record<TextKind, number>;
  showLatin: boolean;
  showMeaning: boolean;
}) {
  return (
    <article
      id={reading.id}
      className="scroll-mt-24 px-4 py-6 first:pt-5 last:pb-6 md:px-8 md:py-7"
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="inline-flex items-center rounded-full bg-surface-soft px-2.5 py-0.5 text-xs font-semibold tabular-nums text-muted">
            {String(indexNumber).padStart(2, "0")}
          </span>
          <span className="inline-flex items-center rounded-full border border-[#0d9488]/25 bg-[#0d9488]/10 px-2.5 py-0.5 text-xs font-semibold text-[#0d9488] dark:text-[#2dd4bf]">
            {reading.note}
          </span>
          <h3 className="text-sm font-semibold text-foreground md:text-[15px]">
            {reading.title}
          </h3>
        </div>
        <span
          aria-label={`Bacaan ini dibaca ${reading.repetition}`}
          className="inline-flex shrink-0 items-center rounded-full border border-outline bg-surface-soft px-3 py-1 text-xs font-bold text-primary"
        >
          {reading.repetition}
        </span>
      </div>

      <p
        lang="ar"
        dir="rtl"
        className="tahlil-arabic mt-4 whitespace-pre-line break-words text-right"
        style={{
          fontSize: `clamp(${Math.max(22, sizes.arabic - 6)}px, 4.4vw, ${sizes.arabic}px)`,
          lineHeight: 2.3,
        }}
      >
        {reading.arabic}
      </p>

      {showLatin ? (
        <p
          lang="id-Latn"
          className="tahlil-latin mt-5 whitespace-pre-line break-words text-left font-normal"
          style={{ fontSize: `${sizes.latin}px`, lineHeight: 1.7 }}
        >
          {reading.latin}
        </p>
      ) : null}

      {showMeaning ? (
        <p
          lang="id"
          className={`tahlil-meaning ${
            showLatin ? "mt-3" : "mt-5"
          } whitespace-pre-line break-words text-left`}
          style={{ fontSize: `${sizes.meaning}px`, lineHeight: 1.75 }}
        >
          {reading.meaning}
        </p>
      ) : null}
    </article>
  );
}

export function TahlilReader({
  entries,
  sections,
}: {
  entries: TahlilReading[];
  sections: SectionMeta[];
}) {
  const [sizes, setSizes] = useState<Record<TextKind, number>>({
    arabic: 36,
    latin: 16,
    meaning: 16,
  });
  const [showLatin, setShowLatin] = useState(true);
  const [showMeaning, setShowMeaning] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [activeSection, setActiveSection] = useState<"all" | TahlilSectionKey>("all");
  const [status, setStatus] = useState("");

  const updateSize = (kind: TextKind, value: number) =>
    setSizes((current) => ({ ...current, [kind]: value }));

  const indexedEntries = useMemo(
    () => entries.map((entry, idx) => ({ ...entry, displayIndex: idx + 1 })),
    [entries],
  );

  const visibleSections = useMemo(() => {
    const filteredMeta =
      activeSection === "all"
        ? sections
        : sections.filter((section) => section.key === activeSection);

    return filteredMeta.map((section) => ({
      ...section,
      items: indexedEntries.filter((entry) => entry.section === section.key),
    }));
  }, [activeSection, indexedEntries, sections]);

  return (
    <div
      data-settings-open={settingsOpen}
      className={`space-y-5 ${settingsOpen ? "xl:pr-[21rem]" : ""}`}
    >
      <button
        type="button"
        aria-label={settingsOpen ? "Tutup pengaturan teks" : "Buka pengaturan teks"}
        aria-expanded={settingsOpen}
        aria-controls="tahlil-settings-panel"
        onClick={() => setSettingsOpen((open) => !open)}
        className="fixed right-4 top-20 z-50 inline-flex h-11 w-11 items-center justify-center rounded-full border border-outline bg-surface text-foreground shadow-lg hover:bg-surface-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
      >
        <Settings2 className="h-4 w-4" aria-hidden="true" />
      </button>

      {settingsOpen ? (
        <>
          <button
            type="button"
            className="fixed inset-0 z-40 bg-black/30 xl:hidden"
            aria-label="Tutup pengaturan tampilan"
            onClick={() => setSettingsOpen(false)}
          />
          <aside
            id="tahlil-settings-panel"
            aria-label="Pengaturan tampilan bacaan"
            className="fixed bottom-0 right-0 top-0 z-50 w-[min(20rem,90vw)] overflow-y-auto border-l border-outline bg-background p-4 pt-20 shadow-2xl sm:bottom-4 sm:right-4 sm:top-20 sm:rounded-2xl sm:border sm:pt-4 xl:bottom-4 xl:top-20"
          >
            <div className="mb-4 flex items-center justify-between">
              <div>
                <p className="text-base font-bold text-foreground">Pengaturan Teks</p>
                <p className="mt-1 text-xs text-muted">
                  Font Arab: LPMQ IsepMisbah (Mushaf Standar Kemenag / NU Online)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                aria-label="Tutup pengaturan"
                className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-muted hover:bg-surface-soft hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            <div className="space-y-3">
              <TextSizeControl
                label="Arab"
                size={sizes.arabic}
                baseSize={36}
                min={24}
                max={58}
                step={2}
                onChange={(value) => updateSize("arabic", value)}
              />
              <TextSizeControl
                label="Latin"
                size={sizes.latin}
                baseSize={16}
                min={12}
                max={26}
                step={1}
                onChange={(value) => updateSize("latin", value)}
              />
              <TextSizeControl
                label="Terjemahan"
                size={sizes.meaning}
                baseSize={16}
                min={12}
                max={26}
                step={1}
                onChange={(value) => updateSize("meaning", value)}
              />
              <div className="space-y-2 border-t border-outline pt-3">
                <VisibilityButton
                  label="Transliterasi Latin"
                  visible={showLatin}
                  onToggle={() => {
                    setShowLatin((visible) => !visible);
                    setStatus(
                      showLatin
                        ? "Tulisan latin disembunyikan."
                        : "Tulisan latin ditampilkan.",
                    );
                  }}
                />
                <VisibilityButton
                  label="Terjemahan Indonesia"
                  visible={showMeaning}
                  onToggle={() => {
                    setShowMeaning((visible) => !visible);
                    setStatus(
                      showMeaning
                        ? "Terjemahan disembunyikan."
                        : "Terjemahan ditampilkan.",
                    );
                  }}
                />
              </div>
            </div>
            <p role="status" aria-live="polite" className="sr-only">
              {status}
            </p>
          </aside>
        </>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setActiveSection("all")}
          className={`rounded-full px-4 py-2 text-xs font-semibold transition-colors ${
            activeSection === "all"
              ? "bg-[#0d9488] text-white shadow-sm"
              : "border border-outline bg-surface text-muted hover:text-foreground"
          }`}
        >
          Semua ({entries.length})
        </button>
        {sections.map((section) => {
          const count = entries.filter((e) => e.section === section.key).length;
          return (
            <button
              key={section.key}
              type="button"
              onClick={() => setActiveSection(section.key)}
              className={`rounded-full px-4 py-2 text-xs font-semibold transition-colors ${
                activeSection === section.key
                  ? "bg-[#0d9488] text-white shadow-sm"
                  : "border border-outline bg-surface text-muted hover:text-foreground"
              }`}
            >
              {section.key === "tawasul"
                ? `Tawasul (${count})`
                : section.key === "bacaan"
                  ? `Bacaan & Dzikir (${count})`
                  : `Doa Arwah (${count})`}
            </button>
          );
        })}
      </div>

      <details className="rounded-2xl border border-outline bg-surface px-4 py-3 shadow-sm">
        <summary className="min-h-10 cursor-pointer content-center text-sm font-semibold text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
          Daftar Bacaan Lengkap ({entries.length} bagian)
        </summary>
        <ol className="mt-2 grid gap-x-6 gap-y-1.5 border-t border-outline pt-3 text-sm text-muted sm:grid-cols-2">
          {indexedEntries.map((reading) => (
            <li key={reading.id}>
              <a
                onClick={() => setActiveSection("all")}
                className="inline-flex min-h-9 items-center underline-offset-4 hover:text-[#0d9488] hover:underline"
                href={`#${reading.id}`}
              >
                {String(reading.displayIndex).padStart(2, "0")}. {reading.title}
              </a>
            </li>
          ))}
        </ol>
      </details>

      {visibleSections.map((section) => (
        <section
          key={section.key}
          id={`bagian-${section.key}`}
          aria-labelledby={`heading-${section.key}`}
          className="scroll-mt-24 overflow-hidden rounded-2xl border border-outline bg-surface shadow-sm"
        >
          <div className="border-b border-outline/80 bg-surface-soft/70 px-5 py-4 md:px-8">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#0d9488] dark:text-[#2dd4bf]">
              {section.key === "tawasul"
                ? "Bagian I • Pembuka"
                : section.key === "bacaan"
                  ? "Bagian II • Susunan Tahlil NU"
                  : "Bagian III • Penutup"}
            </p>
            <h2
              id={`heading-${section.key}`}
              className="mt-1 text-xl font-bold text-foreground md:text-2xl"
            >
              {section.label}
            </h2>
            <p className="mt-1.5 text-sm leading-6 text-muted">
              {section.subtitle}
            </p>
          </div>

          <div className="divide-y divide-outline/60">
            {section.items.map((reading) => (
              <ReadingBlock
                key={reading.id}
                reading={reading}
                indexNumber={reading.displayIndex}
                sizes={sizes}
                showLatin={showLatin}
                showMeaning={showMeaning}
              />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
