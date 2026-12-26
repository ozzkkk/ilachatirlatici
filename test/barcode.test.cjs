// Tur 33: barkod / karekod okuma (issue #70).
// APK'da okuma hiç çalışmıyordu: `BarcodeDetector` Android WebView'da yok ve manifestte
// CAMERA izni tanımlı değildi. Artık tarama Google Code Scanner köprüsüyle yapılıyor
// (kamerayı Play Hizmetleri yönetir, izin gerekmez). Bu dosya hem Kotlin köprüsünü hem
// de arayüz akışını (yeni barkod → form, kayıtlı barkod → mevcut kayıt) denetler.
//
//   npm install && node test/barcode.test.cjs
const fs = require("node:fs");
const path = require("node:path");
const { createApp, medicine, STORE } = require("./boot.cjs");

const results = [];
function check(label, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  results.push(ok);
  console.log((ok ? "PASS  " : "FAIL  ") + label + "  → " + JSON.stringify(actual) + (ok ? "" : " (beklenen " + JSON.stringify(expected) + ")"));
}
const tick = (ms = 80) => new Promise(resolve => setTimeout(resolve, ms));
const read = file => fs.readFileSync(path.join(__dirname, "..", file), "utf8");

// --- 1) Yerel katman -----------------------------------------------------
const pluginKt = read("android/app/src/main/java/com/ozzkkk/ilactakip/barcode/BarcodePlugin.kt");
const mainActivity = read("android/app/src/main/java/com/ozzkkk/ilactakip/MainActivity.java");
const gradle = read("android/app/build.gradle");
const manifest = read("android/app/src/main/AndroidManifest.xml");
const appJs = read("app.js");

check("eklenti kaydı", [
  /@CapacitorPlugin\(name = "BarcodeScanner"\)/.test(pluginKt),
  /registerPlugin\(BarcodePlugin\.class\)/.test(mainActivity),
  /play-services-code-scanner:16\.1\.0/.test(gradle)
], [true, true, true]);
check("tarama Google Code Scanner ile", [
  /GmsBarcodeScanning\.getClient\(host, options\)/.test(pluginKt),
  /GmsBarcodeScannerOptions\.Builder\(\)[\s\S]{0,80}?enableAutoZoom\(\)/.test(pluginKt),
  /\.startScan\(\)/.test(pluginKt),
  /rawValue \?: barcode\.displayValue/.test(pluginKt)
], [true, true, true, true]);
check("hata kodları ayrışıyor", ["no_activity", "unavailable", "busy", "cancelled", "empty", "failed"]
  .map(code => pluginKt.includes('"' + code + '"')), [true, true, true, true, true, true]);
check("kamera izni istenmiyor", [
  /android\.permission\.CAMERA/.test(manifest),
  /isGooglePlayServicesAvailable/.test(pluginKt)
], [false, true]);
check("barkod modülü önceden iner", [
  /com\.google\.mlkit\.vision\.DEPENDENCIES[\s\S]{0,80}?barcode_ui/.test(manifest),
  // meta-data <application> içinde olmalı (dışına yazılırsa manifest birleşmez).
  manifest.indexOf("barcode_ui") < manifest.indexOf("</application>")
], [true, true]);
check("arayüz sırası: APK köprüsü → tarayıcı → elle", [
  /function barcodeScannerPlugin\(\)/.test(appJs),
  appJs.indexOf("const native = barcodeScannerPlugin();") < appJs.indexOf("if (!scanSupported())"),
  /kopya/.test(appJs) || /applyScannedBarcode/.test(appJs)
], [true, true, true]);

// --- 2) Arayüz akışı -----------------------------------------------------
(async () => {
  const native = { value: "8699501001234", error: null, calls: 0 };
  const app = createApp({
    when: [2026, 12, 24, 12, 0],
    records: [medicine({ id: "m1", name: "Parol 500 mg", barcode: "8699501001234" })],
    stub: window => {
      window.console.warn = () => {};
      window.Capacitor = {
        isNativePlatform: () => true,
        Plugins: {
          BarcodeScanner: {
            available: async () => ({ available: true, reason: "" }),
            scan: async () => {
              native.calls += 1;
              if (native.error) throw native.error;
              return { value: native.value, format: 32 };
            }
          }
        }
      };
    }
  });
  await tick();
  const doc = app.document;
  const $ = id => doc.getElementById(id);
  const form = () => $("medicineForm");
  const saved = () => JSON.parse(app.window.localStorage.getItem(STORE) || "[]");
  // "+" menüsünden elle "İlaç ekle" formu (barkod alanı boş açılır).
  const openNewForm = () => { $("addMedicine").click(); $("manualAdd").click(); };

  // a) Kayıtlı barkod okutuldu → mevcut kayıt açılır, kopya oluşmaz
  $("addMedicine").click();
  $("scanBarcode").click();
  await tick(150);
  check("kayıtlı barkod mevcut kaydı açar", [
    $("medicineDialog").open,
    form().elements.name.value,
    $("dialogTitle").textContent,
    /Parol 500 mg/.test($("status").textContent)
  ], [true, "Parol 500 mg", "İlaç bilgilerini düzenle", true]);
  check("kopya kayıt yok", saved().length, 1);
  $("cancelMedicine").click();

  // b) Yeni barkod → yeni ilaç formu barkod alanı dolu açılır
  native.value = "8699501009999";
  $("addMedicine").click();
  $("scanBarcode").click();
  await tick(150);
  check("yeni barkod forma yazıldı", [
    $("medicineDialog").open,
    form().elements.barcode.value,
    /Yeni barkod/.test($("status").textContent)
  ], [true, "8699501009999", true]);

  // c) Kaydet → barkod kayda işlenir (yedek dosyasına da gider)
  form().elements.name.value = "Majezik 100 mg";
  form().elements.stock.value = "20";
  form().elements.dailyUse.value = "2";
  form().dispatchEvent(new app.window.Event("submit"));
  await tick(120);
  const added = saved().find(item => item.name === "Majezik 100 mg") || {};
  check("barkod kayda yazıldı", [Boolean(added.barcode), added.barcode], [true, "8699501009999"]);

  // d) Aynı barkod ikinci ilaca yazılamaz
  openNewForm();
  form().elements.name.value = "Aspirin 500 mg";
  form().elements.stock.value = "10";
  form().elements.dailyUse.value = "1";
  form().elements.barcode.value = "8699501009999";
  form().dispatchEvent(new app.window.Event("submit"));
  await tick(120);
  check("aynı barkod ikinci ilaca eklenemez", [
    $("medicineDialog").open,
    saved().length,
    /Bu barkod/.test($("status").textContent)
  ], [true, 2, true]);
  // Alan boşaltılınca kayıt geçer (elle giriş her zaman çalışır)
  form().elements.barcode.value = "";
  form().dispatchEvent(new app.window.Event("submit"));
  await tick(120);
  check("barkodsuz kayıt geçer", saved().length, 3);

  // e) Formdaki "Okut" düğmesi barkod alanını doldurur
  native.value = "1234567890128";
  openNewForm();
  $("medicineScan").click();
  await tick(150);
  check("formdaki okut alanı doldurur", [
    form().elements.barcode.value,
    $("medicineDialog").open
  ], ["1234567890128", true]);
  $("cancelMedicine").click();

  // f) İptal ve Play Hizmetleri yok hataları
  const cancelError = new Error("Tarama iptal edildi.");
  cancelError.code = "cancelled";
  native.error = cancelError;
  openNewForm();
  $("scanBarcode").click();
  await tick(150);
  // İptalde yalnız tarama penceresi kapanır; kullanıcı açtığı formda kalır.
  check("iptal edilince tarama penceresi kapanır", [$("scanDialog").open, $("medicineDialog").open], [false, true]);
  $("cancelMedicine").click();

  const noPlayError = new Error("Bu cihazda Google Play Hizmetleri yok, barkod okuyucu çalışmaz.");
  noPlayError.code = "unavailable";
  native.error = noPlayError;
  openNewForm();
  $("scanBarcode").click();
  await tick(150);
  check("Play Hizmetleri yoksa bilgi verilir", [$("scanDialog").open, /Google Play Hizmetleri/.test($("scanStatus").textContent)], [true, true]);
  $("scanManual").click();
  check("elle girişe düşer", [$("scanDialog").open, $("medicineDialog").open], [false, true]);
  $("cancelMedicine").click();

  check("tarama çağrı sayısı", native.calls, 5);
  check("konsol hatası yok", app.errors.length, 0);
  app.close();

  const failed = results.filter(ok => !ok).length;
  console.log("\n" + (failed ? failed + " kontrol başarısız" : "Tüm " + results.length + " kontrol geçti"));
  process.exit(failed ? 1 : 0);
})();
