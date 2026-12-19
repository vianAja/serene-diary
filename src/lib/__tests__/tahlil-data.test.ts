import assert from "node:assert/strict";
import test from "node:test";
import { TAHLIL_ENTRIES, TAHLIL_SECTIONS } from "../tahlil-data";

test("Tahlil & Doa Arwah Lengkap contains all official NU Online sections without HTML artifacts", () => {
  assert.equal(TAHLIL_SECTIONS.length, 3);
  assert.ok(TAHLIL_ENTRIES.length >= 40);

  const combinedArabic = TAHLIL_ENTRIES.map((e) => e.arabic).join("\n");
  const combinedMeaning = TAHLIL_ENTRIES.map((e) => e.meaning).join("\n");

  // Key required checkpoints from NU Online Tahlil & Doa Arwah
  assert.ok(combinedArabic.includes("إِلَى حَضْرَةِ النَّبِيِّ الْمُصْطَفَى"), "Tawasul 1 present");
  assert.ok(combinedArabic.includes("نَهْضَةِ الْعُلَمَاءِ"), "Tawasul 2 (Pendiri NU) present");
  assert.ok(combinedArabic.includes("أَهْلِ الْقُبُوْرِ"), "Tawasul 3 (Ahli Kubur) present");
  assert.ok(combinedArabic.includes("قُلْ هُوَ اللّٰهُ اَحَدٌ"), "Al-Ikhlas present");
  assert.ok(combinedArabic.includes("قُلْ اَعُوْذُ بِرَبِّ الْفَلَقِ"), "Al-Falaq present");
  assert.ok(combinedArabic.includes("قُلْ اَعُوْذُ بِرَبِّ النَّاسِ"), "An-Nas present");
  assert.ok(combinedArabic.includes("ذٰلِكَ الْكِتٰبُ لَا رَيْبَ"), "Al-Baqarah 1-5 present");
  assert.ok(combinedArabic.includes("وَإِلٰهُكُمْ إِلٰهٌ"), "Al-Baqarah 163 present");
  assert.ok(combinedArabic.includes("اَلْحَيُّ الْقَيُّوْمُ"), "Ayat Kursi present");
  assert.ok(combinedArabic.includes("لِلّٰهِ مَا فِى السَّمٰوٰتِ"), "Al-Baqarah 284-286 present");
  assert.ok(combinedArabic.includes("رَحْمَةُ اللهِ وَبَرَكَاتُهُ"), "QS Hud 73 present");
  assert.ok(combinedArabic.includes("لِيُذْهِبَ عَنْكُمُ الرِّجْسَ"), "QS Al-Ahzab 33 present");
  assert.ok(combinedArabic.includes("يُصَلُّونَ عَلَى النَّبِيِّ"), "QS Al-Ahzab 56 present");
  assert.ok(combinedArabic.includes("حَسْبُنَا اللهُ وَنِعْمَ الْوَكِيْلُ"), "Hasbunallah present");
  assert.ok(combinedArabic.includes("أَفْضَلُ الذِّكْرِ فَاعْلَمْ أَنَّهُ"), "Pengantar Tahlil present");
  assert.ok(combinedArabic.includes("اَللّٰهُمَّ تَقَبَّلْ وَأَوْصِلْ ثَوَابَ"), "Doa penyampaian pahala present");
  assert.ok(combinedArabic.includes("اَللّٰهُمَّ اغْفِرْ لَهُمْ وَارْحَمْهُمْ"), "Doa ampunan kubur present");
  assert.ok(combinedArabic.includes("رَبَّنَا أَرِنَا الْحَقَّ حَقًّا"), "Doa kebenaran present");
  assert.ok(combinedArabic.includes("سُبْحَانَ رَبِّكَ رَبِّ الْعِزَّةِ"), "Penutup Doa present");

  // Ensure zero leftover HTML tags in any entry
  assert.equal(combinedArabic.includes("<"), false);
  assert.equal(combinedMeaning.includes("</p"), false);
});
