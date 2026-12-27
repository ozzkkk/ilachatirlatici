// Cihazda tutulan yedek geçmişi, sekmeler arası senkron ve bildirim diyaloğu davranışları.
//
//   npm install --no-save jsdom@26 && node test/device.test.cjs
const { createApp, medicine, STORE, SNAPSHOT_STORE } = require("./boot.cjs");

const results = [];
function check(label, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  results.push(ok);
  console.log((ok ? "PASS  " : "FAIL  ") + label + "  → " + JSON.stringify(actual) + (ok ? "" : " (beklenen " + JSON.stringify(expected) + ")"));
}

// --- Yedek geçmişi ---------------------------------------------------------
// İlk açılışta mevcut veri için bir kopya oluşur.
let app = createApp({ records: [medicine()] });
check("ilk açılışta bir kopya", app.snapshots().length, 1);
check("kopyadaki kayıt sayısı", app.snapshots()[0].medicines.length, 1);

// Aynı içerikle yeniden açılış yeni kopya üretmez.
let records = app.saved();
app.close();
app = createApp({ records });
check("aynı içerik: yeni kopya yok", app.snapshots().length, 1);

// Liste değişince (burada silme) kopya eklenir.
const row0 = app.document.querySelector(".medicine-row");
row0.querySelector(".kebab").click();
const deleteButton = row0.querySelector(".medicine-menu .menu-delete");
check("menüde sil öğesi var", Boolean(deleteButton), true);
deleteButton.click();
check("silme sonrası liste boş", app.saved().length, 0);
check("silme sonrası iki kopya", app.snapshots().length, 2);
check("önceki hâl kopyada duruyor", app.snapshots()[0].medicines.length, 1);

// Geçmiş ekranı kopyaları listeler ve geri yükleme çalışır.
app.document.getElementById("openSnapshots").click();
check("geçmiş ekranı iki satır", app.document.querySelectorAll("#snapshotList .snapshot-row").length, 2);
app.document.querySelectorAll("#snapshotList .snapshot-row")[1].querySelector("button").click();
check("eski kopya geri yüklendi", app.saved().length, 1);
check("geri yüklenen kaydın adı", app.saved()[0].name, "Parol 500 mg");
check("liste yeniden çizildi", /Parol 500 mg/.test(app.listText()), true);

// Geçmiş temizlenebilir.
app.document.getElementById("clearSnapshots").click();
check("geçmiş temizlendi", app.snapshots().length, 0);
app.close();

// En fazla 10 kopya tutulur; en eski kopyalar düşer.
const seeded = count => Array.from({ length: count }, (_, index) => ({
  at: new Date(2026, 11, index + 1, 10, 0).toISOString(),
  medicines: [medicine({ id: "s" + index, name: "Kopya " + (index + 1) })]
}));
app = createApp({ records: [medicine()], storage: { [SNAPSHOT_STORE]: seeded(12) } });
check("en fazla 10 kopya", app.snapshots().length, 10);
check("en eski kopyalar düştü", app.snapshots().some(item => item.medicines[0].name === "Kopya 1"), false);
check("en yeni kopya güncel liste", app.snapshots()[9].medicines[0].name, "Parol 500 mg");
app.close();

// --- Sekmeler arası senkron -------------------------------------------------
app = createApp({ records: [medicine()] });
const otherTab = JSON.stringify([medicine({ id: "x9", name: "Aspirin 100 mg" })]);
app.window.dispatchEvent(new app.window.StorageEvent("storage", { key: STORE, newValue: otherTab }));
check("diğer sekmedeki kayıt listeye yansıdı", /Aspirin 100 mg/.test(app.listText()), true);
check("sekme senkronu bildirilir", /Başka bir sekmede/.test(app.statusText()), true);
app.window.dispatchEvent(new app.window.StorageEvent("storage", { key: "ilgisiz-anahtar", newValue: "x" }));
check("ilgisiz anahtar yok sayılır", /Aspirin 100 mg/.test(app.listText()), true);
app.window.dispatchEvent(new app.window.StorageEvent("storage", { key: STORE, newValue: "bozuk-json" }));
check("bozuk veri listeyi bozmaz", /Aspirin 100 mg/.test(app.listText()), true);
app.close();

// --- Bildirim diyaloğu ------------------------------------------------------
function notificationStub(window) {
  window.Notification = class Notification {
    static permission = "default";
    static async requestPermission() { return "granted"; }
  };
}
app = createApp({
  records: [medicine()],
  storage: { "ilac-notification-permission-asked-v1": "" },
  stub: notificationStub
});
const dialog = app.document.getElementById("notificationPermissionDialog");
check("bildirim diyaloğu açıldı", dialog.open, true);
check("ESC öncesi işaret yok", app.window.localStorage.getItem("ilac-notification-permission-asked-v1"), "");
dialog.dispatchEvent(new app.window.Event("cancel"));
check("ESC sonrası bir daha sorulmaz", app.window.localStorage.getItem("ilac-notification-permission-asked-v1"), "1");
app.close();

(async () => {
// --- Yedek sürüm 2: hatırlatıcı + doz geçmişi + notlar + tercihler ----------
const REMINDER_STORE = "ilac-takip-reminders-v1";
const LOG_STORE = "ilac-takip-reminder-log-v1";
const NOTE_STORE = "ilac-takip-dose-notes-v1";
const SETTINGS_STORE = "ilac-takip-settings-v1";
const reminder = {
  id: "r1", kind: "medicine", medicineId: "m1", title: "", repeat: "daily", time: "08:00",
  weekday: 1, dayOfMonth: 1, startDate: "2026-12-18", endDate: "", enabled: true, createdAt: 0
};
const doseLog = {
  "r1|2026-12-22T08:00": {state: "taken", at: 1},
  "r1|2026-12-23T08:00": {state: "skipped", at: 2}
};
const doseNotes = {
  "r1|2026-12-23T08:00": {note: "Mide bulantısı", reason: "yanetki", at: 2}
};
app = createApp({
  when: [2026, 12, 24, 12, 0],
  records: [medicine()],
  storage: {
    [REMINDER_STORE]: [reminder],
    [LOG_STORE]: doseLog,
    [NOTE_STORE]: doseNotes,
    [SETTINGS_STORE]: {theme: "dark", textScale: 1.15, daysBefore: 5, lockEnabled: true, lockPin: "e135dcd0c630d21a", bioId: "AQIDBA"}
  }
});
await new Promise(resolve => setTimeout(resolve, 20));
const backupBlobs = [];
app.window.Blob = class { constructor(parts, options) { backupBlobs.push({parts, type: options && options.type}); } };
app.window.URL.createObjectURL = () => "blob:backup";
app.window.URL.revokeObjectURL = () => {};
app.window.HTMLAnchorElement.prototype.click = function () {};
app.document.getElementById("openMenu").click();
app.document.getElementById("exportBackup").click();
// Tur 30: dosya teslimi async (APK köprüsü) — durum satırı bir sonraki mikro görevde yazılır.
await new Promise(resolve => setTimeout(resolve, 20));
const backup = JSON.parse(Buffer.from(backupBlobs[0].parts[0]).toString("utf8"));
check("yedek sürümü 2", [backup.format, backup.version], ["ilac-takip-backup", 2]);
check("yedekte ilaç listesi", backup.medicines.length, 1);
check("yedekte hatırlatıcı", [backup.reminders.length, backup.reminders[0].id], [1, "r1"]);
check("yedekte doz geçmişi", Object.keys(backup.doseLog), ["r1|2026-12-22T08:00", "r1|2026-12-23T08:00"]);
check("yedekte doz notu", backup.doseNotes["r1|2026-12-23T08:00"].reason, "yanetki");
check("yedekte tercihler", [backup.preferences.theme, backup.preferences.daysBefore], ["dark", 5]);
check("yedekte kilit sırrı yok", ["lockPin" in backup.preferences, "bioId" in backup.preferences,
  "lockEnabled" in backup.preferences, "lockMinutes" in backup.preferences], [false, false, false, false]);
check("yedekte sıralama tercihi", backup.view, {sortKey: "actualEnd"});
check("yedek durum metni", /hatırlatıcı, 2 doz kaydı, 1 not/.test(app.statusText()), true);
check("yedek metni fotoğraftan söz etmez", /Fotoğraf/.test(app.statusText()), false);
app.close();

// Geri yükleme: boş bir cihaza sürüm 2 yedeği.
app = createApp({ when: [2026, 12, 24, 12, 0], records: [] });
await new Promise(resolve => setTimeout(resolve, 20));
const backupText = JSON.stringify(backup);
const input = app.document.getElementById("backupFileInput");
Object.defineProperty(input, "files", {
  configurable: true,
  value: [{size: backupText.length, text: async () => backupText}]
});
input.dispatchEvent(new app.window.Event("change", {bubbles: true}));
await new Promise(resolve => setTimeout(resolve, 80));
check("ilaçlar geri yüklendi", app.saved().length, 1);
check("hatırlatıcılar geri yüklendi", JSON.parse(app.window.localStorage.getItem(REMINDER_STORE)).length, 1);
check("doz geçmişi geri yüklendi", Object.keys(JSON.parse(app.window.localStorage.getItem(LOG_STORE))).length, 2);
check("doz notları geri yüklendi", JSON.parse(app.window.localStorage.getItem(NOTE_STORE))["r1|2026-12-23T08:00"].note, "Mide bulantısı");
const restoredSettings = JSON.parse(app.window.localStorage.getItem(SETTINGS_STORE));
check("tercihler geri yüklendi", [restoredSettings.theme, restoredSettings.daysBefore], ["dark", 5]);
check("kilit ayarları yedekten gelmez", [restoredSettings.lockPin, restoredSettings.bioId], ["", ""]);
check("tema uygulandı", app.document.documentElement.dataset.theme, "dark");
check("geri yükleme durum metni", /1 ilaç kaydı ve 1 hatırlatıcı, 2 doz kaydı, 1 doz notu yedekten geri yüklendi/.test(app.statusText()), true);
check("geri yükleme sonrası liste çizildi", /Parol 500 mg/.test(app.listText()), true);
app.close();

// Sürüm 1 (eski) yedek: yalnız ilaçlar gelir, cihazdaki ek kayıtlar korunur.
app = createApp({
  when: [2026, 12, 24, 12, 0],
  records: [medicine({id: "old1", name: "Eski Kayıt"})],
  storage: {[REMINDER_STORE]: [reminder], [LOG_STORE]: doseLog}
});
await new Promise(resolve => setTimeout(resolve, 20));
const oldBackup = JSON.stringify({format: "ilac-takip-backup", version: 1, app: "İlaç Takip", medicines: [medicine({id: "m9", name: "Aspirin 100 mg"})]});
const oldInput = app.document.getElementById("backupFileInput");
Object.defineProperty(oldInput, "files", {configurable: true, value: [{size: oldBackup.length, text: async () => oldBackup}]});
oldInput.dispatchEvent(new app.window.Event("change", {bubbles: true}));
await new Promise(resolve => setTimeout(resolve, 80));
check("sürüm 1 yedek yüklendi", app.saved().map(m => m.name), ["Aspirin 100 mg"]);
check("sürüm 1 yedeği hatırlatıcıları silmez", JSON.parse(app.window.localStorage.getItem(REMINDER_STORE)).length, 1);
check("sürüm 1 yedeği doz geçmişini silmez", Object.keys(JSON.parse(app.window.localStorage.getItem(LOG_STORE))).length, 2);
check("sürüm 1 durum metni", app.statusText(), "1 ilaç kaydı yedekten geri yüklendi.");

// Desteklenmeyen sürüm reddedilir.
const futureBackup = JSON.stringify({format: "ilac-takip-backup", version: 3, medicines: []});
const futureInput = app.document.getElementById("backupFileInput");
Object.defineProperty(futureInput, "files", {configurable: true, value: [{size: futureBackup.length, text: async () => futureBackup}]});
futureInput.dispatchEvent(new app.window.Event("change", {bubbles: true}));
await new Promise(resolve => setTimeout(resolve, 60));
check("desteklenmeyen sürüm reddedildi", /desteklenen İlaç Takip yedek biçiminde değil/.test(app.statusText()), true);
check("reddedilen yedek listeyi bozmaz", app.saved().map(m => m.name), ["Aspirin 100 mg"]);
app.close();

const failed = results.filter(ok => !ok).length;
console.log(failed ? "\n" + failed + " kontrol başarısız" : "\nTüm " + results.length + " kontrol geçti");
process.exit(failed ? 1 : 0);
})();
