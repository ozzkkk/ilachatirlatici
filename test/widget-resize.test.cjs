// Widget yeniden boyutlandırma kuralları (Issue #120) — statik kontroller, cihaz gerekmez.
// - provider XML'i gerçek boyutlandırma sınırları tanımlar (minResize* olmadan küçültme imkânsız).
// - minResize* değerleri minWidth/minHeight'dan küçük (Android büyük olanı yok sayar).
// - Alındı / Bekliyor / Alınmadı kartları HER BOYUTTA TEK SATIRDA kalır; iki sütunlu yerleşim yok.
// - Yatay alt sınır, üç kartın 10sp etiketleriyle kesilmeden sığdığı gerçek genişliktir.
// - "Sıradaki İlaç" kartı sabit (wrap_content) yükseklikte: widget büyüyünce şişmez.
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

// <appwidget-provider> öznitelikleri: ad → "210dp" gibi ham değer.
const infoAttrs = {};
for (const m of info.matchAll(/android:(\w+)="([^"]*)"/g)) infoAttrs[m[1]] = m[2];
const dp = value => (value === undefined ? null : parseFloat(String(value).replace("dp", "")));

// Kotlin sabitleri (XML ve düzen ile aynı olmalı). Formülden türetilenler aynı formülle
// hesaplanır: tek doğruluk kaynağı WidgetSizePolicy'dir, ikinci bir sayı yazılmaz.
const ktNumber = name => {
  const m = policy.match(
    new RegExp("(?:const )?val " + name + "\\s*(?::\\s*\\w+)?\\s*=\\s*(-?\\d+(?:\\.\\d+)?)f?")
  );
  return m ? Number(m[1]) : null;
};
const ktConst = name => {
  const direct = ktNumber(name);
  if (direct !== null) return direct;
  if (name === "MIN_CARD_WIDTH_DP") {
    return (
      Math.ceil(ktNumber("LONGEST_LABEL_EM") * ktNumber("MIN_LABEL_SP")) +
      2 * ktNumber("CARD_INNER_PADDING_DP") +
      ktNumber("CARD_TEXT_SAFETY_DP")
    );
  }
  if (name === "MIN_RESIZE_WIDTH_DP") {
    const columnsInner = ktNumber("CARD_COLUMNS");
    return (
      columnsInner * ktConst("MIN_CARD_WIDTH_DP") +
      (columnsInner - 1) * ktNumber("CARD_GAP_DP") +
      2 * ktNumber("PADDING_DP")
    );
  }
  return null;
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

// Genişlik tahmini: ortalama karakter genişliği ≈ 0.6 × punto (bold büyük harfler için üst sınır).
const textWidthDp = (chars, sp) => chars * 0.6 * sp;

(function main() {
  // 1) Boyutlandırma tanımı — asıl kök neden
  const columns = ktConst("CARD_COLUMNS");
  const minCard = ktConst("MIN_CARD_WIDTH_DP");
  const gap = ktConst("CARD_GAP_DP");
  const pad = ktConst("PADDING_DP");
  const innerPad = ktConst("CARD_INNER_PADDING_DP");
  const floorWidth = columns * minCard + (columns - 1) * gap + 2 * pad;

  check("kartlar üç sütun, tek satır (CARD_COLUMNS)", columns, 3);
  check("resizeMode yatay + dikey", infoAttrs.resizeMode, "horizontal|vertical");
  check("minResizeWidth tanımlı ve gerçek taban (3 kart tek satır)", dp(infoAttrs.minResizeWidth), floorWidth);
  check("minResizeWidth = 3×52 + 2×3 + 2×8", floorWidth, 178);
  check("minResizeHeight tanımlı", dp(infoAttrs.minResizeHeight), ktConst("MIN_RESIZE_HEIGHT_DP"));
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
  // Issue #123: gerçek varsayılan boyut 3 × 2 hücre olmalı.
  const cells = (size, cell) => Math.ceil(size / cell);
  check("hedef hücre boyutu 3 × 2 (politika)", [
    ktConst("TARGET_COLUMNS"),
    ktConst("TARGET_ROWS")
  ], [3, 2]);
  check("minWidth 3 sütuna denk gelir (One UI hücresi 60-72dp)", [
    [60, 62, 65, 68, 72].map(cell => cells(dp(infoAttrs.minWidth), cell))
  ], [[3, 3, 3, 3, 3]]);
  check("minHeight 2 satıra denk gelir (One UI satırı 120-150dp)", [
    [120, 130, 135, 140, 150].map(cell => cells(dp(infoAttrs.minHeight), cell))
  ], [[2, 2, 2, 2, 2]]);
  check("eski 210dp genişlik 4 sütuna yuvarlanıyordu (kök neden)", cells(210, 65), 4);
  check("minWidth politika varsayılanıyla aynı", dp(infoAttrs.minWidth), ktConst("DEFAULT_WIDTH_DP"));
  check("minResizeWidth varsayılan genişlikten küçük (daraltma payı)", dp(infoAttrs.minResizeWidth) < dp(infoAttrs.minWidth), true);
  check("düzen kart aralığı politikayla aynı", countOf(layout, 'android:layout_marginStart="' + gap + 'dp"'), 2);
  check("düzen kart iç boşluğu politikayla aynı", [
    countOf(layout, 'android:paddingStart="' + innerPad + 'dp"'),
    countOf(layout, 'android:paddingEnd="' + innerPad + 'dp"')
  ], [3, 3]);

  check("initialLayout ve widgetCategory korunur", [
    infoAttrs.initialLayout,
    infoAttrs.widgetCategory,
    infoAttrs.updatePeriodMillis
  ], ["@layout/widget_medicine_summary", "home_screen", "1800000"]);

  // 2) Düzen: tek satır, üç eşit kart — iki sütunlu yerleşim yok
  const cards = attrsById("widgetCards");
  check("kartlar tek yatay satırda", [cards.orientation, cards.layout_width], ["horizontal", "match_parent"]);
  check("iki sütunlu ızgara tamamen kaldırıldı", [
    layout.includes("widgetCardsGrid"),
    provider.includes("widgetCardsGrid")
  ], [false, false]);
  check("her boyutta tek satır: sağlayıcı kart satırının görünürlüğünü boyuta göre değiştirmez", /arrangement|GRID2|ROW3/.test(policy + provider), false);
  // Tur 54 (#121): kart satırının ağırlığı kaldırıldı — artan alan iki satırın ARASINA girmesin.
  const cardsBlock = layout.slice(layout.indexOf('android:id="@+id/widgetCards"'));
  check("üç kart eşit ağırlıkta (tek satır, eşit genişlik)", countOf(cardsBlock, 'android:layout_weight="1"'), 3);
  check("kart satırı ağırlıksız (artan alan alta tek blok iner)", attrsById("widgetCards").layout_weight === undefined, true);
  check("her kartın yatay iç boşluğu 1dp", [
    countOf(layout, 'android:paddingStart="1dp"'),
    countOf(layout, 'android:paddingEnd="1dp"')
  ], [3, 3]);
  check("kart içi boşluk politikayla aynı", innerPad, 1);

  // 3) Etiketler ve sayılar her boyutta görünür/okunabilir
  check("üç etiket de var", ["ALINDI", "BEKLİYOR", "ALINMADI"].map(t => countOf(layout, 'android:text="' + t + '"')), [1, 1, 1]);
  check("üç sayı kimliği de var", ["widgetTakenCount", "widgetWaitingCount", "widgetMissedCount"].map(id => countOf(layout, 'android:id="@+id/' + id + '"')), [1, 1, 1]);
  check("etiket ve sayı metinleri tek satır (maxLines=1)", [
    attrsById("widgetTakenLabel").maxLines,
    attrsById("widgetMissedLabel").maxLines,
    attrsById("widgetMissedCount").maxLines
  ], ["1", "1", "1"]);
  check("etiketler tek satırda kesilmeden sığar (en dar boyut)", [
    (dp(infoAttrs.minResizeWidth) - 2 * pad - (columns - 1) * gap) / columns - 2 * innerPad >= textWidthDp(8, 10)
  ], [true]);
  check("kart genişliği okunabilirlik tabanının altına inmez", [
    (dp(infoAttrs.minResizeWidth) - 2 * pad - (columns - 1) * gap) / columns >= minCard
  ], [true]);
  check("varsayılan genişlikte kart daha geniş", [
    (dp(infoAttrs.minWidth) - 2 * pad - (columns - 1) * gap) / columns >= minCard
  ], [true]);

  // 4) #119 görsel değerleri korunur
  check("düzen varsayılan yazı boyutları NORMAL bant (başlık satırı yok)", {
    label: attrsById("widgetNextLabel").textSize,
    name: attrsById("widgetNextName").textSize,
    time: attrsById("widgetNextTime").textSize,
    takenCount: attrsById("widgetTakenCount").textSize,
    takenLabel: attrsById("widgetTakenLabel").textSize
  }, { label: "10sp", name: "12sp", time: "26sp", takenCount: "22sp", takenLabel: "10sp" });
  check("gereksiz başlık satırı kaldırıldı (yalnız iki satır)", [
    layout.includes("widgetTitle"),
    layout.includes("widgetClock")
  ], [false, false]);
  check("yatay kenar boşluğu 8dp korunur (dikey boşluk #122'de küçültüldü)", [
    attrsById("widgetRoot").paddingStart,
    attrsById("widgetRoot").paddingEnd
  ], ["8dp", "8dp"]);
  // Tur 55 (#121): kart satırı ağırlıksız olduğu için kökte ortalama artık boşluk ÜRETMEZ;
  // görünür içerik grubunu dikeyde ortalar (üst/alt eşit pay).
  check("kök görünür içeriği dikeyde ortalar (ağırlıklı satır yok)", attrsById("widgetRoot").gravity, "center_vertical");
  check("kontrast renkleri korunur", {
    nextLabel: attrsById("widgetNextLabel").textColor,
    taken: attrsById("widgetTakenCount").textColor,
    waiting: attrsById("widgetWaitingCount").textColor,
    missed: attrsById("widgetMissedCount").textColor
  }, { nextLabel: "#F0FAF6", taken: "#176b52", waiting: "#8A5A00", missed: "#A8325B" });
  const normalBand = policy.slice(policy.indexOf("HeightBand.NORMAL -> {"), policy.indexOf("HeightBand.TALL -> {"));
  check("politika NORMAL bandı düzenle aynı değerleri taşır", [
    /labelSpFor\(cardWidth, MIN_LABEL_SP, scale\)/.test(normalBand),
    /nameSp = label \+ NAME_SP_ABOVE_LABEL/.test(normalBand),
    /firstRowSpFor\(width, MIN_LABEL_SP, 26f, scale\)/.test(normalBand),
    /timeSp = clock/.test(normalBand),
    /numberSp = 22f/.test(normalBand)
  ], [true, true, true, true, true]);
  const shortBand = policy.slice(policy.indexOf("HeightBand.SHORT -> {"), policy.indexOf("HeightBand.NORMAL -> {"));
  check("kısa bantta da kart etiket/sayı boyutları korunur, ad gizlenmez", [
    /labelSpFor\(cardWidth, MIN_LABEL_SP, scale\)/.test(shortBand),
    /numberSp = 22f/.test(shortBand),
    /nameSp = label \+ NAME_SP_ABOVE_LABEL/.test(shortBand),
    /firstRowSpFor\(width, MIN_LABEL_SP, 24f, scale\)/.test(shortBand)
  ], [true, true, true, true]);

  // 5) Sıradaki İlaç alanı kompakt kalır
  const nextCard = attrsById("widgetNextCard");
  check("sıradaki kart sabit yükseklikte (wrap_content, weight yok)", [
    nextCard.layout_height,
    nextCard.layout_weight === undefined
  ], ["wrap_content", true]);
  check("sıradaki kartın dikey iç boşluğu küçültüldü (≤ 6dp)", [
    dp(nextCard.paddingTop) <= 6,
    dp(nextCard.paddingBottom) <= 6
  ], [true, true]);
  const timeIdx = layout.indexOf('android:id="@+id/widgetNextTime"');
  const nameIdx = layout.indexOf('android:id="@+id/widgetNextName"');
  check("saat 1. satırın sağında, ilaç adı altında tam genişlikte", [
    timeIdx > 0,
    nameIdx > timeIdx,
    attrsById("widgetNextName").layout_width,
    attrsById("widgetNextName").maxLines
  ], [true, true, "match_parent", "1"]);

  // 6) Sağlayıcı: boyut değişimi gerçekten uyarlanır
  const optionsChanged = provider.slice(provider.indexOf("override fun onAppWidgetOptionsChanged"));
  check("onAppWidgetOptionsChanged içeriği yeniden uygular", /updateWidget\(/.test(optionsChanged.slice(0, 400)), true);
  check("sağlayıcı boyut planını kullanır", [
    /WidgetSizePolicy\.sizeFromOptions\(/.test(provider),
    /WidgetSizePolicy\.plan\(current\.first, current\.second, fontScale\)/.test(provider),
    /WidgetSizePolicy\.plan\(/.test(provider)
  ], [true, true, true]);
  check("dikey boyut değişiminde taze seçenekler kullanılır", [
    /updateWidget\(context, appWidgetManager, appWidgetId, newOptions\)/.test(provider),
    /RemoteViews\(variants\)/.test(provider)
  ], [true, true]);
  check("her varyant kendi boyutuyla planlanır (boyut gerçekten uygulanır)", [
    /sizes\.associate \{ \(widthDp, heightDp\) ->/.test(provider),
    /WidgetSizePolicy\.plan\(widthDp, heightDp, fontScale\)/.test(provider),
    /WidgetSizePolicy\.variantSizes\(current, candidates\)/.test(provider)
  ], [true, true, true]);
  check("sağlayıcı yazı boyutlarını ve kenar boşluğunu günceller", [
    /setTextViewTextSize\(R\.id\.widgetNextTime/.test(provider),
    /setViewPadding\(R\.id\.widgetRoot/.test(provider)
  ], [true, true]);
  check("sağlayıcı üç kartın sayısını yazar", [
    /R\.id\.widgetTakenCount/.test(provider),
    /R\.id\.widgetWaitingCount/.test(provider),
    /R\.id\.widgetMissedCount/.test(provider)
  ], [true, true, true]);

  // 7) Kimlik uyumu
  const providerIds = [...provider.matchAll(/R\.id\.(\w+)/g)].map(m => m[1]);
  const layoutIds = [...layout.matchAll(/@\+id\/(\w+)/g)].map(m => m[1]);
  check("sağlayıcının kullandığı tüm view kimlikleri düzende var", [...new Set(providerIds)].filter(id => !layoutIds.includes(id)), []);
  check("düzendeki tüm kart kimlikleri sağlayıcıda kullanılıyor", layoutIds.filter(id => /Count|Label/.test(id)).filter(id => !providerIds.includes(id)), []);

  // 8) Test npm test zincirine dahil
  check("test npm test zincirinde", pkg.scripts.test.includes("test/widget-resize.test.cjs"), true);

  const failed = results.filter(ok => !ok).length;
  if (failed) {
    console.log("\n" + failed + " kontrol başarısız");
    process.exit(1);
  }
  console.log("\nTüm " + results.length + " kontrol geçti");
  process.exit(0);
})().catch(error => { console.error(error); process.exit(1); });
