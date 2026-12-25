# Play sürüm notları

`r0adkll/upload-google-play` eylemi bu klasörü olduğu gibi okur: **her dil için bir alt klasör** ve
içinde adı **`whatsNew`** olan dosya bekler.

```
store/release-notes/
  tr-TR/whatsNew   → Play'de varsayılan dil (Türkçe)
  en-US/whatsNew   → İngilizce
```

Kurallar:
- Play sürüm notu **en fazla 500 karakter** (etiketler hariç); satır başına `•` ile kısa maddeler.
- Her yeni sürümde bu iki dosyayı güncelleyin; eski metni kopyalayıp üzerine yazın.
- Dosya uzantısı yok, kodlama UTF-8 (Türkçe karakterler bozulmasın).
