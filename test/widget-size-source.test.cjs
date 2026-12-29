#!/usr/bin/env node
/*
 * Widget boyutlarının TEK kaynaktan geldiğini doğrular (Issue #123 tutarlılık düzeltmesi).
 *
 * Kural: WidgetSizePolicy.kt **tek doğruluk kaynağıdır**. Bu test hiçbir boyut değerini kendi
 * içinde tekrar yazmaz; Kotlin'deki `const val` / `val` tanımlarını (formüller dahil) okuyup
 * `medicine_widget_info.xml` ve düzen dosyasındaki değerlerle karşılaştırır. Kotlin ile XML
 * arasında en küçük tutarsızlıkta test kırmızıya döner.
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

/** Testin kendi çöktüğü durumları da "başarısız kontrol" olarak raporlar. */
function checkThrows(name, fn) {
  try {
    fn();
    failed += 1;
    console.log(`FAIL  ${name}  → hata bekleniyordu ama oluşmadı`);
  } catch (error) {
    passed += 1;
    console.log(`PASS  ${name}  → ${error.message}`);
  }
}

const policy = read(POLICY);
const infoXml = read(INFO_XML);
const layoutXml = read(LAYOUT_XML);
const provider = read(PROVIDER);
const kotlinTest = read(KOTLIN_TEST);

// --- Kotlin sabit okuyucu: `const val` VE `val`, tip belirtimi ve formüller dahil ------------

/**
 * WidgetSizePolicy içindeki nesne seviyesindeki `const val` / `val` tanımlarını toplar.
 * Çok satıra yayılan formüller (`... +` ile biten satırlar) birleştirilir. `data class Plan`
 * gibi 8 boşlukla girintili üyeler kapsam dışıdır (yalnızca 4 boşluklu nesne üyeleri okunur).
 */
function parsePolicyDeclarations(source) {
  const lines = source.split("\n");
  const declarations = new Map();
  for (let i = 0; i < lines.length; i += 1) {
    const match = lines[i].match(/^ {4}(?:const )?val (\w+)\s*(?::\s*[\w.<>]+)?\s*=\s*(.*)$/);
    if (!match) continue;
    let expression = match[2].trim();
    let cursor = i;
    // İfade satır sonunda bitmiş olabilir (`val X: Int =` + sonraki satır) veya `+` ile sürebilir.
    while (
      (expression === "" || /[+\-*/,(]$/.test(expression)) &&
      cursor + 1 < lines.length
    ) {
      cursor += 1;
      expression = (expression === "" ? "" : expression + " ") + lines[cursor].trim();
    }
    declarations.set(match[1], expression);
  }
  return declarations;
}

const declarations = parsePolicyDeclarations(policy);
const resolved = new Map();

/** Kotlin ifadesini JS'e çevirir: kotlin.math.*, .toInt()/.toDouble() ve `f` sonekleri. */
function toJs(expression) {
  return expression
    .replace(/kotlin\.math\./g, "")
    .replace(/\.to(?:Int|Double|Float)\(\)/g, "")
    .replace(/(\d)f\b/g, "$1");
}

const HELPERS = {
  ceil: Math.ceil,
  floor: Math.floor,
  round: Math.round,
  abs: Math.abs,
  min: Math.min,
  max: Math.max,
  labelWidthDp: (labelSp) => resolve("LONGEST_LABEL_EM") * labelSp,
  cardWidthDp: (widthDp) =>
    (widthDp - 2 * resolve("PADDING_DP") -
      resolve("CARD_GAP_DP") * (resolve("CARD_COLUMNS") - 1)) /
    resolve("CARD_COLUMNS")
};

/**
 * Kotlin tanımının sayısal değeri. Tanımlar birbirine referans verebilir (`HORIZONTAL_PADDING_DP
 * = PADDING_DP`, `MIN_RESIZE_WIDTH_DP = CARD_COLUMNS * MIN_CARD_WIDTH_DP + ...`); bu yüzden
 * bağımlılıklar özyinelemeli çözülür.
 */
function resolve(name, stack = []) {
  if (resolved.has(name)) return resolved.get(name);
  if (!declarations.has(name)) throw new Error(`Kotlin tanımı bulunamadı: ${name}`);
  if (stack.includes(name)) throw new Error(`Döngüsel tanım: ${name}`);
  const expression = declarations.get(name);
  const js = toJs(expression);
  const identifiers = [...new Set(js.match(/[A-Za-z_]\w*/g) || [])];
  const scope = {};
  for (const identifier of identifiers) {
    if (Object.prototype.hasOwnProperty.call(HELPERS, identifier)) {
      scope[identifier] = HELPERS[identifier];
    } else {
      scope[identifier] = resolve(identifier, [...stack, name]);
    }
  }
  const names = Object.keys(scope);
  const value = Function(...names, `return (${js});`)(...names.map((n) => scope[n]));
  if (typeof value !== "number" || Number.isNaN(value)) {
    throw new Error(`${name} sayıya çözülemedi: ${expression}`);
  }
  resolved.set(name, value);
  return value;
}

/** Kotlin tanımının kendi metni (formül doğrulaması için). */
const ktExpr = (name) => {
  if (!declarations.has(name)) throw new Error(`Kotlin tanımı bulunamadı: ${name}`);
  return declarations.get(name);
};

/** XML attribute değerini sayı olarak okur (`180dp` ve `3` biçimlerini destekler). */
function attrValue(xml, attr) {
  const match = xml.match(new RegExp(`android:${attr}="(\\d+)(?:dp)?"`));
  if (!match) throw new Error(`XML attribute bulunamadı: ${attr}`);
  return Number(match[1]);
}

const countOccurrences = (text, needle) => text.split(needle).length - 1;

// --- 1) Kotlin içi zincir tutarlı (kart tabanı → yatay alt sınır) ---------------------------

const columns = resolve("CARD_COLUMNS");
const gap = resolve("CARD_GAP_DP");
const padding = resolve("PADDING_DP");
const innerPadding = resolve("CARD_INNER_PADDING_DP");
const safety = resolve("CARD_TEXT_SAFETY_DP");
const minLabelSp = resolve("MIN_LABEL_SP");
const labelWidth = HELPERS.labelWidthDp(minLabelSp);

check(
  "kart tabanı = ceil(en uzun etiket @MIN_LABEL_SP) + 2 × iç boşluk + pay",
  resolve("MIN_CARD_WIDTH_DP"),
  Math.ceil(labelWidth) + 2 * innerPadding + safety
);
check(
  "kart tabanı en uzun etiketi kesmiyor",
  resolve("MIN_CARD_WIDTH_DP") - 2 * innerPadding >= labelWidth,
  true
);
// İstenen 3: MIN_RESIZE_WIDTH_DP formülü aynen doğrulanır (hem değer hem metin olarak).
check(
  "MIN_RESIZE_WIDTH_DP = 3 × kart + 2 × ara boşluk + 2 × kenar",
  resolve("MIN_RESIZE_WIDTH_DP"),
  columns * resolve("MIN_CARD_WIDTH_DP") + (columns - 1) * gap + 2 * padding
);
check(
  "MIN_RESIZE_WIDTH_DP tanımı formülü taşır (elle yazılmış sayı değil)",
  /CARD_COLUMNS\s*\*\s*MIN_CARD_WIDTH_DP/.test(ktExpr("MIN_RESIZE_WIDTH_DP")) &&
    /CARD_GAP_DP/.test(ktExpr("MIN_RESIZE_WIDTH_DP")) &&
    /PADDING_DP/.test(ktExpr("MIN_RESIZE_WIDTH_DP")),
  true
);

// --- 2) XML ↔ Kotlin: her boyut attribute'u doğrudan karşılığıyla aynı -----------------------

const xmlToKotlin = [
  ["minWidth", "DEFAULT_WIDTH_DP"],
  ["minHeight", "DEFAULT_HEIGHT_DP"],
  ["minResizeWidth", "MIN_RESIZE_WIDTH_DP"],
  ["minResizeHeight", "MIN_RESIZE_HEIGHT_DP"],
  ["targetCellWidth", "TARGET_COLUMNS"],
  ["targetCellHeight", "TARGET_ROWS"]
];

for (const [attr, constant] of xmlToKotlin) {
  check(
    `XML ${attr} = Kotlin ${constant}`,
    attrValue(infoXml, attr),
    resolve(constant)
  );
}

check(
  "minResizeWidth < minWidth (Android aksi hâlde yok sayar)",
  attrValue(infoXml, "minResizeWidth") < attrValue(infoXml, "minWidth"),
  true
);
check(
  "minResizeHeight < minHeight (Android aksi hâlde yok sayar)",
  attrValue(infoXml, "minResizeHeight") < attrValue(infoXml, "minHeight"),
  true
);
check(
  "targetCellWidth = kart sütun sayısı (tek satır üç kart)",
  resolve("TARGET_COLUMNS"),
  columns
);
check("resizeMode yatay + dikey", /android:resizeMode="horizontal\|vertical"/.test(infoXml), true);
check("maxResize* tanımlı değil (büyüme sınırsız)", /android:maxResize/.test(infoXml), false);

// Provider XML'inde Kotlin'de karşılığı olmayan bir dp değeri kalmamalı (ör. eski 210/186dp).
const policyValues = new Set(
  [...declarations.keys()]
    .map((name) => {
      try {
        return Math.round(resolve(name));
      } catch (error) {
        return null;
      }
    })
    .filter((value) => value !== null)
);
const infoDpValues = [...infoXml.matchAll(/android:\w+="(\d+)dp"/g)].map((m) => Number(m[1]));
const unknownInfoDp = [...new Set(infoDpValues.filter((value) => !policyValues.has(value)))];
check(
  `provider XML'inde Kotlin'de tanımı olmayan dp yok (${unknownInfoDp.join(",")})`,
  unknownInfoDp,
  []
);

// --- 3) Düzen (layout) dp değerleri politikayla aynı ---------------------------------------

check(
  "düzen kenar boşluğu = PADDING_DP",
  countOccurrences(layoutXml, `android:paddingStart="${padding}dp"`) >= 2,
  true
);
check(
  "kart arası boşluk = CARD_GAP_DP",
  countOccurrences(layoutXml, `android:layout_marginStart="${gap}dp"`),
  columns - 1
);
check(
  "kart iç yatay boşluk = CARD_INNER_PADDING_DP",
  countOccurrences(layoutXml, `android:paddingStart="${innerPadding}dp"`),
  columns
);

// --- 4) Eski/çelişkili sayılar hiçbir yerde kalmamalı --------------------------------------

const sources = [POLICY, INFO_XML, LAYOUT_XML, PROVIDER, KOTLIN_TEST, read("test/widget-resize.test.cjs")];
for (const value of ["186", "184"]) {
  check(
    `eski "${value}dp" değeri kodda/XML'de/testlerde yok`,
    sources.filter((text) => text.includes(value)).length,
    0
  );
}

// --- 5) Kotlin testi ve sağlayıcı da tek kaynağa dayanıyor ---------------------------------

check(
  "Kotlin testi türetilmiş genişliği sabit yazmıyor (178)",
  /assertEquals\(\s*178\s*,/.test(kotlinTest),
  false
);
check(
  "Kotlin testi kart tabanını sabit yazmıyor (52)",
  /assertEquals\(\s*52\s*,/.test(kotlinTest),
  false
);
check(
  "Kotlin testi yatay alt sınırı politikadan türetiyor",
  /MIN_RESIZE_WIDTH_DP\s*\n?\s*\+|CARD_COLUMNS \* WidgetSizePolicy\.MIN_CARD_WIDTH_DP/.test(kotlinTest),
  true
);
check(
  "Kotlin testi XML ile aynı değerleri politika üzerinden karşılaştırıyor",
  kotlinTest.includes("WidgetSizePolicy.MIN_CARD_WIDTH_DP") &&
    kotlinTest.includes("WidgetSizePolicy.MIN_RESIZE_WIDTH_DP"),
  true
);
check("sağlayıcı OPTION_APPWIDGET_SIZES kullanıyor", provider.includes("OPTION_APPWIDGET_SIZES"), true);
check("sağlayıcı boyutu politikadan seçiyor", provider.includes("WidgetSizePolicy.sizeFromOptions("), true);
check("sağlayıcı etiketi fontScale ile sınırlıyor", provider.includes("fontScale"), true);
check("bu test npm zincirinde", read("package.json").includes("widget-size-source.test.cjs"), true);

// --- 6) Dikey yeniden boyutlandırma (Issue #124) -----------------------------------------

check(
  "onAppWidgetOptionsChanged taze paketi (newOptions) kullanıyor",
  provider.includes("updateWidget(context, appWidgetManager, appWidgetId, newOptions)"),
  true
);
check(
  "seçenekler çağrı anında yeniden okunmuyor (bayat boyut riski yok)",
  /options \?: appWidgetManager\.getAppWidgetOptions/.test(provider),
  true
);
check(
  "olası boyut listesi mevcut boyutun önüne geçmiyor (pinning kaldırıldı)",
  /atLeastTarget/.test(policy),
  false
);
check(
  "Android 12+ için boyuta göre RemoteViews varyantları üretiliyor",
  /RemoteViews\(variants\)/.test(provider) && /Build\.VERSION_CODES\.S/.test(provider),
  true
);
check("varyant sayısı sınırlı (politikadaki MAX_VARIANTS)", [
  /const val MAX_VARIANTS = \d+/.test(policy),
  /\.take\(limit\)/.test(policy)
], [true, true]);
check(
  "içerik her varyant için yeniden oluşturuluyor (buildViews)",
  /private fun buildViews\(/.test(provider) && /buildViews\(\s*context,/.test(provider),
  true
);
check(
  "politika MIN_* değerini birincil boyut kaynağı olarak belgeliyor",
  policy.includes("OPTION_APPWIDGET_MIN_WIDTH/HEIGHT") &&
    policy.includes("olası") &&
    policy.includes("Issue #124"),
  true
);

// Dikey dolgu: kök ve kart satırı sabit yükseklik taşımamalı, satır ağırlıkla büyümeli.
// eslint-disable-next-line no-inner-declarations
function attrsById(xml, id) {
  const index = xml.indexOf(`android:id="@+id/${id}"`);
  if (index < 0) throw new Error(`id yok: ${id}`);
  const start = xml.lastIndexOf("<", index);
  const end = xml.indexOf(">", index);
  const out = {};
  for (const m of xml.slice(start, end + 1).matchAll(/android:(\w+)="([^"]*)"/g)) out[m[1]] = m[2];
  return out;
}

const rootAttrs = attrsById(layoutXml, "widgetRoot");
const cardsAttrs = attrsById(layoutXml, "widgetCards");
check("kök yüksekliği match_parent (konak yüksekliğini alır)", rootAttrs.layout_height, "match_parent");
// Tur 54 (#121): kart satırının ağırlığı kaldırıldı; artan alan satırlar arasına girmiyor.
check("kart satırı ağırlıksız (artan alan alta tek blok iner)", cardsAttrs.layout_weight === undefined, true);
check("kart satırında sabit dp yükseklik yok", /^\d+dp$/.test(cardsAttrs.layout_height), false);
check(
  "kartlar satır yüksekliğini doldurmaz (match_parent yok, Issue #125)",
  countOccurrences(layoutXml.slice(layoutXml.indexOf("widgetCards")), 'android:layout_height="match_parent"'),
  0
);
check(
  "üç kart da içeriği kadar yüksek (wrap_content)",
  countOccurrences(layoutXml.slice(layoutXml.indexOf("widgetCards")), 'android:layout_height="wrap_content"') >= 3,
  true
);
check("kart satırı kartları dikeyde ortalar", cardsAttrs.gravity, "center_vertical");

// Kart dikey iç boşluğu politikadaki tek kaynakla aynı olmalı.
const cardBlock = layoutXml.slice(layoutXml.indexOf("widgetCards"));
const cardVerticalPaddings = [
  ...new Set([...cardBlock.matchAll(/android:paddingTop="(\d+)dp"/g)].map((m) => Number(m[1])))
];
check(
  `kart dikey boşluğu = CARD_VERTICAL_PADDING_DP (${resolve("CARD_VERTICAL_PADDING_DP")}dp)`,
  cardVerticalPaddings,
  [resolve("CARD_VERTICAL_PADDING_DP")]
);

// --- 7) Kesin 3 × 2 yerleşim: iki satır, başka satır yok -----------------------------------

check(
  "gereksiz başlık satırı yok (widgetTitle kaldırıldı)",
  layoutXml.includes("widgetTitle"),
  false
);
check(
  "boş durum mesajı yalnız veri yokken görünür",
  /widgetSubtitle[\s\S]*?android:visibility="gone"/.test(layoutXml),
  true
);
check(
  `satırlar arası boşluk = ROW_GAP_DP (${resolve("ROW_GAP_DP")}dp)`,
  attrsById(layoutXml, "widgetCards").layout_marginTop,
  `${resolve("ROW_GAP_DP")}dp`
);
check(
  "sıradaki ilaç kartı ilk satır (üst aralık yok)",
  attrsById(layoutXml, "widgetNextCard").layout_marginTop,
  undefined
);
check(
  "1. satır: etiket + ad (tam genişlik) + saat",
  [
    attrsById(layoutXml, "widgetNextName").layout_width,
    attrsById(layoutXml, "widgetNextName").maxLines,
    attrsById(layoutXml, "widgetNextTime").maxLines
  ],
  ["match_parent", "1", "1"]
);

// Yükseklikler elle yazılmaz: içerik yüksekliği plandan ölçülür, gereksinim bundan türetilir.
check(
  "requiredHeightDp içerikten türetiliyor (sabit tablo yok)",
  /fun requiredHeightDp\(band: HeightBand\): Int =\s*\n?\s*kotlin\.math\.ceil\(contentHeightDp\(band, MAX_FONT_SCALE\)/.test(policy),
  true
);
check(
  "içerik yüksekliği gerçek düzen boşluklarını topluyor (kök + kart + satır aralığı)",
  [
    /2f \* plan\.rootVerticalPaddingDp/.test(policy),
    /2f \* plan\.nextCardPaddingDp/.test(policy),
    /ROW_GAP_DP/.test(policy),
    /2f \* CARD_VERTICAL_PADDING_DP/.test(policy)
  ],
  [true, true, true, true]
);
check(
  "minResizeHeight içerik gereksiniminin altına inmiyor (init kontrolü)",
  /MIN_RESIZE_HEIGHT_DP >= requiredHeightDp\(HeightBand\.SHORT\)/.test(policy),
  true
);
check(
  "varsayılan yükseklik iki satır (≥ minResizeHeight)",
  resolve("DEFAULT_HEIGHT_DP") >= resolve("MIN_RESIZE_HEIGHT_DP"),
  true
);

// Boyut değişikliği ekrana yazılabilsin: varyant listesi politikadan gelir.
check(
  "varyant listesi politikadan (variantSizes) ve mevcut boyut ilk eleman",
  /fun variantSizes\(/.test(policy) &&
    /return \(listOf\(current\) \+ candidates\)/.test(policy),
  true
);
check(
  "varyant boyutları politika tabanına kenetlenir (kırpılma yok)",
  [
    /maxOf\(it\.first, MIN_RESIZE_WIDTH_DP\)/.test(policy),
    /maxOf\(it\.second, MIN_RESIZE_HEIGHT_DP\)/.test(policy)
  ],
  [true, true]
);
check(
  "sağlayıcı varyantları politikadan alıyor (yerel liste yok)",
  /WidgetSizePolicy\.variantSizes\(current, candidates\)/.test(provider),
  true
);
check(
  "sağlayıcıda ikinci bir MAX_VARIANTS tanımı yok",
  /private const val MAX_VARIANTS/.test(provider),
  false
);

// --- 6) Çözücü gerçekten çalışıyor (yanlış isim sessizce geçmesin) --------------------------

checkThrows("bilinmeyen Kotlin sabiti hata verir", () => resolve("BOYLE_BIR_SABIT_YOK"));

console.log(`\n${passed + failed} kontrol: ${passed} geçti, ${failed} başarısız`);
if (failed > 0) process.exit(1);
