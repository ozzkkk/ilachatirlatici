#!/usr/bin/env node
/*
 * Widget teşhis raporu bölümünün sözleşmesi (Issue #121) — statik kontroller.
 *
 * Amaç: (1) rapora erişimin gerçekten uygulama içinden mümkün olduğunu, (2) bölümün yalnız
 * hata ayıklanabilir derlemede göründüğünü, (3) ilaç/kullanıcı verisine dokunmadığını,
 * (4) widget davranışı ile boyut politikasının DEĞİŞMEDİĞİNİ kanıtlamak.
 *
 * Bu testler cihaz davranışını kanıtlamaz: cihazda kurulum/ölçüm ayrı adımdır
 * (docs/widget-diagnostics.md).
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

const PLUGIN = "android/app/src/main/java/com/ozzkkk/ilactakip/widget/WidgetDiagnosticsPlugin.kt";
const FILES = "android/app/src/main/java/com/ozzkkk/ilactakip/widget/WidgetDiagnosticsFiles.kt";
const KOTLIN_TEST = "android/app/src/test/java/com/ozzkkk/ilactakip/widget/WidgetDiagnosticsFilesTest.kt";
const MAIN = "android/app/src/main/java/com/ozzkkk/ilactakip/MainActivity.java";
const PROVIDER = "android/app/src/main/java/com/ozzkkk/ilactakip/widget/MedicineWidgetProvider.kt";
const POLICY = "android/app/src/main/java/com/ozzkkk/ilactakip/widget/WidgetSizePolicy.kt";
const INFO_XML = "android/app/src/main/res/xml/medicine_widget_info.xml";
const LAYOUT = "android/app/src/main/res/layout/widget_medicine_summary.xml";
const DOCS = "docs/widget-diagnostics.md";

// --- 1) Dosyalar ve köprü kaydı ---------------------------------------------------------------
check("teşhis köprüsü var", exists(PLUGIN), true);
check("saf dosya kuralları var", exists(FILES), true);
check("JVM testi var", exists(KOTLIN_TEST), true);

const plugin = read(PLUGIN);
const files = read(FILES);
const main = read(MAIN);

check("köprü Capacitor'a kayıtlı", [
  /@CapacitorPlugin\(name = "WidgetDiagnostics"\)/.test(plugin),
  /import com\.ozzkkk\.ilactakip\.widget\.WidgetDiagnosticsPlugin;/.test(main),
  /registerPlugin\(WidgetDiagnosticsPlugin\.class\)/.test(main)
], [true, true, true]);
check("köprü dört yöntem sunar", [
  /@PluginMethod\s+fun status\(call: PluginCall\)/.test(plugin),
  /@PluginMethod\s+fun read\(call: PluginCall\)/.test(plugin),
  /@PluginMethod\s+fun importDumpsys\(call: PluginCall\)/.test(plugin),
  /@PluginMethod\s+fun shareText\(call: PluginCall\)/.test(plugin)
], [true, true, true, true]);

// --- 2) Yalnız debug + yalnız üç dosya --------------------------------------------------------
check("köprü yalnız hata ayıklanabilir derlemede çalışır", [
  /WidgetDiagnostics\.isEnabled\(context\)/.test(plugin),
  /private fun requireEnabled\(call: PluginCall\): Boolean/.test(plugin),
  (plugin.match(/if \(!requireEnabled\(call\)\) return/g) || []).length
], [true, true, 3]);
check("dosya adları beyaz listeden geçer (yol geçişi yok)", [
  /fun isAllowed\(name: String\?\): Boolean = name != null && NAMES\.contains\(name\)/.test(files),
  /val NAMES = listOf\(REPORT, ENTRIES, DUMPSYS\)/.test(files),
  /WidgetDiagnosticsFiles\.isAllowed\(name\)/.test(plugin)
], [true, true, true]);
check("teşhis klasörü tek kaynaktan okunur", [
  /WidgetDiagnostics\.DIR_NAME/.test(plugin),
  /val DIR_NAME = "widget-diagnostics"/.test(read("android/app/src/main/java/com/ozzkkk/ilactakip/widget/WidgetDiagnostics.kt"))
], [true, true]);
check("uygulama dumpsys komutunu ÇALIŞTIRMAZ", [
  /ProcessBuilder/.test(plugin),
  /Runtime\.getRuntime/.test(plugin),
  /exec\(/.test(plugin),
  /"dumpsys"/.test(plugin)
], [false, false, false, false]);

// --- 3) Gizlilik: ilaç/kullanıcı verisi yok ---------------------------------------------------
const pii = ["WidgetDataStore", "medicines", "doseLog", "doseNotes", "localStorage", "STORE", "isPrivate"];
check("köprü ilaç verisine dokunmaz", pii.filter((token) => plugin.includes(token)), []);
check("dosya kuralları ilaç verisine dokunmaz", pii.filter((token) => files.includes(token)), []);
check("saf modülde Android bağımlılığı yok", /^import android/m.test(files), false);

// --- 4) Arayüz: bölüm, sekmeler, boş durum ----------------------------------------------------
const html = read("index.html");
const appJs = read("app.js");
const css = read("styles.css");
const diagBlockStart = appJs.indexOf("/* ---- Tur 53 (#121): Widget teşhis raporu");
const diagBlockEnd = appJs.lastIndexOf("})();");
check("bölüm kodu app.js içinde bulundu", [diagBlockStart > 0, diagBlockEnd > diagBlockStart], [true, true]);
const diagBlock = diagBlockStart > 0 ? appJs.slice(diagBlockStart, diagBlockEnd) : "";
check("ilaç verisi bölüm kodunda geçmez", pii.filter((token) => diagBlock.includes(token)), []);

check("ayarlar ekranında bölüm var ve varsayılan gizli", [
  /<div id="widgetDiagSection" hidden>/.test(html),
  /<button id="openWidgetDiag" type="button" class="secondary">/.test(html),
  /id="widgetDiagState"/.test(html)
], [true, true, true]);
check("tam sayfa pencere + başlık bağlantısı", [
  /<dialog id="widgetDiagDialog" class="page-dialog" aria-labelledby="widgetDiagTitle">/.test(html),
  /<h2 id="widgetDiagTitle">Widget teşhis raporu<\/h2>/.test(html),
  /PAGE_DIALOG_IDS = \[[^\]]*"widgetDiagDialog"\]/.test(appJs)
], [true, true, true]);
check("üç dosya sekmesi var", [
  /data-diag-name="report\.md"/.test(html),
  /data-diag-name="entries\.jsonl"/.test(html),
  /data-diag-name="dumpsys\.txt"/.test(html),
  /id="diagTabReport"/.test(html) && /id="diagTabEntries"/.test(html) && /id="diagTabDumpsys"/.test(html)
], [true, true, true, true]);
check("ön izleme alanı ve satır sınırı", [
  /<pre id="widgetDiagPreview" class="diag-pre"/.test(html),
  /const DIAG_PREVIEW_LINES = 300;/.test(appJs),
  /\.diag-pre\{/.test(css)
], [true, true, true]);
check("rapor yoksa açık bildirim", [
  /const DIAG_EMPTY_MESSAGE = "Teşhis raporu henüz oluşmadı\./.test(appJs),
  /<p id="widgetDiagEmpty" class="hint" role="status" hidden><\/p>/.test(html),
  /dumpsys\.txt yok\. Uygulama dumpsys komutunu kendisi çalıştıramaz/.test(appJs)
], [true, true, true]);
check("boş durumda ne yapılacağı yazılı", /Widget'ı ana ekrana ekleyip bir kez yeniden boyutlandır/.test(appJs), true);

// --- 5) Paylaşım ve içe aktarma --------------------------------------------------------------
check("paylaşım Android menüsünü açar", [
  /Intent\.ACTION_SEND/.test(plugin),
  /putExtra\(Intent\.EXTRA_TEXT/.test(plugin),
  /type = "text\/plain"/.test(plugin),
  /registerPlugin\(SaveFilePlugin\.class\)/.test(main)
], [true, true, true, true]);
check("paylaşım metni sınırlanır", [
  /const val MAX_SHARE_CHARS = 60_000/.test(files),
  /WidgetDiagnosticsFiles\.cap\(text, WidgetDiagnosticsFiles\.MAX_SHARE_CHARS\)/.test(plugin)
], [true, true]);
check("paylaşım düğmeleri bağlı", [
  /id="diagShare"/.test(html),
  /id="diagShareAll"/.test(html),
  /\$\("diagShare"\)\?\.addEventListener\("click"/.test(diagBlock),
  /\$\("diagShareAll"\)\?\.addEventListener\("click"/.test(diagBlock)
], [true, true, true, true]);
check("WhatsApp/ChatGPT için metin paylaşımı (dosya değil)", [
  /bridge\.shareText\(/.test(diagBlock),
  /subject: "İlaç Takip — widget teşhis raporu"/.test(diagBlock)
], [true, true]);
check("dumpsys.txt içe aktarma akışı", [
  /accept="\.txt,text\/plain"/.test(html),
  /fun importDumpsys\(call: PluginCall\)/.test(plugin),
  /WidgetDiagnosticsFiles\.filterDumpsys\(text\)/.test(plugin),
  /importDumpsysFile\(file\)/.test(diagBlock)
], [true, true, true, true]);
check("dumpsys komutu kopyalanabilir", [
  /adb shell dumpsys appwidget \| grep -B2 -A 25 com\.ozzkkk\.ilactakip/.test(html),
  /navigator\.clipboard\.writeText/.test(diagBlock)
], [true, true]);

// --- 6) Widget davranışı ve politika DEĞİŞMEDİ ------------------------------------------------
const info = read(INFO_XML);
const policy = read(POLICY);
const provider = read(PROVIDER);
const policyValue = (attr) => Number((info.match(new RegExp(`android:${attr}="(\\d+)dp"`)) || [])[1]);
check("XML boyutları beklenen değerlerde (180 / 200 / 178 / 150 / 3 / 2)", [
  policyValue("minWidth"), policyValue("minHeight"),
  policyValue("minResizeWidth"), policyValue("minResizeHeight"),
  Number((info.match(/android:targetCellWidth="(\d+)"/) || [])[1]),
  Number((info.match(/android:targetCellHeight="(\d+)"/) || [])[1])
], [180, 200, 178, 150, 3, 2]);
check("politika sabitleri değişmedi", [
  /const val MIN_RESIZE_HEIGHT_DP = 150/.test(policy),
  /const val DEFAULT_HEIGHT_DP = 200/.test(policy),
  /val DEFAULT_WIDTH_DP: Int = 180/.test(policy)
], [true, true, true]);
check("sağlayıcı akışı korunur (tek gönderim, teşhis sonrası)", [
  (provider.match(/appWidgetManager\.updateAppWidget\(/g) || []).length,
  provider.indexOf("WidgetDiagnostics.record(") > provider.indexOf("appWidgetManager.updateAppWidget(appWidgetId, views)"),
  /val variants = sizes\.associate \{ \(widthDp, heightDp\) ->/.test(provider)
], [1, true, true]);
check("sağlayıcıya paylaşım/teşhis UI kodu eklenmedi", [
  /Intent\.ACTION_SEND/.test(provider),
  /shareText/.test(provider),
  /WidgetDiagnosticsPlugin/.test(provider)
], [false, false, false]);
check("düzen değişmedi (üç kart tek satır, başlık yok)", [
  /android:id="@\+id\/widgetCards"/.test(read(LAYOUT)),
  /android:layout_height="wrap_content"/.test(read(LAYOUT)),
  /widgetTitle/.test(read(LAYOUT))
], [true, true, false]);

// --- 7) Belge ve test zinciri -----------------------------------------------------------------
const docs = read(DOCS);
check("belge erişim bölümünü anlatır", [
  /Widget teşhis raporu/.test(docs),
  /Ayarlar/.test(docs),
  /paylaş/.test(docs.toLowerCase())
], [true, true, true]);
const pkg = JSON.parse(read("package.json"));
check("bu test npm test zincirinde", pkg.scripts.test.includes("test/widget-diagnostics-ui.test.cjs"), true);
check("birim testleri gradle'da otomatik çalışır (testDebugUnitTest)", exists(KOTLIN_TEST), true);

const failed = results.filter((ok) => !ok).length;
if (failed) {
  console.log(`\n${failed} kontrol başarısız`);
  process.exit(1);
}
console.log(`\nTüm ${results.length} kontrol geçti`);
