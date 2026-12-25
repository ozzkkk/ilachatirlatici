# Play Console · İçerik derecelendirmesi (IARC) — cevap rehberi

- Kategori: **Yardımcı program / Sağlık & fitness, tıbbi araç değil**
- Şiddet, cinsellik, küfür, kumar, uyuşturucu, alkol/tütün: **yok**
- Kullanıcılar arası etkileşim / içerik paylaşımı: **yok**
- Kişisel bilgi paylaşımı: **yok** (veri cihazda kalır)
- Konum paylaşımı: **yok**
- Dijital satın alma: **yok**
- Reklam içeriyor mu: **hayır**
- “Tıbbi/tedavi bilgisi” sorusu: uygulama **tavsiye/tedavi sunmuyor**, yalnızca hatırlatıcı ve kayıt tutuyor.
  Mağaza açıklamasında ve gizlilik sayfasında tıbbi sorumluluk reddi metni var.
- Beklenen sonuç: **Herkes (3+)**

## Beyan edilmesi gereken özel izinler
Play Console → “Uygulama içeriği → Hassas izinler” bölümünde gerekçe yazın:

- **USE_FULL_SCREEN_INTENT**: ilaç/randevu alarmı, kilit ekranı üzerinde çalmalı. Play, bu izni yalnızca
  alarm/hatırlatıcı niteliği taşıyan uygulamalara onaylar; gerekçe metni:
  “Uygulama, kullanıcının belirlediği ilaç saatinde kilit ekranı üzerinde alarm gösterir; bildirim
  zamanlanmış bir hatırlatıcıdır, acil çağrı değildir.”
- **SCHEDULE_EXACT_ALARM**: ilaç dozlarının dakikası dakikasına hatırlatılması için.
- **POST_NOTIFICATIONS**: kullanıcı izin verdiğinde ilaç hatırlatma bildirimleri.
- Kamera / fotoğraf erişimi: yalnızca kullanıcı “Ekle” dediğinde ilaç fotoğrafı seçmek için.

## Sağlık beyanı
Play Console → “Uygulama içeriği → Sağlık uygulamaları” beyanında uygulamayı **“ilaç hatırlatıcısı / sağlık
günlüğü”** olarak işaretleyin. Uygulama tıbbi cihaz değildir, teşhis/tedavi sunmaz, sağlık verisi toplamaz.
