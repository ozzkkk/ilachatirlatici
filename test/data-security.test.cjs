// Tur 43 (#90): inceleme raporu Aşama 2 — veri güvenliği ve yedekleme.
//   3.1 PIN artık PBKDF2 + rastgele salt (Web Crypto varsa); eski kayıt başarıda yükseltilir.
//   3.1b Yanlış PIN denemelerinde artan bekleme (3. denemeden sonra 30 sn → 5 dk üst sınır).
//   4.1 Geri yükleme atomik: yazma başarısızsa önceki veriler geri yazılır, yarı yükleme yok.
//   4.2 Otomatik yedek sabitleme: sabitlenen kopya budamadan etkilenmez.
//   4.3/9.6 Son yedek bilgisi: tarih, boyut, içerik sayıları "Yedek geçmişi" ekranında.
//   3.3 "İlaç kayıtlarınız yalnızca bu cihazda saklanır" uyarısı.
//
//   npm install --no-save jsdom@26 && node test/data-security.test.cjs
const fs = require("node:fs");
const path = require("node:path");
const { createApp, medicine } = require("./boot.cjs");

const results = [];
function check(label, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  results.push(ok);
  console.log((ok ? "PASS  " : "FAIL  ") + label + "  → " + JSON.stringify(actual) + (ok ? "" : " (beklenen " + JSON.stringify(expected) + ")"));
}
const appJs = ["settings.js", "lock.js", "reminders.js", "app.js"]
  .map(name => fs.readFileSync(path.join(__dirname, "..", name), "utf8")).join("\n");
const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
const css = fs.readFileSync(path.join(__dirname, "..", "styles.css"), "utf8");
const tick = (ms = 40) => new Promise(resolve => setTimeout(resolve, ms));
const SETTINGS_STORE = "ilac-takip-settings-v1";
const REMINDER_STORE = "ilac-takip-reminders-v1";
const LOG_STORE = "ilac-takip-reminder-log-v1";
const NOTES_STORE = "ilac-takip-dose-notes-v1";
const SNAPSHOT_STORE = "ilac-takip-snapshots-v1";
const LAST_BACKUP_STORE = "ilac-takip-last-backup-v1";
const quiet = window => { window.console.warn = () => {}; };
const FIXED = new Date(2026, 11, 24, 12, 0).getTime();   // uygulamanın sabit saati

// ---------------------------------------------------------------------------
// Kaynak düzeyi sözleşmeler
// ---------------------------------------------------------------------------
check("PBKDF2 kayıt biçimi (v2 + salt + hash + tur)",
  [/JSON\.stringify\(\{v: 2, salt, hash, it: PIN_PBKDF2_ITERATIONS\}\)/.test(appJs),
    /PIN_PBKDF2_ITERATIONS = 100000/.test(appJs)], [true, true]);
check("tuz crypto.getRandomValues ile üretilir", /new Uint8Array\(16\);\s*\n\s*window\.crypto\.getRandomValues\(bytes\);/.test(appJs), true);
check("PBKDF2-SHA256 256 bit türetilir", /\{name: "PBKDF2", salt, iterations: PIN_PBKDF2_ITERATIONS, hash: "SHA-256"\}, key, 256\)/.test(appJs), true);
check("eski kayıt başarıda PBKDF2'ye yükseltilir", /Eski biçim eşleşti: Web Crypto varsa kaydı yükselt/.test(appJs), true);
check("PIN gizlilik açıklaması kodda", /PIN tek başına verileri ŞİFRELEMEZ/.test(appJs), true);
check("bekleme eşiği ve tavanı", [/PIN_FAIL_THRESHOLD = 3/.test(appJs), /PIN_FAIL_BASE_SECONDS = 30/.test(appJs),
  /PIN_FAIL_MAX_SECONDS = 300/.test(appJs), /PIN_FAIL_THRESHOLD\) return 0/.test(appJs)], [true, true, true, true]);
check("sayaçlar ayarlarda kalıcı ve normalize edilir",
  [/lockFails:0,lockUntil:0/.test(appJs.replace(/\s/g, "")),
    /lockFails: Number\.isFinite\(Number\(value\.lockFails\)\)/.test(appJs)], [true, true]);
check("kilit sayaçları yedek tercihlerine girmez",
  [/const \{lockPin, bioId, lockEnabled, lockMinutes, lockFails, lockUntil, \.\.\.safe\} = settings;/.test(appJs),
    /lockFails, lockUntil, \.\.\.safe\} = data\.preferences;/.test(appJs)], [true, true]);
check("geri yükleme atomik: hedef değerler önce hazırlanır",
  [/const payload = new Map\(plan\.filter\(section => section\.payload !== null\)/.test(appJs),
    /const previous = new Map\(\[\.\.\.payload\.keys\(\)\]/.test(appJs),
    /önceki veriler geri alındı/.test(appJs)], [true, true, true]);
check("geri alma her anahtar için doğrulanır ve başarısız anahtarlar raporlanır (S5)",
  [/function restorePreviousValues\(previous\)/.test(appJs),
    /if \(localStorage\.getItem\(storeKey\) !== value\) failed\.push\(storeKey\)/.test(appJs),
    /const rollbackFailures = restorePreviousValues\(previous\)/g.test(appJs)
      && (appJs.match(/const rollbackFailures = restorePreviousValues\(previous\)/g) || []).length === 2],
  [true, true, true]);
check("rollback başarısızsa güvenlik kopyası doğrulanır ve kurtarma yolu gösterilir (S5)",
  [/latestRestoreSafetyCopyAt\(\)/.test(appJs),
    /readSnapshots\(\)\.some\(item => item\.kind === SNAPSHOT_RESTORE_KIND/.test(appJs),
    /Otomatik geri dönüş kopyası Yedek Geçmişi'nde korundu/.test(appJs),
    /Geri yükleme öncesi otomatik kopya/.test(appJs),
    /reconcileRestoreMemoryFromStorage\(\)/.test(appJs)],
  [true, true, true, true, true]);
check("onay metni ile yazma aynı plandan üretilir (S4)",
  [/function buildRestorePlan\(data, extras, restored\)/.test(appJs),
    /const plan = buildRestorePlan\(data, extras, restored\)/.test(appJs),
    /restorePlanLines\(plan\)/.test(appJs),
    /state: present \? \(raw \? "full" : "empty"\) : "absent"/.test(appJs)], [true, true, true, true]);
check("geri yüklemede doz geçmişi kırpılmaz (S2)",
  [/limitReminderLogForRestore/.test(appJs), /slice\(0, keys\.length - REMINDER_LOG_LIMIT\)/.test(appJs.slice(0, appJs.indexOf("function readReminderLog")))],
  [false, false]);
check("doz geçmişi sınırı yedek doğrulamasıyla tek kaynaktan gelir (S2)",
  [/logKeys: REMINDER_LOG_LIMIT/.test(appJs), /en fazla "[\s\S]{0,40}limits\.logKeys/.test(appJs), /Hiçbir veri değiştirilmedi/.test(appJs)],
  [true, true, true]);
check("başarı mesajı depoda kalan sayıyı bildirir (S2)",
  [/const storedCount = storeKey =>/.test(appJs), /storedParts\.push\(storedCount\(REMINDER_LOG_STORE\)/.test(appJs)],
  [true, true]);
check("sabitlenen kopya budamadan muaf",
  [/function snapshotPruneIndex\(list\)/.test(appJs),
    /!item\.pinned && item\.kind !== SNAPSHOT_RESTORE_KIND/.test(appJs),
    /" · sabitlenmiş"/.test(appJs), /"Sabitlemeyi kaldır"/.test(appJs)], [true, true, true, true]);
// S5 (#139): geri yükleme öncesi otomatik tam kopya.
check("geri yükleme öncesi tam kopya şeması",
  [/const SNAPSHOT_SCHEMA_VERSION = 2;/.test(appJs),
    /schema: SNAPSHOT_SCHEMA_VERSION/.test(appJs),
    /kind: SNAPSHOT_RESTORE_KIND/.test(appJs),
    /reminders: reminders\.map\(item => \(\{\.\.\.item\}\)\)/.test(appJs),
    /doseLog: readReminderLog\(\),\s*\n\s*doseNotes: readDoseNotes\(\)/.test(appJs),
    /preferences: backupPreferences\(\),\s*\n\s*view: \{sortKey\}/.test(appJs)],
  [true, true, true, true, true, true]);
check("kopya, geri yükleme yazmadan önce alınır ve tekrar içeriğe takılmaz",
  [appJs.indexOf("if (!pushRestoreSnapshot())") > 0,
    appJs.indexOf("if (!pushRestoreSnapshot())") < appJs.indexOf("const payload = new Map(plan.filter"),
    /function pushRestoreSnapshot\(\)[\s\S]{0,900}snapshots\.push\(safetyCopy\)/.test(appJs),
    !/function pushRestoreSnapshot\(\)[\s\S]{0,900}snapshotSignature/.test(appJs)],
  [true, true, true, true]);
check("geri yükleme öncesi kopya listede ayırt edilir",
  [/SNAPSHOT_KIND_LABELS = \{restore: "Geri yükleme öncesi otomatik kopya"\}/.test(appJs),
    /snapshot\.kind === SNAPSHOT_RESTORE_KIND/.test(appJs),
    /Geri yükleme öncesi otomatik kopya oluşturulamadı/.test(appJs)], [true, true, true]);
check("geçmişten geri yükleme de önce tam kopya alır (S5)",
  [/function restoreSnapshot\(snapshot\)[\s\S]{0,1800}if \(!pushRestoreSnapshot\(\)\)/.test(appJs),
    appJs.indexOf("if (!pushRestoreSnapshot())", appJs.indexOf("function restoreSnapshot(")) > 0,
    appJs.indexOf("if (!pushRestoreSnapshot())", appJs.indexOf("function restoreSnapshot("))
      < appJs.indexOf("const payload = new Map([[STORE", appJs.indexOf("function restoreSnapshot("))],
  [true, true, true]);
check("bozuk şema 2 kopyası yazmadan reddedilir (S5)",
  [/function snapshotSectionsOk\(snapshot\)/.test(appJs),
    /if \(schema === 2 && !snapshotSectionsOk\(snapshot\)\)/.test(appJs),
    appJs.indexOf("!snapshotSectionsOk(snapshot)") < appJs.indexOf("const payload = new Map([[STORE")],
  [true, true, true]);
check("kopya depodaki hâlin aynasıdır (S5)",
  [/function snapshotStoredList\(storeKey\)/.test(appJs),
    /const storedMedicines = snapshotStoredList\(STORE\);/.test(appJs),
    /\(storedMedicines \|\| medicines\)\.map/.test(appJs),
    /\(storedReminders \|\| reminders\)\.map/.test(appJs)], [true, true, true, true]);
// S5 inceleme: tercihler ve liste sırası atomik yazma kümesinin İÇİNDE olmalı; ikinci
// (atomik olmayan) bir yazma turu kalmamalı.
const fnBody = (startMarker, endMarker) => {
  const start = appJs.indexOf(startMarker);
  const end = appJs.indexOf(endMarker, start);
  return start < 0 || end < 0 ? "" : appJs.slice(start, end);
};
const restoreSnapshotBody = fnBody("function restoreSnapshot(", "const esc=");
const restoreBackupFileBody = fnBody("async function restoreBackupFile(", "const SNAPSHOT_STORE");
check("tercih ve liste sırası atomik kümede yazılır (S5 inceleme)",
  [/if \(nextSettings\) payload\.set\(SETTINGS_STORE, JSON\.stringify\(nextSettings\)\);/.test(appJs),
    /if \(nextSortKey !== null\) payload\.set\(SORT_STORE, nextSortKey\);/.test(appJs),
    /if \(extras\.preferences\) payload\.set\(SETTINGS_STORE, JSON\.stringify\(\{\.\.\.settings, \.\.\.extras\.preferences\}\)\);/.test(appJs),
    /if \(extras\.view && extras\.view\.sortKey !== null\) payload\.set\(SORT_STORE, extras\.view\.sortKey\);/.test(appJs),
    restoreSnapshotBody.length > 0 && !/persistSettings\(/.test(restoreSnapshotBody)
      && !/writeStoredChoice\(SORT_STORE/.test(restoreSnapshotBody),
    restoreBackupFileBody.length > 0 && !/persistSettings\(/.test(restoreBackupFileBody)
      && !/writeStoredChoice\(SORT_STORE/.test(restoreBackupFileBody)],
  [true, true, true, true, true, true]);
check("kilit/biyometri kopyadan geri yüklenmez (S5 inceleme)",
  [/nextSettings = normalizeSettings\(\{\.\.\.settings, \.\.\.safe, lockPin: settings\.lockPin,/.test(appJs),
    /lockEnabled: settings\.lockEnabled, lockMinutes: settings\.lockMinutes, bioId: settings\.bioId\}\);/.test(appJs),
    /const \{lockPin, bioId, lockEnabled, lockMinutes, lockFails, lockUntil, \.\.\.safe\} = snapshot\.preferences;/.test(appJs)],
  [true, true, true]);
check("eski (şema 1) kopyalar okunabilir",
  [/function snapshotSchemaOf\(snapshot\)/.test(appJs),
    /return snapshot\.schema === SNAPSHOT_SCHEMA_VERSION \? 2 : 1;/.test(appJs)], [true, true]);
check("son yedek bilgisi saklanır ve gösterilir",
  [/LAST_BACKUP_STORE = "ilac-takip-last-backup-v1"/.test(appJs), /recordBackupInfo\(payload, blob\.size\)/.test(appJs),
    /"Son yedek: "/.test(appJs), /yedek biçimi: /.test(appJs)], [true, true, true, true]);
check("cihaz uyarısı ve boş yedek yönlendirmesi",
  [/İlaç kayıtlarınız yalnızca bu cihazda saklanır/.test(appJs),
    /Henüz yedek oluşturmadınız/.test(appJs)], [true, true]);
check("ekran: backupStatus bloğu ve stilleri",
  [/id="backupStatus"/.test(html), /\.backup-status\{/.test(css)], [true, true]);
check("yedek ekranı eski ayarlarla uyumlu (allowBackup=false hâlâ duruyor)",
  /allowBackup="false"/.test(fs.readFileSync(path.join(__dirname, "..", "android", "app", "src", "main", "AndroidManifest.xml"), "utf8")), true);

// ---------------------------------------------------------------------------
// Davranış: yanlış PIN sayacı ve artan bekleme (jsdom → eski özet yolu, senkron)
// ---------------------------------------------------------------------------
(async () => {
  const lockSettings = {lockEnabled: true, lockPin: "e135dcd0c630d21a", bioId: ""};
  let app = createApp({ when: [2026, 12, 24, 12, 0], records: [medicine()], storage: { [SETTINGS_STORE]: lockSettings }, stub: quiet });
  await tick();
  const doc = app.document;
  const $ = id => doc.getElementById(id);
  check("kilitli açıldı", $("lockScreen").classList.contains("hidden"), false);

  $("lockInput").value = "0000"; $("lockUnlock").click();
  check("1. yanlış: bekleme yok, sayaç 1",
    [$("lockError").textContent, JSON.parse(app.window.localStorage.getItem(SETTINGS_STORE)).lockFails,
      JSON.parse(app.window.localStorage.getItem(SETTINGS_STORE)).lockUntil],
    ["PIN hatalı, tekrar deneyin.", 1, 0]);
  $("lockInput").value = "0000"; $("lockUnlock").click();
  check("2. yanlış: hâlâ bekleme yok", $("lockError").textContent, "PIN hatalı, tekrar deneyin.");
  $("lockInput").value = "0000"; $("lockUnlock").click();
  const stored = JSON.parse(app.window.localStorage.getItem(SETTINGS_STORE));
  check("3. yanlış: 30 sn bekleme kuruldu",
    [$("lockError").textContent, stored.lockFails, stored.lockUntil],
    ["Çok fazla yanlış deneme. 30 saniye sonra tekrar deneyin.", 3, FIXED + 30000]);
  $("lockInput").value = "1234"; $("lockUnlock").click();
  check("bekleme sürerken doğru PIN de açmaz", $("lockScreen").classList.contains("hidden"), false);
  app.close();

  // Bekleme süresi dolmuş gibi yeni oturum: doğru PIN açar ve sayacı sıfırlar.
  app = createApp({ when: [2026, 12, 24, 12, 0], records: [medicine()],
    storage: { [SETTINGS_STORE]: {...lockSettings, lockFails: 3, lockUntil: FIXED - 1000} }, stub: quiet });
  await tick();
  app.document.getElementById("lockInput").value = "1234";
  app.document.getElementById("lockUnlock").click();
  const after = JSON.parse(app.window.localStorage.getItem(SETTINGS_STORE));
  check("bekleme bitince doğru PIN açar ve sayacı sıfırlar",
    [app.document.getElementById("lockScreen").classList.contains("hidden"), app.document.getElementById("status").textContent, after.lockFails, after.lockUntil],
    [true, "Kilit açıldı.", 0, 0]);
  app.close();

  // 4. yanlış → 60 sn (artan bekleme: 30 · 2^(4-3))
  app = createApp({ when: [2026, 12, 24, 12, 0], records: [medicine()],
    storage: { [SETTINGS_STORE]: {...lockSettings, lockFails: 3, lockUntil: FIXED - 60000} }, stub: quiet });
  await tick();
  app.document.getElementById("lockInput").value = "0000";
  app.document.getElementById("lockUnlock").click();
  const second = JSON.parse(app.window.localStorage.getItem(SETTINGS_STORE));
  check("4. yanlış: bekleme ikiye katlanır (60 sn)",
    [/60 saniye/.test(app.document.getElementById("lockError").textContent), second.lockFails, second.lockUntil],
    [true, 4, FIXED + 60000]);
  app.close();

  // ---------------------------------------------------------------------------
  // Davranış: atomik geri yükleme — 2. yazma başarısız olursa geri alınır
  // ---------------------------------------------------------------------------
  const logEntries = {
    "r1|2026-12-22T08:00": {state: "taken", due: "2026-12-22T08:00", at: Date.parse("2026-12-22T08:01")},
    "r1|2026-12-23T08:00": {state: "skipped", due: "2026-12-23T08:00", at: Date.parse("2026-12-23T08:05")}
  };
  const notes = {"r1|2026-12-23T08:00": {note: "yan etki", at: Date.parse("2026-12-23T08:10")}};
  app = createApp({
    when: [2026, 12, 24, 12, 0],
    records: [medicine({id: "m1", name: "Parol 500 mg"})],
    storage: { [LOG_STORE]: logEntries, [NOTES_STORE]: notes },
    stub: window => { quiet(window); window.prompt = () => "1"; }
  });
  await tick();
  const file = {
    format: "ilac-takip-backup", version: 2, exportedAt: new Date().toISOString(),
    medicines: [medicine({id: "m2", name: "Aspirin 100 mg"})],
    reminders: [{id: "r9", kind: "medicine", medicineId: "m2", title: "", repeat: "daily", time: "10:00", startDate: "2026-12-01", endDate: "", enabled: true}],
    doseLog: logEntries, doseNotes: notes, preferences: {theme: "dark"}, view: {}
  };
  // 2. yazma (REMINDER_STORE) başarısız olsun.
  // jsdom Storage bir Proxy: örnek üstüne yazmak işe yaramaz; prototipten intercept.
  const storage = app.window.localStorage;
  const proto = Object.getPrototypeOf(storage);
  const originalSet = proto.setItem;
  let failOnReminder = true;
  proto.setItem = function (key, value) {
    if (failOnReminder && key === REMINDER_STORE) throw new Error("QuotaExceededError");
    return originalSet.call(this, key, value);
  };
  const blobText = JSON.stringify(file);
  await app.document.defaultView.eval("0"); // tik
  const restoreInput = app.document.getElementById("backupFileInput");
  Object.defineProperty(restoreInput, "files", {value: [ {text: async () => blobText, size: blobText.length} ], configurable: true});
  restoreInput.dispatchEvent(new app.window.Event("change", {bubbles: true}));
  await tick(80);
  check("yazma hatasında eski ilaç listesi korunur", app.saved().map(m => m.name), ["Parol 500 mg"]);
  check("yazma hatasında eski doz geçmişi korunur",
    Object.keys(JSON.parse(app.window.localStorage.getItem(LOG_STORE) || "{}")).length, 2);
  check("kullanıcıya geri alma anlatılır", /önceki veriler geri alındı/.test(app.document.getElementById("status").textContent), true);
  // Bu sefer yazmalar başarılı olsun.
  failOnReminder = false;
  proto.setItem = originalSet;
  restoreInput.dispatchEvent(new app.window.Event("change", {bubbles: true}));
  await tick(80);
  check("başarılı geri yüklemede liste değişir", app.saved().map(m => m.name), ["Aspirin 100 mg"]);
  check("başarılı geri yüklemede hatırlatıcı yazılır",
    JSON.parse(app.window.localStorage.getItem(REMINDER_STORE))[0].id, "r9");
  check("durum metni başarılı", /yedekten geri yüklendi/.test(app.document.getElementById("status").textContent), true);
  app.close();

  // ---------------------------------------------------------------------------
  // Davranış: sabitlenen yedek budamadan muaf + son yedek bilgisi
  // ---------------------------------------------------------------------------
  const seeded = count => Array.from({length: count}, (_, index) => ({
    at: new Date(2026, 11, index + 1, 10, 0).toISOString(),
    medicines: [medicine({id: "s" + index, name: "Kopya " + (index + 1)})],
    pinned: index === count - 1   // en yeni kopya sabitli
  }));
  app = createApp({ records: [medicine()], storage: { [SNAPSHOT_STORE]: seeded(12) }, stub: quiet });
  await tick();
  const rows = () => [...app.document.querySelectorAll("#snapshotList .snapshot-row")];
  // Geçmiş ekranını aç
  app.document.getElementById("openMenu").click();
  app.document.getElementById("openSnapshots").click();
  await tick();
  check("sabitlenmiş kopya etiketi görünür", rows().some(row => /sabitlenmiş/.test(row.textContent)), true);
  check("sabitle düğmesi geri yüklemeden sonra", rows()[0].querySelectorAll("button")[0].textContent, "Geri yükle");
  check("sabitle düğmesi var", rows()[0].querySelectorAll("button")[1].className, "secondary snapshot-pin");
  // 13. kopyayı tetikle: yeni içerikte bir değişiklik yap
  const list = app.saved();
  list[0] = {...list[0], stock: 55};
  app.window.localStorage.setItem("ilac-hatirlatici-v1", JSON.stringify(list));
  app.window.dispatchEvent(new app.window.StorageEvent("storage", {key: "ilac-hatirlatici-v1", newValue: JSON.stringify(list)}));
  await tick(80);
  const snapshots = JSON.parse(app.window.localStorage.getItem(SNAPSHOT_STORE));
  check("budama sonrası toplam 10 (+1 sabitli olabilir)", snapshots.length <= 11, true);
  check("sabitlenmiş en yeni kopya duruyor", snapshots.some(item => item.pinned && item.medicines[0].name === "Kopya 12"), true);
  check("en eski sabitlenmemişler düştü",
    snapshots.some(item => item.medicines[0].name === "Kopya 1"), false);
  // Sabitlemeyi kaldır
  const pinnedRow = rows().find(row => /sabitlenmiş/.test(row.textContent));
  pinnedRow.querySelectorAll("button")[1].click();
  const unpinned = JSON.parse(app.window.localStorage.getItem(SNAPSHOT_STORE));
  check("sabitleme kaldırıldı", unpinned.every(item => !item.pinned), true);
  app.close();

  // Son yedek: exportBackup akışı bilgi kaydeder, ekran yazar
  app = createApp({ records: [medicine()], stub: window => {
    quiet(window);
    window.Blob = class { constructor(parts) { this.size = (parts[0] || "").length; this.parts = parts; } };
    window.URL.createObjectURL = () => "blob:x";
    window.URL.revokeObjectURL = () => {};
    window.HTMLAnchorElement.prototype.click = function () {};
  }});
  await tick();
  app.document.getElementById("openMenu").click();
  app.document.getElementById("exportBackup").click();
  await tick(60);
  const lastBackup = JSON.parse(app.window.localStorage.getItem(LAST_BACKUP_STORE) || "null");
  check("son yedek bilgisi kaydedildi", lastBackup && [lastBackup.medicines, lastBackup.format],
    [1, "ilac-takip-backup"]);
  check("boyut kaydedildi", Number(lastBackup.size) > 0, true);
  app.document.getElementById("openSnapshots").click();
  await tick();
  const statusText = app.document.getElementById("backupStatus").textContent;
  check("ekranda Son yedek satırı", /Son yedek: \d{2}\.\d{2}\.\d{4}/.test(statusText), true);
  check("ekranda biçim/sürüm doğrulaması", /yedek biçimi: ilac-takip-backup v2/.test(statusText), true);
  check("ekranda cihaz uyarısı", /yalnızca bu cihazda saklanır/.test(statusText), true);
  check("hata yok", app.errors.length, 0);
  app.close();

  const failed = results.filter(ok => !ok).length;
  console.log("\n" + (failed ? failed + " kontrol başarısız" : "Tüm " + results.length + " kontrol geçti"));
  process.exit(failed ? 1 : 0);
})().catch(error => { console.error(error); process.exit(1); });
