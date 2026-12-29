// Android ana ekran widget veri köprüsü (Bugün özeti).
// - Sayılar (Alındı / Bekliyor / Alınmadı) ve sıradaki doz uygulamanın Bugün kartıyla aynı hesaptan gelir.
// - Bekleyen dozlar saatiyle birlikte gönderilir; "sıradaki" seçimi Android tarafında yapılır.
// - Doz durumu, ilaç ekleme/değişiklik ve sekmeler arası değişimde widget güncellenir.
// - Layout/sağlayıcı/çizilebilir kaynakları birbiriyle uyumludur.
const fs = require("fs");
const path = require("path");
const { createApp, medicine } = require("./boot.cjs");

const results = [];
function check(label, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  results.push(ok);
  console.log((ok ? "PASS  " : "FAIL  ") + label + "  → " + JSON.stringify(actual) + (ok ? "" : " (beklenen " + JSON.stringify(expected) + ")"));
}
const tick = (ms = 60) => new Promise(resolve => setTimeout(resolve, ms));
const STORE = "ilac-hatirlatici-v1";
const REMINDER_STORE = "ilac-takip-reminders-v1";
const REMINDER_LOG_STORE = "ilac-takip-reminder-log-v1";
const SETTINGS_STORE = "ilac-takip-settings-v1";
const ROOT = path.join(__dirname, "..");
const read = file => fs.readFileSync(path.join(ROOT, file), "utf8");

// 24.12.2026 Perşembe 10:00 (sabit "şimdi")
const reminder = (id, extra) => ({
  id, kind: "medicine", medicineId: "m2", repeat: "daily", time: "09:00",
  startDate: "2026-12-01", enabled: true, ...extra
});
const reminders = [
  reminder("r_a", { medicineId: "m1", time: "09:00" }),          // alındı (log: taken)
  reminder("r_b", { medicineId: "m2", time: "11:00" }),          // bekliyor, gelecek
  reminder("r_c", { medicineId: "m1", time: "08:00" }),          // alınmadı (log: missed)
  reminder("r_d", { medicineId: "m2", time: "07:00" }),          // geçmiş, işaretsiz → bekliyor (geçmiş)
  reminder("r_e", { medicineId: "m2", time: "20:00" }),          // bekliyor, gelecek
  reminder("r_off", { medicineId: "m1", time: "12:00", enabled: false }), // kapalı: hariç
  reminder("r_appt", { kind: "appointment", title: "Kontrol", time: "15:00" }) // randevu: hariç
];
const records = [
  medicine({ id: "m1", name: "Prograf 1 mg", stock: 28, dailyUse: 2, doseUnit: "kapsül" }),
  medicine({ id: "m2", name: "Ecopirin 100 mg", stock: 10, dailyUse: 1, doseUnit: "tablet" })
];
const logFor = () => ({
  "r_a|2026-12-24T09:00": { state: "taken", at: 1 },
  "r_c|2026-12-24T08:00": { state: "missed", at: 1 }
});

// Son senkronize özet: bugünün bloğu düz alanlarda (taken/waiting/missed/upcoming),
// tüm gün blokları "days" altında. Sızıntı kontrolü tüm günleri görür.
const todayKey = "2026-12-24";
const flatten = payload => {
  const today = (payload.days || []).find(d => d.day === todayKey) || {taken: 0, waiting: 0, missed: 0, upcoming: []};
  return {privacy: payload.privacy, ...today, days: payload.days};
};

function harness(settings, extra = {}) {
  const syncCalls = [];
  const storage = {
    [REMINDER_STORE]: extra.reminders || reminders,
    [REMINDER_LOG_STORE]: extra.log || logFor(),
    [SETTINGS_STORE]: settings
  };
  const app = createApp({
    when: [2026, 12, 24, 10, 0],
    records: extra.records || records,
    storage,
    stub: window => {
      window.Capacitor = {
        isNativePlatform: () => true,
        Plugins: { WidgetBridge: { sync: async payload => { syncCalls.push(payload); return { saved: true }; }, clear: async () => ({ cleared: true }) } }
      };
    }
  });
  return { app, syncCalls, last: () => flatten(syncCalls[syncCalls.length - 1]) };
}

(async () => {
  // 1) Sayılar ve bekleyen dozlar (gizlilik kapalı: adlar gider)
  let h = harness({ notificationPrivacy: false });
  await tick();
  let p = h.last();
  check("şema 3 ile gönderildi (privacy/taken/waiting/missed/upcoming)", [p.privacy, p.taken, p.waiting, p.missed, Array.isArray(p.upcoming)], [false, 1, 3, 1, true]);
  check("bekleyen dozlar saatiyle sıralı", p.upcoming.map(item => item.time), ["07:00", "11:00", "20:00"]);
  check("gizlilik kapalıyken doz adı gider", p.upcoming.map(item => item.name), ["Ecopirin 100 mg", "Ecopirin 100 mg", "Ecopirin 100 mg"]);
  check("kapalı/randevu dozları sayılara girmez (toplam 5)", p.taken + p.waiting + p.missed, 5);
  check("geçmiş işaretsiz doz bekliyor sayılır ve listede gelir", p.upcoming[0].atMs < Date.UTC(2026, 11, 24, 11, 0), true);
  h.app.close();

  // 2) Doz durumu başka sekmede değişince widget hemen güncellenir
  h = harness({ notificationPrivacy: false });
  await tick();
  const before = h.syncCalls.length;
  const log = logFor();
  log["r_b|2026-12-24T11:00"] = { state: "taken", at: 2 };
  h.app.window.localStorage.setItem(REMINDER_LOG_STORE, JSON.stringify(log));
  h.app.window.dispatchEvent(new h.app.window.StorageEvent("storage", { key: REMINDER_LOG_STORE, newValue: "{}" }));
  await tick();
  check("log değişimi widget'ı günceller", h.syncCalls.length > before, true);
  check("alınan doz sayısı güncellenir (taken 2, waiting 2)", [h.last().taken, h.last().waiting], [2, 2]);
  h.app.close();

  // 3) Doz yokken: sayılar 0, liste boş
  h = harness({ notificationPrivacy: false }, { reminders: [], log: {} });
  await tick();
  check("hatırlatıcı yokken sayılar 0 ve liste boş", [h.last().taken, h.last().waiting, h.last().missed, h.last().upcoming], [0, 0, 0, []]);
  h.app.close();

  // 4) Sekmeler arası ilaç değişimi widget'ı günceller (mevcut davranış korunur)
  h = harness({ notificationPrivacy: false });
  await tick();
  const countBefore = h.syncCalls.length;
  h.app.window.dispatchEvent(new h.app.window.StorageEvent("storage", {
    key: STORE,
    newValue: JSON.stringify([medicine({ id: "m1", name: "Prograf 1 mg", stock: 26, dailyUse: 2, doseUnit: "kapsül" })])
  }));
  await tick();
  check("ilaç değişimi storage olayıyla widget'a gider", h.syncCalls.length > countBefore, true);
  h.app.close();

  // 6) Gün blokları: 7 gün, yerel gün anahtarları ardışık; yarının kaydı bugüne karışmaz
  const tomorrowLog = { ...logFor(), "r_a|2026-12-25T09:00": { state: "taken", at: 3 } };
  h = harness({ notificationPrivacy: false }, { log: tomorrowLog });
  await tick();
  let days = h.last().days;
  check("7 gün bloğu gönderilir", days.length, 7);
  check("gün anahtarları bugünden başlayıp ardışık", days.map(d => d.day), ["2026-12-24", "2026-12-25", "2026-12-26", "2026-12-27", "2026-12-28", "2026-12-29", "2026-12-30"]);
  check("bugünün sayıları yarının kaydından etkilenmez (1/3/1)", [days[0].taken, days[0].waiting, days[0].missed], [1, 3, 1]);
  check("yarının sayıları kendi kaydıyla gelir (1/4/0)", [days[1].taken, days[1].waiting, days[1].missed], [1, 4, 0]);
  check("her gün aynı doz sayısını toplar (randevu/kapalı hariç 5)", days.every(d => d.taken + d.waiting + d.missed === 5), true);
  h.app.close();

  // 7) Gizlilik açıkken tüm günlerin dozlarında ad yok
  h = harness({ notificationPrivacy: true });
  await tick();
  days = h.last().days;
  check("gizlilik açık: bütün günlerin doz adları boş", days.flatMap(d => d.upcoming).every(item => item.name === ""), true);
  check("gizlilik açık: gün blokları yine de gönderilir", days.length, 7);
  h.app.close();

  // 5) Kaynak uyumu: sağlayıcının kullandığı tüm view kimlikleri ve çizilebilir kaynaklar mevcut
  const provider = read("android/app/src/main/java/com/ozzkkk/ilactakip/widget/MedicineWidgetProvider.kt");
  const layout = read("android/app/src/main/res/layout/widget_medicine_summary.xml");
  const providerIds = [...provider.matchAll(/R\.id\.(\w+)/g)].map(m => m[1]);
  const layoutIds = [...layout.matchAll(/@\+id\/(\w+)/g)].map(m => m[1]);
  check("sağlayıcının kullandığı tüm view kimlikleri düzende var", providerIds.filter(id => !layoutIds.includes(id)), []);
  const drawables = [...layout.matchAll(/@drawable\/(\w+)/g)].map(m => m[1]);
  const missingDrawables = drawables.filter(name => !fs.existsSync(path.join(ROOT, "android/app/src/main/res/drawable", name + ".xml")));
  check("düzendeki çizilebilir kaynaklar mevcut", missingDrawables, []);
  check("düzen içeriği dikey ortalanır ve üst satır varsayılan gizli", /android:gravity="center_vertical"/.test(layout) && /widgetSubtitle[\s\S]*?android:visibility="gone"/.test(layout), true);
  check("kart etiketleri ALINDI / BEKLİYOR / ALINMADI", ["ALINDI", "BEKLİYOR", "ALINMADI"].every(label => layout.includes('android:text="' + label + '"')), true);

  const failed = results.filter(ok => !ok).length;
  if (failed) {
    console.log("\n" + failed + " kontrol başarısız");
    process.exit(1);
  }
  console.log("\nTüm " + results.length + " kontrol geçti");
  process.exit(0);
})().catch(error => { console.error(error); process.exit(1); });
