import { BookOpenText, HeartHandshake } from "lucide-react";
import { TahlilReader } from "@/components/tahlil-reader";
import { TAHLIL_ENTRIES, TAHLIL_SECTIONS } from "@/lib/tahlil-data";

export default function TahlilPage() {
  return (
    <div className="tahlil-page mx-auto max-w-4xl space-y-5 rounded-2xl bg-background p-2 text-foreground md:p-4">
      <header className="w-full px-2 py-2 md:px-3">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-[#0d9488] dark:text-[#2dd4bf]">
          <BookOpenText className="h-4 w-4" aria-hidden="true" />
          Panduan Resmi NU Online • Font Mushaf LPMQ IsepMisbah
        </div>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-foreground md:text-4xl">
          Tahlil &amp; Doa Arwah Lengkap
        </h1>
        <p className="mt-2.5 max-w-2xl text-base leading-7 text-muted">
          Susunan bacaan Tahlil dan Doa Arwah lengkap mengikuti rujukan resmi Nahdlatul Ulama (NU Online), dilengkapi tulisan Arab mushaf standar Kemenag, transliterasi Latin, dan terjemahan Bahasa Indonesia.
        </p>
        <div className="mt-4 flex items-start gap-3 rounded-xl border border-outline bg-surface p-4 text-sm leading-6 text-muted shadow-sm">
          <HeartHandshake
            className="mt-0.5 h-5 w-5 shrink-0 text-[#0d9488] dark:text-[#2dd4bf]"
            aria-hidden="true"
          />
          <p>
            Mencakup Tawasul Al-Fatihah lengkap (Nabi Muhammad ﷺ, para Nabi, Auliya, Syekh Abdul Qadir al-Jilani, pendiri Jam‘iyyah Nahdlatul Ulama, serta ahli kubur), Surat Al-Ikhlas, Al-Falaq, An-Nas, Al-Fatihah, Al-Baqarah (1–5, 163, Ayat Kursi 255, 284–286), QS. Hud: 73, Al-Ahzab: 33 &amp; 56, Shalawat, Hasbunallah, Hauqalah, Istighfar, Dzikir Tahlil, Tasbih, hingga Doa Arwah lengkap.
          </p>
        </div>
      </header>

      <TahlilReader entries={TAHLIL_ENTRIES} sections={TAHLIL_SECTIONS} />

      <footer className="w-full rounded-xl border border-outline bg-surface p-4 text-sm leading-6 text-muted shadow-sm md:p-5">
        <p className="font-semibold text-foreground">Rujukan Resmi</p>
        <p className="mt-1">
          Disusun mengikuti teks resmi Tahlil &amp; Doa Arwah Quran NU Online dengan tipografi mushaf standar LPMQ IsepMisbah.
        </p>
        <a
          className="mt-2 inline-flex min-h-11 items-center font-semibold text-[#0d9488] underline underline-offset-4 hover:opacity-80 dark:text-[#2dd4bf]"
          href="https://quran.nu.or.id/tahlil"
          target="_blank"
          rel="noreferrer"
        >
          Buka rujukan resmi quran.nu.or.id/tahlil ↗
        </a>
      </footer>
    </div>
  );
}
