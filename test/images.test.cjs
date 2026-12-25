// İlaç kutusu görseli: webden gelen görselin kutu fotoğrafı olması, cihazdan fotoğraf ekleme,
// "İlaç adı (tam)" alanının ve prospektüs okuyucusunun kaldırılmış olması, punto ayarı.
//
//   npm install && node test/images.test.cjs
const { createApp, medicine } = require("./boot.cjs");

const results = [];
function check(label, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  results.push(ok);
  console.log((ok ? "PASS  " : "FAIL  ") + label + "  → " + JSON.stringify(actual) + (ok ? "" : " (beklenen " + JSON.stringify(expected) + ")"));
}

const tick = (ms = 40) => new Promise(resolve => setTimeout(resolve, ms));
const IMAGE_CACHE_STORE = "ilac-takip-image-cache-v2";
const LEGACY_IMAGE_CACHE_STORE = "ilac-takip-image-cache-v1";
const SETTINGS_STORE = "ilac-takip-settings-v1";
const PAROL = "Parol 500 mg Film Kaplı Tablet";
const LONG_NAME = "Metformin Hidroklorür 1000 mg Uzatılmış Salımlı Film Kaplı Tablet";

// Wikipedia/Commons yanıtlarını taklit eder.
// jsdom'da IndexedDB yok; "fotoğraf deposu yok" uyarıları test çıktısını doldurmasın.
const quiet = window => { window.console.warn = () => {}; };
function wikipediaStub(calls, { wikipedia = null, commons = null, fail = false } = {}) {
  return window => {
    quiet(window);
    window.fetch = async url => {
      const link = String(url);
      calls.urls.push(link);
      if (fail) throw new Error("ağ hatası");
      if (link.includes("commons.wikimedia.org")) {
        return { ok: true, json: async () => ({ query: { pages: commons ? { 7: commons } : {} } }) };
      }
      return { ok: true, json: async () => ({ query: { pages: wikipedia ? { 1: wikipedia } : {} } }) };
    };
  };
}

const imageOf = app => app.document.querySelector(".medicine-title-line .medicine-thumb img");
const BOX_PAGE = { title: "Parol", thumbnail: { source: "https://upload.test/Parol_kutu_fotografi.jpg" } };
const STRUCTURE_PAGE = { title: "Parol", thumbnail: { source: "https://upload.test/Parol_structure.svg" } };
const COMMONS_PAGE = { title: "File:Parol 500 mg tablet box.jpg", imageinfo: [{ thumburl: "https://upload.test/commons/Parol_box_320.jpg" }] };

(async () => {
  // --- 1) Kutu fotoğrafı ilaç adının sağına eklenir -------------------------
  const calls = { urls: [] };
  let app = createApp({
    when: [2026, 12, 24, 12, 0],
    records: [medicine({ name: PAROL })],
    stub: wikipediaStub(calls, { wikipedia: BOX_PAGE })
  });
  await tick();
  check("otomatik arama marka başlığıyla başladı", /titles=Parol/i.test(calls.urls[0] || ""), true);
  check("CORS için origin=*", /origin=\*/.test(calls.urls[0] || ""), true);
  check("görsel eklendi", Boolean(imageOf(app)), true);
  check("görsel kaynağı kutu fotoğrafı", imageOf(app)?.getAttribute("src"), "https://upload.test/Parol_kutu_fotografi.jpg");
  check("görsel ilaç adıyla aynı satırda", Boolean(app.document.querySelector(".medicine-title-line .medicine-thumb")), true);
  const cache = JSON.parse(app.window.localStorage.getItem(IMAGE_CACHE_STORE) || "{}");
  check("önbelleğe yazıldı", cache["parol 500 mg film kapli tablet"]?.url, "https://upload.test/Parol_kutu_fotografi.jpg");
  const boxCache = {...cache};

  // --- 2) Kimyasal yapı (formül) görseli gösterilmez, kutunun fotoğrafı aranır -
  const structureCalls = { urls: [] };
  app = createApp({
    when: [2026, 12, 24, 12, 0],
    records: [medicine({ name: PAROL })],
    stub: wikipediaStub(structureCalls, { wikipedia: STRUCTURE_PAGE, commons: COMMONS_PAGE })
  });
  await tick();
  check("yapı görseli elendi, Commons'a düşüldü", structureCalls.urls.some(url => /commons\.wikimedia\.org/.test(url)), true);
  check("Commons'tan kutu fotoğrafı gösterildi", imageOf(app)?.getAttribute("src"), "https://upload.test/commons/Parol_box_320.jpg");

  // --- 3) Yalnızca yapı görseli varsa hiçbir görsel gösterilmez -------------
  const onlyStructure = { urls: [] };
  app = createApp({
    when: [2026, 12, 24, 12, 0],
    records: [medicine({ name: PAROL })],
    stub: wikipediaStub(onlyStructure, { wikipedia: STRUCTURE_PAGE })
  });
  await tick();
  check("formül görseli yok sayıldı", imageOf(app), null);
  check("görsel alanı dokunulabilir kaldı", app.document.querySelector(".medicine-thumb")?.tagName, "BUTTON");
  check("alanda \"+\" yer tutucusu var", app.document.querySelector(".medicine-thumb .thumb-plus")?.textContent, "＋");

  // --- 4) Önbellek: ikinci açılışta ağa çıkılmaz ---------------------------
  const carry = { [IMAGE_CACHE_STORE]: boxCache };
  const cachedCalls = { urls: [] };
  const cachedApp = createApp({
    when: [2026, 12, 24, 12, 0],
    records: [medicine({ name: PAROL })],
    storage: carry,
    stub: wikipediaStub(cachedCalls, { wikipedia: BOX_PAGE })
  });
  await tick();
  check("önbellekten geldi, istek yok", cachedCalls.urls.length, 0);
  check("önbellekteki görsel gösterildi", imageOf(cachedApp)?.getAttribute("src"), "https://upload.test/Parol_kutu_fotografi.jpg");

  // --- 5) Eski (v1) görsel önbelleği temizlenir ---------------------------
  const legacyApp = createApp({
    when: [2026, 12, 24, 12, 0],
    records: [medicine({ name: PAROL })],
    storage: {
      [LEGACY_IMAGE_CACHE_STORE]: { "parol 500 mg film kapli tablet": { url: "https://upload.test/Parasetamol_structure.svg", at: 1 } },
      [SETTINGS_STORE]: { webImages: false }
    },
    stub: quiet
  });
  await tick();
  check("eski önbellek silindi", legacyApp.window.localStorage.getItem(LEGACY_IMAGE_CACHE_STORE), null);
  check("eski formül görseli gösterilmiyor", imageOf(legacyApp), null);
  legacyApp.close();

  // --- 6) Ayar kapalıysa ağa çıkılmaz -------------------------------------
  const offCalls = { urls: [] };
  app = createApp({
    when: [2026, 12, 24, 12, 0],
    records: [medicine()],
    storage: { [SETTINGS_STORE]: { webImages: false } },
    stub: wikipediaStub(offCalls, { wikipedia: BOX_PAGE })
  });
  await tick();
  check("kapalı: istek yok", offCalls.urls.length, 0);
  check("kapalı: görsel yok", imageOf(app), null);
  app.close();

  // --- 7) Ağ hatasında uygulama bozulmaz ----------------------------------
  const failCalls = { urls: [] };
  app = createApp({
    when: [2026, 12, 24, 12, 0],
    records: [medicine()],
    stub: wikipediaStub(failCalls, { fail: true })
  });
  await tick();
  check("hata: görsel yok", imageOf(app), null);
  check("hata: çalışma hatasız", app.errors.length, 0);
  check("hata: liste yine çizildi", /Parol 500 mg/.test(app.listText()), true);
  app.close();

  // --- 8) Satır ayrıntısı: tam ad alanı ve prospektüs yok, fotoğraf ekleme var -
  app = createApp({
    when: [2026, 12, 24, 12, 0],
    records: [medicine({ name: LONG_NAME })],
    storage: { [SETTINGS_STORE]: { webImages: false } },
    stub: quiet
  });
  await tick();
  check("satırda ad tam metin olarak duruyor", app.document.querySelector(".medicine-title").textContent.includes(LONG_NAME), true);
  check("ayrıntı başlangıçta kapalı", app.document.querySelector(".details").classList.contains("hidden"), true);
  // Görseli bulunamayan ilaçta boş alana dokunmak fotoğraf penceresini açar (satır genişlemez).
  const thumb = app.document.querySelector(".medicine-thumb");
  const photoDialog = app.document.getElementById("photoDialog");
  check("dokunma öncesi alan etkin", thumb.disabled, false);
  check("alanda \"ekle\" etiketi", thumb.getAttribute("aria-label"), "İlaç fotoğrafı ekle");
  check("pencere başlığı", app.document.getElementById("photoTitle").textContent, "İlaç Fotoğrafı");
  thumb.click();
  await tick(10);
  check("alana dokununca fotoğraf penceresi açıldı", photoDialog.open, true);
  check("arama metni ilaç adıyla doldu", /Metformin/.test(app.document.getElementById("photoQuery").value), true);
  check("pencerede ilaç adı gösterildi", /Metformin|Parol/.test(app.document.getElementById("photoMedicine").textContent), true);
  check("dokunma satırı genişletmedi", app.document.querySelector(".details").classList.contains("hidden"), true);
  photoDialog.close();
  // Satırdaki görsel alanı her zaman aynı pencereyi açar (ayrıntıda düğme yok).
  check("ayrıntıda fotoğraf düğmesi yok", app.document.querySelector(".details .photo-add"), null);
  app.document.querySelector(".medicine-thumb").click();
  await tick(10);
  check("görsel alanı pencereyi açtı", photoDialog.open, true);
  photoDialog.close();
  app.document.querySelector(".medicine-title-toggle").click();
  await tick(10);
  check("genişletince ayrıntı açıldı", app.document.querySelector(".details").classList.contains("hidden"), false);
  check("prospektüs düğmesi kaldırıldı", app.document.querySelector(".prospektus"), null);
  check("prospektüs penceresi kaldırıldı", app.document.getElementById("prospektusDialog"), null);
  // Ayrıntı alanındaki sayısal bilgiler kaldırıldı; yalnızca işlem düğmeleri kaldı.
  check("ayrıntıda sayısal alan yok", app.document.querySelectorAll(".details span").length, 0);
  check("ayrıntıda tam ad alanı yok", app.document.querySelector(".medicine-full-name"), null);
  check("ayrıntıdaki işlem sırası", [...app.document.querySelectorAll(".details .medicine-actions button")].map(b => b.textContent),
    ["Düzenle", "＋ Stok ekle", "−1 doz", "Sil"]);
  check("ayrıntıda dört işlem tek grupta", [...app.document.querySelectorAll(".details .medicine-actions button")].map(b => b.className),
    ["edit secondary", "stock-add secondary", "stock-minus secondary", "delete danger"]);
  // Tam ad satır başlığında sarmalanmış olarak durur.
  check("satır başlığı tam adı gösteriyor", app.document.querySelector(".medicine-title").textContent.includes(LONG_NAME), true);
  // Günlük kullanım miktarı mevcut ilaç miktarının hemen altında.
  const metas = [...app.document.querySelectorAll(".medicine-meta")].map(el => el.className);
  const stockIndex = metas.indexOf("medicine-meta stock-line");
  check("günlük kullanım stok satırının altında", metas[stockIndex + 1], "medicine-meta use-line");
  check("günlük kullanım etiketi", app.document.querySelector(".medicine-meta.use-line").textContent, "Günlük Kullanım Miktarı　2");
  check("ayrıntıda fotoğraf kaldırma düğmesi yok", app.document.querySelector(".medicine-photo"), null);

  // Fotoğraf seçilince (bu ortamda IndexedDB yok) uygulama bozulmadan bilgi verir.
  app.document.querySelector(".medicine-thumb").click();
  await tick(10);
  const input = app.document.getElementById("photoFile");
  const file = new app.window.File([new Uint8Array([1, 2, 3])], "kutu.jpg", { type: "image/jpeg" });
  Object.defineProperty(input, "files", { value: [file], configurable: true });
  input.dispatchEvent(new app.window.Event("change"));
  await tick();
  check("depo yokken bilgi mesajı", /Fotoğraf kaydedilemedi/.test(app.document.getElementById("photoStatus").textContent), true);
  check("depo yokken hata kaydı yok", app.errors.length, 0);
  app.document.getElementById("photoDialog").close();
  app.close();

  // --- 9) Punto ayarı -----------------------------------------------------
  app = createApp({ when: [2026, 12, 24, 12, 0], records: [medicine()], storage: { [SETTINGS_STORE]: { webImages: false } }, stub: quiet });
  await tick();
  check("varsayılan punto (Küçük)", app.document.documentElement.style.getPropertyValue("--text-scale"), "0.9");
  app.document.getElementById("openSettings").click();
  check("ayar ekranı punto seçimini gösteriyor", app.document.getElementById("settingTextScale").value, "0.9");
  check("ayar ekranında prospektüs anahtarı yok", app.document.getElementById("settingProspectus"), null);
  app.document.getElementById("settingTextScale").value = "1.3";
  app.document.getElementById("settingTextScale").dispatchEvent(new app.window.Event("change"));
  check("canlı önizleme", app.document.documentElement.style.getPropertyValue("--text-scale"), "1.3");
  app.document.getElementById("applySettings").click();
  await tick();
  check("punto kaydedildi", JSON.parse(app.window.localStorage.getItem(SETTINGS_STORE)).textScale, 1.3);
  check("punto uygulandı", app.document.documentElement.style.getPropertyValue("--text-scale"), "1.3");
  check("data-text-scale", app.document.documentElement.getAttribute("data-text-scale"), "1.3");
  app.close();

  // --- 10) Geçersiz punto değeri en yakın seçeneğe çekilir -----------------
  app = createApp({ when: [2026, 12, 24, 12, 0], records: [medicine()], storage: { [SETTINGS_STORE]: { textScale: 5, webImages: false } }, stub: quiet });
  await tick();
  check("5 → 1.3'e çekildi", app.document.documentElement.style.getPropertyValue("--text-scale"), "1.3");
  app.close();

  // --- 11) Olumsuz önbellek kısa sürede yeniden denenir -------------------
  const fixedAt = new Date(2026, 11, 24, 12, 0).getTime();
  const oldMissCalls = { urls: [] };
  app = createApp({
    when: [2026, 12, 24, 12, 0],
    records: [medicine()],
    storage: { [IMAGE_CACHE_STORE]: { "parol 500 mg": { url: null, at: fixedAt - 7 * 60 * 60 * 1000 } } },
    stub: wikipediaStub(oldMissCalls, { wikipedia: BOX_PAGE })
  });
  await tick();
  check("6 saatten eski olumsuz önbellek yeniden arandı", oldMissCalls.urls.length > 0, true);
  check("yeniden aramada fotoğraf bulundu", Boolean(imageOf(app)), true);
  app.close();

  // --- 12) Yeni olumsuz sonuç gereksiz ağ isteğini önler -------------------
  const freshMissCalls = { urls: [] };
  app = createApp({
    when: [2026, 12, 24, 12, 0],
    records: [medicine()],
    storage: { [IMAGE_CACHE_STORE]: { "parol 500 mg": { url: null, at: fixedAt - 60 * 60 * 1000 } } },
    stub: wikipediaStub(freshMissCalls)
  });
  await tick();
  check("1 saatlik olumsuz önbellekte ağ isteği yok", freshMissCalls.urls.length, 0);
  app.close();

  // --- 13) Wikipedia/Commons sonucu yoksa Bing otomatik devreye girer ------
  const bingCalls = [];
  app = createApp({
    when: [2026, 12, 24, 12, 0],
    records: [medicine()],
    stub: window => {
      quiet(window);
      window.fetch = async url => {
        const link = String(url);
        bingCalls.push(link);
        if (link.includes("api.codetabs.com")) {
          return { ok: true, text: async () => '<a m="{&quot;murl&quot;:&quot;https://img.test/Parol.jpg&quot;,&quot;turl&quot;:&quot;https://img.test/Parol_box.jpg&quot;,&quot;t&quot;:&quot;Parol 500 mg box&quot;}"></a>' };
        }
        if (link.includes("commons.wikimedia.org")) return { ok: true, json: async () => ({ query: { pages: {} } }) };
        return { ok: true, json: async () => ({ query: { pages: {} } }) };
      };
    }
  });
  await tick(100);
  check("Wikimedia başarısızlığından sonra Bing'e başvuruldu", bingCalls.some(url => url.includes("api.codetabs.com")), true);
  check("Bing'den marka eşleşmeli görsel geldi", imageOf(app)?.getAttribute("src"), "https://img.test/Parol_box.jpg");
  app.close();

  // --- 14) Marka eşleşmesi tek başına yeterli değildir --------------------
  const nonBoxCalls = { urls: [] };
  app = createApp({
    when: [2026, 12, 24, 12, 0],
    records: [medicine()],
    stub: wikipediaStub(nonBoxCalls, { wikipedia: { title: "Parol", thumbnail: { source: "https://upload.test/Parol_portrait.jpg" } } })
  });
  await tick();
  check("marka eşleşen ama kutu/ürün ipucu taşımayan görsel gösterilmedi", imageOf(app), null);
  app.close();

  // --- 15) Çevrimdışı arama başarısızlığı olumsuz önbelleğe yazılmaz -------
  const offlineCalls = { urls: [] };
  app = createApp({
    when: [2026, 12, 24, 12, 0],
    records: [medicine()],
    stub: window => {
      quiet(window);
      Object.defineProperty(window.navigator, "onLine", { configurable: true, value: false });
      window.fetch = async url => { offlineCalls.urls.push(String(url)); return { ok: true, json: async () => ({ query: { pages: {} } }) }; };
    }
  });
  await tick();
  const offlineCache = JSON.parse(app.window.localStorage.getItem(IMAGE_CACHE_STORE) || "{}");
  check("çevrimdışıyken arama isteği yapılmadı", offlineCalls.urls.length, 0);
  check("çevrimdışı sonuç önbelleğe yazılmadı", offlineCache["parol 500 mg"], undefined);
  app.close();

  // --- 16) Arama motorları da sonuç vermezse Openverse yedeği kullanılır ---
  const openverseAutoCalls = [];
  app = createApp({
    when: [2026, 12, 24, 12, 0],
    records: [medicine()],
    stub: window => {
      quiet(window);
      window.fetch = async url => {
        const link = String(url);
        if (link.includes("api.openverse.org")) {
          openverseAutoCalls.push(link);
          return { ok: true, json: async () => ({ results: [
            { title: "Parol medicine box", thumbnail: "https://openverse.test/parol-box.jpg" }
          ] }) };
        }
        if (/api\\.(codetabs\\.com|allorigins\\.win|cors\\.lol|corsproxy\\.io)/.test(link)) {
          return { ok: true, text: async () => "" };
        }
        if (link.includes("commons.wikimedia.org")) return { ok: true, json: async () => ({ query: { pages: {} } }) };
        return { ok: true, json: async () => ({ query: { pages: {} } }) };
      };
    }
  });
  await tick(150);
  check("Openverse otomatik yedek kaynak olarak çağrıldı", openverseAutoCalls.length, 1);
  check("Openverse marka ve ambalaj eşleşmeli görseli gösterdi", imageOf(app)?.getAttribute("src"), "https://openverse.test/parol-box.jpg");
  app.close();

  const failed = results.filter(ok => !ok).length;
  console.log(failed ? "\n" + failed + " kontrol başarısız" : "\nTüm " + results.length + " kontrol geçti");
  process.exit(failed ? 1 : 0);
})();
