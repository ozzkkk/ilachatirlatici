// Widget üst/alt boşluk kuralları (Issue #122) — statik kontroller, cihaz gerekmez.
// - Ölü yeşil boşluğun kaynağı kök düzenin dikeyde ortalamasıydı; kök artık ortalamaz.
// - Artan dikey alan boşluk olarak değil, kart SATIRINA (layout_weight=1) gider; kartlar
//   içeriği kadar yüksektir (Issue #125: match_parent kaldırıldı, wrap_content).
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
const infoAttrs = {};
for (const m of info.matchAll(/android:(\w+)="([^"]*)"/g)) infoAttrs[m[1]] = m[2];

(function main() {
  const root = attrsById("widgetRoot");
  const cards = attrsById("widgetCards");
  const nextCard = attrsById("widgetNextCard");

  // 1) Ölü boşluğun kaynağı kaldırıldı
  check("kök düzen dikeyde ortalamaz (ölü boşluk kaynağı)", root.gravity === undefined, true);
  check("kök düzen hâlâ dikey yerleşim", root.orientation, "vertical");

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

  // 3) Artan dikey alan boşluk değil, kartlara gider
  check("kart satırı fazla yüksekliği emer (wrap_content + weight 1)", [
    cards.layout_height,
    cards.layout_weight
  ], ["wrap_content", "1"]);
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
  check("sıradaki kart üst aralığı azaltıldı (≤ 4dp)", dp(nextCard.layout_marginTop) <= 4, true);

  // 5) Keyfî sabit yükseklik yok: yalnız wrap_content / match_parent
  const heightValues = [...layout.matchAll(/android:layout_height="([^"]*)"/g)].map(m => m[1]);
  check("sabit (dp) yükseklik yalnız saat ikonunda", heightValues.filter(v => /dp$/.test(v)), ["22dp"]);
  check("saat ikonu sabit, kutular değil", attrsById("widgetClock").layout_height, "22dp");

  // 6) Kırpılma yok: içerik, bandı başladığı anda sığıyor
  const required = name => {
    const block = policy.slice(policy.indexOf("fun requiredHeightDp"), policy.indexOf("}", policy.indexOf("fun requiredHeightDp")) + 1);
    const m = block.match(new RegExp("HeightBand\\." + name + " -> (\\d+)"));
    return m ? Number(m[1]) : null;
  };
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
