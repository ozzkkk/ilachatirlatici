// Tur 30: yedek/rapor dosyalarının gerçekten dosyaya yazılması.
// Tarayıcıda blob indirmesi çalışır; APK'da (Capacitor WebView) indirme dinleyicisi
// olmadığı için native SaveFile köprüsü kullanılır: İndirilenler/İlaç Takip'e yazar
// ya da Android paylaşım menüsünü açar.
//
//   npm install && node test/backup-file.test.cjs
const fs = require("node:fs");
const path = require("node:path");
const { createApp, medicine } = require("./boot.cjs");

const results = [];
function check(label, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  results.push(ok);
  console.log((ok ? "PASS  " : "FAIL  ") + label + "  → " + JSON.stringify(actual) + (ok ? "" : " (beklenen " + JSON.stringify(expected) + ")"));
}
const tick = (ms = 60) => new Promise(resolve => setTimeout(resolve, ms));
const read = file => fs.readFileSync(path.join(__dirname, "..", file), "utf8");

// --- 1) Kaynak: ortak teslim yardımcısı ----------------------------------
const appJs = read("app.js");
check("ortak dosya teslim yardımcısı", [/function deliverFile\(/, /function blobToBase64\(/,
  /function saveFileBridge\(/, /function downloadBlobInBrowser\(/].map(item => item.test(appJs)), [true, true, true, true]);
check("tarayıcı indirmesi korundu", [/link\.download = fileName/.test(appJs), /URL\.createObjectURL\(blob\)/.test(appJs)], [true, true]);
check("APK köprüsü: save + share", [/bridge\.save\(payload\)/.test(appJs), /bridge\.share\(payload\)/.test(appJs),
  /\.Plugins\.SaveFile/.test(appJs)], [true, true, true]);
check("kaydetme başarısızsa paylaşıma düşer", /catch \(error\) \{[\s\S]{0,400}?bridge\.share\(payload\)/.test(appJs), true);
check("PDF de köprüden geçiyor", /const result = await deliverFile\(blob, fileName\);/.test(appJs), true);
check("CSV de köprüden geçiyor", /await deliverFile\(blob, filename\)/.test(appJs), true);
check("paylaş düğmesi bağlandı", /"shareBackup"\)\.addEventListener\("click", \(\) => \{ hideAddMenu\(\); downloadBackup\(\{share: true\}\)/.test(appJs), true);

// --- 2) HTML: çekmecede "Yedeği paylaş" -----------------------------------
const html = read("index.html");
check("paylaş düğmesi çekmecede", [
  /<button id="shareBackup" type="button">/.test(html),
  /<use href="#i-share"\/>/.test(html),
  /<symbol id="i-share"/.test(html)
], [true, true, true]);
check("paylaş düğmesi sırası", (() => {
  const drawer = html.slice(html.indexOf('id="sideMenu"'), html.indexOf('id="sideMenu"') + 6000);
  const ids = [...drawer.matchAll(/<button id="(\w+)"/g)].map(match => match[1])
    .filter(id => id !== "closeMenu").slice(0, 6);
  return ids;
})(), ["openReminders", "openHistory", "openSettings", "exportBackup", "shareBackup", "importBackupButton"]);

// --- 3) Android köprüsü (Kotlin) ----------------------------------------
const pluginPath = "android/app/src/main/java/com/ozzkkk/ilactakip/SaveFilePlugin.kt";
check("Kotlin köprüsü var", fs.existsSync(path.join(__dirname, "..", pluginPath)), true);
const plugin = read(pluginPath);
check("köprü adı ve metotları", [
  /@CapacitorPlugin\(\s*name = "SaveFile"/.test(plugin),
  /@PluginMethod\s+fun save\(call: PluginCall\)/.test(plugin),
  /@PluginMethod\s+fun share\(call: PluginCall\)/.test(plugin)
], [true, true, true]);
check("İndirilenler'e yazma", [
  /Environment\.DIRECTORY_DOWNLOADS/.test(plugin),
  /MediaStore\.Downloads\.RELATIVE_PATH/.test(plugin),
  /val folder = "İlaç Takip"/.test(plugin)
], [true, true, true]);
check("paylaşım menüsü", [/Intent\.ACTION_SEND/.test(plugin), /Intent\.createChooser/.test(plugin),
  /FileProvider\.getUriForFile/.test(plugin)], [true, true, true]);
check("eski Android için izin akışı", [/Build\.VERSION_CODES\.Q/.test(plugin),
  /requestPermissionForAlias\("storage"/.test(plugin), /maxSdkVersion/.test(read("android/app/src/main/AndroidManifest.xml"))],
  [true, true, true]);
check("köprü MainActivity'de kayıtlı", /registerPlugin\(SaveFilePlugin\.class\)/.test(
  read("android/app/src/main/java/com/ozzkkk/ilactakip/MainActivity.java")), true);

(async () => {
// --- 4) Davranış: APK'da gerçekten köprü çağrılıyor ----------------------
const app = createApp({
  when: [2026, 12, 24, 12, 0],
  records: [medicine({ name: "Parol 500 mg" })],
  storage: {
    "ilac-takip-reminders-v1": [{ id: "r1", medicine: "Parol 500 mg", kind: "medicine", times: ["08:00"], repeat: "daily", enabled: true }]
  },
  stub: window => { window.console.warn = () => {}; }
});
await tick();

const calls = { save: [], share: [] };
app.window.Capacitor = {
  isNativePlatform: () => true,
  Plugins: {
    SaveFile: {
      save: async payload => { calls.save.push(payload); return { path: "İndirilenler/İlaç Takip/" + payload.fileName }; },
      share: async payload => { calls.share.push(payload); return { shared: true, fileName: payload.fileName }; }
    }
  }
};

const appDoc = app.document;
const app$ = id => appDoc.getElementById(id);
app$("openMenu").click();
app$("exportBackup").click();
await tick(120);

check("yedek köprüye gitti", calls.save.length, 1);
const payload = calls.save[0] || {};
check("dosya adı", /^ilac-takip-yedek-\d{4}-\d{2}-\d{2}\.json$/.test(payload.fileName || ""), true);
check("MIME türü", payload.mimeType, "application/json;charset=utf-8");
check("içerik base64", [typeof payload.base64, payload.base64.length > 50], ["string", true]);
const decoded = JSON.parse(Buffer.from(payload.base64 || "", "base64").toString("utf8"));
check("base64 gerçek yedeği taşıyor", [decoded.format, decoded.version, decoded.medicines.length],
  ["ilac-takip-backup", 2, 1]);
check("durum satırı yolu gösterir", /kaydedildi: İndirilenler\/İlaç Takip\/ilac-takip-yedek-\d{4}-\d{2}-\d{2}\.json/.test(app$("status").textContent), true);

// Paylaş: indirme yerine paylaşım menüsü
app$("openMenu").click();
app$("shareBackup").click();
await tick(120);
check("paylaş köprüye gitti", [calls.share.length, calls.save.length], [1, 1]);
check("paylaşım durum metni", /paylaşıma hazır/.test(app$("status").textContent)
  && /paylaşım menüsü açıldı/.test(app$("status").textContent), true);

// CSV de aynı yoldan gider
app$("openMenu").click();
app$("exportCsv").click();
await tick(120);
check("CSV köprüye gitti", [calls.save.length, /^ilac-listesi-\d{4}-\d{2}-\d{2}\.csv$/.test(calls.save[1].fileName),
  calls.save[1].mimeType], [2, true, "text/csv;charset=utf-8"]);

// Kaydetme reddedilirse paylaşıma düşer
const failing = createApp({ when: [2026, 12, 24, 12, 0], records: [medicine()], stub: window => { window.console.warn = () => {}; } });
await tick();
const failCalls = { save: 0, share: 0 };
failing.window.Capacitor = {
  isNativePlatform: () => true,
  Plugins: {
    SaveFile: {
      save: async () => { failCalls.save += 1; throw new Error("Depolama izni verilmedi."); },
      share: async () => { failCalls.share += 1; return { shared: true, fileName: "yedek.json" }; }
    }
  }
};
failing.document.getElementById("openMenu").click();
failing.document.getElementById("exportBackup").click();
await tick(120);
check("kaydetme hatasında paylaşım", [failCalls.save, failCalls.share], [1, 1]);
check("hata kullanıcıya bildirilmedi (paylaşım açıldı)", /paylaşım menüsü açıldı/.test(failing.document.getElementById("status").textContent), true);

check("konsol hatası yok", app.errors.length + failing.errors.length, 0);
app.close();
failing.close();

const failed = results.filter(ok => !ok).length;
console.log("\n" + (failed ? failed + " kontrol başarısız" : "Tüm " + results.length + " kontrol geçti"));
process.exit(failed ? 1 : 0);
})();
