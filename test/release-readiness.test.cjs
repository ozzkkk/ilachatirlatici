// Tur 44 (#92): inceleme raporu Aşama 3 (test ve yayın güvenilirliği) + Aşama 4 ilk dilim.
//   9.2 Tanılama tamamlanır: "Son alarm senkronizasyonu" ve "Son senkron hatası" kartta görünür.
//   9.1 Tarih etiketleri: tahmini bitiş "Stok Bitişi (tahmini)" olarak açıkça yazılır.
//   8.3 PDF/Excel hata mesajları çözüm adımı içerir.
//   5.2 madde 12: saat dilimi değişikliği algılanır ve alarmlar yeni saate göre yeniden planlanır.
//   5.4 CI: APK derlemesi olmadan release çıkmaz (android.yml kaynak sözleşmesi) +
//           README'de gerçek cihaz test kontrol listesi (rapor 5.2'nin 12 senaryosu).
//
//   npm install --no-save jsdom@26 && node test/release-readiness.test.cjs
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
const tick = (ms = 40) => new Promise(resolve => setTimeout(resolve, ms));
const REMINDER_STORE = "ilac-takip-reminders-v1";
const LOG_STORE = "ilac-takip-reminder-log-v1";
const TIMEZONE_STORE = "ilac-takip-timezone-v1";
const quiet = window => { window.console.warn = () => {}; };

const appJs = read("app.js");
const html = read("index.html");
const readme = read("README.md");
const workflow = read(".github", "workflows", "android.yml");

// ---------------------------------------------------------------------------
// Kaynak sözleşmeleri
// ---------------------------------------------------------------------------
check("kartta tahmini bitiş etiketi", /Stok Bitişi \(tahmini\)/.test(appJs), true);
check("detayda tahmini bitiş etiketi", /"Stok bitişi \(tahmini\)"/.test(appJs), true);
check("eski belirsiz etiket kartta yok", /Mevcut Doz Bitiş Tarihi/.test(appJs), false);
check("PDF mesajı çözüm adımı verir", [/PDF okuyucu yüklenemedi/.test(appJs),
  /kütüphane önbelleğe alınır/.test(appJs)], [true, true]);
check("Excel mesajı çözüm adımı + CSV alternatifi", [/Excel okuyucu yüklenemedi/.test(appJs),
  /Alternatif: CSV dosyası/.test(appJs)], [true, true]);
check("tanılama: son senkron satırı ekranda", [/id="alarmPermSync"/.test(html),
  /function renderAlarmSyncInfo\(\)/.test(appJs), /Son alarm senkronizasyonu: /.test(appJs)], [true, true, true]);
check("tanılama: son senkron hatası kaydedilir ve gösterilir",
  [/let lastAlarmSyncError = "";/.test(appJs), /lastAlarmSyncError = String\(\(error && error\.message\)/.test(appJs),
    /Son senkron hatası: /.test(appJs), /lastAlarmSyncError = "";/.test(appJs)], [true, true, true, true]);
check("senkron bilgisi hem başarıda hem hatada tazelenir",
  [/renderAlarmScheduleInfo\(alarms\.length, alarms\[0\]\.at\);\s*\n\s*renderAlarmSyncInfo\(\);/.test(appJs),
    /lastAlarmSyncError = String\(\(error && error\.message\)[\s\S]{0,80}renderAlarmSyncInfo\(\)/.test(appJs)], [true, true]);
check("senkron yoksa nedeni yazılır", /Henüz alarm senkronizasyonu yapılmadı/.test(appJs), true);

// CI sözleşmesi (rapor 5.4): derlemesiz release çıkmaz; anahtar denetimi ve imza izi var
check("release adımı yalnız publish_release=true iken çalışır",
  /if: \$\{\{ inputs\.publish_release \}\}/.test(workflow), true);
check("derleme öncesi sabit anahtar denetimi (yoksa hata)",
  /test -f android\/app\/ilactakip-debug\.p12/.test(workflow), true);
check("imza parmak izi her koşuda yazılır", /verify --print-certs/.test(workflow), true);
check("release notu üzerine kuruluma açıklık verir", /yeni APK eskisinin \*\*üzerine\*\* kurulur/.test(workflow), true);

// README cihaz test kontrol listesi (rapor 5.2)
const checklistScenarios = ["Uygulama **açıkken**", "arka planda", "kilitliyken", "yeniden başlat", "erteleme",
  "birden fazla alarm", "izni kapalıyken", "Pil tasarrufu", "Saat dilimi"];
check("README'de cihaz test kontrol listesi var",
  /Cihaz test kontrol listesi/.test(readme), true);
check("kontrol listesi rapor senaryolarını kapsıyor",
  checklistScenarios.filter(term => readme.includes(term)).length, checklistScenarios.length);

// ---------------------------------------------------------------------------
// Davranış: saat dilimi değişikliği (rapor 5.2 madde 12)
// ---------------------------------------------------------------------------
(async () => {
  let zone = "Europe/Istanbul";
  const buffer = { alarms: [], cancelled: 0 };
  const app = createApp({
    when: [2026, 12, 24, 12, 0],
    records: [medicine({ name: "Parol 500 mg" })],
    storage: { [REMINDER_STORE]: [{ id: "r1", kind: "medicine", medicineId: "m1", title: "", repeat: "daily", time: "09:00", startDate: "2026-12-01", endDate: "", enabled: true }] },
    stub: window => {
      quiet(window);
      const proto = window.Intl.DateTimeFormat.prototype;
      const orig = proto.resolvedOptions;
      proto.resolvedOptions = function () { return {...orig.call(this), timeZone: zone}; };
      window.Capacitor = {
        isNativePlatform: () => true,
        Plugins: {
          FullScreenAlarm: {
            cancelAll: async () => { buffer.cancelled += 1; },
            schedule: async payload => { buffer.alarms = payload.alarms.slice(); return { count: payload.alarms.length, exact: true }; },
            consumeActions: async () => ({ actions: [] }),
            status: async () => ({ exact: true, fullScreen: true, battery: true, notifications: true })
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
    }
  });
  await tick(80);
  const doc = app.document;
  const $ = id => doc.getElementById(id);
  check("ilk açılışta saat dilimi kaydedilir", app.window.localStorage.getItem(TIMEZONE_STORE), "Europe/Istanbul");
  check("ilk açılışta değişiklik mesajı yok", /Saat dilimi değişti/.test($("status").textContent), false);
  const cancelledAtStart = buffer.cancelled;

  zone = "America/New_York";
  doc.dispatchEvent(new app.window.Event("visibilitychange"));
  await tick(150);
  check("zone değişimi algılanır ve bildirilir",
    /Saat dilimi değişti \(Europe\/Istanbul → America\/New_York\)\. Hatırlatıcılar yeni saate göre yeniden planlandı\./.test($("status").textContent), true);
  check("değişiklik sonrası alarmlar yeniden planlanır (cancelAll + schedule)",
    [buffer.cancelled >= cancelledAtStart + 1, buffer.alarms.length > 0], [true, true]);
  check("yeni zone kaydedildi", app.window.localStorage.getItem(TIMEZONE_STORE), "America/New_York");

  // Aynı zone'da tekrar görünürlük: durum metni yeniden yazılmaz.
  $("status").textContent = "son-deneme";
  doc.dispatchEvent(new app.window.Event("visibilitychange"));
  await tick(150);
  check("aynı zone'da saat dilimi mesajı yazılmaz", $("status").textContent, "son-deneme");
  app.close();

  // ---------------------------------------------------------------------------
  // Davranış: tanılama — senkron hatası görünür, başarılı senkron temizler
  // ---------------------------------------------------------------------------
  let failSchedule = false;
  const syncBuffer = { alarms: [], cancelled: 0 };
  const app2 = createApp({
    when: [2026, 12, 24, 12, 0],
    records: [medicine({ name: "Parol 500 mg" })],
    storage: { [REMINDER_STORE]: [{ id: "r1", kind: "medicine", medicineId: "m1", title: "", repeat: "daily", time: "09:00", startDate: "2026-12-01", endDate: "", enabled: true }] },
    stub: window => {
      quiet(window);
      window.Capacitor = {
        isNativePlatform: () => true,
        Plugins: {
          FullScreenAlarm: {
            cancelAll: async () => { syncBuffer.cancelled += 1; },
            schedule: async payload => {
              if (failSchedule) throw new Error("Simüle edilen planlama hatası");
              syncBuffer.alarms = payload.alarms.slice();
              return { count: payload.alarms.length, exact: true };
            },
            consumeActions: async () => ({ actions: [] }),
            status: async () => ({ exact: true, fullScreen: true, battery: true, notifications: true })
          },
          LocalNotifications: {
            checkPermissions: async () => ({ display: "granted" }),
            requestPermissions: async () => ({ display: "granted" }),
            getPending: async () => ({ notifications: [] }),
            cancel: async () => {},
            schedule: async () => {}
          }
        }
      };
    }
  });
  await tick(120);
  const doc2 = app2.document;
  const $2 = id => doc2.getElementById(id);
  const permVisible = () => !$2("alarmPermCard").classList.contains("hidden");
  check("izin kartı APK'da görünür", permVisible(), true);
  const initSync = $2("alarmPermSync").textContent || "";
  check("başarılı ilk senkron: tarih var, hata yok",
    [/Son alarm senkronizasyonu: \d{2}\.\d{2}\.\d{4}/.test(initSync), /Son senkron hatası/.test(initSync)], [true, false]);
  check("başarılı ilk senkron: plan sayısı ve sıradaki alarm",
    /Planlanan alarm: \d+ \(son 7 gün, en yakınlar öncelikli\) · Sıradaki: \d{2}\.\d{2}\.\d{4}/.test($2("alarmPermSchedule").textContent || ""), true);
  failSchedule = true;
  doc2.dispatchEvent(new app2.window.Event("visibilitychange"));
  await tick(150);
  const failInfo = $2("alarmPermSync").textContent || "";
  check("hata sonrası kartta son senkron hatası görünür",
    [/Son senkron hatası: Simüle edilen planlama hatası/.test(failInfo),
      /Son alarm senkronizasyonu/.test(failInfo)], [true, true]);
  failSchedule = false;
  doc2.dispatchEvent(new app2.window.Event("visibilitychange"));
  await tick(150);
  const info = $2("alarmPermSync").textContent || "";
  check("başarılı senkron hatayı temizler",
    [/Son senkron hatası/.test(info), /Son alarm senkronizasyonu: \d{2}\.\d{2}\.\d{4}/.test(info)], [false, true]);
  check("plan sayısı satırı da güncel", /Planlanan alarm: \d+ \(son 7 gün, en yakınlar öncelikli\)/.test($2("alarmPermSchedule").textContent || ""), true);
  check("hata yok", [app2.errors.length, app.errors.length], [0, 0]);
  app2.close();

  const failed = results.filter(ok => !ok).length;
  console.log("\n" + (failed ? failed + " kontrol başarısız" : "Tüm " + results.length + " kontrol geçti"));
  process.exit(failed ? 1 : 0);
})().catch(error => { console.error(error); process.exit(1); });
