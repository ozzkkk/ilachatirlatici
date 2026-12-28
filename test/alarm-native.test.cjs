// Tam ekran alarm köprüsü (Kotlin/Android): alarm planlama, uygulama içi pencerenin
// devre dışı kalması, alarm penceresindeki kararların (Kullandım / ertele / kapat)
// kayda işlenmesi ve yerel bildirimlerle çift çalmaması.
//
//   npm install && node test/alarm-native.test.cjs
const { createApp, medicine } = require("./boot.cjs");

const results = [];
function check(label, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  results.push(ok);
  console.log((ok ? "PASS  " : "FAIL  ") + label + "  → " + JSON.stringify(actual) + (ok ? "" : " (beklenen " + JSON.stringify(expected) + ")"));
}
const tick = (ms = 60) => new Promise(resolve => setTimeout(resolve, ms));
const NOW = [2026, 12, 24, 12, 0];
const FIXED = new Date(2026, 11, 24, 12, 0).getTime();
const REMINDER_STORE = "ilac-takip-reminders-v1";
const REMINDER_LOG_STORE = "ilac-takip-reminder-log-v1";
const logOf = app => JSON.parse(app.window.localStorage.getItem(REMINDER_LOG_STORE) || "{}");
const key = (id, at) => id + "|" + at;

const reminder = overrides => ({
  id: "r1", kind: "medicine", title: "", medicineId: "m1", repeat: "daily", time: "15:00",
  weekday: 4, dayOfMonth: 1, startDate: "2026-12-01", endDate: "", enabled: true,
  createdAt: new Date(2026, 11, 20, 8, 0).getTime(), ...overrides
});

// Kapasitör + tam ekran alarm eklentisi taklidi.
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

(async () => {
  // --- 1) Alarmlar Kotlin servisine planlanır -----------------------------
  let buffer = newBuffer();
  let app = createApp({
    when: NOW,
    records: [medicine({ name: "Parol 500 mg" })],
    storage: {
      [REMINDER_STORE]: [
        reminder({ createdAt: new Date(2026, 11, 24, 8, 0).getTime() }),
        reminder({ id: "a1", kind: "appointment", title: "Kardiyoloji kontrolü", medicineId: "", time: "11:30", createdAt: new Date(2026, 11, 24, 8, 0).getTime() })
      ]
    },
    stub: alarmStub(buffer)
  });
  await tick(120);
  check("önce eski alarmlar temizlendi", buffer.cancelled >= 1, true);
  // 7 günlük ufuk: günlük iki hatırlatıcı → 14 alarm.
  check("7 günlük ufuk için alarmlar planlandı", buffer.alarms.length, 14);
  const medicineAlarm = buffer.alarms.find(item => item.id.startsWith("r1|"));
  check("alarm kimliği hatırlatıcı + doz", medicineAlarm?.id, "r1|2026-12-24T15:00");
  check("alarm zamanı 15:00", new Date(medicineAlarm?.at).getHours(), 15);
  check("alarm başlığı", medicineAlarm?.title, "İlaç zamanı");
  check("alarm gövdesi varsayılan olarak gizli", medicineAlarm?.body, "Ayrıntılar için uygulamayı açın · 15:00.");
  check("ilaç alarmında düğme 'Kullandım'", medicineAlarm?.doneLabel, "Kullandım");
  check("alarm sesi/titreşimi ayardan", [medicineAlarm?.sound, medicineAlarm?.vibrate], [true, true]);
  check("erteleme sayacı sıfır", medicineAlarm?.snooze, 0);
  const appointmentAlarm = buffer.alarms.find(item => item.id.startsWith("a1|"));
  check("randevu alarmı başlığı", appointmentAlarm?.title, "Randevu zamanı");
  check("randevu alarmında düğme 'Tamam'", appointmentAlarm?.doneLabel, "Tamam");
  check("randevu alarmı ertesi gün 11:30", [new Date(appointmentAlarm?.at).getDate(), new Date(appointmentAlarm?.at).getHours()], [25, 11]);

  // --- 2) Aynı hatırlatıcı yerel bildirim olarak ikinci kez planlanmaz -----
  check("hatırlatıcı için yerel bildirim planlanmadı", buffer.notifications.some(item => item.extra && item.extra.reminderId), false);

  // --- 3) APK'da uygulama içi alarm penceresi açılmaz ---------------------
  app.document.dispatchEvent(new app.window.Event("visibilitychange"));
  await tick(120);
  check("uygulama içi alarm penceresi açılmıyor", app.document.getElementById("alarmDialog").open, false);
  check("uygulama içi pencere açılmadığı için uyarı da yok", app.document.getElementById("reminderBanner").classList.contains("hidden"), true);
  app.close();

  // --- 3b) Alarm penceresi kararları (ilaç saati 09:00) ------------------
  buffer = newBuffer();
  app = createApp({
    when: NOW,
    records: [medicine({ name: "Parol 500 mg" })],
    storage: { [REMINDER_STORE]: [reminder({ time: "09:00" })] },
    stub: alarmStub(buffer)
  });
  await tick(120);

  // --- 4) "5 dk ertele" kararı kayda işlenir ------------------------------
  buffer.actions.push({ id: "r1|2026-12-24T09:00", action: "snoozed", at: FIXED });
  app.document.dispatchEvent(new app.window.Event("visibilitychange"));
  await tick(150);
  let log = logOf(app);
  check("erteleme kaydı", [log[key("r1", "2026-12-24T09:00")].state, log[key("r1", "2026-12-24T09:00")].snooze], ["snoozed", 1]);
  check("ertelemeye 5 dakika eklendi", log[key("r1", "2026-12-24T09:00")].nextAt - FIXED, 300000);
  check("erteleme için yeni alarm planlandı", buffer.alarms.some(item => item.at === FIXED + 300000 && item.snooze === 1), true);
  check("karar sonrası durum mesajı", /Alarm yanıtı kaydedildi/.test(app.statusText()), true);

  // --- 5) "Kullandım" kararı ---------------------------------------------
  buffer.actions.push({ id: "r1|2026-12-24T09:00", action: "taken", at: FIXED });
  app.document.dispatchEvent(new app.window.Event("visibilitychange"));
  await tick(150);
  check("kullandım kaydı", logOf(app)[key("r1", "2026-12-24T09:00")].state, "taken");
  check("kullandım sonrası üst uyarı yok", app.document.getElementById("reminderBanner").classList.contains("hidden"), true);

  // --- 6) "Kapat" kararı: kullanılmadı sayılır, üst uyarı görünür ---------
  buffer.actions.push({ id: "r1|2026-12-24T09:00", action: "skipped", at: FIXED });
  app.document.dispatchEvent(new app.window.Event("visibilitychange"));
  await tick(150);
  check("kapat kaydı", logOf(app)[key("r1", "2026-12-24T09:00")].state, "skipped");
  check("üst uyarı göründü", /Kullanılmadı: Parol 500 mg \(09:00\)/.test(app.document.getElementById("reminderBanner").textContent), true);

  // --- 7) 4 erteleme sonrası "kaçırıldı" kararı --------------------------
  buffer.actions.push({ id: "r1|2026-12-24T09:00", action: "missed", at: FIXED });
  app.document.dispatchEvent(new app.window.Event("visibilitychange"));
  await tick(150);
  check("kaçırıldı kaydı", logOf(app)[key("r1", "2026-12-24T09:00")].state, "missed");
  check("kaçırıldı erteleme sayacı 4", logOf(app)[key("r1", "2026-12-24T09:00")].snooze, 4);
  app.close();

  // --- 8) Bildirimler kapalıysa alarm planlanmaz -------------------------
  buffer = newBuffer();
  app = createApp({
    when: NOW,
    records: [medicine({ name: "Parol 500 mg" })],
    storage: { [REMINDER_STORE]: [reminder()], "ilac-takip-settings-v1": { notificationsEnabled: false } },
    stub: alarmStub(buffer)
  });
  await tick(120);
  check("kapalı: alarm planlanmadı", buffer.alarms.length, 0);
  check("kapalı: eski alarmlar yine temizlendi", buffer.cancelled >= 1, true);
  app.close();

  // --- 9) Eklenti yoksa (tarayıcı) uygulama içi alarm çalışmaya devam eder -
  app = createApp({
    when: NOW,
    records: [medicine({ name: "Parol 500 mg" })],
    storage: { [REMINDER_STORE]: [reminder({ time: "09:00" })] },
    stub: window => { window.console.warn = () => {}; }
  });
  await tick(60);
  app.document.dispatchEvent(new app.window.Event("visibilitychange"));
  await tick(120);
  check("eklenti yokken uygulama içi alarm açılır", app.document.getElementById("alarmDialog").open, true);
  app.close();

  const failed = results.filter(ok => !ok).length;
  console.log(failed ? "\n" + failed + " kontrol başarısız" : "\nTüm " + results.length + " kontrol geçti");
  process.exit(failed ? 1 : 0);
})();
