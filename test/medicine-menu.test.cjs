// Tur 39 (#82): ilaç kartlarındaki ⌄ oku kaldırıldı; yerine ⋮ açılır menüsü geldi.
// Menü öğeleri: Ayrıntılar · Düzenle · ＋ Stok ekle · −1 doz · Sil (arşivde: Arşivden çıkar).
// Tek açık menü kuralı; dış tık ve Escape ile kapanır.
//
//   npm install --no-save jsdom@26 && node test/medicine-menu.test.cjs
const fs = require("node:fs");
const path = require("node:path");
const { createApp, medicine } = require("./boot.cjs");

const results = [];
function check(label, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  results.push(ok);
  console.log((ok ? "PASS  " : "FAIL  ") + label + "  → " + JSON.stringify(actual) + (ok ? "" : " (beklenen " + JSON.stringify(expected) + ")"));
}
const appJs = fs.readFileSync(path.join(__dirname, "..", "app.js"), "utf8");
const css = fs.readFileSync(path.join(__dirname, "..", "styles.css"), "utf8");
const tick = (ms = 0) => new Promise(resolve => setTimeout(resolve, ms));

// --- Kaynak düzeyi: eski ok/mantık tamamen gitmiş olmalı --------------------
check("⌄ expand düğmesi kaldırıldı", /class="expand"/.test(appJs), false);
check("expandedMedicineId mantığı kaldırıldı", ["expandedMedicineId", "toggleDetails"].filter(name => appJs.includes(name)), []);
check("medicine-title-toggle sınıfı kaldırıldı", appJs.includes("medicine-title-toggle"), false);
check("⋮ düğmesi aria-haspopup'lı", /class="kebab" aria-haspopup="true" aria-expanded="false" aria-label="İlaç işlemleri"/.test(appJs), true);
check("menü kapsayıcısı role=menu", /class="medicine-menu hidden" role="menu"/.test(appJs), true);
check("menü öğeleri sınıf adları", ["menu-detail", "menu-edit", "menu-stock-add", "menu-stock-minus", "menu-delete", "menu-restore"]
  .filter(name => appJs.includes(name)).length, 6);
check("menü etiketleri sıralı", ["Ayrıntılar", "Düzenle", "＋ Stok ekle", "−1 doz", "Sil", "Arşivden çıkar"]
  .map(label => appJs.indexOf('">' + label + "</button>")).every(index => index > 0), true);
check("dış tık kapatma dinleyicisi (paylaşımlı)", /closest\("\.medicine-menu,\.reminder-menu,\.kebab,\.reminder-kebab"\)/.test(appJs), true);
check("Escape ile kapatma", /event\.key === "Escape"/.test(appJs), true);
check("tek açık menü kuralı", /openMenu=\(\)=>\{[\s\S]*?querySelectorAll\("\.medicine-row \.medicine-menu"\)/.test(appJs), true);
check("CSS: menü karta göre konumlanır", /\.medicine-menu,\.reminder-menu\{position:absolute;/.test(css), true);
check("CSS: koyu tema menü arka planı", /:root\[data-theme="dark"\] \.medicine-menu,:root\[data-theme="dark"\] \.reminder-menu\{background:#1b2027\}/.test(css), true);
check("CSS: ⋮ odak halkası", /\.kebab:focus-visible/.test(css), true);
check("CSS: eski details/expand kuralları yok", [/\.expand\{/.test(css), /\.medicine-actions\{/.test(css), /\.details \.medicine-actions/.test(css)], [false, false, false]);

// --- Davranış: jsdom üzerinde gerçek liste ---------------------------------
(async () => {
  const app = createApp({
    when: [2026, 12, 24, 8, 0],  // 09:00 stok düşümünden önce: yüklemede doz düşülmez
    records: [
      medicine({ id: "m1", name: "Parol 500 mg", stock: 10, dailyUse: 2, stockUpdatedAt: "2026-12-24" }),
      medicine({ id: "m2", name: "Aspirin 100 mg", stock: 5, dailyUse: 1, stockUpdatedAt: "2026-12-24" })
    ],
    stub: window => { window.prompt = () => "25"; }
  });
  await tick();
  const doc = app.document;
  const rows = () => [...doc.querySelectorAll(".medicine-row")];
  const rowOf = id => doc.querySelector('.medicine-row[data-medicine-id="' + id + '"]');
  const menuState = id => {
    const row = rowOf(id);
    return [row.querySelector(".medicine-menu").classList.contains("hidden"),
      row.querySelector(".kebab").getAttribute("aria-expanded")];
  };

  check("iki satır, iki ⋮ düğmesi", rows().map(row => Boolean(row.querySelector(".kebab"))), [true, true]);
  check("menüler başta kapalı", rows().map(row => menuState(row.dataset.medicineId)), [[true, "false"], [true, "false"]]);

  // Aç/kapa: tek menü kuralı
  rowOf("m1").querySelector(".kebab").click();
  check("m1 menüsü açıldı", menuState("m1"), [false, "true"]);
  check("m2 menüsü hâlâ kapalı", menuState("m2"), [true, "false"]);
  rowOf("m2").querySelector(".kebab").click();
  check("ikinci menü açılınca birinci kapanır", [menuState("m1"), menuState("m2")], [[true, "false"], [false, "true"]]);
  rowOf("m2").querySelector(".kebab").click();
  check("⋮ tekrar dokununca kapanır", menuState("m2"), [true, "false"]);

  // Escape ve dış tık
  rowOf("m1").querySelector(".kebab").click();
  doc.dispatchEvent(new app.window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  check("Escape menüyü kapatır", menuState("m1"), [true, "false"]);
  rowOf("m1").querySelector(".kebab").click();
  doc.querySelector(".topbar").dispatchEvent(new app.window.MouseEvent("click", { bubbles: true }));
  check("dış tık menüyü kapatır", menuState("m1"), [true, "false"]);

  // ⋮ kart gövdesi gibi davranmaz: menü düğmesi detay sayfasını açmaz
  const detail = doc.getElementById("medicineDetailDialog");
  rowOf("m1").querySelector(".kebab").click();
  rowOf("m1").querySelector(".menu-detail").click();
  await tick();
  check("menüden Ayrıntılar detayı açar", [detail.open, menuState("m1")], [true, [true, "false"]]);
  detail.close();

  // Menüden Düzenle: form penceresi açılır ve ilaç adıyla dolar
  rowOf("m1").querySelector(".kebab").click();
  rowOf("m1").querySelector(".menu-edit").click();
  await tick();
  const editDialog = doc.getElementById("medicineDialog");
  check("menüden Düzenle formu açar", [editDialog.open, doc.getElementById("dialogTitle").textContent],
    [true, "İlaç bilgilerini düzenle"]);
  editDialog.close();
  check("menü eyleminden sonra kapalı", menuState("m1"), [true, "false"]);

  // Menüden ＋ Stok ekle: prompt → 25 eklendi
  rowOf("m1").querySelector(".kebab").click();
  rowOf("m1").querySelector(".menu-stock-add").click();
  await tick();
  check("menüden stok eklendi", app.saved()[0].stock, 35);
  check("stok durum metni", /stoğuna 25 eklendi/.test(doc.getElementById("status").textContent), true);

  // Menüden −1 doz
  rowOf("m1").querySelector(".kebab").click();
  rowOf("m1").querySelector(".menu-stock-minus").click();
  await tick();
  check("menüden 1 doz düşüldü", app.saved()[0].stock, 34);
  check("doz durum metni", /1 doz düşüldü/.test(doc.getElementById("status").textContent), true);

  // Menüden Sil
  rowOf("m1").querySelector(".kebab").click();
  rowOf("m1").querySelector(".menu-delete").click();
  await tick();
  check("menüden silindi", app.saved().length, 1);
  check("silme durum metni", /listeden silindi/.test(doc.getElementById("status").textContent), true);
  check("kalan satırın menüsü tam", rowOf("m2").querySelectorAll(".medicine-menu button").length, 5);

  // Arşiv görünümünde Sil yerine Arşivden çıkar
  doc.getElementById("archiveView").click();
  await tick();
  check("arşiv boşsa satır yok", rows().length, 0);
  app.close();

  const app2 = createApp({
    when: [2026, 12, 24, 8, 0],  // 09:00 stok düşümünden önce: yüklemede doz düşülmez
    records: [medicine({ id: "m1", name: "Parol 500 mg", archived: true, stockUpdatedAt: "2026-12-24" })],
    stub: window => { window.prompt = () => "25"; }
  });
  await tick();
  const doc2 = app2.document;
  doc2.getElementById("archiveView").click();
  await tick();
  const arow = doc2.querySelector(".medicine-row");
  check("arşiv satırında menü", [Boolean(arow?.querySelector(".kebab")), arow?.querySelector(".medicine-menu.hidden") !== null],
    [true, true]);
  arow.querySelector(".kebab").click();
  check("arşivde Sil yerine Arşivden çıkar", [...arow.querySelectorAll(".medicine-menu button")].map(b => b.textContent),
    ["Ayrıntılar", "Düzenle", "＋ Stok ekle", "−1 doz", "Arşivden çıkar"]);
  arow.querySelector(".menu-restore").click();
  await tick();
  check("arşivden çıkarma çalıştı", app2.saved().map(m => m.archived), [false]);
  check("hata yok", [app2.errors.length, app.errors.length], [0, 0]);
  app2.close();

  const failed = results.filter(ok => !ok).length;
  console.log("\n" + (failed ? failed + " kontrol başarısız" : "Tüm " + results.length + " kontrol geçti"));
  process.exit(failed ? 1 : 0);
})().catch(error => { console.error(error); process.exit(1); });
