// Tur 42 (#88): inceleme raporundaki kritik alarm bulgularının düzeltmeleri.
//   2.1 Erteleme yalnız tek noktadan kaydedilir (finishRinging ikinci kayıt yapmaz).
//   2.2 48 alarm sınırı kaldırıldı → en yakın 200 alarm öncelikli (ALARM_SCHEDULE_LIMIT).
//   2.3 Alarm kuyruğu taşınca en eski kayıt sessizce silinmez, "missed" işaretlenir.
//   2.4 rescheduleAll güvenli: depo başta boşaltılmaz, başarısız kayıt korunur.
//   9.2 Tanılama: izin kartında planlanan alarm sayısı + sıradaki alarm görünür.
//   5.3 Davranış: tek erteleme = tek kayıt, dakika korunur, sayaç bir kez artar.
//
//   npm install && node test/alarm-reliability.test.cjs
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
const FIXED = new Date(2026, 11, 24, 12, 0).getTime();
const REMINDER_STORE = "ilac-takip-reminders-v1";
const REMINDER_LOG_STORE = "ilac-takip-reminder-log-v1";
const logOf = app => JSON.parse(app.window.localStorage.getItem(REMINDER_LOG_STORE) || "{}");
const key = (id, at) => id + "|" + at;

const service = read("android", "app", "src", "main", "java", "com", "ozzkkk", "ilactakip", "alarm", "AlarmService.kt");
const ring = read("android", "app", "src", "main", "java", "com", "ozzkkk", "ilactakip", "alarm", "AlarmRing.kt");
const scheduler = read("android", "app", "src", "main", "java", "com", "ozzkkk", "ilactakip", "alarm", "AlarmScheduler.kt");
const appJs = read("app.js");
const html = read("index.html");
const readme = read("README.md");
const privacy = read("privacy.html");

// ---------------------------------------------------------------------------
// 2.1) Erteleme tek kayıt (Kotlin)
// ---------------------------------------------------------------------------
check("snoozeCurrent dakika ve yeni saatle kaydeder",
  /AlarmActions\.record\(this, id, "snoozed", minutes, nextAt\)/.test(service), true);
check("finishRinging ertelemeyi ikinci kez kaydetmez",
  /if \(current != null && action != "snoozed"\)/.test(service), true);
check("snoozeCurrent yeni alarmı erteleme sayacıyla kurar",
  /snoozeCount \+ 1/.test(service), true);
check("erteleme saati dakika sınırıyla hesaplanır",
  /System\.currentTimeMillis\(\) \+ minutes\.coerceIn\(1, 60\) \* 60000L/.test(service), true);

// ---------------------------------------------------------------------------
// 2.2) 48 sınırı kaldırıldı (JS)
// ---------------------------------------------------------------------------
check("ALARM_SCHEDULE_LIMIT tanımlı", /const ALARM_SCHEDULE_LIMIT = 200;/.test(appJs), true);
check("plan en fazla sınırla kesilir", /slice\(0, ALARM_SCHEDULE_LIMIT\)/.test(appJs), true);
check("eski 48 sınırı yok", /slice\(0, 48\)/.test(appJs), false);
check("plan zamana göre sıralı (en yakınlar öncelikli)",
  /out\.sort\(\(a, b\) => a\.at - b\.at\)\.slice\(0, ALARM_SCHEDULE_LIMIT\)/.test(appJs), true);

// ---------------------------------------------------------------------------
// 2.3) Kuyruk taşması kaçırıldı işaretlenir (Kotlin)
// ---------------------------------------------------------------------------
check("kuyruk taşan kayıt missed olarak kaydedilir",
  /AlarmActions\.record\(context, dropped\.optString\("id"\), "missed"\)/.test(ring), true);
check("taşma günlüğe yazılır", /Alarm kuyruğu doldu/.test(ring), true);
check("kuyruk sınırı korunuyor", /QUEUE_LIMIT = 12/.test(ring), true);
check("yinelenen alarm yine kuyruğa girmez", /Aynı alarm \(aynı kimlik \+ zaman\) iki kez kuyruğa girmesin/.test(ring), true);

// ---------------------------------------------------------------------------
// 2.4) rescheduleAll güvenli (Kotlin)
// ---------------------------------------------------------------------------
const rescheduleBody = scheduler.slice(scheduler.indexOf("fun rescheduleAll"), scheduler.indexOf("fun canScheduleExact"));
check("rescheduleAll depoyu başta boşaltmaz", rescheduleBody.includes("writeAll(context, emptyMap())"), false);
check("başarısız kurulum kaydı korur", /kayıt korunuyor/.test(rescheduleBody), true);
check("yalnız geçmiş/boş kimlik kayıtları düşer",
  /filterValues \{ it\.optLong\("at", 0L\) <= now \|\| it\.optString\("id"\)\.isBlank\(\) \}/.test(rescheduleBody), true);
check("kurulum hatası yakalanır", /catch \(error: Exception\)/.test(rescheduleBody), true);

// ---------------------------------------------------------------------------
// 9.2) Tanılama: planlanan alarm sayısı + sıradaki alarm
// ---------------------------------------------------------------------------
check("izin kartında tanılama satırı var", /id="alarmPermSchedule"/.test(html), true);
check("tanılama plan sayısını ve sıradaki alarmı yazar",
  [/Planlanan alarm: /, /Sıradaki: /, /son 7 gün, en yakınlar öncelikli/].every(pattern => pattern.test(appJs)), true);
check("plan yoksa nedeni açıklanır", /Planlı tam ekran alarm yok/.test(appJs), true);

// ---------------------------------------------------------------------------
// Doküman hızlı kazanımları
// ---------------------------------------------------------------------------
check("README'de Tesseract ibaresi kalmadı", readme.includes("Tesseract"), false);
check("gizlilik politikası sürümü güncel", /2026\.12\.25\.46\+/.test(privacy), true);

// ---------------------------------------------------------------------------
// 5.3) Davranış: tek erteleme = tek kayıt, dakika korunur, sayaç bir artar
// ---------------------------------------------------------------------------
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
  // --- A) Tek "15 dk ertele" kaydı: dakika korunur, sayaç 1 artar ----------
  let buffer = newBuffer();
  let app = createApp({
    when: NOW,
    records: [medicine({ name: "Parol 500 mg" })],
    storage: { [REMINDER_STORE]: [{ id: "r1", kind: "medicine", title: "", medicineId: "m1", repeat: "daily", time: "09:00",
      weekday: 4, dayOfMonth: 1, startDate: "2026-12-01", endDate: "", enabled: true,
      createdAt: new Date(2026, 11, 20, 8, 0).getTime() }] },
    stub: alarmStub(buffer)
  });
  await tick(120);
  buffer.actions.push({ id: "r1|2026-12-24T09:00", action: "snoozed", minutes: 15, nextAt: FIXED + 15 * 60000, at: FIXED });
  app.document.dispatchEvent(new app.window.Event("visibilitychange"));
  await tick(150);
  let entry = logOf(app)[key("r1", "2026-12-24T09:00")];
  check("tek kayıtta dakika korunur", entry.minutes, 15);
  check("sayaç bir kez artar", entry.snooze, 1);
  check("erteleme saati cihaz saatinden alınır", entry.nextAt, FIXED + 15 * 60000);
  app.document.dispatchEvent(new app.window.Event("visibilitychange"));
  await tick(150);
  entry = logOf(app)[key("r1", "2026-12-24T09:00")];
  check("ikinci senkronda sayaç değişmez (kaynak tükenmiş)", [entry.state, entry.snooze, entry.minutes], ["snoozed", 1, 15]);
  app.close();

  // --- B) 40 günlük hatırlatıcı = 280 alarm → 200 ile sınır, sıralı --------
  buffer = newBuffer();
  const records = [], reminders = [];
  for (let index = 0; index < 40; index += 1) {
    const id = "m" + index;
    records.push(medicine({ id, name: "İlaç " + (index + 1) }));
    reminders.push({
      id: "r" + index, kind: "medicine", title: "", medicineId: id, repeat: "daily",
      time: String(7 + Math.floor(index / 10)).padStart(2, "0") + ":" + String((index % 10) * 6).padStart(2, "0"),
      weekday: 4, dayOfMonth: 1, startDate: "2026-12-01", endDate: "", enabled: true,
      createdAt: new Date(2026, 11, 20, 8, 0).getTime()
    });
  }
  app = createApp({
    when: NOW,
    records,
    storage: { [REMINDER_STORE]: reminders },
    stub: alarmStub(buffer)
  });
  await tick(150);
  check("7 günde 280 alarm üretilip 200'e kesilir", buffer.alarms.length, 200);
  const times = buffer.alarms.map(item => item.at);
  check("planlanan alarmlar zamana göre artan", times.every((value, index) => index === 0 || times[index - 1] <= value), true);
  check("en yakın alarm ilk sırada", buffer.alarms[0].at >= FIXED, true);
  const uniqueIds = new Set(buffer.alarms.map(item => item.id));
  check("alarm kimlikleri benzersiz", uniqueIds.size, 200);
  app.close();

  const failed = results.filter(ok => !ok).length;
  console.log("\n" + (failed ? failed + " kontrol başarısız" : "Tüm " + results.length + " kontrol geçti"));
  process.exit(failed ? 1 : 0);
})().catch(error => { console.error(error); process.exit(1); });
