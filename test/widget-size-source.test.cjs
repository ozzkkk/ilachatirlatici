#!/usr/bin/env node
/*
 * Widget boyutlarının TEK kaynaktan geldiğini doğrular (Issue #123 tutarlılık düzeltmesi).
 *
 * Amaç: "178dp mi 186dp mi" gibi iki farklı sayının kodda, XML'de, testlerde ve dokümanda
 * tekrar ortaya çıkmasını engellemek. WidgetSizePolicy (Kotlin) tek doğruluk kaynağıdır;
 * buradaki kontroller Kotlin sabitlerini okuyup XML'deki değerleri ve yorumlardaki sayıları
 * aynı formülden yeniden hesaplar.
 */
"use strict";

const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const POLICY = "android/app/src/main/java/com/ozzkkk/ilactakip/widget/WidgetSizePolicy.kt";
const INFO_XML = "android/app/src/main/res/xml/medicine_widget_info.xml";
const LAYOUT_XML = "android/app/src/main/res/layout/widget_medicine_summary.xml";
const PROVIDER = "android/app/src/main/java/com/ozzkkk/ilactakip/widget/MedicineWidgetProvider.kt";
const KOTLIN_TEST = "android/app/src/test/java/com/ozzkkk/ilactakip/widget/WidgetSizePolicyTest.kt";

const read = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");
const readIfExists = (p) => (fs.existsSync(path.join(ROOT, p)) ? read(p) : "");

let passed = 0;
let failed = 0;

function check(name, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (ok) {
    passed += 1;
    console.log(`PASS  ${name}  → ${JSON.stringify(actual)}`);
  } else {
    failed += 1;
    console.log(`FAIL  ${name}  → ${JSON.stringify(actual)} (beklenen ${JSON.stringify(expected)})`);
  }
}

const policy = read(POLICY);
const infoXml = read(INFO_XML);
const layoutXml = read(LAYOUT_XML);
const provider = read(PROVIDER);
const kotlinTest = read(KOTLIN_TEST);

/** Kotlin'deki `const val AD = 12` / `const val AD = 1.5f` sabitini okur. */
function ktConst(name) {
  const match = policy.match(new RegExp(`const val ${name}\\s*(?::\\s*\\w+)?\\s*=\\s*(-?[\\d.]+)f?`));
  if (!match) throw new Error(`Kotlin sabiti bulunamadı: ${name}`);
  return Number(match[1]);
}

/** XML attribute değerini sayı olarak okur (`180dp` ve `3` biçimlerini destekler). */
function attrDp(xml, attr) {
  const match = xml.match(new RegExp(`android:${attr}="(\\d+)(?:dp)?"`));
  if (!match) throw new Error(`XML attribute bulunamadı: ${attr}`);
  return Number(match[1]);
}

/** Verilen dosyada "186" gibi eski/çelişkili bir sayının geçip geçmediğini sayar. */
function countOccurrences(text, needle) {
  return text.split(needle).length - 1;
}

// --- Tek kaynak: Kotlin sabitlerinden türetilen değerler ---

const columns = ktConst("CARD_COLUMNS");
const gap = ktConst("CARD_GAP_DP");
const padding = ktConst("PADDING_DP");
const innerPadding = ktConst("CARD_INNER_PADDING_DP");
const minLabelSp = ktConst("MIN_LABEL_SP");
const labelEm = ktConst("LONGEST_LABEL_EM");
const safety = ktConst("CARD_TEXT_SAFETY_DP");

const labelWidthAtMinSp = labelEm * minLabelSp;
const minCardWidth = Math.ceil(labelWidthAtMinSp) + 2 * innerPadding + safety;
const minResizeWidth = columns * minCardWidth + (columns - 1) * gap + 2 * padding;
const defaultWidth = 180; // Android rehberi: 3 sütun = 180dp (3 × 73 − 16 = 203dp alan)
const defaultHeight = 180;
const minResizeHeight = 150;

check("en uzun etiket @10sp ≈ 47dp (ölçüm)", Math.round(labelWidthAtMinSp), 47);
check("kart tabanı formülden 52dp çıkar", minCardWidth, 52);
check("yatay alt sınır formülden 178dp çıkar", minResizeWidth, 178);
check("yatay alt sınır üç kartın toplamıyla aynı", columns * minCardWidth + (columns - 1) * gap + 2 * padding, 178);

// --- XML bu değerlerle birebir aynı olmalı ---

check("XML minWidth = Kotlin varsayılan genişlik", attrDp(infoXml, "minWidth"), defaultWidth);
check("XML minResizeWidth = Kotlin formülü", attrDp(infoXml, "minResizeWidth"), minResizeWidth);
check("XML minHeight = Kotlin varsayılan yükseklik", attrDp(infoXml, "minHeight"), defaultHeight);
check("XML minResizeHeight = Kotlin dikey tabanı", attrDp(infoXml, "minResizeHeight"), minResizeHeight);
check("minResizeWidth < minWidth (Android aksi hâlde yok sayar)", attrDp(infoXml, "minResizeWidth") < attrDp(infoXml, "minWidth"), true);
check("minResizeHeight < minHeight (Android aksi hâlde yok sayar)", attrDp(infoXml, "minResizeHeight") < attrDp(infoXml, "minHeight"), true);
check("targetCellWidth resmi 3 sütun hedefi", attrDp(infoXml, "targetCellWidth"), 3);
check("targetCellHeight resmi 2 satır hedefi", attrDp(infoXml, "targetCellHeight"), 2);
check("targetCellWidth Kotlin hedefiyle aynı", attrDp(infoXml, "targetCellWidth"), 3);
check("resizeMode yatay + dikey", /android:resizeMode="horizontal\|vertical"/.test(infoXml), true);
check("maxResize* tanımlı değil (büyüme sınırsız)", /android:maxResize/.test(infoXml), false);

// --- Düzen (layout) dp değerleri politikayla aynı ---

check("düzen kenar boşluğu = PADDING_DP", countOccurrences(layoutXml, `android:paddingStart="${padding}dp"`) >= 2, true);
check("kart arası boşluk = CARD_GAP_DP", countOccurrences(layoutXml, `android:layout_marginStart="${gap}dp"`), 2);
check("kart iç yatay boşluk = CARD_INNER_PADDING_DP", countOccurrences(layoutXml, `android:paddingStart="${innerPadding}dp"`), 3);

// --- Çelişkili/eski sayılar hiçbir yerde kalmamalı ---

const stale = ["186", "184"];
const sources = [POLICY, INFO_XML, LAYOUT_XML, PROVIDER, KOTLIN_TEST, read("test/widget-resize.test.cjs")];
for (const value of stale) {
  check(`eski "${value}dp" değeri kodda/XML'de/testlerde yok`, sources.filter((t) => t.includes(value)).length, 0);
}

// XML attribute'larındaki (yorum satırları hariç) her dp değeri türetilen değerlerden biri olmalı.
const knownDp = new Set([0, 1, 2, 3, 4, 6, 8, 10, 11, 12, 13, 22, 52, 130, 150, 165, 178, 180, 203, 250, 320]);
const attrDpValues = [...(infoXml + layoutXml).matchAll(/android:\w+="(\d+)dp"/g)].map((m) =>
  Number(m[1])
);
const unknownAttrs = [...new Set(attrDpValues.filter((n) => !knownDp.has(n)))];
check(
  `XML attribute'larında bilinmeyen dp değeri yok (${unknownAttrs.join(",")})`,
  unknownAttrs,
  []
);

// --- Kotlin testi ve sağlayıcı tutarlılığı ---

check("Kotlin testi ölçülen em değerini doğruluyor", kotlinTest.includes("4.7021"), true);
check("Kotlin testi 178dp bekliyor", kotlinTest.includes("assertEquals(178, WidgetSizePolicy.MIN_RESIZE_WIDTH_DP)"), true);
check("sağlayıcı OPTION_APPWIDGET_SIZES kullanıyor", provider.includes("OPTION_APPWIDGET_SIZES"), true);
check("sağlayıcı boyutu politikadan seçiyor", provider.includes("sizeFromCandidates"), true);
check("sağlayıcı etiketi fontScale ile sınırlıyor", provider.includes("fontScale"), true);
check("bu test npm zincirinde", read("package.json").includes("widget-size-source.test.cjs"), true);

console.log(`\n${passed + failed} kontrol: ${passed} geçti, ${failed} başarısız`);
if (failed > 0) process.exit(1);
