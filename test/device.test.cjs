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
const SORT_STORE = "ilac-takip-sort-v1";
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

// ---------------------------------------------------------------------------
// Issue #131 (§8): geri yükleme sonrası bellek ve ekranlar ANINDA tazelenir.
// Yedekleme "reminders" dizisini depoya yazıyordu ama bellekteki kopyayı
// yenilemiyordu; bu yüzden uygulama yeniden açılana kadar "bugünkü doz" listesi ve
// hatırlatıcı ekranı eski veriyi gösteriyordu. (Doz geçmişi/notları bellekte kopya
// tutmadığı için depodan her okumada günceldir.)
// ---------------------------------------------------------------------------
const DOSE_NOTE_STORE = "ilac-takip-dose-notes-v1";
const R8 = {id: "r8", kind: "medicine", medicineId: "m8", repeat: "daily", time: "08:00",
  startDate: "2026-12-20", endDate: "", enabled: true, createdAt: Date.UTC(2026, 11, 17)};
const m8 = () => medicine({id: "m8", name: "Taze İlaç", stock: 20, dailyUse: 2, stockUpdatedAt: "2026-12-23"});
const todayDoseKey = "r8|2026-12-24T08:00";
// Tam ekran alarm köprüsü taklidi: geri yükleme sonrası planlanan alarm kimlikleri.
const alarmSyncs = [];
const nativeStub = win => {
  win.Capacitor = {isNativePlatform: () => true, Plugins: {FullScreenAlarm: {
    cancelAll: async () => {},
    schedule: async payload => {
      alarmSyncs.push(payload.alarms.map(alarm => alarm.id));
      return {count: payload.alarms.length, exact: true};
    }
  }}};
};

// 1) Yedekten gelen hatırlatıcı anında görünür (hatırlatıcı ekranı + bugünün dozları).
app = createApp({when: [2026, 12, 24, 12, 0], records: [], stub: nativeStub});
await tick();
check("T67 açılışta hatırlatıcı yok", app.document.getElementById("reminderCount").textContent, "");
check("T67 açılışta bugünkü doz yok", app.document.querySelectorAll("#historyToday .history-dose-card").length, 0);
alarmSyncs.length = 0;
await restoreInto(app, {...baseV2, reminders: [R8], medicines: [m8()]});
check("T67 geri yükleme sonrası hatırlatıcı sayısı", app.document.getElementById("reminderCount").textContent, "1 hatırlatıcı");
check("T67 geri yükleme sonrası hatırlatıcı satırı", app.document.querySelectorAll("#reminderList .reminder-row").length, 1);
check("T67 hatırlatıcı satırında ilaç adı", /Taze İlaç/.test(app.document.getElementById("reminderList").textContent), true);
check("T67 geri yükleme sonrası bugünkü doz listesi", app.document.querySelectorAll("#historyToday .history-dose-card").length, 1);
const restoredBanner = app.document.getElementById("reminderBanner");
check("T67 'kullanılmadı' uyarısı anında çizilir",
  [restoredBanner.classList.contains("hidden"), /Taze İlaç/.test(restoredBanner.textContent)], [false, true]);
check("T67 bildirim/alarm senkronu zorunlu çalıştı",
  alarmSyncs.some(ids => ids.some(id => String(id).startsWith("r8|"))), true);
// Aynı liste ikinci kez yedeklenip geri yüklenirse ekran yinelenen satır üretmez.
await restoreInto(app, {...baseV2, reminders: [R8], medicines: [m8()]});
check("T67 ikinci geri yükleme satırları çoğaltmaz",
  [app.document.querySelectorAll("#reminderList .reminder-row").length,
   app.document.querySelectorAll("#historyToday .history-dose-card").length], [1, 1]);

// 2) Yedekten gelen doz geçmişi ve doz notu anında yansır.
await restoreInto(app, {...baseV2, reminders: [R8], medicines: [m8()],
  doseLog: {[todayDoseKey]: {state: "taken", due: "2026-12-24T05:00:00.000Z",
    at: Date.UTC(2026, 11, 24, 9, 0), name: "Taze İlaç", medicineId: "m8"}},
  doseNotes: {[todayDoseKey]: {reason: "unuttum", note: "Kahvaltıyı kaçırdım", at: "2026-12-24T09:00"}}});
check("T67 doz geçmişi anında yansır", app.document.querySelector("#historyToday .dose-taken").textContent, "Alındı");
check("T67 doz notu anında yansır",
  app.document.querySelector("#historyToday .history-dose-note").textContent, "Unuttum · Kahvaltıyı kaçırdım");
check("T67 'kullanılmadı' uyarısı alınan dozda gizlenir",
  app.document.getElementById("reminderBanner").classList.contains("hidden"), true);

// 3) Başarısız geri yükleme: atomik geri alma korunur, ekran ve bellek tutarlı kalır.
const beforeFailure = {
  list: app.listText(),
  reminderCount: app.document.getElementById("reminderCount").textContent,
  doseCards: app.document.querySelectorAll("#historyToday .history-dose-card").length,
  store: app.window.localStorage.getItem(STORE),
  reminders: app.window.localStorage.getItem(REMINDER_STORE),
  log: app.window.localStorage.getItem(LOG_STORE),
  notes: app.window.localStorage.getItem(DOSE_NOTE_STORE)
};
const storageProto = Object.getPrototypeOf(app.window.localStorage);
const realSetItem = storageProto.setItem;
// Doz notu hedef yazımı bir kez patlar; rollback yazımı başarılı olmalıdır.
let t67WriteFailed = false;
storageProto.setItem = function (key, value) {
  if (key === DOSE_NOTE_STORE && !t67WriteFailed && value !== beforeFailure.notes) {
    t67WriteFailed = true;
    throw new Error("kota dolu");
  }
  return realSetItem.call(this, key, value);
};
await restoreInto(app, {...baseV2, reminders: [{...R8, id: "rX"}],
  medicines: [medicine({id: "mx", name: "Bozuk Yedek"})],
  doseNotes: {["rX|2026-12-24T08:00"]: {note: "x", at: "2026-12-24T09:00"}}});
storageProto.setItem = realSetItem;
check("T67 hata: durum metni depolama hatasını bildirir", /depolama hatası/.test(app.statusText()), true);
check("T67 hata: liste değişmedi", app.listText(), beforeFailure.list);
check("T67 hata: ilaç deposu geri alındı", app.window.localStorage.getItem(STORE), beforeFailure.store);
check("T67 hata: hatırlatıcı deposu geri alındı", app.window.localStorage.getItem(REMINDER_STORE), beforeFailure.reminders);
check("T67 hata: doz geçmişi geri alındı", app.window.localStorage.getItem(LOG_STORE), beforeFailure.log);
check("T67 hata: doz notları geri alındı", app.window.localStorage.getItem(DOSE_NOTE_STORE), beforeFailure.notes);
check("T67 hata: hatırlatıcı ekranı korunur",
  app.document.getElementById("reminderCount").textContent, beforeFailure.reminderCount);
check("T67 hata: bugünkü dozlar korunur",
  app.document.querySelectorAll("#historyToday .history-dose-card").length, beforeFailure.doseCards);
check("T67 hata: bugünkü doz durumu korunur",
  app.document.querySelector("#historyToday .dose-taken").textContent, "Alındı");
check("T67 hata: yedek girdisi temizlenir", app.document.getElementById("backupFileInput").value, "");

// 4) Hatadan sonra yeni yedek yine yüklenebilir (atomik mekanizma bozulmadı).
await restoreInto(app, {...baseV2, reminders: [R8], medicines: [m8()]});
check("T67 hata sonrası yeni yedek yüklenir", app.saved()[0].name, "Taze İlaç");
check("T67 hata sonrası hatırlatıcı tazelenir",
  app.document.getElementById("reminderCount").textContent, "1 hatırlatıcı");

// 5) Yedekte hatırlatıcı yoksa cihazdaki hatırlatıcılar silinmez (v1 uyumu).
await restoreInto(app, {format: "ilac-takip-backup", version: 1, app: "İlaç Takip",
  medicines: [m8()]});
check("T67 hatırlatıcısız yedek: cihazdaki hatırlatıcı korunur",
  app.document.querySelectorAll("#reminderList .reminder-row").length, 1);
check("T67 hatırlatıcısız yedek: bugünkü doz listesi korunur",
  app.document.querySelectorAll("#historyToday .history-dose-card").length, 1);
app.close();

// ---------------------------------------------------------------------------
// Faz 4 / #129 S2 — Issue #133: yedekten gelen doz geçmişi kırpılmaz.
// Eski davranış: doğrulama 20.000 kayda izin veriyor, geri yükleme 400'e kırpıyor,
// mesaj ise kırpma öncesi sayıyı (600) bildiriyordu → sessiz veri kaybı.
// ---------------------------------------------------------------------------
const doseLogOf = (count, {invalid = 0} = {}) => {
  // Anahtar biçimi gerçek kayıtlarla aynı: <hatırlatıcı>|<YYYY-MM-DD>T<HH:MM>
  // Kayıtlar yedekteki r8 hatırlatıcısına bağlıdır; günler farklı olduğu için anahtarlar
  // benzersizdir ve S3 çapraz doğrulaması bunları "eşleşen" sayar.
  const log = {};
  const stampOf = offset => {
    const day = new Date(2025, 0, 1 + offset);
    return day.getFullYear() + "-" + String(day.getMonth() + 1).padStart(2, "0") + "-"
      + String(day.getDate()).padStart(2, "0") + "T08:00";
  };
  for (let index = 0; index < count; index++) {
    log["r8|" + stampOf(index)] = index < invalid
      ? {state: "bilinmeyen"}
      : {state: "taken", name: "Geçmiş " + index, medicineId: "m8"};
  }
  return log;
};
const logKeysOf = target => Object.keys(JSON.parse(target.window.localStorage.getItem(LOG_STORE) || "{}")).length;

// 1) 399 / 400 / 401 / 600 kayıt: hepsi eksiksiz saklanır, mesaj gerçek sayıyı bildirir.
for (const count of [399, 400, 401, 600]) {
  app = createApp({when: [2026, 12, 24, 12, 0], records: []});
  await tick();
  await restoreInto(app, {...baseV2, medicines: [m8()], reminders: [R8], doseLog: doseLogOf(count)});
  check("S2 " + count + " doz kaydı eksiksiz saklanır", logKeysOf(app), count);
  check("S2 " + count + " kayıt: mesaj gerçek sayıyı bildirir", app.statusText(),
    "1 ilaç kaydı ve 1 hatırlatıcı, " + count + " doz kaydı, 0 doz notu yedekten geri yüklendi.");
  app.close();
}

// 2) Sınırın hemen üstü (20.000) kabul edilir; doğrulama sınırı ile depolama sınırı aynı.
app = createApp({when: [2026, 12, 24, 12, 0], records: []});
await tick();
await restoreInto(app, {...baseV2, medicines: [m8()], doseLog: doseLogOf(20000)});
check("S2 üst sınır (20000) kabul edilir ve eksiksiz saklanır", logKeysOf(app), 20000);
check("S2 üst sınır: mesaj gerçek sayıyı bildirir", /20000 doz kaydı, 0 doz notu yedekten geri yüklendi/.test(app.statusText()), true);
app.close();

// 3) Kayıt sonrası yazma, geri yüklenen geçmişi budamaz (canlı sınır artık aynı teknik sınır).
app = createApp({when: [2026, 12, 24, 12, 0], records: []});
await tick();
const markLog = doseLogOf(600);
const oldestLogKey = Object.keys(markLog)[0];
await restoreInto(app, {...baseV2, medicines: [m8()], reminders: [R8], doseLog: markLog});
app.document.getElementById("openMenu").click();
app.document.getElementById("openHistory").click();
app.document.querySelector("#historyToday .dose-taken").click();
await tick(60);
const afterMark = JSON.parse(app.window.localStorage.getItem(LOG_STORE) || "{}");
check("S2 işaretleme sonrası kayıt sayısı (600 + 1)", Object.keys(afterMark).length, 601);
check("S2 işaretleme sonrası en eski yedek kaydı korunur", Boolean(afterMark[oldestLogKey]), true);
check("S2 işaretleme sonrası ilk 600 kaydın hepsi duruyor", logKeysOf(app) - 1, 600);
app.close();

// 4) Geçersiz kayıtlar doğrulamada ayıklanır; mesaj yine DEPODA KALAN sayıyı bildirir.
app = createApp({when: [2026, 12, 24, 12, 0], records: []});
await tick();
await restoreInto(app, {...baseV2, medicines: [m8()], reminders: [R8], doseLog: doseLogOf(600, {invalid: 150})});
check("S2 geçersiz kayıtlar ayıklanır", logKeysOf(app), 450);
check("S2 ayıklama sonrası mesaj saklanan sayıyı bildirir", app.statusText(),
  "1 ilaç kaydı ve 1 hatırlatıcı, 450 doz kaydı, 0 doz notu yedekten geri yüklendi."
  + " · 150 doz kaydı geçersiz olduğu için alınmadı (150 geçersiz durum).");
app.close();

// 5) Doğrulama sınırı aşan yedek: yazma yapılmadan, açık hatayla reddedilir.
const keepMedicine = medicine({id: "keep", name: "Korunan İlaç"});
const keepLog = {"r1|2026-01-02T08:00": {state: "taken"}};
app = createApp({when: [2026, 12, 24, 12, 0], records: [keepMedicine], storage: {[LOG_STORE]: keepLog}});
await tick();
const beforeLimit = {
  store: app.window.localStorage.getItem(STORE),
  log: app.window.localStorage.getItem(LOG_STORE),
  list: app.listText()
};
await restoreInto(app, {...baseV2, medicines: [m8()], doseLog: doseLogOf(20001)});
check("S2 sınır aşımı: açık hata", /doz geçmişi çok büyük: 20001 kayıt, en fazla 20000 kayıt/.test(app.statusText()), true);
check("S2 sınır aşımı: veri değişmedi bildirir", /Hiçbir veri değiştirilmedi/.test(app.statusText()), true);
check("S2 sınır aşımı: mevcut ilaçlar korunur", app.window.localStorage.getItem(STORE), beforeLimit.store);
check("S2 sınır aşımı: mevcut doz geçmişi korunur", app.window.localStorage.getItem(LOG_STORE), beforeLimit.log);
check("S2 sınır aşımı: liste değişmedi", app.listText(), beforeLimit.list);
check("S2 sınır aşımı: yedek girdisi temizlenir", app.document.getElementById("backupFileInput").value, "");

// 6) 10 MB dosya sınırı: yazma yapılmadan reddedilir.
const bigInput = app.document.getElementById("backupFileInput");
Object.defineProperty(bigInput, "files", {configurable: true,
  value: [{size: 10 * 1024 * 1024 + 1, text: async () => "{}"}]});
bigInput.dispatchEvent(new app.window.Event("change", {bubbles: true}));
await tick(60);
check("S2 10 MB sınırı: açık hata", app.statusText(), "Yedek dosyası 10 MB sınırını aşıyor.");
check("S2 10 MB sınırı: veri değişmedi",
  [app.window.localStorage.getItem(STORE), app.window.localStorage.getItem(LOG_STORE)],
  [beforeLimit.store, beforeLimit.log]);

// 7) Depolama kotası hatası: doz geçmişi yazımı patlarsa önceki veriler aynen korunur.
const restoreProto = Object.getPrototypeOf(app.window.localStorage);
const restoreSetItem = restoreProto.setItem;
let s2WriteFailed = false;
restoreProto.setItem = function (key, value) {
  if (key === LOG_STORE && !s2WriteFailed && value !== beforeLimit.log) {
    s2WriteFailed = true;
    throw new Error("kota dolu");
  }
  return restoreSetItem.call(this, key, value);
};
await restoreInto(app, {...baseV2, medicines: [m8()], reminders: [R8], doseLog: doseLogOf(600)});
restoreProto.setItem = restoreSetItem;
check("S2 kota hatası: kullanıcıya bildirilir", /depolama hatası oluştu; önceki veriler geri alındı/.test(app.statusText()), true);
check("S2 kota hatası: ilaç listesi korunur", app.window.localStorage.getItem(STORE), beforeLimit.store);
check("S2 kota hatası: doz geçmişi korunur", app.window.localStorage.getItem(LOG_STORE), beforeLimit.log);
check("S2 kota hatası: liste ekranı değişmedi", app.listText(), beforeLimit.list);
// Hata sonrası normal yükleme yine çalışır (atomik akış bozulmadı).
await restoreInto(app, {...baseV2, medicines: [m8()], reminders: [R8], doseLog: doseLogOf(401)});
check("S2 kota hatası sonrası yükleme çalışır", [app.saved()[0].name, logKeysOf(app)], ["Taze İlaç", 401]);

// 8) v1 yedek: doz geçmişi bölümü yok, cihazdaki kayıtlar korunur; v2 tam yükler.
app.close();
app = createApp({when: [2026, 12, 24, 12, 0], records: [keepMedicine], storage: {[LOG_STORE]: keepLog}});
await tick();
await restoreInto(app, {format: "ilac-takip-backup", version: 1, app: "İlaç Takip", medicines: [m8()]});
check("S2 v1 yedek: geçmiş bölümü yok, cihazdaki kayıt korunur", logKeysOf(app), 1);
check("S2 v1 yedek: durum metni", app.statusText(), "1 ilaç kaydı yedekten geri yüklendi.");
await restoreInto(app, {...baseV2, medicines: [m8()], reminders: [R8], doseLog: doseLogOf(600)});
check("S2 v2 yedek: 600 kayıt eksiksiz yüklenir", logKeysOf(app), 600);
check("S2 v2 yedek: mesaj gerçek sayıyı bildirir", app.statusText(),
  "1 ilaç kaydı ve 1 hatırlatıcı, 600 doz kaydı, 0 doz notu yedekten geri yüklendi.");
app.close();

// 9) PR #130 regresyonları bu akışta da geçerli: stok yeniden tabanlanır + bellek tazelenir.
app = createApp({when: [2026, 12, 24, 12, 0], records: []});
await tick();
await restoreInto(app, {...baseV2, reminders: [R8],
  medicines: [medicine({id: "m8", name: "Taze İlaç", stock: 40, dailyUse: 2, stockUpdatedAt: "2026-09-01",
    stockDoses: {"2026-09-01": 2}})], doseLog: doseLogOf(600)});
check("S2 regresyon: S1 stok işareti geri yükleme gününe taşınır",
  [app.saved()[0].stock, app.saved()[0].stockUpdatedAt, app.saved()[0].stockDoses], [40, "2026-12-25", {}]);
check("S2 regresyon: bellek tazelenir (hatırlatıcı sayacı)",
  app.document.getElementById("reminderCount").textContent, "1 hatırlatıcı");
check("S2 regresyon: bugünkü doz listesi çizilir",
  app.document.querySelectorAll("#historyToday .history-dose-card").length, 1);
check("S2 regresyon: kayıt sayısı kırpılmaz", logKeysOf(app), 600);
app.close();

// ---------------------------------------------------------------------------
// Faz 4 / #129 S3 — Issue #135: yedekte alan ve referans doğrulaması.
// Önceki davranış: "31.02.2026" gibi tarihler normalize edilip sessizce saklanıyor,
// doz geçmişi anahtarları hatırlatıcı/ilaç kimlikleriyle karşılaştırılmıyordu.
// ---------------------------------------------------------------------------
const keptMedicine = medicine({id: "keep", name: "Korunan İlaç"});
const keptLog = {"keep|2026-12-01T08:00": {state: "taken"}};
const newApp = async (extra = {}) => {
  const target = createApp({when: [2026, 12, 24, 12, 0], records: [keptMedicine],
    storage: {[LOG_STORE]: keptLog, [REMINDER_STORE]: []}, ...extra});
  await tick();
  return target;
};
const snap = target => ({
  store: target.window.localStorage.getItem(STORE),
  log: target.window.localStorage.getItem(LOG_STORE),
  reminders: target.window.localStorage.getItem(REMINDER_STORE),
  list: target.listText(),
  status: target.statusText()
});
const backupWith = overrides => ({...baseV2, medicines: [medicine({id: "s1", name: "Deneme", ...overrides})]});

// 1) Geçersiz tarihler: yedek yazma yapılmadan reddedilir, hangi kayıt/alan söylenir.
app = await newApp();
let before = snap(app);
for (const [label, overrides, expected] of [
  ["reçete tarihi", {prescriptionDate: "31.02.2026"}, /1\. kaydın reçete tarihi geçersiz: "31\.02\.2026"/],
  ["doz bitiş tarihi", {prescribedEndDate: "31.04.2026"}, /1\. kaydın doz bitiş tarihi geçersiz: "31\.04\.2026"/],
  ["stok sayım tarihi", {stockUpdatedAt: "abc"}, /1\. kaydın stok sayım tarihi geçersiz: "abc"/],
  ["stok tükenme tarihi", {stockZeroAt: "2026-13-01"}, /1\. kaydın stok tükenme tarihi geçersiz: "2026-13-01"/]
]) {
  await restoreInto(app, backupWith(overrides));
  check("S3 geçersiz " + label + " reddedilir", expected.test(app.statusText()), true);
}
check("S3 geçersiz tarihler: veri değişmedi",
  [snap(app).store, snap(app).log, snap(app).reminders, snap(app).list],
  [before.store, before.log, before.reminders, before.list]);
check("S3 geçersiz tarih: yedek girdisi temizlenir", app.document.getElementById("backupFileInput").value, "");

// 2) Boş ve geçerli tarihler kabul edilir (eksik alan ile boş değer ayrımı korunur).
await restoreInto(app, backupWith({prescriptionDate: "", prescribedEndDate: null, stockUpdatedAt: "  ", stockZeroAt: ""}));
check("S3 boş/eksik tarih alanları kabul edilir", app.saved()[0].name, "Deneme");
await restoreInto(app, backupWith({prescriptionDate: "20.12.2026", prescribedEndDate: "2026-12-30"}));
check("S3 iki tarih biçimi de kabul edilir",
  [app.saved()[0].prescriptionDate, app.saved()[0].prescribedEndDate], ["20.12.2026", "2026-12-30"]);

// 3) Geçersiz stok / günlük kullanım değerleri reddedilir.
before = snap(app);
for (const [label, overrides, expected] of [
  ["stok metni", {stock: "abc"}, /kaydın stok değeri geçersiz: "abc"/],
  ["negatif stok", {stock: -5}, /kaydın stok değeri geçersiz: -5/],
  ["boolean stok", {stock: true}, /kaydın stok değeri geçersiz: true/],
  ["boş metin stok", {stock: "  "}, /kaydın stok değeri geçersiz/],
  ["nesne günlük kullanım", {dailyUse: {}}, /kaydın günlük kullanım değeri geçersiz/],
  ["negatif günlük kullanım", {dailyUse: -2}, /kaydın günlük kullanım değeri geçersiz: -2/]
]) {
  await restoreInto(app, backupWith(overrides));
  check("S3 geçersiz " + label + " reddedilir", expected.test(app.statusText()), true);
}
check("S3 geçersiz sayısal alanlar: veri değişmedi", [snap(app).store, snap(app).list], [before.store, before.list]);
// Sayısal metin kabul edilir (eski yedeklerde görülebilir).
await restoreInto(app, backupWith({stock: "12", dailyUse: "3"}));
check("S3 sayısal metin kabul edilir", [app.saved()[0].stock, app.saved()[0].dailyUse], [12, 3]);
app.close();

// 4) Doz geçmişi çapraz referansları: eşleşen saklanır, bozuk kayıt ayıklanır ve bildirilir.
const S3_REMINDER = {id: "rr1", kind: "medicine", medicineId: "mm1", repeat: "daily", time: "08:00",
  startDate: "2026-12-01", endDate: "", enabled: true, createdAt: Date.UTC(2026, 11, 1)};
const crossLog = {
  "rr1|2026-12-20T08:00": {state: "taken", name: "Eşleşen", medicineId: "mm1"},
  "manual|mm1|2026-12-20T09:00": {state: "taken"},
  "gm1|2026-12-20T08:00": {state: "taken", name: "Başka Cihaz İlacı", medicineId: "gm1"},
  "manual|yok1|2026-12-20T10:00": {state: "taken"},
  "rr1|2026-02-31T08:00": {state: "taken"},
  "bozuk-anahtar": {state: "taken"},
  "rr1|2026-12-21T08:00": {state: "saçma"},
  "rr1|2026-12-22T25:00": {state: "taken"}
};
app = await newApp();
const prompts = [];
app.window.confirm = message => { prompts.push(message); return true; };
await restoreInto(app, {...baseV2, reminders: [S3_REMINDER],
  medicines: [medicine({id: "mm1", name: "Eşleşen İlaç", stock: 20, dailyUse: 2})], doseLog: crossLog});
check("S3 eşleşen + yabancı + elle eklenen kayıtlar saklanır", logKeysOf(app), 3);
check("S3 geçersiz kayıtlar (anahtar/tarih/durum/ilaç) ayıklanır",
  Object.keys(JSON.parse(app.window.localStorage.getItem(LOG_STORE) || "{}")).sort(),
  ["gm1|2026-12-20T08:00", "manual|mm1|2026-12-20T09:00", "rr1|2026-12-20T08:00"]);
check("S3 ayıklama nedeni ve sayısı mesajda", app.statusText(),
  "1 ilaç kaydı ve 1 hatırlatıcı, 3 doz kaydı, 0 doz notu yedekten geri yüklendi."
  + " · 5 doz kaydı geçersiz olduğu için alınmadı (1 bozuk anahtar, 2 okunamayan tarih,"
  + " 1 geçersiz durum, 1 karşılığı olmayan elle eklenmiş kayıt)."
  + " · 1 doz kaydı eşleşen bir hatırlatıcıya ait değil; geçmişte “Silinmiş hatırlatıcı” olarak görünecek.");
check("S3 onay iletisi de aynı bilgiyi verir",
  [/5 doz kaydı geçersiz olduğu için alınmadı/, /1 bozuk anahtar/, /1 karşılığı olmayan elle eklenmiş kayıt/,
    /1 doz kaydı eşleşen bir hatırlatıcıya ait değil/].every(pattern => pattern.test(prompts.join(" "))), true);
// Yabancı kayıt geçmişte görünür (veri gizlenmez), eşleşmeyen ada düşmez.
app.document.getElementById("openMenu").click();
app.document.getElementById("openHistory").click();
check("S3 yabancı kayıt geçmişte adıyla görünür",
  /Başka Cihaz İlacı/.test(app.document.getElementById("historyLog").textContent), true);
app.close();

// 5) Eşleşen kayıtlar uyum yüzdesine sayılır; eşleşmeyen kayıt ayrı bildirilir.
app = await newApp();
await restoreInto(app, {...baseV2, reminders: [S3_REMINDER],
  medicines: [medicine({id: "mm1", name: "Eşleşen İlaç"})],
  doseLog: {"rr1|2026-12-20T08:00": {state: "taken"}, "yabanci9|2026-12-20T08:00": {state: "taken"}}});
check("S3 eşleşmeyen kayıt sayısı bildirilir", /1 doz kaydı eşleşen bir hatırlatıcıya ait değil/.test(app.statusText()), true);
check("S3 eşleşmeyen kayıt silinmez", logKeysOf(app), 2);
app.close();

// 6) v1 uyumluluğu: v1 yedeği de alan doğrulamasından geçer, doz geçmişi bölümü yoktur.
app = await newApp();
await restoreInto(app, {format: "ilac-takip-backup", version: 1, app: "İlaç Takip",
  medicines: [medicine({id: "v1", name: "v1 İlaç", prescriptionDate: "20.12.2026"})]});
check("S3 v1 geçerli yedek yüklenir", [app.saved()[0].name, app.statusText()],
  ["v1 İlaç", "1 ilaç kaydı yedekten geri yüklendi."]);
check("S3 v1: cihazdaki doz geçmişi korunur", logKeysOf(app), 1);
before = snap(app);
await restoreInto(app, {format: "ilac-takip-backup", version: 1, app: "İlaç Takip",
  medicines: [medicine({id: "v1", name: "v1 İlaç", prescriptionDate: "30.02.2026"})]});
check("S3 v1 geçersiz tarih reddedilir", /reçete tarihi geçersiz: "30\.02\.2026"/.test(app.statusText()), true);
check("S3 v1 hata: veri değişmedi", [snap(app).store, snap(app).list], [before.store, before.list]);
app.close();

// 7) Çok kayıtlı yedekte tek bozuk alan: hiçbir kayıt yazılmaz (atomik, yarım yükleme yok).
app = await newApp();
before = snap(app);
await restoreInto(app, {...baseV2, medicines: [
  medicine({id: "a1", name: "Sağlam 1"}),
  medicine({id: "a2", name: "Bozuk", prescriptionDate: "31.11.2026"}),
  medicine({id: "a3", name: "Sağlam 2"})
]});
check("S3 ikinci kayıt bozuksa hata", /2\. kaydın reçete tarihi geçersiz/.test(app.statusText()), true);
check("S3 yarım yükleme yok", [snap(app).store, snap(app).list], [before.store, before.list]);

// 8) Depolama hatası: alan doğrulaması geçse bile atomik geri alma çalışır.
const s3Proto = Object.getPrototypeOf(app.window.localStorage);
const s3SetItem = s3Proto.setItem;
let s3WriteFailed = false;
s3Proto.setItem = function (key, value) {
  if (key === REMINDER_STORE && !s3WriteFailed && value !== before.reminders) {
    s3WriteFailed = true;
    throw new Error("kota dolu");
  }
  return s3SetItem.call(this, key, value);
};
await restoreInto(app, {...baseV2, medicines: [medicine({id: "a1", name: "Yeni İlaç"})]});
s3Proto.setItem = s3SetItem;
check("S3 depolama hatası: önceki veri korunur", [snap(app).store, snap(app).list], [before.store, before.list]);
check("S3 depolama hatası: kullanıcıya bildirilir", /depolama hatası/.test(app.statusText()), true);
app.close();

// 9) S1 (stok yeniden tabanlama) ve S2 (kırpma yok) bu doğrulamayla birlikte korunur.
app = await newApp();
await restoreInto(app, {...baseV2, reminders: [S3_REMINDER],
  medicines: [medicine({id: "mm1", name: "Eşleşen İlaç", stock: 40, dailyUse: 2,
    stockUpdatedAt: "2026-09-01", stockDoses: {"2026-09-01": 2}, prescriptionDate: "20.12.2026"})],
  doseLog: doseLogOf(600)});
check("S3 regresyon: S1 stok işareti geri yükleme gününe taşınır",
  [app.saved()[0].stock, app.saved()[0].stockUpdatedAt, app.saved()[0].stockDoses], [40, "2026-12-25", {}]);
check("S3 regresyon: S2 kırpma yok (600 kayıt)", logKeysOf(app), 600);
check("S3 regresyon: bellek tazelenir (hatırlatıcı sayacı)",
  app.document.getElementById("reminderCount").textContent, "1 hatırlatıcı");
app.close();

// ---------------------------------------------------------------------------
// Faz 4 / #129 S4 — Issue #137: bölüm bazlı değişiklik önizlemesi ve onay.
// Önceki davranış: onay yalnız ilaç sayısını söylüyordu; `reminders: []` cihazdaki
// hatırlatıcıları siliyor, alan hiç yoksa cihazdaki veri kalıyordu — hangisi olacağı
// kullanıcıya söylenmiyordu.
// ---------------------------------------------------------------------------
const s4Reminder = {id: "dr1", kind: "medicine", medicineId: "dm1", repeat: "daily", time: "08:00",
  startDate: "2026-12-01", endDate: "", enabled: true, createdAt: Date.UTC(2026, 11, 1)};
const s4Log = {"dr1|2026-12-20T08:00": {state: "taken"}, "dr1|2026-12-21T08:00": {state: "skipped"}};
const s4Notes = {"dr1|2026-12-20T08:00": {note: "not", reason: "unuttum", at: ""}};
const s4App = async () => {
  const target = createApp({when: [2026, 12, 24, 12, 0],
    records: [medicine({id: "dm1", name: "Mevcut İlaç"})],
    storage: {[REMINDER_STORE]: [s4Reminder], [LOG_STORE]: s4Log, [DOSE_NOTE_STORE]: s4Notes}});
  await tick();
  return target;
};
const s4Capture = (target, decision = true) => {
  const prompts = [];
  target.window.confirm = message => { prompts.push(message); return decision; };
  return prompts;
};
const s4Store = (target, key) => target.window.localStorage.getItem(key);

// 1) v1 yedeği: yalnız ilaç listesi; diğer bölümler cihazda kalır ve bu açıkça yazılır.
app = await s4App();
let s4Prompts = s4Capture(app);
await restoreInto(app, {format: "ilac-takip-backup", version: 1, app: "İlaç Takip",
  medicines: [medicine({id: "v1m", name: "v1 İlaç"})]});
check("S4 v1: onayda bölüm bazlı önizleme", [
  /Yedekten geri yükleme önizlemesi:/.test(s4Prompts[0]),
  /• İlaç listesi: yedekte 1 kayıt — cihazdaki 1 kayıt değiştirilecek/.test(s4Prompts[0]),
  /• Hatırlatıcılar: yedekte yok — cihazdaki 1 kayıt olduğu gibi kalacak/.test(s4Prompts[0]),
  /• Doz geçmişi: yedekte yok — cihazdaki 2 kayıt olduğu gibi kalacak/.test(s4Prompts[0]),
  /• Doz notları: yedekte yok — cihazdaki 1 kayıt olduğu gibi kalacak/.test(s4Prompts[0]),
  /• Tercihler: yedekte yok — cihazdaki ayarlar olduğu gibi kalacak/.test(s4Prompts[0]),
  /Sürüm 1 yedeği: yalnızca ilaç listesi içerir/.test(s4Prompts[0])
], [true, true, true, true, true, true, true]);
check("S4 v1: cihazdaki hatırlatıcı/geçmiş/not korunur",
  [s4Store(app, REMINDER_STORE), s4Store(app, LOG_STORE), s4Store(app, DOSE_NOTE_STORE)],
  [JSON.stringify([s4Reminder]), JSON.stringify(s4Log), JSON.stringify(s4Notes)]);
check("S4 v1: ilaçlar yedekten geldi", app.saved().map(m => m.name), ["v1 İlaç"]);
app.close();

// 2) v2 yedeğinde alan YOK: bölüm cihazda kalır (eksik alan = boş bölüm değil).
app = await s4App();
s4Prompts = s4Capture(app);
await restoreInto(app, {format: "ilac-takip-backup", version: 2, app: "İlaç Takip",
  medicines: [medicine({id: "nm", name: "Yeni İlaç"})]});
check("S4 v2 eksik alan: onay 'yedekte yok' der", [
  /• Hatırlatıcılar: yedekte yok/.test(s4Prompts[0]),
  /• Doz geçmişi: yedekte yok/.test(s4Prompts[0]),
  /• Doz notları: yedekte yok/.test(s4Prompts[0]),
  /• Liste sırası: değişmeyecek/.test(s4Prompts[0])
], [true, true, true, true]);
check("S4 v2 eksik alan: cihaz verisi korunur",
  [s4Store(app, REMINDER_STORE), s4Store(app, LOG_STORE), s4Store(app, DOSE_NOTE_STORE)],
  [JSON.stringify([s4Reminder]), JSON.stringify(s4Log), JSON.stringify(s4Notes)]);
app.close();

// 3) v2 yedeğinde bölüm AÇIKÇA BOŞ: cihaz verisi silinir ve bu önceden bildirilir.
app = await s4App();
s4Prompts = s4Capture(app);
await restoreInto(app, {...baseV2, medicines: [medicine({id: "nm", name: "Yeni İlaç"})],
  reminders: [], doseLog: {}, doseNotes: {}});
check("S4 v2 açıkça boş: onay 'silinecek' der", [
  /• Hatırlatıcılar: yedekte açıkça boş — cihazdaki 1 kayıt silinecek/.test(s4Prompts[0]),
  /• Doz geçmişi: yedekte açıkça boş — cihazdaki 2 kayıt silinecek/.test(s4Prompts[0]),
  /• Doz notları: yedekte açıkça boş — cihazdaki 1 kayıt silinecek/.test(s4Prompts[0]),
  /• Tercihler: yedekte açıkça boş — cihazdaki ayarlar değişmeyecek/.test(s4Prompts[0])
], [true, true, true, true]);
check("S4 v2 açıkça boş: bölümler gerçekten boşaltıldı",
  [s4Store(app, REMINDER_STORE), s4Store(app, LOG_STORE), s4Store(app, DOSE_NOTE_STORE)],
  ["[]", "{}", "{}"]);
app.close();

// 4) v2 yedeğinde DOLU bölüm: cihaz verisinin yerini alır, sayılar onayda yazar.
app = await s4App();
s4Prompts = s4Capture(app);
const s4NewReminder = {id: "nr1", kind: "medicine", medicineId: "nm1", repeat: "daily", time: "09:00",
  startDate: "2026-12-01", endDate: "", enabled: true, createdAt: Date.UTC(2026, 11, 2)};
await restoreInto(app, {...baseV2, medicines: [medicine({id: "nm1", name: "Yeni İlaç"})],
  reminders: [s4NewReminder],
  doseLog: {"nr1|2026-12-22T09:00": {state: "taken", name: "Yeni İlaç", medicineId: "nm1"}},
  doseNotes: {"nr1|2026-12-22T09:00": {note: "yeni not", at: ""}}});
check("S4 v2 dolu bölüm: onay sayıları gerçek yazmayla aynı", [
  /• Hatırlatıcılar: yedekte 1 kayıt — cihazdaki 1 kayıt değiştirilecek/.test(s4Prompts[0]),
  /• Doz geçmişi: yedekte 1 kayıt — cihazdaki 2 kayıt değiştirilecek/.test(s4Prompts[0]),
  /• Doz notları: yedekte 1 kayıt — cihazdaki 1 kayıt değiştirilecek/.test(s4Prompts[0])
], [true, true, true]);
check("S4 v2 dolu bölüm: depoda yedekteki kayıtlar var", [
  JSON.parse(s4Store(app, REMINDER_STORE)).map(item => item.id),
  Object.keys(JSON.parse(s4Store(app, LOG_STORE))),
  Object.keys(JSON.parse(s4Store(app, DOSE_NOTE_STORE)))
], [["nr1"], ["nr1|2026-12-22T09:00"], ["nr1|2026-12-22T09:00"]]);
app.close();

// 5) Onay iptal edilirse hiçbir anahtar değişmez.
app = await s4App();
s4Prompts = s4Capture(app, false);
let s4Before = {
  store: s4Store(app, STORE), reminders: s4Store(app, REMINDER_STORE),
  log: s4Store(app, LOG_STORE), notes: s4Store(app, DOSE_NOTE_STORE), list: app.listText()
};
await restoreInto(app, {...baseV2, medicines: [medicine({id: "nm1", name: "Yeni İlaç"})],
  reminders: [], doseLog: {}, doseNotes: {}});
check("S4 iptal: hiçbir anahtar değişmedi", {
  store: s4Store(app, STORE), reminders: s4Store(app, REMINDER_STORE),
  log: s4Store(app, LOG_STORE), notes: s4Store(app, DOSE_NOTE_STORE), list: app.listText()
}, s4Before);
check("S4 iptal: onay yine gösterildi", s4Prompts.length, 1);
app.close();

// 6) S3 ayıklamaları ve eşleşmeyen kayıtlar önizlemede yer alır; yazma da buna uyar.
app = await s4App();
s4Prompts = s4Capture(app);
await restoreInto(app, {...baseV2, medicines: [medicine({id: "dm1", name: "Mevcut İlaç"})],
  reminders: [s4Reminder],
  doseLog: {"dr1|2026-12-20T08:00": {state: "taken"}, "dr1|2026-02-31T08:00": {state: "taken"},
    "yabanci|2026-12-20T08:00": {state: "taken"}}});
check("S4 önizlemede S3 sayıları", [
  /• Doz geçmişi: yedekte 3 kayıt \(doğrulama sonrası 2 kayıt yazılacak\) — cihazdaki 2 kayıt değiştirilecek/.test(s4Prompts[0]),
  /1 doz kaydı geçersiz olduğu için alınmadı \(1 okunamayan tarih\)/.test(s4Prompts[0]),
  /1 doz kaydı eşleşen bir hatırlatıcıya ait değil/.test(s4Prompts[0])
], [true, true, true]);
check("S4 önizleme = gerçek yazma (2 kayıt)", logKeysOf(app), 2);
app.close();

// 7) Depolama hatası: bölüm planı doğru olsa da atomik geri alma çalışır.
app = await s4App();
s4Prompts = s4Capture(app);
s4Before = {store: s4Store(app, STORE), reminders: s4Store(app, REMINDER_STORE),
  log: s4Store(app, LOG_STORE), notes: s4Store(app, DOSE_NOTE_STORE)};
const s4Proto = Object.getPrototypeOf(app.window.localStorage);
const s4SetItem = s4Proto.setItem;
let s4WriteFailed = false;
s4Proto.setItem = function (key, value) {
  if (key === REMINDER_STORE && !s4WriteFailed && value !== s4Before.reminders) {
    s4WriteFailed = true;
    throw new Error("kota dolu");
  }
  return s4SetItem.call(this, key, value);
};
await restoreInto(app, {...baseV2, medicines: [medicine({id: "nm1", name: "Yeni İlaç"})],
  reminders: [], doseLog: {}, doseNotes: {}});
s4Proto.setItem = s4SetItem;
check("S4 depolama hatası: tüm bölümler geri alındı", {
  store: s4Store(app, STORE), reminders: s4Store(app, REMINDER_STORE),
  log: s4Store(app, LOG_STORE), notes: s4Store(app, DOSE_NOTE_STORE)
}, s4Before);
check("S4 depolama hatası: kullanıcıya bildirilir", /depolama hatası/.test(app.statusText()), true);
app.close();

// 8) S1/S2/S3 regresyonları bu akışta da geçerli.
app = createApp({when: [2026, 12, 24, 12, 0], records: []});
await tick();
s4Prompts = s4Capture(app);
await restoreInto(app, {...baseV2, reminders: [R8],
  medicines: [medicine({id: "m8", name: "Taze İlaç", stock: 40, dailyUse: 2,
    stockUpdatedAt: "2026-09-01", stockDoses: {"2026-09-01": 2}})],
  doseLog: doseLogOf(600)});
check("S4 regresyon: S1 stok işareti taşındı",
  [app.saved()[0].stock, app.saved()[0].stockUpdatedAt, app.saved()[0].stockDoses], [40, "2026-12-25", {}]);
check("S4 regresyon: S2 kırpma yok", logKeysOf(app), 600);
check("S4 regresyon: S3 eşleşen kayıtlar için uyarı yok",
  /eşleşen bir hatırlatıcıya ait değil/.test(s4Prompts[0]), false);
check("S4 regresyon: önizleme sayısı gerçek yazmayla aynı",
  /• Doz geçmişi: yedekte 600 kayıt — cihazdaki 0 kayıt değiştirilecek/.test(s4Prompts[0]), true);
app.close();

// ---------------------------------------------------------------------------
// Faz 4 / #129 S5 — Issue #139: dosyadan geri yüklemeden önce otomatik tam kopya.
// Önceki davranış: dosya geri yüklemesi hiç kopya almıyordu; yanlış yedek seçen
// kullanıcı o anki verisini kurtaramıyordu.
// ---------------------------------------------------------------------------
const s5Reminder = {id: "pr1", kind: "medicine", medicineId: "pm1", repeat: "daily", time: "08:00",
  startDate: "2026-12-01", endDate: "", enabled: true, createdAt: Date.UTC(2026, 11, 1)};
const s5Log = {"pr1|2026-12-20T08:00": {state: "taken"}, "pr1|2026-12-21T08:00": {state: "skipped"}};
const s5Notes = {"pr1|2026-12-20T08:00": {note: "cihaz notu", reason: "unuttum", at: ""}};
const s5Device = () => createApp({when: [2026, 12, 24, 12, 0],
  records: [medicine({id: "pm1", name: "Cihaz İlacı"})],
  storage: {[REMINDER_STORE]: [s5Reminder], [LOG_STORE]: s5Log, [DOSE_NOTE_STORE]: s5Notes}});
const s5State = target => ({
  store: target.window.localStorage.getItem(STORE),
  reminders: target.window.localStorage.getItem(REMINDER_STORE),
  log: target.window.localStorage.getItem(LOG_STORE),
  notes: target.window.localStorage.getItem(DOSE_NOTE_STORE),
  snapshots: target.window.localStorage.getItem(SNAPSHOT_STORE)
});

// 1) Kabul edilen geri yüklemeden ÖNCE tam kopya alınır ve eski verinin aynısıdır.
app = s5Device();
await tick();
const s5Seeded = app.snapshots().length;
await restoreInto(app, {...baseV2, medicines: [medicine({id: "nm1", name: "Yeni İlaç"})],
  reminders: [], doseLog: {}, doseNotes: {}});
let s5Snaps = app.snapshots();
const s5Guard = s5Snaps[s5Snaps.length - 1];
check("S5 kopya eklendi", s5Snaps.length, s5Seeded + 1);
check("S5 kopya şeması ve türü", [s5Guard.schema, s5Guard.kind], [2, "restore"]);
check("S5 kopya önceki ilaçları taşır", s5Guard.medicines.map(m => m.name), ["Cihaz İlacı"]);
check("S5 kopya tüm bölümleri taşır", [
  s5Guard.reminders.map(item => item.id),
  Object.keys(s5Guard.doseLog),
  Object.keys(s5Guard.doseNotes),
  typeof s5Guard.preferences,
  s5Guard.view && Object.prototype.hasOwnProperty.call(s5Guard.view, "sortKey")
], [["pr1"], Object.keys(s5Log), Object.keys(s5Notes), "object", true]);
check("S5 kopya kilitle ilgili alanları taşımaz",
  Object.prototype.hasOwnProperty.call(s5Guard.preferences, "lockPin"), false);
check("S5 restore gerçekten uygulandı (boş bölümler silindi)",
  [s5State(app).reminders, s5State(app).log, s5State(app).notes], ["[]", "{}", "{}"]);

// 2) Geçmiş listesinde ayırt edilir: etiket + tarih/saat.
app.document.getElementById("openMenu").click();
app.document.getElementById("openSnapshots").click();
await tick(40);
const s5Rows = [...app.document.querySelectorAll("#snapshotList .snapshot-row")];
check("S5 liste etiketi görünür",
  s5Rows.some(row => /Geri yükleme öncesi otomatik kopya/.test(row.textContent)), true);
check("S5 satırında tarih/saat ve bölüm sayıları",
  /(\d{2}\.\d{2}\.\d{4} \d{2}:\d{2})/.test(s5Rows[0].textContent)
  && /1 ilaç, 1 hatırlatıcı, 2 doz kaydı, 1 not/.test(s5Rows[0].textContent), true);
app.close();

// 3) Kullanıcı onayı iptal ederse kopya oluşmaz, hiçbir veri değişmez.
app = s5Device();
await tick();
let s5Before = s5State(app);
app.window.confirm = () => false;
await restoreInto(app, {...baseV2, medicines: [medicine({id: "nm1", name: "Yeni İlaç"})],
  reminders: [], doseLog: {}, doseNotes: {}});
check("S5 iptalde kopya oluşmaz ve veri değişmez", s5State(app), s5Before);
app.close();

// 4) Kopya yazılamazsa geri yükleme başlamaz; tüm veri aynı kalır ve kullanıcı bilgilendirilir.
app = s5Device();
await tick();
s5Before = s5State(app);
const s5Proto = Object.getPrototypeOf(app.window.localStorage);
const s5SetItem = s5Proto.setItem;
s5Proto.setItem = function (key, value) {
  if (key === SNAPSHOT_STORE) throw new Error("kota dolu");
  return s5SetItem.call(this, key, value);
};
await restoreInto(app, {...baseV2, medicines: [medicine({id: "nm1", name: "Yeni İlaç"})],
  reminders: [], doseLog: {}, doseNotes: {}});
s5Proto.setItem = s5SetItem;
check("S5 kopya hatası: açık hata", /Geri yükleme öncesi otomatik kopya oluşturulamadı[\s\S]*hiçbir veri değiştirilmedi/.test(app.statusText()), true);
check("S5 kopya hatası: hiçbir veri değişmedi", s5State(app), s5Before);
check("S5 kopya hatası: yedek girdisi temizlendi", app.document.getElementById("backupFileInput").value, "");
// Hata sonrası normal yükleme yine çalışır.
await restoreInto(app, {...baseV2, medicines: [medicine({id: "nm1", name: "Yeni İlaç"})]});
check("S5 kopya hatası sonrası yükleme çalışır", app.saved().map(m => m.name), ["Yeni İlaç"]);
app.close();

// 5) Kopya başarılı, restore yazımı başarısız: atomik geri alma çalışır, kopya korunur.
app = s5Device();
await tick();
s5Before = s5State(app);
const s5Seeded2 = app.snapshots().length;
const s5Proto2 = Object.getPrototypeOf(app.window.localStorage);
const s5SetItem2 = s5Proto2.setItem;
let s5WriteFailed2 = false;
s5Proto2.setItem = function (key, value) {
  if (key === REMINDER_STORE && !s5WriteFailed2 && value !== s5Before.reminders) {
    s5WriteFailed2 = true;
    throw new Error("kota dolu");
  }
  return s5SetItem2.call(this, key, value);
};
await restoreInto(app, {...baseV2, medicines: [medicine({id: "nm1", name: "Yeni İlaç"})],
  reminders: [], doseLog: {}, doseNotes: {}});
s5Proto2.setItem = s5SetItem2;
check("S5 restore hatası: atomik geri alma",
  [s5State(app).store, s5State(app).reminders, s5State(app).log, s5State(app).notes],
  [s5Before.store, s5Before.reminders, s5Before.log, s5Before.notes]);
check("S5 restore hatası: kullanıcıya bildirilir", /depolama hatası/.test(app.statusText()), true);
s5Snaps = app.snapshots();
check("S5 restore hatası: kopya korunur", [s5Snaps.length, s5Snaps[s5Snaps.length - 1].medicines.map(m => m.name)],
  [s5Seeded2 + 1, ["Cihaz İlacı"]]);
app.close();

// 5b) Dosyadan geri yükleme: ilk yazma başarılı, sonraki yazma başarısız;
 // geri alma da başarısızsa kopya ve kurtarma yolu açıkça bildirilir.
app = s5Device();
await tick();
const s5BeforeRollbackFailure = s5State(app);
const s5ProtoRollback = Object.getPrototypeOf(app.window.localStorage);
const s5SetRollback = s5ProtoRollback.setItem;
let s5TargetWriteFailed = false;
let s5RollbackWriteFailed = false;
s5ProtoRollback.setItem = function (key, value) {
  if (key === REMINDER_STORE && !s5TargetWriteFailed && value !== s5BeforeRollbackFailure.reminders) {
    s5TargetWriteFailed = true;
    throw new Error("hedef yazma hatası");
  }
  if (key === STORE && s5TargetWriteFailed && !s5RollbackWriteFailed && value === s5BeforeRollbackFailure.store) {
    s5RollbackWriteFailed = true;
    throw new Error("geri alma hatası");
  }
  return s5SetRollback.call(this, key, value);
};
await restoreInto(app, {...baseV2, medicines: [medicine({id: "nm1", name: "Yeni İlaç"})],
  reminders: [], doseLog: {}, doseNotes: {}});
s5ProtoRollback.setItem = s5SetRollback;
check("S5 dosya rollback hatası: iki hata da tetiklendi",
  [s5TargetWriteFailed, s5RollbackWriteFailed], [true, true]);
check("S5 dosya rollback hatası: yanlış geri alındı mesajı yok",
  /önceki veriler geri alındı/.test(app.statusText()), false);
check("S5 dosya rollback hatası: ayrı açık uyarı ve kurtarma yolu",
  [/geri alınamadı/.test(app.statusText()), /Yedek Geçmişi/.test(app.statusText()),
    /Geri yükleme öncesi otomatik kopya/.test(app.statusText()), /Geri yükle/.test(app.statusText())],
  [true, true, true, true]);
check("S5 dosya rollback hatası: güvenlik kopyası depoda",
  app.snapshots().some(item => item.kind === "restore" && item.schema === 2), true);
check("S5 dosya rollback hatası: bellek depodaki kısmi duruma eşitlendi",
  app.saved().map(item => item.name), ["Yeni İlaç"]);
app.close();

// 5c) Geçmişten geri yükleme: ilk yazma başarılı, sonraki yazma başarısız;
 // rollback başarılıysa eski depolama durumu korunur.
app = s5Device();
await tick();
const s5HistorySuccessTarget = {
  at: new Date(2026, 11, 19, 10, 0).toISOString(), schema: 2, kind: "manual",
  medicines: [medicine({id: "history-success", name: "Başarılı Rollback Hedefi"})],
  reminders: [], doseLog: {}, doseNotes: {}, preferences: {}, view: {sortKey: "actualEnd"}
};
app.window.localStorage.setItem(SNAPSHOT_STORE,
  JSON.stringify([...app.snapshots(), s5HistorySuccessTarget]));
app.document.getElementById("openMenu").click();
app.document.getElementById("openSnapshots").click();
await tick(40);
const s5HistorySuccessRows = [...app.document.querySelectorAll("#snapshotList .snapshot-row")];
const s5HistorySuccessRow = s5HistorySuccessRows[0];
const s5HistorySuccessBefore = s5State(app);
const s5HistorySuccessProto = Object.getPrototypeOf(app.window.localStorage);
const s5HistorySuccessSet = s5HistorySuccessProto.setItem;
let s5HistorySuccessFailed = false;
s5HistorySuccessProto.setItem = function (key, value) {
  if (key === REMINDER_STORE && !s5HistorySuccessFailed && value !== s5HistorySuccessBefore.reminders) {
    s5HistorySuccessFailed = true;
    throw new Error("hedef yazma hatası");
  }
  return s5HistorySuccessSet.call(this, key, value);
};
s5HistorySuccessRow.querySelector("button").click();
await tick(60);
s5HistorySuccessProto.setItem = s5HistorySuccessSet;
check("S5 geçmiş rollback başarılı: ilk yazma sonrası sonraki yazma hata verdi", s5HistorySuccessFailed, true);
check("S5 geçmiş rollback başarılı: önceki depolama aynen korundu", {
  store: s5State(app).store, reminders: s5State(app).reminders,
  log: s5State(app).log, notes: s5State(app).notes
}, {
  store: s5HistorySuccessBefore.store, reminders: s5HistorySuccessBefore.reminders,
  log: s5HistorySuccessBefore.log, notes: s5HistorySuccessBefore.notes
});
check("S5 geçmiş rollback başarılı: eski hata davranışı korundu",
  /Yedek geri yüklenemedi:/.test(app.statusText()), true);
app.close();

// 5c) Geçmişten geri yükleme: aynı iki aşamalı hata ve güvenlik kopyası kontrolü.
app = s5Device();
await tick();
const s5HistoryTarget = {
  at: new Date(2026, 11, 19, 10, 0).toISOString(), schema: 2, kind: "manual",
  medicines: [medicine({id: "history-new", name: "Geçmiş Hedef"})],
  reminders: [], doseLog: {}, doseNotes: {}, preferences: {}, view: {sortKey: "actualEnd"}
};
app.window.localStorage.setItem(SNAPSHOT_STORE,
  JSON.stringify([...app.snapshots(), s5HistoryTarget]));
app.document.getElementById("openMenu").click();
app.document.getElementById("openSnapshots").click();
await tick(40);
const s5HistoryRows = [...app.document.querySelectorAll("#snapshotList .snapshot-row")];
const s5HistoryRow = s5HistoryRows[0];
if (!s5HistoryRow) throw new Error("S5 geçmiş hedef kopyası bulunamadı");
const s5HistoryBefore = s5State(app);
const s5HistoryProto = Object.getPrototypeOf(app.window.localStorage);
const s5HistorySet = s5HistoryProto.setItem;
let s5HistoryTargetFailed = false;
let s5HistoryRollbackFailed = false;
s5HistoryProto.setItem = function (key, value) {
  if (key === REMINDER_STORE && !s5HistoryTargetFailed && value !== s5HistoryBefore.reminders) {
    s5HistoryTargetFailed = true;
    throw new Error("hedef yazma hatası");
  }
  if (key === STORE && s5HistoryTargetFailed && !s5HistoryRollbackFailed && value === s5HistoryBefore.store) {
    s5HistoryRollbackFailed = true;
    throw new Error("geri alma hatası");
  }
  return s5HistorySet.call(this, key, value);
};
s5HistoryRow.querySelector("button").click();
await tick(60);
s5HistoryProto.setItem = s5HistorySet;
check("S5 geçmiş rollback hatası: iki hata da tetiklendi",
  [s5HistoryTargetFailed, s5HistoryRollbackFailed], [true, true]);
check("S5 geçmiş rollback hatası: yanlış geri alındı mesajı yok",
  /önceki veriler geri alındı/.test(app.statusText()), false);
check("S5 geçmiş rollback hatası: ayrı açık uyarı ve kurtarma yolu",
  [/geri alınamadı/.test(app.statusText()), /Yedek Geçmişi/.test(app.statusText()),
    /Geri yükleme öncesi otomatik kopya/.test(app.statusText()), /Geri yükle/.test(app.statusText())],
  [true, true, true, true]);
check("S5 geçmiş rollback hatası: güvenlik kopyası depoda",
  app.snapshots().some(item => item.kind === "restore" && item.schema === 2), true);
check("S5 geçmiş rollback hatası: bellek depodaki kısmi duruma eşitlendi",
  app.saved().map(item => item.name), ["Geçmiş Hedef"]);
app.close();

// 6) Geri yükleme öncesi kopya, gerçekten önceki hâle döndürür (tam kapsam).
app = s5Device();
await tick();
s5Before = s5State(app);
await restoreInto(app, {...baseV2, medicines: [medicine({id: "nm1", name: "Yeni İlaç"})],
  reminders: [], doseLog: {}, doseNotes: {}});
app.document.getElementById("openMenu").click();
app.document.getElementById("openSnapshots").click();
await tick(40);
app.document.querySelector("#snapshotList .snapshot-row button").click();
await tick(60);
check("S5 kopyadan geri dönüş: ilaçlar", app.saved().map(m => m.name), ["Cihaz İlacı"]);
check("S5 kopyadan geri dönüş: hatırlatıcı/geçmiş/not",
  [JSON.parse(s5State(app).reminders).map(item => [item.id, item.time, item.medicineId]),
    s5State(app).log, s5State(app).notes],
  [[["pr1", "08:00", "pm1"]], s5Before.log, s5Before.notes]);
app.close();

// 7) Eski (şema 1) kopyalar okunur ve yalnız ilaçları geri yükler.
const legacySnapshots = [{at: new Date(2026, 11, 20, 10, 0).toISOString(),
  medicines: [medicine({id: "lm1", name: "Eski Kopya İlacı"})]}];
app = createApp({when: [2026, 12, 24, 12, 0], records: [medicine()],
  storage: {[SNAPSHOT_STORE]: legacySnapshots, [REMINDER_STORE]: [s5Reminder], [LOG_STORE]: s5Log}});
await tick();
app.document.getElementById("openMenu").click();
app.document.getElementById("openSnapshots").click();
await tick(40);
const s5LegacyRows = [...app.document.querySelectorAll("#snapshotList .snapshot-row")];
const s5LegacyRow = s5LegacyRows[s5LegacyRows.length - 1];
check("S5 eski kopya listede bölüm sayısı yazmaz",
  /1 ilaç/.test(s5LegacyRow.textContent) && !/hatırlatıcı/.test(s5LegacyRow.textContent), true);
s5LegacyRow.querySelector("button").click();
await tick(60);
check("S5 eski kopya yalnız ilaçları geri yükler",
  [app.saved().map(m => m.name), s5State(app).log], [["Eski Kopya İlacı"], JSON.stringify(s5Log)]);
app.close();

// 8) Budama: geri yükleme kopyası sessizce silinmez, sabitlenmiş kopyalar korunur.
const s5SeededList = Array.from({length: 12}, (_, index) => ({
  at: new Date(2026, 11, index + 1, 10, 0).toISOString(),
  medicines: [medicine({id: "k" + index, name: "Kopya " + (index + 1)})],
  pinned: index === 11
}));
app = createApp({when: [2026, 12, 24, 12, 0], records: [medicine()],
  storage: {[SNAPSHOT_STORE]: s5SeededList, [REMINDER_STORE]: [s5Reminder]}});
await tick();
await restoreInto(app, {...baseV2, medicines: [medicine({id: "nm1", name: "Yeni İlaç"})]});
s5Snaps = app.snapshots();
check("S5 budama: liste sınırı korunur", s5Snaps.length <= 10, true);
check("S5 budama: geri yükleme kopyası duruyor",
  s5Snaps.some(item => item.kind === "restore" && item.schema === 2), true);
check("S5 budama: sabitlenmiş kopya korunur",
  s5Snaps.some(item => item.pinned && item.medicines[0].name === "Kopya 12"), true);
check("S5 budama: en eski otomatik kopya düştü",
  s5Snaps.some(item => item.medicines[0].name === "Kopya 1"), false);
app.close();

// 9) Aynı içerik tekrar tekrar yüklenirse her seferinde kopya alınır (tekrar atlaması yok).
app = s5Device();
await tick();
const s5Seeded3 = app.snapshots().length;
const samePayload = {...baseV2, medicines: [medicine({id: "nm1", name: "Aynı İlaç"})]};
await restoreInto(app, samePayload);
await restoreInto(app, samePayload);
s5Snaps = app.snapshots();
check("S5 tekrar yüklemede kopya atlanmaz",
  [s5Snaps.length, s5Snaps.slice(-2).every(item => item.kind === "restore")],
  [s5Seeded3 + 2, true]);
check("S5 ikinci kopya da önceki durumu taşır",
  s5Snaps[s5Snaps.length - 1].medicines.map(m => m.name), ["Aynı İlaç"]);
app.close();

// 10) S1–S4 regresyonları bu akışta da geçerli.
app = createApp({when: [2026, 12, 24, 12, 0], records: []});
await tick();
const s5Prompts = [];
app.window.confirm = message => { s5Prompts.push(message); return true; };
await restoreInto(app, {...baseV2, reminders: [R8],
  medicines: [medicine({id: "m8", name: "Taze İlaç", stock: 40, dailyUse: 2,
    stockUpdatedAt: "2026-09-01", stockDoses: {"2026-09-01": 2}})],
  doseLog: doseLogOf(600)});
check("S5 regresyon: S4 önizlemesi gösterilir",
  /Yedekten geri yükleme önizlemesi:/.test(s5Prompts[0]), true);
check("S5 regresyon: S1 stok işareti taşındı",
  [app.saved()[0].stock, app.saved()[0].stockUpdatedAt], [40, "2026-12-25"]);
check("S5 regresyon: S2 kırpma yok", logKeysOf(app), 600);
check("S5 regresyon: S3 eşleşmeyen uyarısı yok",
  /eşleşen bir hatırlatıcıya ait değil/.test(app.statusText()), false);
check("S5 regresyon: kopya tam veriyi taşır",
  Object.keys(app.snapshots().slice(-1)[0].doseLog).length, 0);
app.close();

// 11) Geçmiş listesinden şema 2 kopyası geri yüklenirken de TAM kopya alınır: bu yol da
// dört anahtarı birden değiştirdiği için yalnız ilaçları saklayan kopya yetersizdi.
const s5FullCopy = {at: new Date(2026, 11, 22, 9, 30).toISOString(), schema: 2, kind: "restore",
  medicines: [medicine({id: "old2", name: "Eski Tam Kopya"})],
  reminders: [], doseLog: {}, doseNotes: {}, preferences: {}, view: {}};
app = createApp({when: [2026, 12, 24, 12, 0], records: [medicine({id: "pm1", name: "Cihaz İlacı"})],
  storage: {[REMINDER_STORE]: [s5Reminder], [LOG_STORE]: s5Log, [DOSE_NOTE_STORE]: s5Notes,
    [SNAPSHOT_STORE]: [s5FullCopy]}});
await tick();
app.document.getElementById("openMenu").click();
app.document.getElementById("openSnapshots").click();
await tick(40);
const s5FullRows = [...app.document.querySelectorAll("#snapshotList .snapshot-row")];
s5FullRows[s5FullRows.length - 1].querySelector("button").click();
await tick(60);
s5Snaps = app.snapshots();
const s5Rollback = s5Snaps[s5Snaps.length - 1];
check("S5 geçmişten geri yüklemede tam kopya alınır",
  [s5Rollback.kind, s5Rollback.schema, s5Rollback.medicines.map(m => m.name)], ["restore", 2, ["Cihaz İlacı"]]);
check("S5 tam kopya önceki tüm bölümleri taşır",
  [s5Rollback.reminders.map(item => item.id), Object.keys(s5Rollback.doseLog), Object.keys(s5Rollback.doseNotes)],
  [["pr1"], Object.keys(s5Log), Object.keys(s5Notes)]);
check("S5 geçmişten geri yükleme kopyayı uyguladı",
  [app.saved().map(m => m.name), s5State(app).reminders, s5State(app).log],
  [["Eski Tam Kopya"], "[]", "{}"]);
app.close();

// 12) Bozuk/eksik şema 2 kopyası hiçbir anahtarı değiştirmez ve kullanıcıya bildirilir.
const s5Broken = {at: new Date(2026, 11, 21, 9, 0).toISOString(), schema: 2, kind: "restore",
  medicines: [medicine({id: "b1", name: "Bozuk Kopya"})], reminders: {}, doseLog: {}, doseNotes: {}};
app = createApp({when: [2026, 12, 24, 12, 0], records: [medicine({id: "pm1", name: "Cihaz İlacı"})],
  storage: {[REMINDER_STORE]: [s5Reminder], [LOG_STORE]: s5Log, [DOSE_NOTE_STORE]: s5Notes,
    [SNAPSHOT_STORE]: [s5Broken]}});
await tick();
const s5BeforeBroken = s5State(app);
app.document.getElementById("openMenu").click();
app.document.getElementById("openSnapshots").click();
await tick(40);
const s5BrokenRows = [...app.document.querySelectorAll("#snapshotList .snapshot-row")];
check("S5 bozuk kopya satırı sayı uydurmaz",
  /0 hatırlatıcı/.test(s5BrokenRows[s5BrokenRows.length - 1].textContent), true);
s5BrokenRows[s5BrokenRows.length - 1].querySelector("button").click();
await tick(40);
check("S5 bozuk kopya veriyi değiştirmez", s5State(app), s5BeforeBroken);
check("S5 bozuk kopya bildirilir", /bozuk/.test(app.statusText()), true);
app.close();

// 13) Kopyadan tercihler ve liste sırası da geri gelir (görünüm ayarları).
const s5PrefCopy = {at: new Date(2026, 11, 23, 8, 15).toISOString(), schema: 2, kind: "restore",
  medicines: [medicine({id: "p1", name: "Tercih Kopyası"})], reminders: [], doseLog: {}, doseNotes: {},
  preferences: {theme: "dark", daysBefore: 5}, view: {sortKey: "actualEnd"}};
app = createApp({when: [2026, 12, 24, 12, 0], records: [medicine({id: "pm1", name: "Cihaz İlacı"})],
  storage: {[SNAPSHOT_STORE]: [s5PrefCopy]}});
await tick();
app.document.getElementById("openMenu").click();
app.document.getElementById("openSnapshots").click();
await tick(40);
const s5PrefRows = [...app.document.querySelectorAll("#snapshotList .snapshot-row")];
s5PrefRows[s5PrefRows.length - 1].querySelector("button").click();
await tick(60);
const s5RestoredSettings = JSON.parse(app.window.localStorage.getItem(SETTINGS_STORE));
check("S5 kopyadan tercihler geri yüklendi",
  [s5RestoredSettings.theme, s5RestoredSettings.daysBefore,
    app.document.documentElement.dataset.theme], ["dark", 5, "dark"]);
check("S5 kopyadan liste sırası geri yüklendi",
  app.window.localStorage.getItem(SORT_STORE), "actualEnd");
app.close();

// --- S5 inceleme: tercih/sıra yazımı da atomik kümenin içinde mi? -----------
// Geçmiş listesinden geri yüklemede altı anahtar (4 veri + tercihler + liste sırası) TEK
// atomik blokta yazılmalı; ikinci bir yazma turu olmamalı.
const s5Keys = [STORE, REMINDER_STORE, LOG_STORE, NOTE_STORE, SETTINGS_STORE, SORT_STORE];
const s5FullState = target => ({
  store: target.window.localStorage.getItem(STORE),
  reminders: target.window.localStorage.getItem(REMINDER_STORE),
  log: target.window.localStorage.getItem(LOG_STORE),
  notes: target.window.localStorage.getItem(NOTE_STORE),
  settings: target.window.localStorage.getItem(SETTINGS_STORE),
  sort: target.window.localStorage.getItem(SORT_STORE)
});
// Kopya, cihaza bağlı güvenlik alanlarını da taşımaya çalışır: bunlar cihazda kalmalı.
const s5AtomicCopy = {at: new Date(2026, 11, 23, 9, 45).toISOString(), schema: 2, kind: "restore",
  medicines: [medicine({id: "a1", name: "Atomik Kopya"})], reminders: [], doseLog: {}, doseNotes: {},
  preferences: {theme: "dark", daysBefore: 5, lockPin: "kopyadan-gelen", bioId: "kopya-bio",
    lockEnabled: true}, view: {sortKey: "prescriptionDate"}};
const s5AtomicDevice = () => createApp({when: [2026, 12, 24, 12, 0],
  records: [medicine({id: "pm1", name: "Cihaz İlacı"})],
  storage: {[REMINDER_STORE]: [s5Reminder], [LOG_STORE]: s5Log, [DOSE_NOTE_STORE]: s5Notes,
    [SETTINGS_STORE]: {theme: "light", lockPin: "e135dcd0c630d21a", bioId: "AQIDBA"},
    [SNAPSHOT_STORE]: [s5AtomicCopy]}});
const s5ClickOldest = async target => {
  target.document.getElementById("openMenu").click();
  target.document.getElementById("openSnapshots").click();
  await tick(40);
  const rows = [...target.document.querySelectorAll("#snapshotList .snapshot-row")];
  rows[rows.length - 1].querySelector("button").click();
  await tick(60);
};

// 14) Başarılı geri yükleme: altı anahtar tek blokta, her anahtar bir kez.
app = s5AtomicDevice();
await tick();
const s5Writes = [];
const s5ProtoA = Object.getPrototypeOf(app.window.localStorage);
const s5SetItemA = s5ProtoA.setItem;
s5ProtoA.setItem = function (key, value) { s5Writes.push(key); return s5SetItemA.call(this, key, value); };
await s5ClickOldest(app);
s5ProtoA.setItem = s5SetItemA;
check("S5 atomik blok: altı anahtar sırayla ve bitişik",
  s5Writes.filter(key => s5Keys.includes(key)), s5Keys);
check("S5 atomik blok: tercih ve sıra anahtarı bir kez yazılır",
  [s5Writes.filter(key => key === SETTINGS_STORE).length, s5Writes.filter(key => key === SORT_STORE).length],
  [1, 1]);
check("S5 atomik blok: tercih ve sıra uygulandı",
  [JSON.parse(app.window.localStorage.getItem(SETTINGS_STORE)).theme,
    app.window.localStorage.getItem(SORT_STORE), app.document.documentElement.dataset.theme],
  ["dark", "prescriptionDate", "dark"]);
const s5AtomicSettings = JSON.parse(app.window.localStorage.getItem(SETTINGS_STORE));
check("S5 atomik blok: kilit/biyometri cihazda kalır, kopyadan gelmez",
  [s5AtomicSettings.lockPin, s5AtomicSettings.bioId, s5AtomicSettings.lockEnabled],
  ["e135dcd0c630d21a", "AQIDBA", false]);
app.close();

// 15) Tercih yazımı kota hatası: hiçbir bölüm kısmen değişmez.
app = s5AtomicDevice();
await tick();
const s5BeforePrefFail = s5FullState(app);
const s5ProtoB = Object.getPrototypeOf(app.window.localStorage);
const s5SetItemB = s5ProtoB.setItem;
let s5PrefWriteFailed = false;
s5ProtoB.setItem = function (key, value) {
  if (key === SETTINGS_STORE && !s5PrefWriteFailed && value !== s5BeforePrefFail.settings) {
    s5PrefWriteFailed = true;
    throw new Error("kota dolu");
  }
  return s5SetItemB.call(this, key, value);
};
await s5ClickOldest(app);
s5ProtoB.setItem = s5SetItemB;
check("S5 tercih hatası: hiçbir bölüm değişmez", s5FullState(app), s5BeforePrefFail);
check("S5 tercih hatası: kullanıcı bilgilendirilir", /geri yüklenemedi: kota dolu/.test(app.statusText()), true);
check("S5 tercih hatası: ekran eski veriyi gösterir",
  [app.saved().map(m => m.name), /Atomik Kopya/.test(app.listText())],
  [["Cihaz İlacı"], false]);
app.close();

// 16) Liste sırası yazımı kota hatası: dört veri anahtarı da geri alınır.
app = s5AtomicDevice();
await tick();
const s5BeforeSortFail = s5FullState(app);
const s5ProtoC = Object.getPrototypeOf(app.window.localStorage);
const s5SetItemC = s5ProtoC.setItem;
s5ProtoC.setItem = function (key, value) {
  if (key === SORT_STORE) throw new Error("kota dolu");
  return s5SetItemC.call(this, key, value);
};
await s5ClickOldest(app);
s5ProtoC.setItem = s5SetItemC;
check("S5 sıra hatası: hiçbir bölüm değişmez", s5FullState(app), s5BeforeSortFail);
check("S5 sıra hatası: kullanıcı bilgilendirilir", /geri yüklenemedi: kota dolu/.test(app.statusText()), true);
app.close();

// 17) Dosyadan geri yüklemede tercih hatası: aynı atomiklik garantisi.
app = s5Device();
await tick();
const s5BeforeFilePrefFail = s5FullState(app);
const s5ProtoD = Object.getPrototypeOf(app.window.localStorage);
const s5SetItemD = s5ProtoD.setItem;
s5ProtoD.setItem = function (key, value) {
  if (key === SETTINGS_STORE) throw new Error("kota dolu");
  return s5SetItemD.call(this, key, value);
};
await restoreInto(app, {...baseV2, medicines: [medicine({id: "nm2", name: "Yeni Dosya İlacı"})],
  preferences: {theme: "dark", daysBefore: 5}, view: {sortKey: "prescriptionDate"}});
s5ProtoD.setItem = s5SetItemD;
check("S5 dosya+tercih hatası: hiçbir bölüm değişmez", s5FullState(app), s5BeforeFilePrefFail);
check("S5 dosya+tercih hatası: kullanıcı bilgilendirilir", /depolama hatası/.test(app.statusText()), true);
app.close();

// 18) Dosyadan başarılı geri yüklemede de tercih/sıra aynı blokta yazılır.
app = s5Device();
await tick();
const s5FileWrites = [];
const s5ProtoE = Object.getPrototypeOf(app.window.localStorage);
const s5SetItemE = s5ProtoE.setItem;
s5ProtoE.setItem = function (key, value) { s5FileWrites.push(key); return s5SetItemE.call(this, key, value); };
await restoreInto(app, {...baseV2, medicines: [medicine({id: "nm3", name: "Dosya İlacı"})],
  preferences: {theme: "light", daysBefore: 3}, view: {sortKey: "actualEnd"}});
s5ProtoE.setItem = s5SetItemE;
check("S5 dosya atomik blok: tercih ve sıra veri anahtarlarıyla birlikte",
  s5FileWrites.filter(key => s5Keys.includes(key)), s5Keys);
check("S5 dosya atomik blok: tercih ve sıra anahtarı bir kez yazılır",
  [s5FileWrites.filter(key => key === SETTINGS_STORE).length, s5FileWrites.filter(key => key === SORT_STORE).length],
  [1, 1]);
check("S5 dosya atomik blok: tercih ve sıra uygulandı",
  [JSON.parse(app.window.localStorage.getItem(SETTINGS_STORE)).theme,
    app.window.localStorage.getItem(SORT_STORE)], ["light", "actualEnd"]);
app.close();

const failed = results.filter(ok => !ok).length;
console.log(failed ? "\n" + failed + " kontrol başarısız" : "\nTüm " + results.length + " kontrol geçti");
process.exit(failed ? 1 : 0);
})();
