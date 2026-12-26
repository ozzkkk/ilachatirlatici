// Tur 32: alarm çekirdeği — çalan alarmı her yerden durdurma, kuyruk, 5/10/15 dk erteleme.
// Issue'lar: #66 (arka planda çalan alarm susmuyor, pencere gelmiyor) ve #64 (aynı anda
// birden çok alarm). Bu dosya hem Kotlin tarafını (kuyruk, karar işleme, bildirim düğmeleri,
// erteleme seçenekleri) hem de arayüzdeki "Çalan alarm" kartını denetler.
//
//   npm install && node test/alarm-ring.test.cjs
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
const alarmDir = "android/app/src/main/java/com/ozzkkk/ilactakip/alarm/";

// --- 1) Kotlin: kuyruk ve tek çalan alarm --------------------------------
const ringKt = read(alarmDir + "AlarmRing.kt");
const serviceKt = read(alarmDir + "AlarmService.kt");
const notifierKt = read(alarmDir + "AlarmNotifier.kt");
const activityKt = read(alarmDir + "AlarmActivity.kt");
const pluginKt = read(alarmDir + "AlarmPlugin.kt");
const actionsKt = read(alarmDir + "AlarmActions.kt");

check("kuyruk kaydı", [
  /object AlarmRing/.test(ringKt),
  /fun enqueue\(context: Context, item: JSONObject\): Int/.test(ringKt),
  /fun finish\(context: Context\): JSONObject\?/.test(ringKt),
  /fun isRinging\(context: Context\)/.test(ringKt),
  /fun itemFromIntent\(intent: Intent\?\): JSONObject\?/.test(ringKt)
], [true, true, true, true, true]);
check("aynı anda gelen alarm kuyruğa girer", [
  /if \(current != null\) \{[\s\S]{0,220}?AlarmRing\.enqueue\(this, item\)/.test(serviceKt),
  /updateNotification\(current, queued\)/.test(serviceKt)
], [true, true]);
check("karar tek yerden işlenir", [
  /ACTION_DISMISS/.test(serviceKt) && /ACTION_SNOOZE/.test(serviceKt),
  /private fun finishRinging\(action: String\)/.test(serviceKt),
  /private fun snoozeCurrent\(minutes: Int\)/.test(serviceKt),
  /AlarmActions\.record\(this, id, "snoozed", minutes, nextAt\)/.test(serviceKt),
  /AlarmScheduler\.schedule\([\s\S]{0,200}?nextAt/.test(serviceKt)
], [true, true, true, true, true]);
check("ses her yoldan kesiliyor", [
  /private fun stopSound\(\)/.test(serviceKt),
  /stopForegroundCompat\(\)/.test(serviceKt),
  /AlarmNotifier\.cancel\(this\)/.test(serviceKt),
  /val stopTask = Runnable \{ finishRinging\("skipped"\) \}/.test(serviceKt)
], [true, true, true, true]);
check("bildirimde kapat/ertele düğmeleri", [
  /addAction\(0, "Kapat", decisionIntent\(context, AlarmService\.ACTION_DISMISS\)\)/.test(notifierKt),
  /addAction\(0, "10 dk ertele", decisionIntent\(context, AlarmService\.ACTION_SNOOZE, 10\)\)/.test(notifierKt),
  /alarm sırada/.test(notifierKt)
], [true, true, true]);
check("pencerede 5/10/15 dk erteleme", [
  /SNOOZE_CHOICES = intArrayOf\(5, 10, 15\)/.test(activityKt),
  /for \(minutes in SNOOZE_CHOICES\)/.test(activityKt),
  /decide\(AlarmService\.ACTION_SNOOZE, null, minutes\)/.test(activityKt),
  /decide\(AlarmService\.ACTION_DISMISS, action\)/.test(activityKt)
], [true, true, true, true]);
check("köprü: ringing/stop/snooze/show", ["ringing", "stop", "snooze", "show"]
  .map(name => new RegExp("fun " + name + "\\(call: PluginCall\\)").test(pluginKt)), [true, true, true, true]);
check("erteleme kaydı dakika + saat taşır", [
  /fun record\(context: Context, id: String, action: String, minutes: Int = 0, nextAt: Long = 0L\)/.test(actionsKt),
  /put\("minutes", minutes\)/.test(actionsKt),
  /put\("nextAt", nextAt\)/.test(actionsKt)
], [true, true, true]);

(async () => {
// --- 2) Arayüz: "Çalan alarm" kartı -------------------------------------
// app.js bir IIFE içinde çalıştığı için iç fonksiyonlar dışarıdan çağrılamaz; kart
// görünürlüğü gerçek akışla tazelenir: uygulama öne geldiğinde (visibilitychange).
const native = { ring: { ringing: false, queue: 0 }, calls: [], actions: [] };
const plugin = {
  schedule: async payload => ({ count: payload.alarms.length, exact: true }),
  cancelAll: async () => ({}),
  status: async () => ({ exact: true, fullScreen: true, battery: true, notifications: true }),
  ringing: async () => native.ring,
  stop: async payload => { native.calls.push(["stop", payload.action]); native.ring = { ringing: false, queue: 0 }; return { ringing: false }; },
  snooze: async payload => { native.calls.push(["snooze", payload.minutes]); native.ring = { ringing: false, queue: 0 }; return { minutes: payload.minutes }; },
  show: async () => { native.calls.push(["show"]); return { opened: true }; },
  consumeActions: async () => ({ actions: native.actions.splice(0) })
};
const app = createApp({
  when: [2026, 12, 24, 12, 0],
  records: [medicine({ name: "Parol 500 mg" })],
  storage: {
    "ilac-takip-reminders-v1": [{ id: "r1", medicine: "Parol 500 mg", kind: "medicine", times: ["08:00"], repeat: "daily", enabled: true }]
  },
  stub: window => {
    window.console.warn = () => {};
    window.Capacitor = { isNativePlatform: () => true, Plugins: { FullScreenAlarm: plugin } };
  }
});
await tick();
const doc = app.document;
const $ = id => doc.getElementById(id);
const foreground = async (wait = 120) => {
  doc.dispatchEvent(new app.window.Event("visibilitychange"));
  await tick(wait);
};

check("çalan alarm yokken kart gizli", $("ringingCard").classList.contains("hidden"), true);

// Alarm çalmaya başladı: pencere açılmadı, ses sürüyor (issue #66 senaryosu)
native.ring = { ringing: true, id: "r1|2026-12-24T08:00", title: "İlaç zamanı · Parol 500 mg", body: "08:00", queue: 2 };
await foreground();
check("kart göründü", $("ringingCard").classList.contains("hidden"), false);
check("başlık ve gövde", [$("ringingTitle").textContent, $("ringingBody").textContent],
  ["İlaç zamanı · Parol 500 mg", "08:00"]);
check("sıradaki alarm sayısı", [$("ringingQueue").textContent, $("ringingQueue").classList.contains("hidden")], ["2 alarm sırada", false]);
check("kart düğmeleri", [...$("ringingCard").querySelectorAll(".ringing-actions button")].map(b => b.id),
  ["ringingDone", "ringingSnooze5", "ringingSnooze10", "ringingSnooze15", "ringingStop", "ringingShow"]);

// "Kullandım" → cihaza taken kararı gider
$("ringingDone").click();
await tick(200);
check("kullandım kararı iletildi", native.calls.find(item => item[0] === "stop"), ["stop", "taken"]);
check("kart kapandı", $("ringingCard").classList.contains("hidden"), true);
check("durum metni", /Doz alındı olarak kaydedildi/.test($("status").textContent), true);

// 10 dk ertele
native.ring = { ringing: true, title: "Randevu", body: "Kardiyoloji", queue: 0 };
await foreground();
check("başlıksız alarmda da kart açık", [$("ringingCard").classList.contains("hidden"), $("ringingQueue").classList.contains("hidden")], [false, true]);
$("ringingSnooze10").click();
await tick(200);
check("10 dk erteleme iletildi", native.calls.find(item => item[0] === "snooze"), ["snooze", 10]);
check("erteleme metni", /10 dakika sonra yeniden çalacak/.test($("status").textContent), true);

// "Pencereye git" ve "Kapat"
native.ring = { ringing: true, title: "İlaç", body: "", queue: 1 };
await foreground();
$("ringingShow").click();
await tick(80);
check("pencereye git çağrıldı", native.calls.filter(item => item[0] === "show").length, 1);
$("ringingStop").click();
await tick(200);
check("kapat kararı iletildi", native.calls.filter(item => item[0] === "stop").map(item => item[1]), ["taken", "skipped"]);

// --- 3) Erteleme: cihazın verdiği saat kullanılır (5/10/15 dk) -----------
// Pencere kapanmadan uygulama açıldığında cihaz kararı JS'e "kuyruk" olarak verir.
const snoozeNextAt = Date.parse("2026-12-24T12:15:00");
const snoozeApp = createApp({
  when: [2026, 12, 24, 12, 0],
  records: [medicine({ name: "Parol 500 mg" })],
  storage: {
    "ilac-takip-reminders-v1": [{ id: "r1", medicine: "Parol 500 mg", kind: "medicine", times: ["08:00"], repeat: "daily", enabled: true }]
  },
  stub: window => {
    window.console.warn = () => {};
    window.Capacitor = {
      isNativePlatform: () => true,
      Plugins: {
        FullScreenAlarm: {
          schedule: async payload => ({ count: payload.alarms.length, exact: true }),
          cancelAll: async () => ({}),
          ringing: async () => ({ ringing: false, queue: 0 }),
          consumeActions: async () => ({ actions: [{ id: "r1|2026-12-24T08:00", action: "snoozed", minutes: 15, nextAt: snoozeNextAt }] })
        }
      }
    };
  }
});
await tick();
snoozeApp.document.dispatchEvent(new snoozeApp.window.Event("visibilitychange"));
await tick(300);
const snoozeLog = JSON.parse(snoozeApp.window.localStorage.getItem("ilac-takip-reminder-log-v1") || "{}");
const snoozeEntry = snoozeLog["r1|2026-12-24T08:00"] || {};
check("erteleme saatleri cihazdan", [snoozeEntry.state, snoozeEntry.minutes, snoozeEntry.nextAt],
  ["snoozed", 15, snoozeNextAt]);

check("konsol hatası yok", app.errors.length + snoozeApp.errors.length, 0);
app.close();
snoozeApp.close();

const failed = results.filter(ok => !ok).length;
console.log("\n" + (failed ? failed + " kontrol başarısız" : "Tüm " + results.length + " kontrol geçti"));
process.exit(failed ? 1 : 0);
})();
