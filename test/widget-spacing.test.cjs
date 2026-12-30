// Widget boşluk ve yükseklik kuralları (Issue #122/#125 + kesin 3 × 2 yerleşim) — statik
// kontroller, cihaz gerekmez.
// - Tur 54 (#121): kart satırının ağırlığı kaldırıldı — artan alan iki satır ARASINA girmiyor.
// - Tur 55 (#121): kök görünür içerik grubunu dikeyde ortalar (gravity="center_vertical"):
//   artan alan üst/alt kenara eşit dağılır. Ağırlıklı görünür satır OLMADIĞI için ortalama
//   gerçekten içeriğe uygulanır; boş durumda `widgetSubtitle` (0dp + weight 1) tüm alanı kaplar.
// - Kartlar içeriği kadar yüksektir (Issue #125: match_parent kaldırıldı, wrap_content).
// - Kök dikey boşluğu küçük ve yatay boşluktan büyük değil; "Sıradaki İlaç" kartı büyümez.
// - Hiçbir bileşene keyfî sabit yükseklik verilmez (yalnız wrap_content / match_parent / ağırlık).
// - Daraltma/genişletmede kırpılma olmaması için bant içerik yükseklikleri sınırlarıyla test edilir.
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

const layout = read("android/app/src/main/res/layout/widget_medicine_summary.xml");
const info = read("android/app/src/main/res/xml/medicine_widget_info.xml");
const policy = read("android/app/src/main/java/com/ozzkkk/ilactakip/widget/WidgetSizePolicy.kt");
const provider = read("android/app/src/main/java/com/ozzkkk/ilactakip/widget/MedicineWidgetProvider.kt");
const pkg = JSON.parse(read("package.json"));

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
const dp = value => (value === undefined ? null : parseFloat(String(value).replace("dp", "")));
const ktConst = name => {
  const m = policy.match(new RegExp("const val " + name + " = (-?\\d+)"));
  return m ? Number(m[1]) : null;
};
const resolveCardWidth = widthDp =>
  (widthDp - 2 * ktConst("PADDING_DP") - (ktConst("CARD_COLUMNS") - 1) * ktConst("CARD_GAP_DP")) /
  ktConst("CARD_COLUMNS");
const infoAttrs = {};
for (const m of info.matchAll(/android:(\w+)="([^"]*)"/g)) infoAttrs[m[1]] = m[2];

(function main() {
  const root = attrsById("widgetRoot");
  const cards = attrsById("widgetCards");
  const nextCard = attrsById("widgetNextCard");

  // 1) Tur 55 (#121): görünür içerik grubu dikeyde ortalanır (tek taraflı boşluk yok)
  check("kök görünür içeriği dikeyde ortalar", root.gravity, "center_vertical");
  check("kök düzen hâlâ dikey yerleşim", root.orientation, "vertical");
  check("ortalama yalnız ağırlıksız görünür içerikle çalışır (boş mesaj gone)", [
    nextCard.layout_weight === undefined,
    cards.layout_weight === undefined,
    attrsById("widgetSubtitle").layout_height,
    attrsById("widgetSubtitle").layout_weight
  ], [true, true, "0dp", "1"]);

  // 2) Kök dikey boşluk küçük, yatay boşluk tasarımdaki 8dp
  check("yatay boşluk 8dp (tasarım korunur)", [root.paddingStart, root.paddingEnd], ["8dp", "8dp"]);
  check("dikey boşluk küçültüldü (≤ 6dp)", [dp(root.paddingTop) <= 6, dp(root.paddingBottom) <= 6], [true, true]);
  check("dikey boşluk yataydan büyük değil", dp(root.paddingTop) <= dp(root.paddingStart), true);
  check("kök boşlukları politika tavanıyla uyumlu", [
    dp(root.paddingTop) <= ktConst("MAX_ROOT_VERTICAL_PADDING_DP"),
    dp(root.paddingStart) === ktConst("PADDING_DP")
  ], [true, true]);
  check("politikada kök dikey boşluk NORMAL bantta XML ile aynı",
    /rootVerticalPaddingDp = 6/.test(policy) && dp(root.paddingTop) === 6, true);

  // 3) Tur 54 (#121): kart satırı artık ağırlıklı DEĞİL. Ağırlıklı satır, artan alanın yarısını
  // iki satır ARASINA koyuyordu (One UI'da ~45dp). Artan alan alta tek blok olarak iner.
  check("kart satırı ağırlıksız (artan alan alta tek blok iner)", [
    cards.layout_height,
    cards.layout_weight === undefined
  ], ["wrap_content", true]);
  check("görünür satırlarda dikey ağırlık yok", [
    nextCard.layout_weight === undefined,
    cards.layout_weight === undefined,
    /android:id="@\+id\/widgetSubtitle"[\s\S]*?android:layout_weight="1"/.test(layout)
  ], [true, true, true]);
  const cardsBlock = layout.slice(layout.indexOf('android:id="@+id/widgetCards"'));
  // Issue #125: kartlar satırın yüksekliğini DOLDURMAZ; kutu yüksekliği içerik kadardır.
  check("kartlarda match_parent yükseklik yok", countOf(cardsBlock, 'android:layout_height="match_parent"'), 0);
  check("üç kart da içeriği kadar yüksek (wrap_content)", countOf(cardsBlock, 'android:layout_height="wrap_content"') >= 3, true);
  check("kartlar satır içinde dikeyde ortalanır", cards.gravity, "center_vertical");
  check("kart içerikleri kart içinde ortalanır", [
    countOf(layout, 'android:gravity="center"')
  ], [3]);
  const cardTopPaddings = [
    ...new Set([...cardsBlock.matchAll(/android:paddingTop="(\d+)dp"/g)].map(m => Number(m[1])))
  ];
  check("kart dikey iç boşluğu politika sabitiyle aynı", cardTopPaddings, [ktConst("CARD_VERTICAL_PADDING_DP")]);
  check("kart satırı ara boşluğu azaltıldı (≤ 6dp)", dp(cards.layout_marginTop) <= 6, true);

  // 4) "Sıradaki İlaç" alanı gereksiz yükselmez
  check("sıradaki kart ağırlıksız ve sabit içerik yüksekliğinde", [
    nextCard.layout_height,
    nextCard.layout_weight === undefined
  ], ["wrap_content", true]);
  check("sıradaki kart dikey iç boşluğu küçük (≤ 4dp)", [
    dp(nextCard.paddingTop) <= 4,
    dp(nextCard.paddingBottom) <= 4
  ], [true, true]);
  check("sıradaki kart boşluğu politika tavanıyla uyumlu",
    dp(nextCard.paddingTop) <= ktConst("MAX_NEXT_CARD_PADDING_DP"), true);
  check("sıradaki kart ilk satır (üst aralık yok)", nextCard.layout_marginTop === undefined, true);
  check("satırlar arası boşluk = ROW_GAP_DP", dp(cards.layout_marginTop), ktConst("ROW_GAP_DP"));

  // 5) Keyfî sabit yükseklik yok: yalnız wrap_content / match_parent
  const heightValues = [...layout.matchAll(/android:layout_height="([^"]*)"/g)].map(m => m[1]);
  // 0dp yalnız ağırlıklı boş durum mesajında (weight=1) — keyfî sabit yükseklik yok.
  check("sabit (dp) yükseklik yalnız ağırlıklı 0dp", heightValues.filter(v => /dp$/.test(v)), ["0dp"]);
  check("0dp yükseklik ağırlıkla birlikte kullanılır", [
    attrsById("widgetSubtitle").layout_height,
    attrsById("widgetSubtitle").layout_weight
  ], ["0dp", "1"]);
  check("dekoratif saat ikonu kaldırıldı (yerine büyük saat metni)", layout.includes("widgetClock"), false);

  // 6) Kırpılma yok: içerik, bandı başladığı anda sığıyor
  // Kotlin `requiredHeightDp` içeriğin GERÇEK ölçülerinden türetilir (elle yazılmış sabit yok).
  check("requiredHeightDp içerikten türetiliyor (sabit tablo değil)", [
    /fun requiredHeightDp\(band: HeightBand\): Int =\s*\n?\s*kotlin\.math\.ceil\(contentHeightDp\(band, MAX_FONT_SCALE\)/.test(policy),
    /HeightBand\.\w+ -> \d{2,3}\s*\n/.test(policy)
  ], [true, false]);

  const cardWidth = resolveCardWidth(ktConst("DEFAULT_WIDTH_DP"));
  const minLayoutLabel = ktConst("MIN_LAYOUT_LABEL_SP");
  const longestLabelEm = Number(policy.match(/const val LONGEST_LABEL_EM = ([\d.]+)f/)[1]);
  const innerPad = ktConst("CARD_INNER_PADDING_DP");
  const lineFactor = Number(policy.match(/const val LINE_HEIGHT_FACTOR = ([\d.]+)f/)[1]);
  const maxFontScale = Number(policy.match(/const val MAX_FONT_SCALE = ([\d.]+)f/)[1]);
  const nameExtra = Number(policy.match(/const val NAME_SP_ABOVE_LABEL = ([\d.]+)f/)[1]);

  // labelSpFor'ın aynısı: kart genişliğine ve yazı ölçeğine sığan en büyük punto.
  const labelSpFor = (desiredSp, scale) => {
    const available = cardWidth - 2 * innerPad;
    let sp = Math.floor(desiredSp);
    while (sp > minLayoutLabel && longestLabelEm * sp * scale > available) sp -= 1;
    return sp;
  };

  // Bandın GERÇEKTEN uyguladığı değerler (WidgetSizePolicy.spec içinden okunur).
  const bandSpec = name => {
    const start = policy.indexOf("HeightBand." + name + " -> {");
    if (start < 0) throw new Error("band bloğu yok: " + name);
    const end = policy.indexOf("HeightBand.", start + 10);
    const block = policy.slice(start, end < 0 ? start + 1200 : end);
    // Değer ya sayı ya da politika sabiti olabilir (TALL bandı MAX_*_DP kullanır).
    const num = (re) => {
      const m = block.match(re);
      if (!m) throw new Error(name + " içinde değer yok: " + re);
      if (/^-?\d+$/.test(m[1])) return Number(m[1]);
      const decl = policy.match(new RegExp("const val " + m[1] + " = (\\d+)"));
      if (!decl) throw new Error(name + " sabiti çözülemedi: " + m[1]);
      return Number(decl[1]);
    };
    const desired = block.match(/labelSpFor\(cardWidth, (\w+), scale\)/)[1];
    // İlk satır boyutları ölçüme dayalı seçiciden gelir: firstRowSpFor(width, ETİKET, SAAT, scale).
    const firstRow = block.match(/firstRowSpFor\(width, (\w+), ([\d.]+)f, scale\)/);
    if (!firstRow) throw new Error(name + " içinde firstRowSpFor yok");
    const constOf = (n) => Number(policy.match(new RegExp("const val " + n + " = ([\\d.]+)f"))[1]);
    return {
      rootVerticalPaddingDp: num(/rootVerticalPaddingDp = ([A-Z_0-9]+)/),
      nextCardPaddingDp: num(/nextCardPaddingDp = ([A-Z_0-9]+)/),
      desiredLabelSp: constOf(desired),
      // Sığdırma yalnız KÜÇÜLTÜR: tasarım (desired) değerleri içerik için üst sınırdır.
      nextLabelSp: constOf(firstRow[1]),
      numberSp: num(/numberSp = ([\d.]+)f/),
      timeSp: Number(firstRow[2])
    };
  };

  const contentHeight = (name, scale) => {
    const spec = bandSpec(name);
    const labelSp = labelSpFor(spec.desiredLabelSp, scale);
    const line = (sp) => sp * lineFactor * scale;
    const firstRow = 2 * spec.nextCardPaddingDp +
      Math.max(line(spec.nextLabelSp), line(spec.timeSp)) + line(labelSp + nameExtra);
    const cardRow = 2 * ktConst("CARD_VERTICAL_PADDING_DP") + line(spec.numberSp) + line(labelSp);
    return 2 * spec.rootVerticalPaddingDp + firstRow + ktConst("ROW_GAP_DP") + cardRow;
  };
  const required = name => Math.ceil(contentHeight(name, maxFontScale));
  check("JS ile hesaplanan gereksinim Kotlin ile aynı mantıkta", [
    required("SHORT") > 100,
    required("SHORT") < required("NORMAL"),
    required("NORMAL") < required("TALL")
  ], [true, true, true]);
  const shortMax = ktConst("SHORT_MAX_HEIGHT_DP");
  const tallMin = ktConst("TALL_MIN_HEIGHT_DP");
  const minResizeHeight = ktConst("MIN_RESIZE_HEIGHT_DP");
  check("kısa bant içeriği en küçük boyuta sığar", required("SHORT") <= minResizeHeight, true);
  check("normal bant içeriği eşiğine sığar", required("NORMAL") <= shortMax, true);
  check("uzun bant içeriği eşiğine sığar", required("TALL") <= tallMin, true);
  check("Samsung yeniden boyutlandırma tanımı korunur", [
    infoAttrs.resizeMode,
    dp(infoAttrs.minResizeWidth) < dp(infoAttrs.minWidth),
    dp(infoAttrs.minResizeHeight) < dp(infoAttrs.minHeight)
  ], ["horizontal|vertical", true, true]);

  // 6a) 1. satır ölçüme dayalı: etiket + boşluk + saat kullanılabilir genişliğe sığar.
  const labelEm = Number(policy.match(/const val NEXT_LABEL_TEXT_EM = ([\d.]+)f/)[1]);
  const clockEm = Number(policy.match(/const val CLOCK_TEXT_EM = ([\d.]+)f/)[1]);
  const clockGap = ktConst("CLOCK_GAP_DP");
  const minClock = Number(policy.match(/const val MIN_CLOCK_SP = ([\d.]+)f/)[1]);
  const floatConst = (name) => Number(policy.match(new RegExp("const val " + name + " = ([\\d.]+)f"))[1]);
  const minWidthDp = dp(infoAttrs.minResizeWidth); // 178dp: üç kartın sığdığı en dar genişlik
  const innerWidth = minWidthDp - 2 * ktConst("PADDING_DP") - 2 * ktConst("HORIZONTAL_PADDING_DP");
  check("1. satır ölçümü kırpılmıyor (en dar genişlik, ×1.0)", [
    labelEm * floatConst("MIN_LABEL_SP") + clockGap + clockEm * bandSpec("SHORT").timeSp <= innerWidth,
    innerWidth > 0
  ], [true, true]);
  check("etiket-saat arası boşluk düzende CLOCK_GAP_DP", [
    dp(attrsById("widgetNextTime").layout_marginStart),
    clockGap
  ], [clockGap, 6]);
  check("saat tabanı okunaklı (≥ 18sp)", minClock >= 18, true);
  check("firstRowSpFor ölçüme dayanıyor (sabit tablo değil)", [
    /fun firstRowSpFor\(/.test(policy),
    /NEXT_LABEL_TEXT_EM \* labelSp \* scale/.test(policy),
    /CLOCK_TEXT_EM \* timeSp \* scale/.test(policy),
    /MIN_CLOCK_SP/.test(policy)
  ], [true, true, true, true]);
  check("sağlayıcı etiket/saat boyutlarını plandan uygular", [
    /plan\.nextLabelSp/.test(provider),
    /plan\.timeSp/.test(provider)
  ], [true, true]);

  // 6b) Kesin 3 × 2: başka satır/başlık yok
  check("gereksiz başlık satırı kaldırıldı", layout.includes("widgetTitle"), false);
  check("kök düzen yalnız iki içerik satırı taşır (boş mesaj + iki satır)", [
    countOf(layout, 'android:orientation="vertical"') >= 1,
    /widgetSubtitle[\s\S]*widgetNextCard[\s\S]*widgetCards/.test(layout)
  ], [true, true]);
  check("1. satırda etiket, ad ve saat var", [
    layout.includes('android:id="@+id/widgetNextLabel"'),
    layout.includes('android:id="@+id/widgetNextName"'),
    layout.includes('android:id="@+id/widgetNextTime"')
  ], [true, true, true]);
  check("saat 1. satırın sağında (etiketten sonra)", [
    layout.indexOf('android:id="@+id/widgetNextTime"') > layout.indexOf('android:id="@+id/widgetNextLabel"')
  ], [true]);
  check("ilaç adı tam genişlikte (saatin altında, kırpılmasın)", [
    attrsById("widgetNextName").layout_width,
    dp(attrsById("widgetNextName").layout_marginStart) === null
  ], ["match_parent", true]);
  check("varsayılan yükseklik 200dp / iki satır (politika)", [
    ktConst("DEFAULT_HEIGHT_DP"),
    ktConst("TARGET_ROWS")
  ], [200, 2]);

  // 7) Sağlayıcı boşlukları çalışma anında uygular
  check("sağlayıcı kök dikey boşluğunu uygular", /setViewPadding\(R\.id\.widgetRoot, padH, padV, padH, padV\)/.test(provider), true);
  check("sağlayıcı sıradaki kart boşluğunu uygular", /setViewPadding\(R\.id\.widgetNextCard, padH, nextPadV, padH, nextPadV\)/.test(provider), true);
  check("boşluklar boyut planından gelir (sabit değil)", [
    /plan\.rootVerticalPaddingDp/.test(provider),
    /plan\.nextCardPaddingDp/.test(provider)
  ], [true, true]);

  // 8) Veri/gizlilik/alarm mantığı değişmedi (regresyon koruması)
  check("gizlilik ve sıradaki doz mantığı korunur", [
    /privacy -> "Adı gizli"/.test(provider),
    /WidgetSnapshotPolicy\.nextIndex/.test(provider),
    /WidgetDataStore\.todayBlock/.test(provider)
  ], [true, true, true]);
  check("gece yarısı yenileme alarmı korunur", /scheduleNextRefresh/.test(provider) && /setAndAllowWhileIdle/.test(provider), true);
  check("widget veri şeması (7 gün) dokunulmadı", read("android/app/src/main/java/com/ozzkkk/ilactakip/widget/WidgetSnapshotPolicy.kt").includes("MAX_DAYS = 7"), true);

  // 9) Test zinciri
  check("test npm test zincirinde", pkg.scripts.test.includes("test/widget-spacing.test.cjs"), true);

  const failed = results.filter(ok => !ok).length;
  if (failed) {
    console.log("\n" + failed + " kontrol başarısız");
    process.exit(1);
  }
  console.log("\nTüm " + results.length + " kontrol geçti");
  process.exit(0);
})().catch(error => { console.error(error); process.exit(1); });
