# AGENTS.md — İlaç Takip (kalıcı Arena talimatları)

Bu dosya, depo üzerinde çalışan **her agent oturumu** için bağlayıcı proje talimatıdır.
Proje hafızası ve devir belgesi: [`ILAC_TAKIP_PROJE_DURUMU.md`](ILAC_TAKIP_PROJE_DURUMU.md).

## 1. Zorunlu okuma ve doğrulama

- Her yeni görevden **önce** `ILAC_TAKIP_PROJE_DURUMU.md` dosyasını oku.
- Her görevde GitHub'daki **gerçek güncel durumu** (main SHA, açık PR'lar, issue'lar, son
  workflow sonuçları) dosyadaki bilgilerle karşılaştır; çelişki varsa GitHub esastır.
- Doğrulanmamış hiçbir bilgiyi kesinleşmiş gibi yazma; kanıt ile varsayımı ayır.

## 2. Durum dosyasını güncelleme zorunluluğu

- Her **kod, test, yapılandırma, dokümantasyon veya proje dosyası** değişikliğinde
  `ILAC_TAKIP_PROJE_DURUMU.md` dosyasını da güncelle.
- Bir PR üzerinde birden fazla commit yapılıyorsa **her anlamlı değişikliği** kaydet.
- Değişiklikleri yalnız PR tamamlandığında değil, **çalışma devam ederken** de kaydet.
- PR açıldığında, güncellendiğinde, birleştirildiğinde veya kapatıldığında durum kaydını güncelle.
- Kronolojik değişiklik günlüğüne şunları yaz: tarih/saat, commit SHA, PR numarası ve bağlantısı,
  değişen dosyalar, değişikliğin açıklaması ve nedeni, çalıştırılan testler ve sonuçları,
  CI/APK sonuçları, açık kalan sorunlar.
- **Eski kayıtları silme veya değiştirme**; geçmişi koru. Aynı değişikliği tekrar tekrar kaydetme.
- CI ve test sonuçlarını yalnızca **gerçekten tamamlanmış** workflow/komut çıktılarından yaz.
- Başarısız testleri, geri alınan değişiklikleri ve çözülemeyen sorunları da kaydet.

## 3. Çalışma sınırları

- Kullanıcının mevcut çalışan özelliklerini bozma; gereksiz refactor, bağımlılık veya sürüm değişikliği yapma.
- Açık PR'larda **yalnızca ilgili görev kapsamındaki** değişiklikleri yap.
- Proje durum dosyasını güncellemek için ana kod kapsamını genişletme (dokümantasyon işi kod işi değildir).
- `applicationId`, imzalama anahtarı ve `versionCode` davranışını kullanıcı istemedikçe değiştirme.
- PR #119 (2026-12-30'da kapatıldı) ve diğer kapalı PR'lar: kullanıcı izni olmadan dokunma, yeniden açma.
- Fiziksel cihazda doğrulanmamış özellikleri (widget/launcher davranışı, üzerine APK güncellemesi,
  uygulama kapalıyken alarm) doğrulanmış olarak işaretleme.

## 4. İzin gerektiren işlemler

Kullanıcı **açıkça istemedikçe** şunları yapma:

- PR birleştirme (`gh pr merge`), PR kapatma (`gh pr close`).
- `main` dalına doğrudan push.
- Görev kapsamı dışında yeni dal veya PR oluşturma.
- Force push, geçmişi yeniden yazma, etiket/sürüm yayınlama.

## 5. Doğrulama komutları (her kod değişikliğinde)

```bash
npm install --no-save jsdom@26      # sandbox'ta node_modules kalıcı değil
npm test                            # 25 test dosyası
node test/device.test.cjs           # cihaz davranışları
node test/data-security.test.cjs    # güvenlik/kaynak kontrolleri
node tools/set-version.mjs --check  # sürüm tutarlılığı
```

Android doğrulama (yerel derleyici yok, CI kullanılır):

```bash
gh workflow run android.yml --ref <aktif-dal>
gh run watch <run-id> --exit-status
gh api repos/ozzkkk/ilachatirlatici/actions/runs/<run-id>/artifacts -q '.artifacts[] | "\(.name) \(.size_in_bytes)"'
```

## 6. APK ve Android kaydı

Her APK üretiminde durum dosyasına işlenecekler: uygulama sürümü, `applicationId`, `versionCode`,
imzalama anahtarı uyumu, APK CI sonucu ve artifact boyutu; mümkün olduğunda mevcut kurulumun
üzerine güncelleme testi (yapılmadıysa "doğrulanmadı" yazılır).

## 7. Devir

Yeni oturumda önce `ILAC_TAKIP_PROJE_DURUMU.md` 16. bölümündeki devam talimatı uygulanır;
PR #140 açıksa birleştirme yapılmaz, kullanıcı onayı beklenir.
