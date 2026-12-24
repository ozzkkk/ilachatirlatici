// Hatırlatıcılar ve alarmlar: saatlik/günlük/haftalık/aylık tekrar, alarm penceresi,
// 5 dakikalık erteleme (en fazla 4), "kullanılmadı" uyarısı ve yerel bildirim zamanlaması.
//
//   npm install && node test/reminder.test.cjs
const { createApp, medicine } = require("./boot.cjs");

const results = [];
function check(label, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  results.push(ok);
  console.log((ok ? "PASS  " : "FAIL  ") + label + "  → " + JSON.stringify(actual) + (ok ? "" : " (beklenen " + JSON.stringify(expected) + ")"));
}
const tick = (ms = 40) => new Promise(resolve => setTimeout(resolve, ms));
const REMINDER_STORE = "ilac-takip-reminders-v1";
const REMINDER_LOG_STORE = "ilac-takip-reminder-log-v1";
const NOW = [2026, 12, 24, 12, 0];          // 24.12.2026 Perşembe 12:00
const FIXED = new Date(2026, 11, 24, 12, 0).getTime();

const reminder = overrides => ({
  id: "r1", kind: "medicine", title: "", medicineId: "m1", repeat: "daily", time: "09:00",
  weekday: 4, dayOfMonth: 1, startDate: "2026-12-01", endDate: "", enabled: true,
  createdAt: new Date(2026, 11, 20, 8, 0).getTime(), ...overrides
});
const logKey = (id, at) => id + "|" + at;
const logOf = app => JSON.parse(app.window.localStorage.getItem(REMINDER_LOG_STORE) || "{}");
const setLog = (app, log) => app.window.localStorage.setItem(REMINDER_LOG_STORE, JSON.stringify(log));
const ring = async app => {
  // Uygulama öne geldiğinde hatırlatıcı kontrolü çalışır.
  app.document.dispatchEvent(new app.window.Event("visibilitychange"));
  await tick();
};
const alarmOpen = app => app.document.getElementById("alarmDialog").open;
const bannerText = app => {
  const banner = app.document.getElementById("reminderBanner");
  return banner.classList.contains("hidden") ? "" : banner.textContent;
};

function capacitorStub(buffer) {
  return window => {
    window.console.warn = () => {};
    window.Capacitor = {
      isNativePlatform: () => true,
      Plugins: {
        LocalNotifications: {
          checkPermissions: async () => ({ display: "granted" }),
          requestPermissions: async () => ({ display: "granted" }),
          getPending: async () => ({ notifications: [] }),
          cancel: async () => {},
          schedule: async payload => { buffer.scheduled.push(...payload.notifications); }
        }
      }
    };
  };
}

(async () => {
  // --- 1) Arayüzden hatırlatıcı ekleme ------------------------------------
  let app = createApp({ when: NOW, records: [medicine({ name: "Parol 500 mg" })], stub: window => { window.console.warn = () => {}; } });
  await tick();
  app.document.getElementById("openReminders").click();
  check("hatırlatıcı ekranı açıldı", app.document.getElementById("reminderDialog").open, true);
  app.document.getElementById("newReminder").click();
  const form = app.document.getElementById("reminderForm");
  check("ilaç hatırlatıcısında ilaç alanı görünür", app.document.getElementById("reminderMedicineWrap").classList.contains("hidden"), false);
  check("ilaç hatırlatıcısında randevu başlığı gizli", app.document.getElementById("reminderTitleWrap").classList.contains("hidden"), true);
  check("haftalık olmayanda gün seçimi gizli", app.document.getElementById("reminderWeekdayWrap").classList.contains("hidden"), true);
  form.elements.kind.value = "medicine";
  form.elements.medicineId.value = "m1";
  form.elements.repeat.value = "daily";
  form.elements.time.value = "09:00";
  form.elements.startDate.value = "2026-12-01";
  form.dispatchEvent(new app.window.Event("submit", { cancelable: true }));
  await tick();
  const stored = JSON.parse(app.window.localStorage.getItem(REMINDER_STORE) || "[]");
  check("hatırlatıcı kaydedildi", stored.length, 1);
  check("günlük 09:00 olarak saklandı", [stored[0].repeat, stored[0].time], ["daily", "09:00"]);
  const listText = app.document.getElementById("reminderList").textContent;
  check("listede ilaç adı ve tekrar görünüyor", /Parol 500 mg/.test(listText) && /Her gün 09:00/.test(listText), true);
  check("sıradaki alarm 25.12 09:00", /25\.12\.2026 09:00/.test(listText), true);
  app.close();

  // --- 2) Tekrar türleri: saatlik / haftalık / aylık ----------------------
  app = createApp({
    when: NOW,
    records: [medicine({ name: "Parol 500 mg" })],
    storage: {
      [REMINDER_STORE]: [
        reminder({ id: "hourly", repeat: "hourly", time: "09:20" }),
        reminder({ id: "weekly", repeat: "weekly", weekday: 5, time: "08:30" }),
        reminder({ id: "monthly", repeat: "monthly", dayOfMonth: 30, time: "07:15" }),
        reminder({ id: "monthEnd", repeat: "monthly", dayOfMonth: 31, time: "06:00", startDate: "2027-02-01" })
      ]
    },
    stub: window => { window.console.warn = () => {}; }
  });
  await tick();
  app.document.getElementById("openReminders").click();
  const rows = [...app.document.querySelectorAll(".reminder-row")];
  const nextOf = id => rows.find(row => row.dataset.id === id).querySelector(".reminder-next").textContent;
  check("saatlik: sıradaki 12:20", nextOf("hourly"), "Sıradaki: 24.12.2026 12:20");
  check("haftalık: sıradaki cuma 08:30", nextOf("weekly"), "Sıradaki: 25.12.2026 08:30");
  check("aylık: sıradaki 30.12 07:15", nextOf("monthly"), "Sıradaki: 30.12.2026 07:15");
  check("aylık 31 → şubat sonu 28.02", nextOf("monthEnd"), "Sıradaki: 28.02.2027 06:00");
  app.close();

  // --- 3) Alarm: zamanı gelince pencere açılır ---------------------------
  app = createApp({
    when: NOW,
    records: [medicine({ name: "Parol 500 mg" })],
    storage: { [REMINDER_STORE]: [reminder()] },
    stub: window => { window.console.warn = () => {}; }
  });
  await tick();
  check("alarm başta kapalı", alarmOpen(app), false);
  await ring(app);
  check("ilaç zamanı alarmı açıldı", alarmOpen(app), true);
  check("alarm başlığı", app.document.getElementById("alarmTitle").textContent, "İlaç zamanı");
  check("alarm ilacı gösteriyor", app.document.getElementById("alarmName").textContent, "Parol 500 mg");
  check("alarm saati", /24\.12\.2026 09:00/.test(app.document.getElementById("alarmWhen").textContent), true);
  check("erteleme sayacı 0/4", /0\/4/.test(app.document.getElementById("alarmSnoozeInfo").textContent), true);

  // --- 4) Erteleme: 5 dakika, en fazla 4 kez ------------------------------
  app.document.getElementById("alarmSnooze").click();
  await tick();
  const key = logKey("r1", "2026-12-24T09:00");
  let log = logOf(app);
  check("erteleme kaydedildi", [log[key].state, log[key].snooze], ["snoozed", 1]);
  check("yeni alarm 5 dk sonra", log[key].nextAt - FIXED, 300000);
  check("pencere kapandı", alarmOpen(app), false);

  // Erteleme süresi dolmuş gibi davran ve alarmın yeniden çalmasını sağla.
  for (let expected = 2; expected <= 4; expected++) {
    log = logOf(app);
    log[key].nextAt = FIXED - 1000;
    setLog(app, log);
    await ring(app);
    check("erteleme " + expected + "/4 alarmı yeniden çaldı", alarmOpen(app), true);
    app.document.getElementById("alarmSnooze").click();
    await tick(20);
    check("erteleme sayısı " + expected, logOf(app)[key].snooze, expected);
  }
  // 4. erteleme dolduktan sonra alarm bir daha çalmaz, hatırlatıcı kapanır.
  log = logOf(app);
  log[key].nextAt = FIXED - 1000;
  setLog(app, log);
  await ring(app);
  check("4 ertelemeden sonra alarm çalmıyor", alarmOpen(app), false);
  check("hatırlatıcı 'kaçırıldı' olarak kapandı", logOf(app)[key].state, "missed");
  check("ekranın üstünde kullanılmadı uyarısı", /Kullanılmadı: Parol 500 mg \(09:00\)/.test(bannerText(app)), true);
  app.close();

  // --- 5) Kullandım: alarm kapanır, uyarı kalkar -------------------------
  app = createApp({
    when: NOW,
    records: [medicine({ name: "Parol 500 mg" })],
    storage: { [REMINDER_STORE]: [reminder()] },
    stub: window => { window.console.warn = () => {}; }
  });
  await tick();
  await ring(app);
  await ring(app);
  app.document.getElementById("alarmDone").click();
  await tick();
  check("kullandım: alarm kapandı", alarmOpen(app), false);
  check("kullandım kaydı", logOf(app)[logKey("r1", "2026-12-24T09:00")].state, "taken");
  check("kullandım: uyarı yok", bannerText(app), "");
  await ring(app);
  check("kullandım: alarm tekrar çalmıyor", alarmOpen(app), false);
  app.close();

  // --- 6) Kapat: ilaç kullanılmadı sayılır, üstte uyarı kalır -------------
  app = createApp({
    when: NOW,
    records: [medicine({ name: "Parol 500 mg" })],
    storage: { [REMINDER_STORE]: [reminder()] },
    stub: window => { window.console.warn = () => {}; }
  });
  await tick();
  await ring(app);
  app.document.getElementById("alarmClose").click();
  await tick();
  check("kapat: pencere kapandı", alarmOpen(app), false);
  check("kapat: uyarı göründü", /Kullanılmadı: Parol 500 mg/.test(bannerText(app)), true);
  app.document.querySelector("#reminderBanner button.secondary:last-child").click();
  await tick();
  check("uyarı gizlendi", bannerText(app), "");
  check("gizleme kaydı", logOf(app)[logKey("r1", "2026-12-24T09:00")].state, "dismissed");
  app.close();

  // --- 7) Randevu hatırlatıcısı ------------------------------------------
  app = createApp({
    when: NOW,
    records: [medicine({ name: "Parol 500 mg" })],
    storage: { [REMINDER_STORE]: [reminder({ id: "a1", kind: "appointment", title: "Kardiyoloji kontrolü", medicineId: "", time: "11:30" })] },
    stub: window => { window.console.warn = () => {}; }
  });
  await tick();
  await ring(app);
  check("randevu alarmı açıldı", alarmOpen(app), true);
  check("randevu başlığı", app.document.getElementById("alarmTitle").textContent, "Randevu zamanı");
  check("randevu adı", app.document.getElementById("alarmName").textContent, "Kardiyoloji kontrolü");
  check("randevuda düğme 'Tamam'", app.document.getElementById("alarmDone").textContent, "Tamam");
  app.close();

  // --- 8) Yerel bildirimler: uygulama kapalıyken de alarm planlanır -------
  const buffer = { scheduled: [] };
  app = createApp({
    when: NOW,
    records: [medicine({ name: "Parol 500 mg" })],
    storage: { [REMINDER_STORE]: [reminder({ time: "15:00" })] },
    stub: capacitorStub(buffer)
  });
  await tick(80);
  const alarmNotification = buffer.scheduled.find(item => item.extra && item.extra.reminderId === "r1");
  check("hatırlatıcı için yerel bildirim planlandı", Boolean(alarmNotification), true);
  check("bildirim başlığı", alarmNotification?.title, "İlaç zamanı");
  check("bildirim gövdesi ilaç adı + saat", /Parol 500 mg · 15:00/.test(alarmNotification?.body || ""), true);
  check("bildirim zamanı 15:00", alarmNotification?.schedule?.at?.getHours?.(), 15);
  app.close();

  const failed = results.filter(ok => !ok).length;
  console.log(failed ? "\n" + failed + " kontrol başarısız" : "\nTüm " + results.length + " kontrol geçti");
  process.exit(failed ? 1 : 0);
})();
