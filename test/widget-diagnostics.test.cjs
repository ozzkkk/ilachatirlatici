#!/usr/bin/env node
/*
 * Widget teşhis derlemesinin sözleşmesi — statik kontroller (cihaz gerekmez).
 *
 * Amaç: teşhis kodunun **widget davranışını değiştirmediğini** ve **gizli veri toplamadığını**
 * kanıtlamak. Bu testler cihaz davranışı, One UI hücresi veya "2 satır kalıyor mu" sorusu hakkında
 * HİÇBİR ŞEY kanıtlamaz; onlar yalnızca `docs/widget-diagnostics.md` protokolüyle cihazda ölçülür.
 */
"use strict";

const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(ROOT, file), "utf8");
const exists = (file) => fs.existsSync(path.join(ROOT, file));

const results = [];
function check(label, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  results.push(ok);
  console.log(`${ok ? "PASS  " : "FAIL  "}${label}  → ${JSON.stringify(actual)}` +
    (ok ? "" : ` (beklenen ${JSON.stringify(expected)})`));
}

const PROVIDER = "android/app/src/main/java/com/ozzkkk/ilactakip/widget/MedicineWidgetProvider.kt";
const DIAG = "android/app/src/main/java/com/ozzkkk/ilactakip/widget/WidgetDiagnostics.kt";
const FORMAT = "android/app/src/main/java/com/ozzkkk/ilactakip/widget/WidgetDiagnosticsFormat.kt";
const FORMAT_TEST = "android/app/src/test/java/com/ozzkkk/ilactakip/widget/WidgetDiagnosticsFormatTest.kt";
const POLICY = "android/app/src/main/java/com/ozzkkk/ilactakip/widget/WidgetSizePolicy.kt";
const INFO_XML = "android/app/src/main/res/xml/medicine_widget_info.xml";
const LAYOUT = "android/app/src/main/res/layout/widget_medicine_summary.xml";
const DOCS = "docs/widget-diagnostics.md";

// --- 1) Dosyalar mevcut ---------------------------------------------------------------------
check("teşhis sınıfı var", exists(DIAG), true);
check("saf biçimlendirme modülü var", exists(FORMAT), true);
check("biçimlendirme JVM testi var", exists(FORMAT_TEST), true);
check("ölçüm protokolü belgesi var", exists(DOCS), true);

const diag = read(DIAG);
const format = read(FORMAT);
const provider = read(PROVIDER);
const docs = read(DOCS);

// --- 2) Widget davranışı değişmiyor ---------------------------------------------------------
check("teşhis yalnız hata ayıklanabilir derlemede çalışır", [
  /ApplicationInfo\.FLAG_DEBUGGABLE/.test(diag),
  /fun isEnabled\(context: Context\): Boolean/.test(diag),
  /if \(!isEnabled\(context\)\) return/.test(diag)
], [true, true, true]);

const mutators = [
  "setTextViewText(",
  "setTextViewTextSize(",
  "setViewVisibility(",
  "setViewPadding(",
  "setOnClickPendingIntent(",
  "updateAppWidget("
];
check(
  "teşhis kodu RemoteViews'i DEĞİŞTİRMEZ (mutasyon çağrısı yok)",
  mutators.filter((call) => diag.includes(call)),
  []
);
check("teşhis hatası widget güncellemesini bozmaz (runCatching)", [
  /runCatching \{/.test(diag),
  /onFailure/.test(diag)
], [true, true]);

// Sağlayıcı akışı korunuyor: görünüm üretimi + tek updateAppWidget + sonra teşhis.
const updateIdx = provider.indexOf("appWidgetManager.updateAppWidget(appWidgetId, views)");
const recordIdx = provider.indexOf("WidgetDiagnostics.record(");
const guardedIdx = provider.indexOf("if (!WidgetDiagnostics.isEnabled(context)) return");
check("teşhis yalnız güncelleme GÖNDERİLDİKTEN sonra çalışır", [
  updateIdx > 0,
  recordIdx > updateIdx
], [true, true]);
check("widget görünümü üretimi DEĞİŞMEDİ (varyantlar + tek gönderim)", [
  /private fun buildViews\(/.test(provider),
  /val variants = sizes\.associate \{ \(widthDp, heightDp\) ->/.test(provider),
  /appWidgetManager\.updateAppWidget\(appWidgetId, views\)/.test(provider),
  (provider.match(/appWidgetManager\.updateAppWidget\(/g) || []).length
], [true, true, true, 1]);
check("updateWidget imzası ve çağrıları değişmedi", [
  /private fun updateWidget\(\n        context: Context,\n        appWidgetManager: AppWidgetManager,\n        appWidgetId: Int,\n        options: Bundle\? = null\n    \)/.test(provider),
  /updateWidget\(context, appWidgetManager, appWidgetId\)/.test(provider),
  /updateWidget\(context, appWidgetManager, appWidgetId, newOptions\)/.test(provider)
], [true, true, true]);
check("teşhis çağrısı debug koruması altında ve gönderimden sonra", [
  guardedIdx > updateIdx,
  recordIdx > updateIdx,
  /if \(!WidgetDiagnostics\.isEnabled\(context\)\) return/.test(provider)
], [true, true, true]);
check("teşhis ölçüm kopyası gönderilen görünümü yeniden kullanmaz", [
  /val measured = buildViews\(context, plan, snapshot, nowMs\)/.test(provider),
  /views = measured/.test(provider)
], [true, true]);
check("boyut varyantları davranışı korunur", [
  /WidgetSizePolicy\.variantSizes\(current, candidates\)/.test(provider),
  /RemoteViews\(variants\)/.test(provider)
], [true, true]);

// --- 3) Gizlilik: ilaç verisi toplanmaz -----------------------------------------------------
const piiTokens = ["WidgetDataStore", "next.name", "isPrivate", "taken(", "missed(", "upcoming("];
check(
  "teşhis ilaç/doz/gizlilik verisine dokunmaz",
  piiTokens.filter((token) => diag.includes(token)),
  []
);
check("rapordaki 'durum' yalnız veri/boş bilgisi", /"durum" to if \(hasData\) "veri" else "boş"/.test(diag), true);

// --- 4) Toplanan ölçümler -------------------------------------------------------------------
check("launcher seçenekleri kaydedilir (dumpsys ile aynı kaynak)", [
  /OPTION_APPWIDGET_MIN_WIDTH/.test(diag),
  /OPTION_APPWIDGET_MIN_HEIGHT/.test(diag),
  /OPTION_APPWIDGET_MAX_WIDTH/.test(diag),
  /OPTION_APPWIDGET_MAX_HEIGHT/.test(diag),
  /OPTION_APPWIDGET_SIZES/.test(diag)
], [true, true, true, true, true]);
check("politika boyutu ve plan kaydedilir", [
  /"secilenW" to currentSizeDp.first/.test(diag),
  /"bant" to plan.band.name/.test(diag),
  /"gerekenIcerikDp" to WidgetSizePolicy.requiredHeightDp\(plan.band\)/.test(diag)
], [true, true, true]);
check("gerçek ölçüm yapılır (RemoteViews konak görünümde ölçülür)", [
  /views\.apply\(context, host\)/.test(diag),
  /MeasureSpec\.EXACTLY/.test(diag),
  /"olculenCerceveH"/.test(diag),
  /"olculenIcerikDp"/.test(diag),
  /"kartKutusuDp"/.test(diag)
], [true, true, true, true, true]);
check("ortam bilgisi toplanır (model, Android, One UI, fontScale)", [
  /Build\.MANUFACTURER/.test(diag),
  /Build\.VERSION\.RELEASE/.test(diag),
  /ro\.build\.version\.oneui/.test(diag),
  /configuration\.fontScale/.test(diag)
], [true, true, true, true]);

// --- 5) Çıktı ve dışa aktarma ---------------------------------------------------------------
check("çıktı dosyaları tanımlı", [
  /"widget-diagnostics"/.test(diag),
  /"entries.jsonl"/.test(diag),
  /"report.md"/.test(diag)
], [true, true, true]);
check("logcat etiketi sabit", /const val TAG = "WidgetDiag"/.test(diag), true);
check("rapor markdown tablo + yorum kuralları içerir", [
  /markdownTable\(/.test(diag),
  /Yorum kuralları/.test(diag)
], [true, true]);
check("ölçüm protokolü adb komutlarını içerir", [
  /dumpsys appwidget/.test(docs),
  /uiautomator dump/.test(docs),
  /adb pull/.test(docs)
], [true, true, true]);
check("belge 'fiziksel test yapılmadı' bilgisini taşır", /Fiziksel cihaz testi \*\*henüz yapılmadı\*\*/.test(docs), true);

// --- 6) Varsayım ↔ ölçüm ayrımı -------------------------------------------------------------
check("hücre yükseklikleri varsayım olarak etiketlenir", [
  /val ASSUMED_CELL_HEIGHTS_DP = listOf\(/.test(format),
  /VARSAYIM/.test(docs) || /varsayım/.test(docs),
  /satır tahmini \(VARSAYIM\)/.test(diag)
], [true, true, true]);
check("saf modülde Android bağımlılığı yok", /^import android/m.test(format), false);

// --- 7) Boyut politikası ve düzen DEĞİŞMEDİ (D seçeneği onayı) -------------------------------
const info = read(INFO_XML);
const policy = read(POLICY);
const policyValue = (attr) => Number((info.match(new RegExp(`android:${attr}="(\\d+)dp"`)) || [])[1]);
check("XML boyutları beklenen değerlerde (180 / 200 / 178 / 150 / 3 / 2)", [
  policyValue("minWidth"),
  policyValue("minHeight"),
  policyValue("minResizeWidth"),
  policyValue("minResizeHeight"),
  Number((info.match(/android:targetCellWidth="(\d+)"/) || [])[1]),
  Number((info.match(/android:targetCellHeight="(\d+)"/) || [])[1])
], [180, 200, 178, 150, 3, 2]);
check("politika sabitleri beklenen değerlerde", [
  /const val MIN_RESIZE_HEIGHT_DP = 150/.test(policy),
  /const val DEFAULT_HEIGHT_DP = 200/.test(policy),
  /val DEFAULT_WIDTH_DP: Int = 180/.test(policy)
], [true, true, true]);
check("düzen değişmedi (üç kart tek satır, başlık yok)", [
  /android:id="@\+id\/widgetCards"/.test(read(LAYOUT)),
  /android:layout_height="wrap_content"/.test(read(LAYOUT)),
  /widgetTitle/.test(read(LAYOUT)) === false
], [true, true, true]);

// --- 8) Test zinciri ------------------------------------------------------------------------
const pkg = JSON.parse(read("package.json"));
check("bu test npm test zincirinde", pkg.scripts.test.includes("test/widget-diagnostics.test.cjs"), true);

const failed = results.filter((ok) => !ok).length;
if (failed) {
  console.log(`\n${failed} kontrol başarısız`);
  process.exit(1);
}
console.log(`\nTüm ${results.length} kontrol geçti`);
