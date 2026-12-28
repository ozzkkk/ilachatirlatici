// Capacitor/Android yerel bildirim köprüsü (APK) testleri.
//
//   npm install && node test/native.test.cjs
const { createApp, medicine } = require("./boot.cjs");

const results = [];
function check(label, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  results.push(ok);
  console.log((ok ? "PASS  " : "FAIL  ") + label + "  → " + JSON.stringify(actual) + (ok ? "" : " (beklenen " + JSON.stringify(expected) + ")"));
}

const tick = () => new Promise(resolve => setTimeout(resolve, 10));
const SETTINGS_STORE = "ilac-takip-settings-v1";

function capacitorStub(calls, { permission = "granted" } = {}) {
  return window => {
    window.Capacitor = {
      isNativePlatform: () => true,
      Plugins: {
        LocalNotifications: {
          checkPermissions: async () => ({ display: permission }),
          requestPermissions: async () => ({ display: permission }),
          getPending: async () => ({ notifications: calls.pending }),
          cancel: async payload => { calls.cancelled.push(...payload.notifications); },
          schedule: async payload => { calls.scheduled.push(...payload.notifications); }
        }
      }
    };
  };
}

(async () => {
  // --- 1) Bitişten 3 gün önce 09:00 için zamanlanır -------------------------
  let calls = { pending: [], cancelled: [], scheduled: [] };
  let app = createApp({
    when: [2026, 12, 24, 12, 0],
    records: [medicine({ stock: 30, dailyUse: 2, stockUpdatedAt: "2026-12-24" })],
    storage: { "ilac-takip-settings-v1": JSON.stringify({ notificationPrivacy: false }) },
    stub: capacitorStub(calls)
  });
  await tick();
  // Haftalık özet bildirimi listede ayrı bir kayıttır; ilaç bildirimlerini ayırıyoruz.
  const doses = () => calls.scheduled.filter(item => !(item.extra && item.extra.kind === "weekly-summary"));
  check("bir bildirim zamanlandı", doses().length, 1);
  check("başlık", doses()[0]?.title, "İlaç hatırlatması");
  check("gövde ilaç adını içerir", /Parol 500 mg/.test(doses()[0]?.body || ""), true);
  check("zamanlama allowWhileIdle", doses()[0]?.schedule?.allowWhileIdle, true);

  // Haftalık uyum özeti: her pazartesi 09:00 (Capacitor'de 2 = pazartesi)
  const weekly = calls.scheduled.find(item => item.extra && item.extra.kind === "weekly-summary");
  check("haftalık özet bildirimi var", Boolean(weekly), true);
  check("haftalık özet zamanlaması", weekly?.schedule?.on, {weekday: 2, hour: 9, minute: 0});
  check("haftalık özet tekrarlanır", weekly?.schedule?.repeats, true);
  check("haftalık özet uygulama kapalıyken de çalar", weekly?.schedule?.allowWhileIdle, true);
  check("haftalık özet başlığı", weekly?.title, "Haftalık uyum özeti");
  check("haftalık özet gövdesi", /Geçen hafta|işaretlenen doz yok/.test(weekly?.body || ""), true);
  check("haftalık özet kimliği pozitif", Number.isInteger(weekly?.id) && weekly.id > 0, true);
  check("haftalık özet dosyada benzersiz", calls.scheduled.filter(item => item.id === weekly?.id).length, 1);

  // stock 30 / günlük 2 -> 15 gün -> 24 Aralık'tan itibaren 2027-01-07; 3 gün önce 2027-01-04 09:00
  const scheduledAt = doses()[0]?.schedule?.at;
  check("zamanlama tarihi (bitiş - 3 gün, 09:00)", [
    scheduledAt?.getFullYear(), scheduledAt?.getMonth() + 1, scheduledAt?.getDate(), scheduledAt?.getHours()
  ], [2027, 1, 4, 9]);
  check("bildirim kimliği pozitif tamsayı", Number.isInteger(doses()[0]?.id) && doses()[0].id > 0, true);
  check("kimlik ilaçla ilişkilendirilmiş", doses()[0]?.extra?.medicineId, "m1");

  // --- 2) Aynı ilaç için kimlik kararlı --------------------------------------
  const firstId = doses()[0].id;
  calls = { pending: [], cancelled: [], scheduled: [] };
  app.close();
  app = createApp({
    when: [2026, 12, 24, 12, 0],
    records: [medicine({ stock: 30, dailyUse: 2, stockUpdatedAt: "2026-12-24" })],
    stub: capacitorStub(calls)
  });
  await tick();
  check("aynı ilaç/tarih aynı kimlik", doses()[0]?.id, firstId);

  // --- 3) Eski zamanlamalar iptal edilir -------------------------------------
  check("önceki bildirim iptal edildi", calls.cancelled.length, 0); // ilk açılışta bekleyen yok
  app.close();
  calls = { pending: [{ id: firstId }], cancelled: [], scheduled: [] };
  app = createApp({
    when: [2026, 12, 24, 12, 0],
    records: [medicine({ stock: 30, dailyUse: 2, stockUpdatedAt: "2026-12-24" })],
    stub: capacitorStub(calls)
  });
  await tick();
  check("bekleyen bildirim iptal edildi", calls.cancelled, [{ id: firstId }]);
  check("yeniden zamanlandı", doses().length, 1);

  // --- 4) Geçmiş tarihli hatırlatma kurulmaz ---------------------------------
  app.close();
  calls = { pending: [], cancelled: [], scheduled: [] };
  app = createApp({
    when: [2026, 12, 24, 12, 0],
    records: [medicine({ stock: 2, dailyUse: 2, stockUpdatedAt: "2026-12-24" })],
    stub: capacitorStub(calls)
  });
  await tick();
  check("geçmişe bildirim kurulmaz", doses().length, 0);
  check("geçmiş ilaçta da haftalık özet kurulur", calls.scheduled.filter(item => item.extra && item.extra.kind === "weekly-summary").length, 1);

  // --- 5) Arşivlenmiş ilaç atlanır -------------------------------------------
  app.close();
  calls = { pending: [], cancelled: [], scheduled: [] };
  app = createApp({
    when: [2026, 12, 24, 12, 0],
    records: [medicine({ archived: true })],
    stub: capacitorStub(calls)
  });
  await tick();
  check("arşivdeki ilaç için bildirim yok", doses().length, 0);

  // --- 5b) Haftalık özet ayarı kapatılınca planlanmaz ------------------------
  app.close();
  calls = { pending: [], cancelled: [], scheduled: [] };
  app = createApp({
    when: [2026, 12, 24, 12, 0],
    records: [medicine({ stock: 30, dailyUse: 2, stockUpdatedAt: "2026-12-24" })],
    storage: { [SETTINGS_STORE]: { weeklySummary: false } },
    stub: capacitorStub(calls)
  });
  await tick();
  check("haftalık özet kapalıyken planlanmaz", calls.scheduled.filter(item => item.extra && item.extra.kind === "weekly-summary").length, 0);
  check("haftalık özet kapalıyken ilaç bildirimi sürer", doses().length, 1);

  // --- 6) İzin reddedilirse zamanlama yapılmaz -------------------------------
  app.close();
  calls = { pending: [], cancelled: [], scheduled: [] };
  app = createApp({
    when: [2026, 12, 24, 12, 0],
    records: [medicine()],
    stub: capacitorStub(calls, { permission: "denied" })
  });
  await tick();
  check("izin yoksa zamanlama yok", calls.scheduled.length, 0);

  // --- 7) Native tarafta web bildirim diyaloğu açılmaz -----------------------
  check(
    "bildirim izni diyaloğu açılmadı",
    app.document.getElementById("notificationPermissionDialog").open,
    false
  );

  // --- 8) Tarayıcıda (native değil) köprü devre dışı -------------------------
  app.close();
  calls = { pending: [], cancelled: [], scheduled: [] };
  app = createApp({ when: [2026, 12, 24, 12, 0], records: [medicine()] });
  await tick();
  check("tarayıcıda zamanlama yapılmaz", calls.scheduled.length, 0);
  app.close();

  const failed = results.filter(ok => !ok).length;
  console.log(failed ? "\n" + failed + " kontrol başarısız" : "\nTüm " + results.length + " kontrol geçti");
  process.exit(failed ? 1 : 0);
})();
