// Tur 31: uygulama kapalıyken alarmın çalması.
// Android 12+ arka planda ön plan servisi başlatmayı, 13+/14+ tam zamanlı alarmı kısıtlar.
// Bu test hem Kotlin tarafındaki düzeltmeleri (izin metotları, bildirim yedeği, uyku dostu
// alarm zinciri) hem de arayüzdeki izin kartını denetler.
//
//   npm install && node test/alarm-permission.test.cjs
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

const pluginKt = read("android/app/src/main/java/com/ozzkkk/ilactakip/alarm/AlarmPlugin.kt");
const schedulerKt = read("android/app/src/main/java/com/ozzkkk/ilactakip/alarm/AlarmScheduler.kt");
const receiverKt = read("android/app/src/main/java/com/ozzkkk/ilactakip/alarm/AlarmReceiver.kt");
const serviceKt = read("android/app/src/main/java/com/ozzkkk/ilactakip/alarm/AlarmService.kt");
const notifierKt = read("android/app/src/main/java/com/ozzkkk/ilactakip/alarm/AlarmNotifier.kt");
const manifest = read("android/app/src/main/AndroidManifest.xml");
const appJs = read("app.js");
const html = read("index.html");

// --- 1) Kök nedenlerin düzeltmesi (Kotlin) ------------------------------
check("izin metotları eklendi", ["status", "requestExact", "requestFullScreen", "requestBattery",
  "requestNotifications", "test"].map(name => new RegExp("fun " + name + "\\(call: PluginCall\\)").test(pluginKt)),
  [true, true, true, true, true, true]);
check("izin ekranları doğru niyetlerle açılıyor", [
  /Settings\.ACTION_REQUEST_SCHEDULE_EXACT_ALARM/.test(pluginKt),
  /Settings\.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT/.test(pluginKt),
  /Settings\.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS/.test(pluginKt),
  /canUseFullScreenIntent\(\)/.test(pluginKt),
  /isIgnoringBatteryOptimizations/.test(pluginKt)
], [true, true, true, true, true]);
check("planlama tam zamanlılığı bildiriyor", [
  /fun schedule\([\s\S]{0,400}?\): Boolean/.test(schedulerKt),
  /put\("exact", exact\)/.test(pluginKt),
  /if \(!exactNow\) exact = false/.test(pluginKt)
], [true, true, true]);
check("uyku dostu yedek zinciri", [
  /setAlarmClock/.test(schedulerKt),
  /setExactAndAllowWhileIdle/.test(schedulerKt),
  /setAndAllowWhileIdle/.test(schedulerKt),
  /manager\.set\(AlarmManager\.RTC_WAKEUP, at, pending\)/.test(schedulerKt)
], [true, true, true, true]);
check("servis başlatılamazsa bildirim yedeği", [
  /catch \(error: Exception\)[\s\S]{0,200}?AlarmNotifier\.post/.test(receiverKt),
  /setFullScreenIntent/.test(notifierKt),
  /CATEGORY_ALARM/.test(notifierKt),
  /AlarmNotifier\.build\(\s*this/.test(serviceKt)
], [true, true, true, true]);
check("manifest izinleri", [
  /android:name="android.permission.SCHEDULE_EXACT_ALARM"/.test(manifest),
  /android:name="android.permission.USE_FULL_SCREEN_INTENT"/.test(manifest),
  /android:name="android.permission.POST_NOTIFICATIONS"/.test(manifest),
  /android:name="android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS"/.test(manifest),
  /android:name="android.permission.RECEIVE_BOOT_COMPLETED"/.test(manifest),
  /foregroundServiceType="mediaPlayback"/.test(manifest)
], [true, true, true, true, true, true]);
check("izni verilince alarmlar yeniden kurulur", /alarmPermStatus\.exact && fullAlarmExact === false\) syncFullScreenAlarms\(true\)/.test(appJs), true);
check("açılışta ve öne gelince durum tazelenir", [/refreshAlarmPermStatus\(\);/.test(appJs),
  /visibilitychange[\s\S]{0,200}?refreshAlarmPermStatus\(\{reschedule:true\}\)/.test(appJs)], [true, true]);

(async () => {
// --- 2) Arayüz: izin kartı ----------------------------------------------
const app = createApp({
  when: [2026, 12, 24, 12, 0],
  records: [medicine({ name: "Parol 500 mg" })],
  storage: {
    "ilac-takip-reminders-v1": [{ id: "r1", medicine: "Parol 500 mg", kind: "medicine", times: ["08:00"], repeat: "daily", enabled: true }]
  },
  stub: window => { window.console.warn = () => {}; }
});
await tick();

const doc = app.document;
const $ = id => doc.getElementById(id);
const calls = [];
let statusValue = { exact: false, fullScreen: false, battery: false, notifications: true };
app.window.Capacitor = {
  isNativePlatform: () => true,
  Plugins: {
    FullScreenAlarm: {
      schedule: async payload => { calls.push(["schedule", payload.alarms.length]); return { count: payload.alarms.length, exact: statusValue.exact }; },
      cancelAll: async () => { calls.push(["cancelAll"]); return {}; },
      status: async () => statusValue,
      requestExact: async () => { calls.push(["requestExact"]); return { opened: true }; },
      requestFullScreen: async () => { calls.push(["requestFullScreen"]); return { opened: true }; },
      requestBattery: async () => { calls.push(["requestBattery"]); return { opened: true }; },
      requestNotifications: async () => { calls.push(["requestNotifications"]); return { opened: true }; },
      test: async () => { calls.push(["test"]); return { at: Date.now() + 5000, exact: statusValue.exact }; }
    }
  }
};

$("openMenu").click();
$("openReminders").click();
await tick(120);

check("izin kartı görünür", $("alarmPermCard").classList.contains("hidden"), false);
check("kapalı izinler kırmızı", [$("alarmPermExact").dataset.state, $("alarmPermFull").dataset.state,
  $("alarmPermBattery").dataset.state, $("alarmPermNotify").dataset.state], ["off", "off", "off", "on"]);
check("rozet metinleri", [...doc.querySelectorAll("#alarmPermCard .alarm-perm-badge")].map(node => node.textContent),
  ["Kapalı", "Kapalı", "Kapalı", "Açık"]);
check("düğme ilk eksik izni söyler", $("alarmPermGrant").textContent, "Tam zamanlı alarm iznini aç");
check("kart uyarı metni", /Kırmızı satırlar kapalıysa/.test($("alarmPermHint").textContent), true);

$("alarmPermGrant").click();
await tick(80);
check("izin ekranı çağrıldı", calls.filter(item => item[0] === "requestExact").length, 1);
check("izin yönlendirmesi", /Tam zamanlı alarm izni için ayarlar açıldı/.test($("status").textContent), true);

// İzin verildikten sonra (ayar ekranından dönüş) durum tazelenir.
statusValue = { exact: true, fullScreen: true, battery: true, notifications: true };
doc.dispatchEvent(new app.window.Event("visibilitychange"));
await tick(120);
check("izinler tamam olarak işaretlendi", [$("alarmPermExact").dataset.state, $("alarmPermFull").dataset.state,
  $("alarmPermBattery").dataset.state], ["on", "on", "on"]);
check("düğme kapanır", [$("alarmPermGrant").disabled, $("alarmPermGrant").textContent],
  [true, "İzinler tamam"]);
check("izin gelince alarmlar yeniden kuruldu", calls.some(item => item[0] === "cancelAll"), true);

$("alarmPermTest").click();
await tick(80);
check("deneme alarmı kuruldu", calls.filter(item => item[0] === "test").length, 1);
check("deneme mesajı", /Deneme alarmı 5 saniye sonra çalacak/.test($("status").textContent), true);

// Tarayıcıda (köprü yok) kart gizlenir.
const web = createApp({ when: [2026, 12, 24, 12, 0], records: [medicine()], stub: window => { window.console.warn = () => {}; } });
await tick(60);
web.document.getElementById("openMenu").click();
web.document.getElementById("openReminders").click();
await tick(80);
check("tarayıcıda kart gizli", web.document.getElementById("alarmPermCard").classList.contains("hidden"), true);
check("konsol hatası yok", app.errors.length + web.errors.length, 0);

app.close();
web.close();

const failed = results.filter(ok => !ok).length;
console.log("\n" + (failed ? failed + " kontrol başarısız" : "Tüm " + results.length + " kontrol geçti"));
process.exit(failed ? 1 : 0);
})();
