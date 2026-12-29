// Android ana ekran widget'ı görsel kuralları (statik kontroller, cihaz gerekmez).
// - Sıradaki ilaç kartı kalan yüksekliği alır; boş bant kalmaz.
// - Yazı boyutları: etiket 10sp, sayı 22sp, SIRADAKİ İLAÇ 10sp.
// - Her metin rengi, bulunduğu arka planla en az WCAG 4.5:1 kontrast sağlar.
// - Üç kart eşit genişlikte; en uzun etiket (ALINMADI) kart genişliğine sığar (tahmini ölçü).
// - Gerçek taşma ve gizlilik davranışı cihazda ayrıca doğrulanır (bkz. PR açıklaması).
const fs = require("fs");
const path = require("path");

const results = [];
function check(label, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  results.push(ok);
  console.log((ok ? "PASS  " : "FAIL  ") + label + "  → " + JSON.stringify(actual) + (ok ? "" : " (beklenen " + JSON.stringify(expected) + ")"));
}
const ROOT = path.join(__dirname, "..");
const RES = path.join(ROOT, "android/app/src/main/res");
const layout = fs.readFileSync(path.join(RES, "layout/widget_medicine_summary.xml"), "utf8");
const info = fs.readFileSync(path.join(RES, "xml/medicine_widget_info.xml"), "utf8");
const drawableColor = name => (fs.readFileSync(path.join(RES, "drawable", name + ".xml"), "utf8").match(/android:color="(#[0-9A-Fa-f]{6})"/) || [])[1];

// Etiket olarak id ile bulunan öğenin başlangıç etiketindeki öznitelikler.
function attrsById(id) {
  const idx = layout.indexOf('android:id="@+id/' + id + '"');
  if (idx < 0) throw new Error("id yok: " + id);
  const start = layout.lastIndexOf("<", idx);
  const end = layout.indexOf(">", idx);
  return attrsOf(layout.slice(start, end + 1));
}
// Metni verilen öğenin başlangıç etiketindeki öznitelikler.
function attrsByText(text) {
  const idx = layout.indexOf('android:text="' + text + '"');
  if (idx < 0) throw new Error("metin yok: " + text);
  const start = layout.lastIndexOf("<", idx);
  const end = layout.indexOf(">", idx);
  return attrsOf(layout.slice(start, end + 1));
}
function attrsOf(tag) {
  const out = {};
  for (const m of tag.matchAll(/android:(\w+)="([^"]*)"/g)) out[m[1]] = m[2];
  return out;
}
const lum = hex => {
  const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map(x => (x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4)));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const contrast = (a, b) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
const dp = value => parseFloat(value); // "8dp" → 8, "10sp" → 10

(function main() {
  // XML geçerliliği (ayrıştırılamayan düzen bütün widget'ı bozar)
  check("düzen XML'i iyi biçimli", (() => { try { require("child_process").execFileSync("python3", ["-c", "import xml.dom.minidom,sys;xml.dom.minidom.parse(sys.argv[1])", path.join(RES, "layout/widget_medicine_summary.xml")]); return true; } catch { return false; } })(), true);

  // 1) Dikey dağılım: sıradaki kart kalan yüksekliği alır, kökte ortalama korunur
  const next = attrsById("widgetNextCard");
  check("sıradaki kart kalan yüksekliği alır (0dp + weight 1)", [next.layout_height, next.layout_weight], ["0dp", "1"]);
  check("kökte dikey ortalama korunur (center_vertical)", /<LinearLayout[^>]*android:gravity="center_vertical"/.test(layout), true);
  const root = attrsById("widgetRoot");
  check("kenar boşluğu 8dp", root.padding, "8dp");

  // 2) Yazı boyutları
  check("SIRADAKİ İLAÇ etiketi 10sp", attrsById("widgetNextLabel").textSize, "10sp");
  check("kart sayıları 22sp", ["widgetTakenCount", "widgetWaitingCount", "widgetMissedCount"].map(id => attrsById(id).textSize), ["22sp", "22sp", "22sp"]);
  check("kart etiketleri 10sp", ["ALINDI", "BEKLİYOR", "ALINMADI"].map(t => attrsByText(t).textSize), ["10sp", "10sp", "10sp"]);

  // 3) Kontrast: her metin kendi arka planında en az 4.5:1
  const nextBg = drawableColor("widget_next_bg");
  check("SIRADAKİ İLAÇ etiketi kontrast ≥ 4.5 (" + attrsById("widgetNextLabel").textColor + " / " + nextBg + ")",
    contrast(attrsById("widgetNextLabel").textColor, nextBg) >= 4.5, true);
  check("ad metni kontrast ≥ 4.5", contrast(attrsById("widgetNextName").textColor, nextBg) >= 4.5, true);
  check("saat metni kontrast ≥ 4.5", contrast(attrsById("widgetNextTime").textColor, nextBg) >= 4.5, true);
  const cards = [
    { label: "ALINDI", count: "widgetTakenCount", bg: "widget_card_taken" },
    { label: "BEKLİYOR", count: "widgetWaitingCount", bg: "widget_card_wait" },
    { label: "ALINMADI", count: "widgetMissedCount", bg: "widget_card_miss" }
  ];
  for (const card of cards) {
    const bg = drawableColor(card.bg);
    const labelColor = attrsByText(card.label).textColor;
    const countColor = attrsById(card.count).textColor;
    check(card.label + " etiketi kontrast ≥ 4.5 (" + labelColor + " / " + bg + ")", contrast(labelColor, bg) >= 4.5, true);
    check(card.label + " sayısı kontrast ≥ 4.5", contrast(countColor, bg) >= 4.5, true);
    check(card.label + " metin rengi kendi kartında tutarlı", labelColor === countColor, true);
  }

  // 4) Kart genişlik bütçesi: 3 eşit kart, en uzun etiket sığar (tahmini ölçü)
  const minWidth = dp((info.match(/android:minWidth="([^"]+)"/) || [])[1]);
  const cardMargin = 4; // BEKLİYOR/ALINMADI kartlarının başlangıç boşluğu
  const available = minWidth - 2 * dp(root.padding) - 2 * cardMargin;
  const perCard = available / 3;
  // Roboto Bold büyük harf ortalama genişliği ~0.6em; ALINMADI ≈ 4.9em (tahmin)
  const longestLabelDp = 4.9 * dp(attrsByText("ALINMADI").textSize);
  check("ALINMADI etiketi kart genişliğine sığar (tahmini " + longestLabelDp.toFixed(1) + " ≤ " + perCard.toFixed(1) + " dp)",
    longestLabelDp <= perCard, true);
  // Kart konteynerleri: sayı kartlarının satırındaki (widgetCards) 0dp genişlikli, weight 1 öğeler
  const rowStart = layout.indexOf('android:id="@+id/widgetCards"');
  const equalCards = [...layout.slice(rowStart).matchAll(/<LinearLayout[^>]*>/g)]
    .map(m => attrsOf(m[0]))
    .filter(a => a.layout_width === "0dp" && a.layout_weight === "1");
  check("üç kart eşit genişlikte (0dp + weight 1)", equalCards.length, 3);

  const failed = results.filter(ok => !ok).length;
  if (failed) {
    console.log("\n" + failed + " kontrol başarısız");
    process.exit(1);
  }
  console.log("\nTüm " + results.length + " kontrol geçti");
  process.exit(0);
})();
