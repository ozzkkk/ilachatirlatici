// Cihazda tutulan yedek geçmişi, sekmeler arası senkron ve bildirim diyaloğu davranışları.
//
//   npm install --no-save jsdom@26 && node test/device.test.cjs
const { createApp, medicine, STORE, SNAPSHOT_STORE } = require("./boot.cjs");

const results = [];
function check(label, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  results.push(ok);
  console.log((ok ? "PASS  " : "FAIL  ") + label + "  → " + JSON.stringify(actual) + (ok ? "" : " (beklenen " + JSON.stringify(expected) + ")"));
}

// --- Yedek geçmişi ---------------------------------------------------------
// İlk açılışta mevcut veri için bir kopya oluşur.
let app = createApp({ records: [medicine()] });
check("ilk açılışta bir kopya", app.snapshots().length, 1);
check("kopyadaki kayıt sayısı", app.snapshots()[0].medicines.length, 1);

// Aynı içerikle yeniden açılış yeni kopya üretmez.
let records = app.saved();
app.close();
app = createApp({ records });
check("aynı içerik: yeni kopya yok", app.snapshots().length, 1);

// Liste değişince (burada silme) kopya eklenir.
const deleteButton = app.document.querySelector(".medicine-row .details .delete");
check("sil düğmesi var", Boolean(deleteButton), true);
deleteButton.click();
check("silme sonrası liste boş", app.saved().length, 0);
check("silme sonrası iki kopya", app.snapshots().length, 2);
check("önceki hâl kopyada duruyor", app.snapshots()[0].medicines.length, 1);

// Geçmiş ekranı kopyaları listeler ve geri yükleme çalışır.
app.document.getElementById("openSnapshots").click();
check("geçmiş ekranı iki satır", app.document.querySelectorAll("#snapshotList .snapshot-row").length, 2);
app.document.querySelectorAll("#snapshotList .snapshot-row")[1].querySelector("button").click();
check("eski kopya geri yüklendi", app.saved().length, 1);
check("geri yüklenen kaydın adı", app.saved()[0].name, "Parol 500 mg");
check("liste yeniden çizildi", /Parol 500 mg/.test(app.listText()), true);

// Geçmiş temizlenebilir.
app.document.getElementById("clearSnapshots").click();
check("geçmiş temizlendi", app.snapshots().length, 0);
app.close();

// En fazla 10 kopya tutulur; en eski kopyalar düşer.
const seeded = count => Array.from({ length: count }, (_, index) => ({
  at: new Date(2026, 11, index + 1, 10, 0).toISOString(),
  medicines: [medicine({ id: "s" + index, name: "Kopya " + (index + 1) })]
}));
app = createApp({ records: [medicine()], storage: { [SNAPSHOT_STORE]: seeded(12) } });
check("en fazla 10 kopya", app.snapshots().length, 10);
check("en eski kopyalar düştü", app.snapshots().some(item => item.medicines[0].name === "Kopya 1"), false);
check("en yeni kopya güncel liste", app.snapshots()[9].medicines[0].name, "Parol 500 mg");
app.close();

// --- Sekmeler arası senkron -------------------------------------------------
app = createApp({ records: [medicine()] });
const otherTab = JSON.stringify([medicine({ id: "x9", name: "Aspirin 100 mg" })]);
app.window.dispatchEvent(new app.window.StorageEvent("storage", { key: STORE, newValue: otherTab }));
check("diğer sekmedeki kayıt listeye yansıdı", /Aspirin 100 mg/.test(app.listText()), true);
check("sekme senkronu bildirilir", /Başka bir sekmede/.test(app.statusText()), true);
app.window.dispatchEvent(new app.window.StorageEvent("storage", { key: "ilgisiz-anahtar", newValue: "x" }));
check("ilgisiz anahtar yok sayılır", /Aspirin 100 mg/.test(app.listText()), true);
app.window.dispatchEvent(new app.window.StorageEvent("storage", { key: STORE, newValue: "bozuk-json" }));
check("bozuk veri listeyi bozmaz", /Aspirin 100 mg/.test(app.listText()), true);
app.close();

// --- Bildirim diyaloğu ------------------------------------------------------
function notificationStub(window) {
  window.Notification = class Notification {
    static permission = "default";
    static async requestPermission() { return "granted"; }
  };
}
app = createApp({
  records: [medicine()],
  storage: { "ilac-notification-permission-asked-v1": "" },
  stub: notificationStub
});
const dialog = app.document.getElementById("notificationPermissionDialog");
check("bildirim diyaloğu açıldı", dialog.open, true);
check("ESC öncesi işaret yok", app.window.localStorage.getItem("ilac-notification-permission-asked-v1"), "");
dialog.dispatchEvent(new app.window.Event("cancel"));
check("ESC sonrası bir daha sorulmaz", app.window.localStorage.getItem("ilac-notification-permission-asked-v1"), "1");
app.close();

const failed = results.filter(ok => !ok).length;
console.log(failed ? "\n" + failed + " kontrol başarısız" : "\nTüm " + results.length + " kontrol geçti");
process.exit(failed ? 1 : 0);
