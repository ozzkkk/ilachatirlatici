// Widget yeniden boyutlandırma kuralları (Issue #120) — statik kontroller, cihaz gerekmez.
// - provider XML'i gerçek boyutlandırma sınırları tanımlar (minResize* olmadan küçültme imkânsız).
// - minResize* değerleri minWidth/minHeight'dan küçük (Android büyük olanı yok sayar).
// - Dar genişlikte iki sütunlu ızgara, geniş genişlikte tek satır üç kart hazır durur.
// - "Sıradaki İlaç" kartı sabit (wrap_content) yükseklikte: widget büyüyünce şişmez.
// - Sağlayıcı boyut değişiminde WidgetSizePolicy planını uygular (yazı, boşluk, yerleşim).
// Gerçek taşma/kırpılma davranışı cihazda ayrıca doğrulanır (bkz. PR açıklaması).
const fs = require("fs");
const path = require("path");

const results = [];
function check(label, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  results.push(ok);
  console.log((ok ? "PASS  " : "FAIL  ") + label + "  → " + JSON.stringify(actual) + (ok ? "" : " (beklenen " + JSON.stringify(expected) + ")"));
}
const ROOT = path.join(__dirname, "..");
const read = file => fs.readFileSync(path.join(ROOT, file), "utf8");

const info = read("android/app/src/main/res/xml/medicine_widget_info.xml");
const layout = read("android/app/src/main/res/layout/widget_medicine_summary.xml");
const provider = read("android/app/src/main/java/com/ozzkkk/ilactakip/widget/MedicineWidgetProvider.kt");
const policy = read("android/app/src/main/java/com/ozzkkk/ilactakip/widget/WidgetSizePolicy.kt");
const pkg = JSON.parse(read("package.json"));

// <appwidget-provider> öznitelikleri: ad → "180dp" gibi ham değer.
const infoAttrs = {};
for (const m of info.matchAll(/android:(\w+)="([^"]*)"/g)) infoAttrs[m[1]] = m[2];
const dp = value => (value === undefined ? null : parseFloat(String(value).replace("dp", "")));

// Kotlin sabitleri (XML ile aynı olmalı).
const ktConst = name => {
  const m = policy.match(new RegExp("const val " + name + " = (-?\\d+)"));
  return m ? Number(m[1]) : null;
};

// Bir öğe kimliğinin bulunduğu başlangıç etiketindeki öznitelikler.
function attrsById(id) {
  const idx = layout.indexOf('android:id="@+id/' + id + '"');
  if (idx < 0) throw new Error("id yok: " + id);
  const start = layout.lastIndexOf("<", idx);
  const end = layout.indexOf(">", idx);
  const out = {};
  for (const m of layout.slice(start, end + 1).matchAll(/android:(\w+)="([^"]*)"/g)) out[m[1]] = m[2];
  return out;
}
const countOf = (haystack, needle) => haystack.split(needle).length - 1;

// Genişlik tahmini: ortalama karakter genişliği ≈ 0.6 × punto (bold etiketler için üst sınır).
const textWidthDp = (chars, sp) => chars * 0.6 * sp;

(function main() {
  // 1) Boyutlandırma tanımı — asıl kök neden
  check("resizeMode yatay + dikey", infoAttrs.resizeMode, "horizontal|vertical");
  check("minResizeWidth tanımlı", dp(infoAttrs.minResizeWidth), 150);
  check("minResizeHeight tanımlı", dp(infoAttrs.minResizeHeight), 150);
  check(
    "minResizeWidth, minWidth'dan küçük (yoksa Android yok sayar)",
    dp(infoAttrs.minResizeWidth) < dp(infoAttrs.minWidth),
    true
  );
  check(
    "minResizeHeight, minHeight'dan küçük (yoksa Android yok sayar)",
    dp(infoAttrs.minResizeHeight) < dp(infoAttrs.minHeight),
    true
  );
  check("minResize* değerleri politika sabitleriyle aynı", [
    dp(infoAttrs.minResizeWidth) === ktConst("MIN_RESIZE_WIDTH_DP"),
    dp(infoAttrs.minResizeHeight) === ktConst("MIN_RESIZE_HEIGHT_DP")
  ], [true, true]);
  check("varsayılan boyut politika varsayılanıyla aynı", [
    dp(infoAttrs.minWidth) === ktConst("DEFAULT_WIDTH_DP"),
    dp(infoAttrs.minHeight) === ktConst("DEFAULT_HEIGHT_DP")
  ], [true, true]);
  check("targetCellWidth/Height tanımlı (Android 12+ başlangıç boyutu)", [
    dp(infoAttrs.targetCellWidth),
    dp(infoAttrs.targetCellHeight)
  ], [3, 2]);
  check("büyümeyi kısıtlayan maxResize* yok", [
    infoAttrs.maxResizeWidth === undefined,
    infoAttrs.maxResizeHeight === undefined
  ], [true, true]);
  check("initialLayout ve widgetCategory korunur", [
    infoAttrs.initialLayout,
    infoAttrs.widgetCategory,
    infoAttrs.updatePeriodMillis
  ], ["@layout/widget_medicine_summary", "home_screen", "1800000"]);

  // 2) Düzen: iki yerleşim grubu ve kompakt sıradaki kart
  check("geniş yerleşim grubu var (widgetCards)", attrsById("widgetCards").orientation, "horizontal");
  check("dar yerleşim grubu var ve varsayılan gizli (widgetCardsGrid)", [
    attrsById("widgetCardsGrid").orientation,
    attrsById("widgetCardsGrid").visibility
  ], ["vertical", "gone"]);
  const nextCard = attrsById("widgetNextCard");
  check("sıradaki kart sabit yükseklikte (wrap_content, weight yok)", [
    nextCard.layout_height,
    nextCard.layout_weight === undefined
  ], ["wrap_content", true]);
  check("sıradaki kartın dikey iç boşluğu küçültüldü (≤ 6dp)", [
    dp(nextCard.paddingTop) <= 6,
    dp(nextCard.paddingBottom) <= 6
  ], [true, true]);
  // Saat ve ilaç adı aynı satırda: kart yüksekliğini iki satıra çıkarmaz.
  const timeIdx = layout.indexOf('android:id="@+id/widgetNextTime"');
  const nameIdx = layout.indexOf('android:id="@+id/widgetNextName"');
  const between = layout.slice(timeIdx, nameIdx);
  check("saat ile ilaç adı aynı yatay satırda", [
    timeIdx > 0,
    nameIdx > timeIdx,
    !/<LinearLayout[^>]*android:orientation="vertical"/.test(between)
  ], [true, true, true]);
  check("üç etiket iki grupta da var (6 kez)", ["ALINDI", "BEKLİYOR", "ALINMADI"].map(t => countOf(layout, 'android:text="' + t + '"')), [2, 2, 2]);
  check("kart sayıları iki grupta da var (6 kez)", ["widgetTakenCount", "widgetWaitingCount", "widgetMissedCount", "widgetGridTakenCount", "widgetGridWaitingCount", "widgetGridMissedCount"].map(id => countOf(layout, 'android:id="@+id/' + id + '"')), [1, 1, 1, 1, 1, 1]);
  check("kenar boşluğu ve dikey ortalama korunur", [
    attrsById("widgetRoot").padding,
    attrsById("widgetRoot").gravity
  ], ["8dp", "center_vertical"]);

  // 3) Düzen varsayılanları NORMAL bantla aynı (politika çalışma anında ezer)
  check("düzen varsayılan yazı boyutları NORMAL bant", {
    title: attrsById("widgetTitle").textSize,
    label: attrsById("widgetNextLabel").textSize,
    time: attrsById("widgetNextTime").textSize,
    takenCount: attrsById("widgetTakenCount").textSize,
    takenLabel: attrsById("widgetTakenLabel").textSize
  }, { title: "13sp", label: "10sp", time: "24sp", takenCount: "22sp", takenLabel: "10sp" });
  const normalBand = policy.slice(policy.indexOf("HeightBand.NORMAL -> Plan("), policy.indexOf("HeightBand.TALL -> Plan("));
  check("politika NORMAL bandı düzenle aynı değerleri taşır", [
    /titleSp = 13f/.test(normalBand),
    /labelSp = 10f/.test(normalBand),
    /timeSp = 24f/.test(normalBand),
    /numberSp = 22f/.test(normalBand)
  ], [true, true, true, true]);

  // 4) Sağlayıcı: boyut değişimi gerçekten uyarlanır
  const optionsChanged = provider.slice(provider.indexOf("override fun onAppWidgetOptionsChanged"));
  check("onAppWidgetOptionsChanged içeriği yeniden uygular", /updateWidget\(/.test(optionsChanged.slice(0, 400)), true);
  check("sağlayıcı boyut planını kullanır", [
    /WidgetSizePolicy\.widthFrom\(/.test(provider),
    /WidgetSizePolicy\.heightFrom\(/.test(provider),
    /WidgetSizePolicy\.plan\(/.test(provider)
  ], [true, true, true]);
  check("sağlayıcı iki yerleşimi de değiştirir", [
    /setViewVisibility\(R\.id\.widgetCards,/.test(provider),
    /setViewVisibility\(R\.id\.widgetCardsGrid,/.test(provider)
  ], [true, true]);
  check("sağlayıcı yazı boyutlarını ve kenar boşluğunu günceller", [
    /setTextViewTextSize\(R\.id\.widgetNextTime/.test(provider),
    /setViewPadding\(R\.id\.widgetRoot/.test(provider)
  ], [true, true]);

  // 5) Kimlik uyumu: sağlayıcının kullandığı her id düzende var, düzendeki kart id'leri kullanılıyor
  const providerIds = [...provider.matchAll(/R\.id\.(\w+)/g)].map(m => m[1]);
  const layoutIds = [...layout.matchAll(/@\+id\/(\w+)/g)].map(m => m[1]);
  check("sağlayıcının kullandığı tüm view kimlikleri düzende var", [...new Set(providerIds)].filter(id => !layoutIds.includes(id)), []);
  check("düzendeki tüm kart kimlikleri sağlayıcıda kullanılıyor", layoutIds.filter(id => /Count|Label/.test(id)).filter(id => !providerIds.includes(id)), []);

  // 6) Okunabilirlik: en uzun etiket, ulaşılabilir en dar boyutta bile kesilmiyor
  const minCard = ktConst("MIN_CARD_WIDTH_DP");
  const pad = ktConst("PADDING_DP");
  const gap = ktConst("CARD_GAP_DP");
  const minWidth = ktConst("MIN_RESIZE_WIDTH_DP");
  const labelWidth = textWidthDp(8, 10); // "ALINMADI", 10sp bold
  check("sütun eşiği en dar boyutta iki sütuna düşer", [
    (minWidth - 2 * pad - gap) / 2 >= minCard,
    (minWidth - 2 * pad - 2 * gap) / 3 < minCard
  ], [true, true]);
  check("en dar boyutta iki sütunlu kart, en uzun etiketi alır", [
    (minWidth - 2 * pad - gap) / 2 >= labelWidth
  ], [true]);
  check("kart okunabilirlik tabanı en uzun etiketi kapsar", minCard >= labelWidth, true);

  // 7) Test npm test zincirine dahil
  check("test npm test zincirinde", pkg.scripts.test.includes("test/widget-resize.test.cjs"), true);

  const failed = results.filter(ok => !ok).length;
  if (failed) {
    console.log("\n" + failed + " kontrol başarısız");
    process.exit(1);
  }
  console.log("\nTüm " + results.length + " kontrol geçti");
  process.exit(0);
})().catch(error => { console.error(error); process.exit(1); });
