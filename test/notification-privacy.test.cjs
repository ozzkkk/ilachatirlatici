// Tur 46 (#96): bildirim gizliliği ("yalnız İlaç zamanı") + PDF/Excel okuyucu durumu.
//   Rapor Aşama 4: bildirim ve alarm gövdelerinde ilaç adı/doz/randevu başlığı gizlenebilir;
//   "+" menüsünde okuyucuların hazır olup olmadığı dosya seçmeden önce görünür.
//
//   npm install && node test/notification-privacy.test.cjs
const fs = require("node:fs");
const path = require("node:path");
const { createApp, medicine } = require("./boot.cjs");

const results = [];
function check(label, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  results.push(ok);
  console.log((ok ? "PASS  " : "FAIL  ") + label + "  → " + JSON.stringify(actual) + (ok ? "" : " (beklenen " + JSON.stringify(expected) + ")"));
}
const read = (...parts) => fs.readFileSync(path.join(__dirname, "..", ...parts), "utf8");
const tick = (ms = 60) => new Promise(resolve => setTimeout(resolve, ms));
const NOW = [2026, 12, 24, 12, 0];
const SETTINGS_STORE = "ilac-takip-settings-v1";
const REMINDER_STORE = "ilac-takip-reminders-v1";
const settingsOf = app => JSON.parse(app.window.localStorage.getItem(SETTINGS_STORE) || "null");

const reminder = overrides => ({
  id: "r1", kind: "medicine", title: "", medicineId: "m1", repeat: "daily", time: "15:00",
  weekday: 4, dayOfMonth: 1, startDate: "2026-12-01", endDate: "", enabled: true,
  createdAt: new Date(2026, 11, 20, 8, 0).getTime(), ...overrides
});

// Kapasitör + tam ekran alarm eklentisi taklidi (alarm-native.test.cjs ile aynı sözleşme).
function alarmStub(buffer) {
  return window => {
    window.console.warn = () => {};
    window.Capacitor = {
      isNativePlatform: () => true,
      Plugins: {
        FullScreenAlarm: {
          cancelAll: async () => { buffer.cancelled += 1; },
          schedule: async payload => { buffer.alarms = payload.alarms.slice(); return { count: payload.alarms.length }; },
          consumeActions: async () => { const actions = buffer.actions.slice(); buffer.actions = []; return { actions }; }
        },
        LocalNotifications: {
          checkPermissions: async () => ({ display: "granted" }),
          requestPermissions: async () => ({ display: "granted" }),
          getPending: async () => ({ notifications: [] }),
          cancel: async () => {},
          schedule: async payload => { buffer.notifications.push(...payload.notifications); }
        }
      }
    };
  };
}
const newBuffer = () => ({ alarms: [], notifications: [], actions: [], cancelled: 0 });

const appJs = read("app.js");
const html = read("index.html");
const css = read("styles.css");

(async () => {
  // ---------------------------------------------------------------------------
  // Kaynak sözleşmeleri
  // ---------------------------------------------------------------------------
  check("varsayılan: gizlilik açık", /notificationPrivacy:true/.test(read("settings.js")), true);
  check("normalizeSettings gizliliği taşır", /notificationPrivacy: flag\(value\.notificationPrivacy, DEFAULT_SETTINGS\.notificationPrivacy\)/.test(read("settings.js")), true);
  check("gövde metni tek yardımcıdan", /function reminderAlarmBodyText\(reminder, occurrence, withHint\)/.test(appJs), true);
  check("yerel bildirim yardımcıyı kullanır", /body: reminderAlarmBodyText\(item\.reminder, item\.occurrence, true\)/.test(appJs), true);
  check("tam ekran alarm yardımcıyı kullanır", /body: reminderAlarmBodyText\(item\.reminder, item\.occurrence, false\)/.test(appJs), true);
  check("stok bildiriminde gizlilik dalı", /Bir ilacınızın/.test(appJs), true);
  check("ayar ekranında seçenek var", /id="settingPrivacy" type="checkbox"/.test(html), true);
  check("seçenek açıklaması var", /id="settingPrivacyHint" class="hint"/.test(html), true);
  check("menüde okuyucu durumu var", /id="readerStatus" class="menu-note" role="note"/.test(html), true);
  check("okuyucu durumu işlevleri", [ /function readerStatusText\(\)/.test(appJs), /function updateReaderStatus\(\)/.test(appJs),
    /if \(item\.menu === "addMenu"\) updateReaderStatus\(\);/.test(appJs) ].every(Boolean), true);
  check("okuyucu notu stilleri", [ /\.fab-menu \.menu-note\{position:absolute/.test(css),
    /\.fab-menu\[data-open="true"\] \.menu-note\{opacity:1/.test(css) ].every(Boolean), true);

  // ---------------------------------------------------------------------------
  // Davranış: gizlilik KAPALI (varsayılan) — gövdede ad + doz + saat
  // ---------------------------------------------------------------------------
  let buffer = newBuffer();
  let app = createApp({
    when: NOW,
    records: [medicine({ name: "Parol 500 mg" })],
    storage: { [REMINDER_STORE]: [
      reminder({ createdAt: new Date(2026, 11, 24, 8, 0).getTime() }),
      reminder({ id: "a1", kind: "appointment", title: "Kardiyoloji kontrolü", medicineId: "", time: "11:30", createdAt: new Date(2026, 11, 24, 8, 0).getTime() })
    ] },
    stub: alarmStub(buffer)
  });
  await tick(120);
  let medicineAlarm = buffer.alarms.find(item => item.id.startsWith("r1|"));
  let appointmentAlarm = buffer.alarms.find(item => item.id.startsWith("a1|"));
  check("varsayılan: ilaç gövdesinde ad gizli", medicineAlarm?.body, "Ayrıntılar için uygulamayı açın · 15:00.");
  check("varsayılan: randevu gövdesinde başlık gizli", appointmentAlarm?.body, "Ayrıntılar için uygulamayı açın · 11:30.");

  // ---------------------------------------------------------------------------
  // Davranış: gizlilik AÇIK — gövdede yalnız saat, ad/doz/başlık yok
  // ---------------------------------------------------------------------------
  buffer = newBuffer();
  app = createApp({
    when: NOW,
    records: [medicine({ name: "Parol 500 mg" })],
    storage: {
      [SETTINGS_STORE]: { notificationPrivacy: true },
      [REMINDER_STORE]: [
        reminder({ createdAt: new Date(2026, 11, 24, 8, 0).getTime() }),
        reminder({ id: "a1", kind: "appointment", title: "Kardiyoloji kontrolü", medicineId: "", time: "11:30", createdAt: new Date(2026, 11, 24, 8, 0).getTime() })
      ]
    },
    stub: alarmStub(buffer)
  });
  await tick(120);
  medicineAlarm = buffer.alarms.find(item => item.id.startsWith("r1|"));
  appointmentAlarm = buffer.alarms.find(item => item.id.startsWith("a1|"));
  check("gizlilik: ilaç gövdesi jenerik", medicineAlarm?.body, "Ayrıntılar için uygulamayı açın · 15:00.");
  check("gizlilik: gövdede ad yok", [medicineAlarm?.body, appointmentAlarm?.body].every(body => !String(body).includes("Parol")), true);
  check("gizlilik: randevu başlığı yok", !String(appointmentAlarm?.body).includes("Kardiyoloji"), true);
  check("gizlilik: başlık jenerik kalır", [medicineAlarm?.title, appointmentAlarm?.title], ["İlaç zamanı", "Randevu zamanı"]);
  check("gizlilik ayarı okundu", settingsOf(app).notificationPrivacy, true);

  // Ayar ekranından kapatma: kaydedilir ve alarmlar yeniden planlanır
  app.document.getElementById("openSettings").click();
  const dialog = app.document.getElementById("settingsDialog");
  check("ayar ekranı açıldı", dialog.open, true);
  check("anahtar gizlilikle işaretli", app.document.getElementById("settingPrivacy").checked, true);
  app.document.getElementById("settingPrivacy").checked = false;
  app.document.getElementById("applySettings").click();
  await tick(120);
  check("kapatma kaydedildi", settingsOf(app).notificationPrivacy, false);
  medicineAlarm = buffer.alarms.find(item => item.id.startsWith("r1|"));
  check("yeniden planlama adı geri getirir", medicineAlarm?.body, "Parol 500 mg · 2 tablet · 15:00");

  // ---------------------------------------------------------------------------
  // Davranış: stok bildiriminde gizlilik — ad yerine "Bir ilacınızın …"
  // ---------------------------------------------------------------------------
  const stockBuffer = { notifications: [] };
  const stockApp = createApp({
    when: NOW,
    // Denetim B4: stoğu 0 olan ilaçta "stok bitişi" tarihi uydurulmaz; bildirim
    // üretmesi için stok YARIN bitmeli (2 doz kaldı, günlük 1).
    records: [medicine({ stock: 2, dailyUse: 1, stockUpdatedAt: "2026-12-24", prescribedEndDate: "30.12.2026" })],
    storage: { [SETTINGS_STORE]: { notificationPrivacy: true, daysBefore: 0 } },
    stub: alarmStub(stockBuffer)
  });
  await tick(120);
  const stockNotes = stockBuffer.notifications.filter(item => !(item.extra && item.extra.kind === "weekly-summary"));
  const stockNote = stockNotes[0];
  check("stok bildirimi gizlilikle jenerik", [stockNote?.title, String(stockNote?.body).startsWith("Bir ilacınızın "), String(stockNote?.body).includes("Parol")],
    ["İlaç hatırlatması", true, false]);

  // ---------------------------------------------------------------------------
  // Davranış: PDF/Excel okuyucu durumu göstergesi
  // ---------------------------------------------------------------------------
  const noLibs = createApp({ when: NOW, records: [medicine()] });
  await tick();
  noLibs.document.getElementById("addMedicine").click();
  check("kütüphane yok: hazır değil mesajı", noLibs.document.getElementById("readerStatus").textContent,
    "PDF/Excel okuyucuları hazır değil — internetle bir kez açın; çevrimdışıysa elle ekleyin");
  check("not düğmelerin üstünde konumlandı", /^-\d+px$/.test(noLibs.document.getElementById("readerStatus").style.getPropertyValue("--dy")), true);
  const topButtonDy = Number(noLibs.document.getElementById("addReminder").style.getPropertyValue("--dy").replace("px", ""));
  const noteDy = Number(noLibs.document.getElementById("readerStatus").style.getPropertyValue("--dy").replace("px", ""));
  check("not en üstte", noteDy < topButtonDy, true);

  const readyApp = createApp({ when: NOW, records: [medicine()],
    stub: window => { window.pdfjsLib = {}; window.XLSX = {}; } });
  await tick();
  readyApp.document.getElementById("addMedicine").click();
  check("kütüphaneler var: hazır mesajı", readyApp.document.getElementById("readerStatus").textContent, "PDF ve Excel okuyucu hazır");

  const partialApp = createApp({ when: NOW, records: [medicine()],
    stub: window => { window.XLSX = {}; } });
  await tick();
  partialApp.document.getElementById("addMedicine").click();
  check("PDF eksik: kısmi mesaj", partialApp.document.getElementById("readerStatus").textContent,
    "PDF okuyucusu hazır değil — Excel/CSV veya elle ekleyin");

  // Menü kapanınca not da kapanır (aynı hidden kapsayıcı içinde)
  noLibs.document.getElementById("addMedicine").click();
  check("menüyle birlikte gizlenir", noLibs.document.getElementById("addMenu").classList.contains("hidden"), true);

  app.close(); stockApp.close(); noLibs.close(); readyApp.close(); partialApp.close();

  const failed = results.filter(ok => !ok).length;
  console.log("\n" + (failed ? failed + " kontrol başarısız" : "Tüm " + results.length + " kontrol geçti"));
  process.exit(failed ? 1 : 0);
})().catch(error => { console.error(error); process.exit(1); });
