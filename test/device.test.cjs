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

// ---------------------------------------------------------------------------
// Faz 4 / Issue #129 (S1): eski tarihli yedekten sonra stok toplu düşmez.
// Yedekteki stok "o anki fotoğraf"tır; sayım geri yükleme gününden başlar.
// ---------------------------------------------------------------------------
const tick = (ms = 100) => new Promise(resolve => setTimeout(resolve, ms));
const restoreInto = async (target, payload) => {
  const text = typeof payload === "string" ? payload : JSON.stringify(payload);
  const input = target.document.getElementById("backupFileInput");
  Object.defineProperty(input, "files", {configurable: true, value: [{size: text.length, text: async () => text}]});
  input.dispatchEvent(new target.window.Event("change", {bubbles: true}));
  await tick();
};
const baseV2 = {format: "ilac-takip-backup", version: 2, app: "İlaç Takip",
  doseLog: {}, doseNotes: {}, preferences: {}, view: {}, reminders: []};

// 1) Eski tarihli yedek (3 ay önceki sayım işareti): stok korunur, sayım bugünden başlar.
app = createApp({ when: [2026, 12, 24, 12, 0], records: [] });
await tick();
await restoreInto(app, {...baseV2, medicines: [medicine({ id: "m1", name: "Eski Yedek", stock: 100, dailyUse: 2,
  stockUpdatedAt: "2026-09-24", stockDoses: {"2026-09-24": 2} })] });
let oldRestored = app.saved()[0];
check("S1 eski yedek: stok korunur", oldRestored.stock, 100);
check("S1 eski yedek: sayım işareti geri yükleme gününe taşınır", oldRestored.stockUpdatedAt, "2026-12-25");
check("S1 eski yedek: eski gün sayaçları taşınmaz", oldRestored.stockDoses, {});
let carried = app.saved();
app.close();

// Yeniden açılış: toplu düşüm yok.
app = createApp({ when: [2026, 12, 24, 12, 5], records: carried });
await tick(200);
check("S1 eski yedek: yeniden açılışta stok düşmez", app.saved()[0].stock, 100);
carried = app.saved();
app.close();

// Normal günlük düşüm devam eder (2 gün × 2 doz = 4).
app = createApp({ when: [2026, 12, 26, 12, 0], records: carried });
await tick(200);
check("S1 eski yedek: sonraki günler normal düşer", app.saved()[0].stock, 96);
app.close();

// 2) Güncel yedek: sayım işareti zaten sınırda → stok ve işaret değişmez.
app = createApp({ when: [2026, 12, 24, 12, 0], records: [] });
await tick();
await restoreInto(app, {...baseV2, medicines: [medicine({ id: "m1", name: "Güncel Yedek", stock: 30, dailyUse: 2,
  stockUpdatedAt: "2026-12-25", stockDoses: {"2026-12-24": 2} })] });
const freshRestored = app.saved()[0];
check("S1 güncel yedek: stok ve işaret korunur", [freshRestored.stock, freshRestored.stockUpdatedAt], [30, "2026-12-25"]);
carried = app.saved();
app.close();
app = createApp({ when: [2026, 12, 24, 12, 30], records: carried });
await tick(200);
check("S1 güncel yedek: aynı gün stok değişmez", app.saved()[0].stock, 30);
app.close();

// 3) Stoğu bitmiş ilaç: 0 durumu ve stockZeroAt korunur, yanlış "kaldı" uyarısı yok.
app = createApp({ when: [2026, 12, 24, 12, 0], records: [] });
await tick();
await restoreInto(app, {...baseV2, medicines: [medicine({ id: "z1", name: "Bitti", stock: 0, dailyUse: 2,
  stockUpdatedAt: "2026-06-01", stockZeroAt: "2026-06-01" })] });
const zeroRestored = app.saved()[0];
check("S1 stok 0: miktar korunur", zeroRestored.stock, 0);
check("S1 stok 0: tükenme günü korunur", zeroRestored.stockZeroAt, "2026-06-01");
check("S1 stok 0: 'gün kaldı' uyarısı yok", /kaldı/.test(app.document.getElementById("medicineAlerts").textContent), false);
carried = app.saved();
app.close();
app = createApp({ when: [2026, 12, 24, 12, 10], records: carried });
await tick(200);
check("S1 stok 0: yeniden açılışta 0 kalır", [app.saved()[0].stock, app.saved()[0].stockZeroAt], [0, "2026-06-01"]);
app.close();

// 4) Sürüm 1 (eski) yedek: uyumluluk korunur, sayım yine bugünden başlar.
app = createApp({ when: [2026, 12, 24, 12, 0], records: [medicine({ id: "cur", name: "Cihazdaki" })] });
await tick();
await restoreInto(app, {format: "ilac-takip-backup", version: 1, app: "İlaç Takip",
  medicines: [medicine({ id: "m9", name: "v1 İlaç", stock: 50, dailyUse: 1, stockUpdatedAt: "2026-01-10" })]});
check("S1 v1 yedek: kayıt yüklenir ve sayım tabanlanır",
  [app.saved()[0].name, app.saved()[0].stock, app.saved()[0].stockUpdatedAt], ["v1 İlaç", 50, "2026-12-25"]);
check("S1 v1 yedek: durum metni", app.statusText(), "1 ilaç kaydı yedekten geri yüklendi.");
app.close();

// 5) Geri yüklemeden sonra "Aldım"/"Atladım" stoğu şişirmez (sayaçlar sıfırdan başlar).
const restoreReminder = { id: "r1", kind: "medicine", medicineId: "m1", repeat: "daily", time: "08:00",
  startDate: "2026-12-20", endDate: "", enabled: true, createdAt: Date.UTC(2026, 11, 17) };
app = createApp({ when: [2026, 12, 24, 12, 0], records: [] });
await tick();
await restoreInto(app, {...baseV2, reminders: [restoreReminder],
  medicines: [medicine({ id: "m1", name: "Parol 500 mg", stock: 8, dailyUse: 2, stockUpdatedAt: "2026-12-23",
    stockDoses: {"2026-12-23": 2} })] });
const restoredReminders = JSON.parse(app.window.localStorage.getItem(REMINDER_STORE) || "[]");
const restoredLog = JSON.parse(app.window.localStorage.getItem(LOG_STORE) || "{}");
carried = app.saved();
app.close();
app = createApp({ when: [2026, 12, 24, 12, 5], records: carried,
  storage: {[REMINDER_STORE]: restoredReminders, [LOG_STORE]: restoredLog} });
await tick();
app.document.getElementById("openMenu").click();
app.document.getElementById("openHistory").click();
app.document.querySelector("#historyToday .dose-taken").click();
check("S1 işaret sonrası stok şişmez (Aldım)", app.saved()[0].stock, 8);
app.document.querySelector("#historyToday .dose-skipped").click();
check("S1 işaret sonrası stok şişmez (Atladım iadesi)", app.saved()[0].stock, 8);
app.close();

const failed = results.filter(ok => !ok).length;
console.log(failed ? "\n" + failed + " kontrol başarısız" : "\nTüm " + results.length + " kontrol geçti");
process.exit(failed ? 1 : 0);
})();
