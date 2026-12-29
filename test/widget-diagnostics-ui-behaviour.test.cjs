#!/usr/bin/env node
/*
 * Widget teşhis raporu bölümünün DAVRANIŞ testi (Issue #121) — jsdom.
 *
 * Statik test (widget-diagnostics-ui.test.cjs) kodu denetler; bu test gerçekten çalıştırır:
 * sahte native köprü (`Capacitor.Plugins.WidgetDiagnostics`) ile bölümün görünürlüğünü,
 * "rapor henüz oluşmadı" durumunu, sekmeleri, paylaşım metnini ve dumpsys içe aktarmayı
 * doğrular. İlaç listesi bilerek dolu: paylaşılan metne ilaç adı SIZMAMALI.
 *
 * Cihaz davranışı (launcher'ın verdiği boyutlar) burada ölçülmez — o adım cihazda yapılır.
 */
"use strict";

const { createApp, medicine } = require("./boot.cjs");

const results = [];
function check(label, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  results.push(ok);
  console.log(`${ok ? "PASS  " : "FAIL  "}${label}  → ${JSON.stringify(actual)}` +
    (ok ? "" : ` (beklenen ${JSON.stringify(expected)})`));
}
const settle = async (rounds = 8) => {
  for (let index = 0; index < rounds; index += 1) {
    await new Promise(resolve => setImmediate(resolve));
  }
};

const REPORT_TEXT = [
  "# İlaç Takip widget teşhis raporu",
  "| zaman | tetik | ölçülen içerik |",
  "| 2026-12-29 12:00:00 | optionsChanged | 131.2dp |"
].join("\n");
const ENTRIES_TEXT = '{"zaman":"2026-12-29 12:00:00","tetikleyici":"onUpdate","secilenH":220}\n';

function fakeDiagnostics(options = {}) {
  const calls = { read: [], shareText: [], importDumpsys: [], status: 0 };
  const files = options.files || {
    "report.md": REPORT_TEXT,
    "entries.jsonl": ENTRIES_TEXT,
    "dumpsys.txt": null
  };
  const bridge = {
    async status() {
      calls.status += 1;
      return {
        enabled: options.enabled !== false,
        dir: "/sdcard/Android/data/com.ozzkkk.ilactakip/files/widget-diagnostics",
        files: Object.keys(files).map(name => ({
          name,
          exists: Boolean(files[name]),
          size: files[name] ? files[name].length : 0,
          modified: files[name] ? 1735000000000 : 0
        }))
      };
    },
    async read(payload) {
      calls.read.push(payload.name);
      const text = files[payload.name];
      if (!text) throw new Error("Dosya yok: " + payload.name);
      return { name: payload.name, text, size: text.length, modified: 1735000000000, mimeType: "text/plain" };
    },
    async importDumpsys(payload) {
      calls.importDumpsys.push(payload.text);
      files["dumpsys.txt"] = "AppWidget id=1 provider=com.ozzkkk.ilactakip";
      return { saved: true, fileName: "dumpsys.txt", keptLines: 3, totalLines: 40, filtered: true };
    },
    async shareText(payload) {
      calls.shareText.push(payload);
      return { shared: true, truncated: false };
    }
  };
  return { bridge, calls, files };
}

function mount(options = {}) {
  const fake = options.fake || fakeDiagnostics();
  const clipboard = [];
  const app = createApp({
    records: [medicine({ name: "Gizli İlaç 500 mg" })],
    stub(window) {
      if (options.native === false) return;
      window.Capacitor = { isNativePlatform: () => true, Plugins: { WidgetDiagnostics: fake.bridge } };
      Object.defineProperty(window.navigator, "clipboard", {
        value: { writeText: async (text) => { clipboard.push(text); } },
        configurable: true
      });
    }
  });
  return { app, fake, clipboard };
}

async function main() {
  // --- 1) Tarayıcıda (köprü yok) bölüm gizli kalır ------------------------------------------
  {
    const { app } = mount({ native: false });
    app.document.getElementById("openSettings").click();
    await settle();
    check("köprü yoksa (tarayıcı) bölüm gizli", app.document.getElementById("widgetDiagSection").hidden, true);
    app.close();
  }

  // --- 2) Sürüm derlemesi (enabled=false) bölüm gizli kalır ---------------------------------
  {
    const fake = fakeDiagnostics({ enabled: false });
    const { app } = mount({ fake });
    app.document.getElementById("openSettings").click();
    await settle();
    check("sürüm derlemesinde bölüm gizli", app.document.getElementById("widgetDiagSection").hidden, true);
    app.close();
  }

  // --- 3) Debug + rapor var: görünür, ön izleme ve meta dolar -------------------------------
  {
    const { app, fake, clipboard } = mount();
    app.document.getElementById("openSettings").click();
    await settle();
    check("debug derlemede bölüm görünür", app.document.getElementById("widgetDiagSection").hidden, false);
    check("ayarlarda 'rapor hazır' bilgisi", app.document.getElementById("widgetDiagState").textContent, "Rapor hazır.");

    app.document.getElementById("openWidgetDiag").click();
    await settle();
    const doc = app.document;
    check("pencere açıldı", doc.getElementById("widgetDiagDialog").open, true);
    check("report.md okundu", fake.calls.read.includes("report.md"), true);
    check("ön izleme rapor metnini gösterir",
      doc.getElementById("widgetDiagPreview").textContent.includes("widget teşhis raporu"), true);
    check("meta satırı dosya adı + boyut taşır",
      /^report\.md · \d+ B · .+ · \d+ satır$/.test(doc.getElementById("widgetDiagMeta").textContent), true);
    check("boş uyarısı gizli", doc.getElementById("widgetDiagEmpty").hidden, true);
    check("report sekmesi seçili", doc.getElementById("diagTabReport").getAttribute("aria-selected"), "true");

    // entries.jsonl sekmesine geç
    doc.getElementById("diagTabEntries").click();
    await settle();
    check("entries.jsonl sekmesi içerik gösterir",
      doc.getElementById("widgetDiagPreview").textContent.includes("secilenH"), true);
    check("entries sekmesi seçili", doc.getElementById("diagTabEntries").getAttribute("aria-selected"), "true");

    // dumpsys yok → açık bildirim
    doc.getElementById("diagTabDumpsys").click();
    await settle();
    check("dumpsys.txt yoksa açık bildirim", [
      doc.getElementById("widgetDiagEmpty").hidden,
      doc.getElementById("widgetDiagEmpty").textContent.startsWith("dumpsys.txt yok.")
    ], [false, true]);

    // --- paylaşım: ilaç adı sızmamalı ---
    doc.getElementById("diagShareAll").click();
    await settle();
    const shared = fake.calls.shareText[0] || {};
    check("paylaşım menüsü çağrıldı", Boolean(shared.text), true);
    check("paylaşım metni dosya bölümlerini taşır", [
      shared.text.includes("--- report.md ---"),
      shared.text.includes("--- entries.jsonl ---")
    ], [true, true]);
    check("paylaşım metninde ilaç adı YOK", shared.text.includes("Gizli İlaç"), false);
    check("paylaşım konusu tanımlı", shared.subject, "İlaç Takip — widget teşhis raporu");

    // tek dosya paylaşımı (etkin sekme: report.md)
    doc.getElementById("diagTabReport").click();
    await settle();
    doc.getElementById("diagShare").click();
    await settle();
    const single = fake.calls.shareText[1] || {};
    check("tek dosya paylaşımı yalnız o dosyayı taşır", [
      Boolean(single.text),
      single.text.includes("--- report.md ---"),
      single.text.includes("--- entries.jsonl ---")
    ], [true, true, false]);

    // dumpsys.txt içe aktarma
    const input = doc.getElementById("diagDumpsysFile");
    const file = new app.window.File(
      ["AppWidget id=1 provider=com.ozzkkk.ilactakip\nbaşka uygulama"],
      "dumpsys.txt",
      { type: "text/plain" }
    );
    Object.defineProperty(input, "files", { value: [file], configurable: true });
    input.dispatchEvent(new app.window.Event("change"));
    await settle(14);
    check("dumpsys metni köprüye gitti", fake.calls.importDumpsys.length, 1);
    check("içe aktarma sonrası dosya sekmesi dumpsys", doc.getElementById("diagTabDumpsys").getAttribute("aria-selected"), "true");
    check("içe aktarma bildirimi satır sayısı verir",
      doc.getElementById("widgetDiagStatus").textContent.includes("dumpsys.txt içe aktarıldı: 3 satır"), true);

    // komut kopyalama
    doc.getElementById("diagCopyCommand").click();
    await settle();
    const copied = clipboard[0] || "";
    check("dumpsys komutu kopyalanır",
      copied.startsWith("adb shell dumpsys appwidget") && copied.includes("com.ozzkkk.ilactakip"), true);

    // kapat → ayarlar geri gelir
    doc.getElementById("closeWidgetDiag").click();
    await settle();
    check("geri düğmesi ayarları yeniden açar", [
      doc.getElementById("widgetDiagDialog").open,
      doc.getElementById("settingsDialog").open
    ], [false, true]);
    app.close();
  }

  // --- 4) Rapor henüz yok: açık bildirim + paylaşımda uyarı ---------------------------------
  {
    const fake = fakeDiagnostics({ files: { "report.md": null, "entries.jsonl": null, "dumpsys.txt": null } });
    const { app } = mount({ fake });
    app.document.getElementById("openSettings").click();
    await settle();
    check("rapor yoksa ayarlarda açık bilgi",
      app.document.getElementById("widgetDiagState").textContent.startsWith("Rapor henüz oluşmadı"), true);

    app.document.getElementById("openWidgetDiag").click();
    await settle();
    const doc = app.document;
    check("rapor yoksa pencere açıkça bildirir", [
      doc.getElementById("widgetDiagEmpty").hidden,
      doc.getElementById("widgetDiagEmpty").textContent.startsWith("Teşhis raporu henüz oluşmadı"),
      doc.getElementById("widgetDiagPreview").textContent
    ], [false, true, ""]);
    doc.getElementById("diagShare").click();
    await settle();
    check("paylaşılacak dosya yoksa paylaşım açılmaz", fake.calls.shareText.length, 0);
    check("kullanıcıya neden paylaşılmadığı yazılır",
      doc.getElementById("widgetDiagStatus").textContent.includes("rapor henüz oluşmadı"), true);
    app.close();
  }

  const failed = results.filter((ok) => !ok).length;
  if (failed) {
    console.log(`\n${failed} kontrol başarısız`);
    process.exit(1);
  }
  console.log(`\nTüm ${results.length} kontrol geçti`);
}

main().catch(error => {
  console.error("Test çöktü:", error);
  process.exit(1);
});
