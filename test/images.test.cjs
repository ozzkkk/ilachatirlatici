// Webden ilaç görseli, uzun ilaç adının genişletilince tam görünmesi ve punto ayarı.
//
//   npm install && node test/images.test.cjs
const { createApp, medicine } = require("./boot.cjs");

const results = [];
function check(label, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  results.push(ok);
  console.log((ok ? "PASS  " : "FAIL  ") + label + "  → " + JSON.stringify(actual) + (ok ? "" : " (beklenen " + JSON.stringify(expected) + ")"));
}

const tick = (ms = 25) => new Promise(resolve => setTimeout(resolve, ms));
const IMAGE_CACHE_STORE = "ilac-takip-image-cache-v1";
const SETTINGS_STORE = "ilac-takip-settings-v1";
const LONG_NAME = "Metformin Hidroklorür 1000 mg Uzatılmış Salımlı Film Kaplı Tablet";

function wikipediaStub(calls, { fail = false } = {}) {
  return window => {
    window.fetch = async url => {
      calls.urls.push(String(url));
      if (fail) throw new Error("ağ hatası");
      return {
        ok: true,
        json: async () => ({ query: { pages: { 1: { title: "Parasetamol", thumbnail: { source: "https://upload.test/parasetamol.png" } } } } })
      };
    };
  };
}

(async () => {
  // --- 1) Görsel, ilaç adının sağına eklenir --------------------------------
  const calls = { urls: [] };
  let app = createApp({
    when: [2026, 12, 24, 12, 0],
    records: [medicine({ name: "Parol 500 mg Film Kaplı Tablet" })],
    stub: wikipediaStub(calls)
  });
  await tick();
  check("Wikipedia'ya tek istek gitti", calls.urls.length, 1);
  check("etken madde ile arandı", /gsrsearch=Parasetamol/.test(calls.urls[0] || ""), true);
  check("CORS için origin=*", /origin=\*/.test(calls.urls[0] || ""), true);
  const img = app.document.querySelector(".medicine-title-line .medicine-thumb img");
  check("görsel eklendi", Boolean(img), true);
  check("görsel kaynağı", img?.getAttribute("src"), "https://upload.test/parasetamol.png");
  check("görsel ilaç adıyla aynı satırda", Boolean(app.document.querySelector(".medicine-title-line .medicine-thumb")), true);
  const cache = JSON.parse(app.window.localStorage.getItem(IMAGE_CACHE_STORE) || "{}");
  check("önbelleğe yazıldı", Boolean(cache["parol 500 mg film kapli tablet"]?.url), true);

  // --- 2) İkinci açılışta ağa çıkılmaz --------------------------------------
  const carry = {
    [IMAGE_CACHE_STORE]: JSON.parse(app.window.localStorage.getItem(IMAGE_CACHE_STORE) || "{}")
  };
  app.close();
  const cachedCalls = { urls: [] };
  app = createApp({
    when: [2026, 12, 24, 12, 0],
    records: [medicine({ name: "Parol 500 mg Film Kaplı Tablet" })],
    storage: carry,
    stub: wikipediaStub(cachedCalls)
  });
  await tick();
  check("önbellekten geldi, istek yok", cachedCalls.urls.length, 0);
  check("önbellekteki görsel gösterildi", app.document.querySelector(".medicine-thumb img")?.getAttribute("src"), "https://upload.test/parasetamol.png");
  app.close();

  // --- 3) Görsel kapalıysa ağa çıkılmaz ------------------------------------
  const offCalls = { urls: [] };
  app = createApp({
    when: [2026, 12, 24, 12, 0],
    records: [medicine()],
    storage: { [SETTINGS_STORE]: { webImages: false } },
    stub: wikipediaStub(offCalls)
  });
  await tick();
  check("kapalı: istek yok", offCalls.urls.length, 0);
  check("kapalı: yer tutucu yok", app.document.querySelector(".medicine-thumb"), null);
  app.close();

  // --- 4) Ağ hatasında uygulama bozulmaz -----------------------------------
  const failCalls = { urls: [] };
  app = createApp({
    when: [2026, 12, 24, 12, 0],
    records: [medicine()],
    stub: wikipediaStub(failCalls, { fail: true })
  });
  await tick();
  check("hata: görsel yok", app.document.querySelector(".medicine-thumb img"), null);
  check("hata: yer tutucu kaldırıldı", app.document.querySelector(".medicine-thumb"), null);
  check("hata: çalışma hatasız", app.errors.length, 0);
  check("hata: liste yine çizildi", /Parol 500 mg/.test(app.listText()), true);
  app.close();

  // --- 5) Uzun ilaç adı: satırda tam metin, genişletince ayrıntıda tam ad ----
  app = createApp({
    when: [2026, 12, 24, 12, 0],
    records: [medicine({ name: LONG_NAME })],
    storage: { [SETTINGS_STORE]: { webImages: false } }
  });
  await tick();
  check("satırda ad tam metin olarak duruyor", app.document.querySelector(".medicine-title").textContent.includes(LONG_NAME), true);
  const details = app.document.querySelector(".details");
  check("ayrıntı başlangıçta kapalı", details.classList.contains("hidden"), true);
  check("ayrıntıda tam ad alanı var", app.document.querySelector(".medicine-full-name strong")?.textContent, LONG_NAME);
  app.document.querySelector(".medicine-title-toggle").click();
  check("genişletince ayrıntı açıldı", app.document.querySelector(".details").classList.contains("hidden"), false);
  check("genişletince tam ad görünür", app.document.querySelector(".details .medicine-full-name strong")?.textContent, LONG_NAME);
  app.close();

  // --- 6) Punto ayarı ------------------------------------------------------
  app = createApp({ when: [2026, 12, 24, 12, 0], records: [medicine()], storage: { [SETTINGS_STORE]: { webImages: false } } });
  await tick();
  check("varsayılan punto", app.document.documentElement.style.getPropertyValue("--text-scale"), "1");
  app.document.getElementById("openSettings").click();
  check("ayar ekranı punto seçimini gösteriyor", app.document.getElementById("settingTextScale").value, "1");
  app.document.getElementById("settingTextScale").value = "1.3";
  app.document.getElementById("settingTextScale").dispatchEvent(new app.window.Event("change"));
  check("canlı önizleme", app.document.documentElement.style.getPropertyValue("--text-scale"), "1.3");
  app.document.getElementById("applySettings").click();
  await tick();
  check("punto kaydedildi", JSON.parse(app.window.localStorage.getItem(SETTINGS_STORE)).textScale, 1.3);
  check("punto uygulandı", app.document.documentElement.style.getPropertyValue("--text-scale"), "1.3");
  check("data-text-scale", app.document.documentElement.getAttribute("data-text-scale"), "1.3");
  app.close();

  // --- 7) Geçersiz punto değeri en yakın seçeneğe çekilir -------------------
  app = createApp({ when: [2026, 12, 24, 12, 0], records: [medicine()], storage: { [SETTINGS_STORE]: { textScale: 5, webImages: false } } });
  await tick();
  check("5 → 1.3'e çekildi", app.document.documentElement.style.getPropertyValue("--text-scale"), "1.3");
  app.close();

  const failed = results.filter(ok => !ok).length;
  console.log(failed ? "\n" + failed + " kontrol başarısız" : "\nTüm " + results.length + " kontrol geçti");
  process.exit(failed ? 1 : 0);
})();
