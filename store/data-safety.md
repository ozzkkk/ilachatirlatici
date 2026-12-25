# Play Console · Data safety (Veri güvenliği) formu — cevaplar

Bu uygulama hiçbir kullanıcı verisini toplamaz, iletmez veya paylaşmaz. Aşağıdaki cevaplar formda birebir kullanılabilir.

## Genel
- Uygulama kullanıcı verisi topluyor mu? **Hayır**
- Uygulama kullanıcı verisini paylaşıyor mu? **Hayır**
- Veriler aktarım sırasında şifreleniyor mu? **Uygulanamaz** (veri sunucuya gönderilmiyor)
- Kullanıcı veri silmeyi talep edebiliyor mu? **Uygulanamaz** (veri cihazda; uygulamayı kaldırmak veya
  verileri temizlemek yeterli). İsteğe bağlı olarak “Evet — uygulama içinde silme var” da seçilebilir:
  her ilaç silinebilir, yedek geri yükleme ile sıfırlanabilir.

## Veri türleri
- Kişisel bilgiler: **toplanmıyor**
- Sağlık ve fitness bilgileri: **toplanmıyor** (ilaç ve doz bilgileri yalnızca cihazda saklanır; sunucuya
  gönderilmez, üçüncü taraflarla paylaşılmaz)
- Fotoğraflar: **toplanmıyor** (kullanıcı isterse seçtiği görsel cihazda saklanır)
- Dosyalar ve belgeler: **toplanmıyor**
- Konum, kişiler, mesajlar, uygulama etkinliği, cihaz kimlikleri: **toplanmıyor**

## Güvenlik uygulamaları
- Veriler cihazdan çıkmadığı için “data in transit” beyanı gerekmez.
- Kullanıcı verileri cihaz depolamasında (localStorage/IndexedDB) tutulur.
- İsteğe bağlı PIN / biyometrik uygulama kilidi desteklenir (kimlik doğrulama cihazda yapılır).

## Üçüncü taraf
- Reklam ağı yok, analitik yok, çökme raporlama yok.
- Yalnızca kullanıcı “Webde ara” derse arama metni görsel arama hizmetlerine (Wikipedia/Wikimedia Commons,
  Openverse, Bing, DuckDuckGo) CORS köprüsü üzerinden iletilir.
