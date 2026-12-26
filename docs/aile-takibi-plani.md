# Aile takibi — tasarım ve uygulama planı

> **Durum: TASLAK / UYGULANMADI.** Bu belge, aile üyelerinin kullandığı ilaçların uzaktan izlenmesi
> için yapılan çalışmanın planıdır. Uygulamaya **henüz hiçbir kod eklenmedi**; uygulama bugün olduğu gibi
> tamamen çevrimdışı çalışır (veri cihazdan çıkmaz). Buradaki kararlar bir gün "başla" denildiğinde
> uygulanacaktır. Sürüm: belge 24.12.2026 tarihli, uygulama sürümü 2026.12.25.33.

İlgili belgeler: [`docs/play-yayin.md`](./play-yayin.md) (mağaza süreci), `privacy.html` (gizlilik metni),
`store/data-safety.md` (Play veri güvenliği cevapları).

---

## 1) Amaç ve kapsam

**Amaç:** Aile üyeleri (anne, baba, büyükanne…) uygulamayı kendi telefonlarına kurar; aile yöneticisi
(takibi yapan kişi) onların **ilaçlarını, doz durumunu, gecikmelerini** görür ve gerekirse **uyarı (dürtme)**
gönderir.

**Yapar:**
- Aile kodu ile cihaz eşleştirme (şifresiz, hesapsız).
- Üye başına: ilaç listesi, planlanan doz saatleri, "alındı / atlandı / gecikti" durumu, uyum yüzdesi.
- Yöneticiye: üye kartları ("bugün 2/3", "35 dk gecikti", "en son 2 gün önce görüldü") ve üye detayı.
- Yöneticiden üyeye serbest metin veya hazır mesajlı **uyarı**; üye tarafında uygulama açılınca bildirim.

**Yapmaz (kapsam dışı, bilinçli):**
- Konum takibi, kamera/mikrofon, reçete paylaşımı, doktor erişimi.
- Anlık push bildirimi (bu sürümde yok — bkz. §6; ileride ayrı tur, Firebase dosyası gerekir).
- Üyenin rızası dışında veri paylaşımı: üye tek dokunuşla paylaşımı kapatabilir.

**Kapsam dışı bırakılan alternatifler:** sunucusuz "elle paylaşılan durum kartı" (QR/link ile özet
dışa aktarma) — canlı takip sağlamadığı için tercih edilmedi; ileride yedek çözüm olarak düşünülebilir.

---

## 2) Alınan kararlar

| Konu | Karar | Gerekçe |
|---|---|---|
| Kapsam | Tam eşitleme (sunucu + Aile sayfası) | Canlı takip ancak ortak veri kaynağıyla olur |
| Zamanlama | **Şimdilik uygulanmıyor**, belge olarak saklanıyor | Önce değerlendirme; ileride bir güncellemeyle denenecek |
| Üyelik | **Aile kodu** (şifresiz, "Kodla katıl") | 3–8 kişilik aile için yeterli güvenlik, 20 saniyelik kurulum |
| Uyarı kanalı | **Push yok**: uyarı sunucuda bekler, üyenin uygulaması açılınca gösterilir | Firebase/`google-services.json` gerektirmez; altyapı sıfır |
| Paylaşım düzeyi | **Tam**: ilaç adı + doz durumu + gecikme | Yönetici hangi ilacın alınmadığını bilmeli; aksi halde uyarı anlamsız |

### Henüz açık sorular (uygulamaya geçmeden netleşmeli)

1. **Hangi Supabase projesi?** Yeni bir `ilac-takip` projesi mi, mevcut `Oktanote-Cloud` içinde ayrı
   `aile_*` tabloları mı? Öneri: **yeni proje** (temiz ayrım, yetki/silme bağımsızlığı). Ücretsiz plan
   2 projeye izin veriyor; kullanılmayan proje 7 gün sonra duraklatılır.
2. **Yönetici sayısı:** Tek yönetici mi, birden çok yönetici (ör. iki kardeş) mi? Öneri: en fazla 2 yönetici.
3. **Veri saklama süresi:** Doz kayıtları kaç gün sunucuda tutulsun? Öneri: 180 gün (sonra özet kalır).
4. **Mağaza beyanı:** Play "Data safety" formunda sağlık verisi paylaşımı işaretlenecek; bu, mağaza
   incelemesinde ek açıklama isteyebilir — kabul ediliyor mu?

---

## 3) Mimari

```
┌──────────────────────────┐        ┌──────────────────────────┐
│  Üye telefonu (PWA/APK)  │        │ Yönetici telefonu (APK)  │
│  localStorage (mevcut)   │        │ localStorage (mevcut)    │
│  + aile eşitleme kuyruğu │        │ + Aile sayfası           │
└───────────┬──────────────┘        └───────────┬──────────────┘
            │  HTTPS (REST) + jeton             │
            └───────────────┬───────────────────┘
                            ▼
              ┌─────────────────────────────┐
              │ Supabase (eu-west-1)        │
              │ Postgres + RLS + REST       │
              │ tablolar: aileler, uyeler,  │
              │ ilaclar, doz_kayitlari,     │
              │ uyarilar                    │
              └─────────────────────────────┘
```

**Temel ilkeler**
- **Çevrimdışı öncelikli:** Uygulama internetsiz tam çalışmaya devam eder. Sunucu, yerel verinin
  *kopyası* değil, *paylaşılan aynası*dır. Eşitleme başarısız olursa kullanıcıya sessiz kalınmaz:
  Aile sayfasında "3 değişiklik gönderilmeyi bekliyor" satırı görünür.
- **Yerel veri bozulmaz:** Aile özelliği kapalı/çevrimdışıyken mevcut `localStorage` şeması aynen çalışır.
  Yeni alanlar (`familyCode`, `memberId`, `syncCursor`) ayrı anahtarlarda tutulur.
- **Kimlik:** Cihaz başına bir `member_token` (rastgele 32 bayt, cihazda saklanır). Sunucu bu jetonla
  üyeyi tanır; şifre yok. Jeton çalınırsa yönetici üyeyi çıkarıp yeni kod üretir.
- **Ağ istekleri sınırlı:** Yalnızca eşitleme anında (açılış, 60 sn'de bir, "Yenile" düğmesi) istek atılır;
  arka planda sürekli bağlantı (websocket/realtime) **kullanılmaz** (pil ve şeffaflık).

---

## 4) Veri modeli (SQL taslağı)

```sql
-- Aile: davet kodu ve kurucu
create table aileler (
  id           uuid primary key default gen_random_uuid(),
  ad           text not null,                       -- "Elver ailesi"
  davet_kodu   text not null unique,                 -- AİLE-7K3Q (8 hane, büyük harf/rakam)
  kod_bitis    timestamptz,                          -- kod süresi (varsayılan 7 gün)
  kurucu_id    uuid not null,
  olusturma    timestamptz not null default now()
);

-- Üye: bir cihaz = bir üye
create table uyeler (
  id            uuid primary key default gen_random_uuid(),
  aile_id       uuid not null references aileler(id) on delete cascade,
  ad            text not null,                       -- "Anne"
  rol           text not null default 'uye' check (rol in ('yonetici','uye')),
  jeton_hash    text not null,                       -- üye jetonunun sha256'sı (düz metin saklanmaz)
  paylasim      boolean not null default true,       -- üye paylaşımı kapatabilir
  son_gorulme   timestamptz,
  olusturma     timestamptz not null default now()
);

-- İlaç: üyenin kendi listesi (yerel listenin sunucudaki aynası)
create table ilaclar (
  id            uuid primary key,                     -- yerel id (cihazda üretilir, çakışmaz)
  uye_id        uuid not null references uyeler(id) on delete cascade,
  ad            text not null,
  doz_notu      text,
  stok          numeric,
  guncelleme    timestamptz not null default now(),
  silindi       boolean not null default false        -- yumuşak silme (eşitleme için)
);

-- Doz kaydı: planlanan saat + gerçekleşme
create table doz_kayitlari (
  id            uuid primary key,
  ilac_id       uuid not null references ilaclar(id) on delete cascade,
  planlanan     timestamptz not null,
  durum         text not null check (durum in ('alindi','atlandi','bekliyor')),
  damga         timestamptz,                          -- işaretlendiği an (gecikme hesabı)
  guncelleme    timestamptz not null default now(),
  unique (ilac_id, planlanan)
);

-- Uyarı: yöneticiden üyeye (push yok, uygulama açılınca gösterilir)
create table uyarilar (
  id            uuid primary key default gen_random_uuid(),
  aile_id       uuid not null references aileler(id) on delete cascade,
  gonderen_id   uuid not null references uyeler(id) on delete cascade,
  alan_id       uuid not null references uyeler(id) on delete cascade,
  metin         text not null,
  olusturma     timestamptz not null default now(),
  okundu        timestamptz,
  cevap         text                                    -- üyenin kısa yanıtı ("aldım")
);
```

**Gecikme kuralı:** `durum = 'bekliyor'` ve `now() > planlanan + tolerans` (varsayılan 30 dk) ise
arayüzde "N dk gecikti" gösterilir. Tolerans ayarlanabilir (15/30/60 dk). Gün sonunda hâlâ `bekliyor`
olan doz "alınmadı" sayılır; uyum yüzdesine **alınmadı** olarak girer.

**Veri hacmi tahmini:** 1 üye × 4 ilaç × 3 doz/gün ≈ 4.400 satır/yıl. 5 üyeli aile 5 yılda ~110 bin satır,
`< 20 MB`. Ücretsiz planın 500 MB sınırının çok altında.

---

## 5) Erişim güvenliği (RLS taslağı)

```sql
alter table aileler enable row level security;
alter table uyeler enable row level security;
-- ... tüm aile tabloları için

-- Örnek: üye yalnız kendi ailesinin satırlarını görür
create policy aile_okuma on uyeler for select
  using (aile_id = current_setting('request.jwt.claims', true)::jsonb ->> 'aile_id');
```

Sunucuya giden her istek, cihazdaki `member_token` ile imzalanır (Supabase Edge Function jetonu doğrular,
kısa ömürlü JWT üretir). Yönetici olmayan üye **uyarı yazamaz**; yalnız kendi doz kaydını yazabilir.
Paylaşımı kapatan üyenin `ilaclar`/`doz_kayitlari` satırları yöneticiye **dönmez** (politika düzeyinde).

---

## 6) Aile kodu akışı ve uyarı teslimi

**Kod üretme (yönetici):** Aile → "Üye ekle" → 8 haneli kod (`AİLE-7K3Q`) + 7 gün geçerlilik + QR.
Kod, üye katıldığında **yenilenir** (tek kullanımlık); kod yalnız `aileler.davet_kodu` alanında tutulur.

**Katılma (üye):** Menü → Aile → "Kodla katıl" → kodu yaz/oKU → ad + "verilerimi paylaş" onayı →
cihaz jetonu üretilir, kod tüketilir, üye listesi gelir.

**Uyarı (dürtme):** Yönetici üye kartından "Dürt" der → hazır mesaj seçer ("İlacını aldın mı?",
"Geciktin, lütfen al", "Su içmeyi unutma") veya serbest yazar → `uyarilar` satırı oluşur.
- Üyenin uygulaması açıldığında (veya 60 sn'lik eşitlemede) okunmamış uyarı **bildirim + Aile sayfasında
  kart** olarak gösterilir; üye "Aldım" / "Sonra" diyebilir, cevap yöneticiye döner.
- **Sınır (dürüstçe gösterilecek):** Uygulama kapalıyken uyarı düşmez. Yönetici ekranında üyenin
  "en son görülme" zamanı yazar; 24 saatten eskiyse uyarı gönderirken "üye çevrimdışı olabilir" uyarısı çıkar.
- **İleride push:** Firebase projesi + `google-services.json` (GitHub secret) + `@capacitor/push-notifications`
  + Supabase Edge Function ile FCM gönderimi. Ayrı tur; arayüz bu altyapıya hazır olacak şekilde kurulur.

---

## 7) Arayüz taslağı

Mevcut tam sayfa düzeni kullanılır (Tur 28 dili): üst şerit **‹ Geri · başlık · simge**, kaydırılan gövde,
altta sabit işlem şeridi. Menüye **Aile** girdisi eklenir (👨‍👩‍👧 simgesi, "Aile takibi" alt yazısı).

**Aile sayfası (yönetici görünümü)**

```
‹  Aile                                    [👨‍👩‍👧]
────────────────────────────────────────────
 [AİLE-7K3Q]  kod · 5 gün geçerli     [Kopyala]
 ───────────────────────────────────────────
 ▍A  Anne              bugün 2/3     ⏱ 35 dk gecikti
    Son görülme: 4 dk önce                     [Dürt ›]
 ───────────────────────────────────────────
 ▍B  Baba              bugün 3/3  ✓ tamam
    Son görülme: 21 dk önce                    [Dürt ›]
 ───────────────────────────────────────────
 ▍?  Henüz katılmadı — kod paylaş
────────────────────────────────────────────
 [ ＋ Üye ekle ]                     [ Yenile ]
```

**Üye detayı**

```
‹  Anne                                %86 uyum
────────────────────────────────────────────
 Bugün:  09:00 ✓  13:00 ⏱ 35 dk gecikti  21:00 ·
 7 gün:  ▇▇▇▁▇▇▇   (5/7 gün tam)
 Son 7 günün kayıtları (ilaç adı · saat · durum)
────────────────────────────────────────────
 [ Dürt mesajı yaz… ]              [ Gönder ]
```

**Üye görünümü (anne tarafında):** Aile sayfası sadeleşir: yalnız "Paylaşım açık/kapalı" anahtarı,
kendi son görülmesi ve gelen uyarılar. `Paylaşım` kapatıldığında yönetici tarafında üye kartı
"paylaşımı kapattı" durumuna düşer (veri görünmez).

**Durum renkleri:** yeşil = alındı, turuncu = gecikti, kırmızı = alınmadı, gri = bekliyor/katılmadı.
Renk tek başına anlam taşımaz (simge + metin birlikte) — renk körlüğü için.

---

## 8) Eşitleme, çevrimdışı ve çakışma

| Konu | Kural |
|---|---|
| Kuyruk | Her yerel değişiklik `aileOutbox` dizisine yazılır (id + zaman damgası + işlem) |
| Gönderim | Açılış, 60 sn'de bir, "Yenile", ağ geri geldiğinde (`online` olayı) |
| Çakışma | Son yazan kazanır (`guncelleme` alanı); doz kaydında **önce gelen durum korunur** (üye "aldım" dediyse yönetici ezemez) |
| Silme | Yumuşak silme (`silindi = true`), 30 gün sonra sunucudan temizlenir |
| Hata | 3 denemede başarısız olursa kuyruk "bekliyor" kalır, kullanıcıya Aile sayfasında gösterilir |
| Yetki hatası (401/403) | Jeton geçersiz → "Aile bağlantısı düştü, kodu yeniden gir" akışı |
| Gizlilik | Paylaşımı kapatan üyenin verisi istekten **tamamen** çıkar (sunucu tarafı politika) |

---

## 9) Gizlilik, KVKK ve mağaza kontrol listesi

Aile takibi, **özel nitelikli kişisel veri** (sağlık) işlemeye başlar. Uygulama bugüne kadar
"hiçbir veri cihazdan çıkmaz" diyordu; bu cümle değişecek.

- [ ] `privacy.html`: "Aile takibi açıksa hangi veriler, hangi sunucuda (Supabase, eu-west-1), ne kadar süre
      saklanır; paylaşım nasıl kapatılır; veri silme nasıl yapılır" bölümü.
- [ ] Uygulama içi **onay ekranı** (katılırken): "İlaç adların ve doz durumun aile yöneticisiyle paylaşılacak"
      + "Paylaşımı istediğim an kapatabilirim" + onay kutusu.
- [ ] **Veri silme:** Aile → "Aileden ayrıl" → sunucudaki tüm satırlar silinir (30 gün içinde tamamen).
      Play, hesap/veri silme talebi bağlantısı ister → `privacy.html` içinde yöntem yazılacak.
- [ ] `store/data-safety.md`: "Sağlık verisi: toplanır, paylaşılır (aile üyeleriyle), şifreli iletim (TLS),
      silinebilir" beyanı.
- [ ] Çocuk/yaşlı rızası: vasisi olunan kişiler için onay metni (yönetici, üyenin rızasını aldığını beyan eder).
- [ ] Yurt dışına aktarım: Supabase eu-west-1 (AB) — KVKK açık rıza metnine "AB'de barındırma" notu.
- [ ] Supabase anahtarı yalnız **publishable/anon** olarak uygulamada; `service_role` anahtarı **asla** istemciye
      girmez (yalnız Edge Function'da).

---

## 10) Test planı

Mevcut düzende her tur en az bir test dosyası ve sürüm artışı var; aile takibi şu dosyalarla korunacak:

| Dosya | Kapsam |
|---|---|
| `test/family.test.cjs` | Kod üretme/katılma, jeton davranışı, üye listesi, paylaşım anahtarı, ayrılma |
| `test/family-sync.test.cjs` | Kuyruk: çevrimdışı yazma → bağlantı gelince gönderim, çakışma kuralı, hata sonrası bekleme |
| `test/family-ui.test.cjs` | Aile sayfası: üye kartı metinleri ("bugün 2/3", "35 dk gecikti"), üye detayı, dürt akışı |
| `test/structure.test.cjs` | Yeni sayfanın Tur 28 düzeniyle aynı iskeleti (`.page-head` · `.page-body` · `.page-foot`) |

Ağ çağrıları testte taklit edilir (`fetch` sahte), gerçek Supabase'e test sırasında istek atılmaz.
Hedef: mevcut 885 kontrolün üzerine ~80–110 yeni kontrol, 0 FAIL.

---

## 11) Tur planı ve iş kalemleri

| Tur | İçerik | Notlar |
|---|---|---|
| **30** | Supabase projesi, tablolar, RLS, Edge Function (jeton doğrulama), istemci eşitleme katmanı (`aileSync.js`), aile kodu üretme/katılma | Görünür değişiklik az, iş büyük; testler `family.test.cjs` + `family-sync.test.cjs` |
| **31** | Aile menü sayfası + üye detayı + dürt gönderme + gelen uyarı kartı; menüye girdi | `family-ui.test.cjs`; tasarım önizlemesi `design/family-preview.html` |
| **32** | Onay ekranı, gizlilik metni, Play data-safety, README, sürüm + PR + APK | Yayın turu |
| 33 (ops.) | Gerçek push (Firebase `google-services.json` + secret), arka plan hatırlatma | Senin Firebase projesi gerekir |

**Geri alma:** Aile özelliği bir bayrakla (`familyEnabled`) açılır. Sorun çıkarsa bayrak kapatılır; uygulama
bugünkü çevrimdışı davranışına döner, yerel veriler etkilenmez.

---

## 12) Riskler

| Risk | Etki | Önlem |
|---|---|---|
| Üye uygulamayı açmıyor → uyarı görülmüyor | Orta | "Son görülme" göstergesi + gönderirken uyarı; ileride push |
| Supabase ücretsiz proje 7 gün kullanılmazsa duraklar | Düşük | Eşitleme hatası arayüzde açıkça yazar; tek tıkla yeniden açma talimatı |
| Halka açık repoda anon anahtar | Düşük | RLS zorunlu; yazma yetkisi yalnız Edge Function üzerinden |
| Jeton çalınması (cihaz ele geçmesi) | Orta | Yönetici üyeyi çıkarır, jeton iptal edilir; jeton hash olarak saklanır |
| Sağlık verisi paylaşımı / rıza eksikliği | Yüksek | Onay ekranı, paylaşım anahtarı, silme akışı, gizlilik metni |
| Kapsam büyümesi (sohbet, konum, hatırlatma zinciri) | Orta | Bu belgedeki "yapmaz" listesi bağlayıcı |

---

## 13) Bir sonraki adım

Uygulamaya geçmek için: §2'deki **açık sorular** yanıtlanır (özellikle hangi Supabase projesi), sonra
**Tur 30** başlar. Bu belge güncellenmeden kod yazılmaz; kararlar değişirse önce buraya işlenir.
