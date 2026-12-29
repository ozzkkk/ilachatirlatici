// PR #112: Android ana ekran widget veri köprüsü testleri.
// - Günlük, haftalık, aylık, saatlik tekrarların bugünün tarihine göre filtrelenmesi.
// - Başlangıç/bitiş tarihi dışındaki hatırlatıcıların hariç tutulması.
// - Kayıtlı ilaçlar ve bugünkü ilaçların birlikte gönderilmesi.
// - Sekmeler arası storage olayı sonrası WidgetBridge.sync çağrısı.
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

(async () => {
  // 2026-12-24 = Perşembe (ISO weekday 4)
  const syncCalls = [];
  const app = createApp({
    when: [2026, 12, 24, 10, 0],
    records: [
      medicine({ id: "m1", name: "Prograf 1 mg", stock: 28, dailyUse: 2, doseUnit: "kapsül" }),
      medicine({ id: "m2", name: "Ecopirin 100 mg", stock: 10, dailyUse: 1, doseUnit: "tablet" }),
      medicine({ id: "m3", name: "Arşiv İlaç", stock: 5, dailyUse: 1, archived: true })
    ],
    storage: {
      // Bu test ilaç adlarının widget'a gidişini doğrular; gizlilik açıkken ayrı test dosyasında denetlenir.
      "ilac-takip-settings-v1": { notificationPrivacy: false },
      [REMINDER_STORE]: [
        { id: "r_daily", kind: "medicine", medicineId: "m1", repeat: "daily", time: "09:00", startDate: "2026-12-01", enabled: true },
        { id: "r_weekly_hit", kind: "medicine", medicineId: "m2", repeat: "weekly", weekday: 4, time: "13:00", startDate: "2026-12-01", enabled: true },
        { id: "r_weekly_miss", kind: "medicine", medicineId: "m2", repeat: "weekly", weekday: 1, time: "14:00", startDate: "2026-12-01", enabled: true },
        { id: "r_monthly_hit", kind: "medicine", medicineId: "m1", repeat: "monthly", dayOfMonth: 24, time: "18:00", startDate: "2026-12-01", enabled: true },
        { id: "r_monthly_miss", kind: "medicine", medicineId: "m1", repeat: "monthly", dayOfMonth: 10, time: "19:00", startDate: "2026-12-01", enabled: true },
        { id: "r_hourly", kind: "medicine", medicineId: "m2", repeat: "hourly", time: "08:15", startDate: "2026-12-01", enabled: true },
        { id: "r_future", kind: "medicine", medicineId: "m1", repeat: "daily", time: "21:00", startDate: "2026-12-30", enabled: true },
        { id: "r_ended", kind: "medicine", medicineId: "m1", repeat: "daily", time: "22:00", startDate: "2026-11-01", endDate: "2026-12-20", enabled: true },
        { id: "r_appt", kind: "appointment", title: "Kontrol", repeat: "daily", time: "15:00", startDate: "2026-12-01", enabled: true }
      ]
    },
    stub: window => {
      window.Capacitor = {
        isNativePlatform: () => true,
        Plugins: {
          WidgetBridge: {
            sync: async payload => { syncCalls.push(payload); return { saved: true }; },
            clear: async () => ({ cleared: true })
          }
        }
      };
    }
  });
  await tick();

  check("açılışta WidgetBridge.sync çağrıldı", syncCalls.length >= 1, true);
  const last = syncCalls[syncCalls.length - 1];
  check("aktif ilaçlar gönderildi (arşiv hariç)", last.medicines.map(m => m.id), ["m1", "m2"]);
  check("ilaç stok etiketi doğru", last.medicines[0].stockLabel, "28 kapsül");

  const todayIds = last.todayItems.map(item => item.id);
  check("bugünkü hatırlatıcılar doğru filtrelendi (günlük+saatlik+haftalık/aylık eşleşen)",
    todayIds.includes("r_daily") && todayIds.includes("r_hourly") &&
    todayIds.includes("r_weekly_hit") && todayIds.includes("r_monthly_hit"), true);
  check("bugün gerçekleşmeyen haftalık/aylık/gelecek/bitmiş/randevu hariç tutuldu",
    ["r_weekly_miss", "r_monthly_miss", "r_future", "r_ended", "r_appt"].filter(id => todayIds.includes(id)), []);
  check("saatlik etiket doğru", last.todayItems.find(item => item.id === "r_hourly")?.name.includes("Saatlik :15"), true);

  // Sekmeler arası storage olayı widget'ı güncellemeli
  const countBefore = syncCalls.length;
  const updated = [
    medicine({ id: "m1", name: "Prograf 1 mg", stock: 26, dailyUse: 2, doseUnit: "kapsül" })
  ];
  app.window.dispatchEvent(new app.window.StorageEvent("storage", {
    key: STORE,
    newValue: JSON.stringify(updated)
  }));
  await tick();
  check("storage olayı WidgetBridge.sync tetikler", syncCalls.length > countBefore, true);
  check("storage olayı güncel stoku aktarır", syncCalls[syncCalls.length - 1].medicines[0].stockLabel, "26 kapsül");

  // Widget yerleşimi: iki bölüm minimum boyutta sığmalı (3 satır yükseklik, yeniden boyutlandırılabilir)
  const fs = require("fs");
  const info = fs.readFileSync("android/app/src/main/res/xml/medicine_widget_info.xml", "utf8");
  const layout = fs.readFileSync("android/app/src/main/res/layout/widget_medicine_summary.xml", "utf8");
  check("widget minHeight 180dp ve targetCellHeight 3", /minHeight="180dp"/.test(info) && /targetCellHeight="3"/.test(info), true);
  check("widget yeniden boyutlandırılabilir", /resizeMode="horizontal\|vertical"/.test(info), true);
  check("her iki widget bölümü en fazla 3 satır", (layout.match(/android:maxLines="3"/g) || []).length, 2);

  const failed = results.filter(ok => !ok).length;
  if (failed) {
    console.log("\n" + failed + " kontrol başarısız");
    process.exit(1);
  }
  console.log("\nTüm " + results.length + " kontrol geçti");
  process.exit(0);
})();
