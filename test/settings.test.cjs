// Bildirim ayarları (aç/kapa, kaç gün önce, tarih kaynağı, ses/titreşim) ve toolbar etiketleri.
//
//   npm install && node test/settings.test.cjs
const { createApp, medicine } = require("./boot.cjs");

const results = [];
function check(label, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  results.push(ok);
  console.log((ok ? "PASS  " : "FAIL  ") + label + "  → " + JSON.stringify(actual) + (ok ? "" : " (beklenen " + JSON.stringify(expected) + ")"));
}

const tick = () => new Promise(resolve => setTimeout(resolve, 10));
const SETTINGS_STORE = "ilac-takip-settings-v1";

const calls = { pending: [], cancelled: [], scheduled: [] };
const resetCalls = (pending = []) => {
  calls.pending = pending;
  calls.cancelled = [];
  calls.scheduled = [];
};

function capacitorStub(buffer) {
  return window => {
    window.Capacitor = {
      isNativePlatform: () => true,
      Plugins: {
        LocalNotifications: {
          checkPermissions: async () => ({ display: "granted" }),
          requestPermissions: async () => ({ display: "granted" }),
          getPending: async () => ({ notifications: buffer.pending }),
          cancel: async payload => { buffer.cancelled.push(...payload.notifications); },
          schedule: async payload => { buffer.scheduled.push(...payload.notifications); }
        }
      }
    };
  };
}

const at = n => n && [n.schedule?.at?.getFullYear(), n.schedule?.at?.getMonth() + 1, n.schedule?.at?.getDate(), n.schedule?.at?.getHours()];
// Haftalık özet bildirimi ayrı kayıttır; ilaç bildirimleri bu yardımcıyla sayılır.
const doses = () => calls.scheduled.filter(item => !(item.extra && item.extra.kind === "weekly-summary"));
const daysOf = app => JSON.parse(app.window.localStorage.getItem(SETTINGS_STORE) || "null");

(async () => {
  // --- 1) Varsayılanlar: mevcut doz bitişi, 3 gün önce ----------------------
  resetCalls();
  let app = createApp({
    when: [2026, 12, 24, 12, 0],
    records: [medicine({ stock: 30, dailyUse: 2, stockUpdatedAt: "2026-12-24", prescribedEndDate: "10.01.2027" })],
    stub: capacitorStub(calls)
  });
  await tick();
  check("varsayılan: tek bildirim", doses().length, 1);
  check("varsayılan: mevcut doz bitişi - 3 gün 09:00", at(doses()[0]), [2027, 1, 4, 9]);
  check("varsayılan: ses açık (silent yok)", doses()[0].silent, false);
  check("varsayılan: haftalık özet de planlandı", calls.scheduled.filter(item => item.extra && item.extra.kind === "weekly-summary").length, 1);
  check("kaydedilene kadar ayar deposu boş", daysOf(app), null);

  // --- 2) Ayar ekranı: 7 gün önce, reçete tarihi, sessiz ---------------------
  app.document.getElementById("openSettings").click();
  const dialog = app.document.getElementById("settingsDialog");
  check("ayar ekranı açıldı", dialog.open, true);
  check("varsayılan gün değeri", app.document.getElementById("settingDays").value, "3");
  check("varsayılan kaynak", app.document.getElementById("settingSource").value, "actual");
  app.document.getElementById("settingDays").value = "7";
  app.document.getElementById("settingSource").value = "prescribed";
  app.document.getElementById("settingSound").checked = false;
  resetCalls([{ id: 42 }]);
  app.document.getElementById("applySettings").click();
  await tick();
  check("ayarlar kaydedildi", daysOf(app), { notificationsEnabled: true, daysBefore: 7, dateSource: "prescribed", sound: false, vibrate: true, notificationPrivacy: false, textScale: 0.9, theme: "system", lockEnabled: false, lockPin: "", lockFails: 0, lockUntil: 0, lockMinutes: 5, weeklySummary: true, listView: "card", bioId: "", stockTimeMode: "dose", stockTime: "09:00" });

  check("eski zamanlama iptal edildi", calls.cancelled, [{ id: 42 }]);
  check("yeni bildirim: reçete tarihi - 7 gün", at(doses()[0]), [2027, 1, 3, 9]);
  check("ses kapalı → silent", doses()[0].silent, true);
  check("kaydet sonrası durum metni", /Bildirim ayarları kaydedildi/.test(app.statusText()), true);

  // --- Tur 19: stok düşüm saati ayarı -----------------------------------
  const mode = app.document.getElementById("settingStockMode");
  const clock = app.document.getElementById("settingStockTime");
  check("stok düşümü varsayılan doz saati", [mode.value, clock.value], ["dose", "09:00"]);
  check("stok açıklaması moda göre", /Doz saatinde/.test(app.document.getElementById("settingStockHint").textContent), true);
  mode.value = "fixed";
  mode.dispatchEvent(new app.window.Event("change", { bubbles: true }));
  clock.value = "21:15";
  clock.dispatchEvent(new app.window.Event("input", { bubbles: true }));
  check("sabit saat açıklaması", /Belirli saat: tüm ilaçların günlük dozu her gün 21:15/.test(app.document.getElementById("settingStockHint").textContent), true);
  app.document.getElementById("applySettings").click();
  await tick();
  check("stok modu kaydedildi", [daysOf(app).stockTimeMode, daysOf(app).stockTime], ["fixed", "21:15"]);
  // Geçersiz saat kaydedilmez, eski değer korunur.
  app.document.getElementById("openSettings").click();
  await tick();
  app.document.getElementById("settingStockTime").value = "25:99";
  app.document.getElementById("applySettings").click();
  await tick();
  check("geçersiz saat korunur", daysOf(app).stockTime, "21:15");

  // --- 3) Sınır dışı gün değeri 30'a kırpılır --------------------------------
  app.document.getElementById("openSettings").click();
  app.document.getElementById("settingDays").value = "45";
  app.document.getElementById("applySettings").click();
  await tick();
  check("45 gün → 30'a kırpıldı", daysOf(app).daysBefore, 30);

  // --- 4) "İkisi de" iki tarih için iki bildirim -----------------------------
  app.document.getElementById("openSettings").click();
  app.document.getElementById("settingDays").value = "0";
  app.document.getElementById("settingSource").value = "both";
  resetCalls();
  app.document.getElementById("applySettings").click();
  await tick();
  check("ikisi de → iki bildirim", doses().length, 2);
  const sortedDates = doses()
    .map(item => at(item).slice(0, 3))
    .sort((a, b) => (a[0] - b[0]) || (a[1] - b[1]) || (a[2] - b[2]));
  check("iki bildirimin tarihleri", sortedDates, [[2027, 1, 7], [2027, 1, 10]]);
  check("türler ayrı", doses().map(item => item.extra.kind).sort(), ["actual", "prescribed"]);

  // --- 5) Bildirimleri kapat: zamanlama yok, panel kalır --------------------
  app.document.getElementById("openSettings").click();
  app.document.getElementById("settingDays").value = "30";
  app.document.getElementById("settingEnabled").checked = false;
  resetCalls([{ id: 7 }]);
  app.document.getElementById("applySettings").click();
  await tick();
  check("kapalı → zamanlama yok", calls.scheduled.length, 0);
  check("kapalı → bekleyenler iptal", calls.cancelled, [{ id: 7 }]);
  check("kapalı → ayar kaydı", daysOf(app).notificationsEnabled, false);
  check("kapalı → uygulama içi panel duruyor", app.document.querySelectorAll("#medicineAlerts .medicine-alert").length > 0, true);
  check("kapalı → ayarlar etkisiz alanları kilitler", app.document.getElementById("settingDays").disabled, true);
  check("kapalı → durum metni", /bildirimler kapalı/.test(app.statusText()), true);
  app.close();

  // --- 6) Panel metni tarih kaynağını söyler --------------------------------
  app = createApp({
    when: [2026, 12, 24, 12, 0],
    records: [medicine({ prescribedEndDate: "26.12.2026" })],
    storage: { [SETTINGS_STORE]: { dateSource: "prescribed", daysBefore: 5 } }
  });
  await tick();
  const panelText = app.document.getElementById("medicineAlerts").textContent;
  check("panel reçete tarihini kullanıyor", /doz bitiş tarihi/.test(panelText), true);
  check("panel kayıt adını gösteriyor", /Parol 500 mg/.test(panelText), true);
  app.close();

  // --- 7) Bozuk ayar kaydı varsayılana döner --------------------------------
  app = createApp({
    when: [2026, 12, 24, 12, 0],
    records: [medicine({ stock: 4, dailyUse: 2 })],
    storage: { [SETTINGS_STORE]: "bozuk" }
  });
  await tick();
  check("bozuk ayar → varsayılan panel çalışıyor", app.document.querySelectorAll("#medicineAlerts .medicine-alert").length > 0, true);
  app.close();

  // --- 8) Toolbar etiketleri tek satıra uygun ------------------------------
  app = createApp({ when: [2026, 12, 24, 12, 0], records: [medicine({ archived: true })] });
  await tick();
  check("arşiv sayacı", [app.document.getElementById("archiveViewLabel").textContent, app.document.getElementById("archiveCount").textContent], ["Arşiv", "1"]);
  check("toplu arşiv etiketi", app.document.getElementById("bulkArchive").textContent, "Arşivle");
  check("tam metin title'da", app.document.getElementById("bulkArchive").title, "Seçili ilaçları arşive kaldır");
  app.document.getElementById("archiveView").click();
  check("arşiv görünümünde geri dönüş etiketi", app.document.getElementById("archiveViewLabel").textContent, "Aktif ilaçlar");
  check("arşiv görünümünde toplu etiket", app.document.getElementById("bulkArchive").textContent, "Geri al");
  app.close();

  const failed = results.filter(ok => !ok).length;
  console.log(failed ? "\n" + failed + " kontrol başarısız" : "\nTüm " + results.length + " kontrol geçti");
  process.exit(failed ? 1 : 0);
})();
