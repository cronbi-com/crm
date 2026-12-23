# 0012. Roboto yazı tipi

Bu karar 22 Aralık 2026 Salı günü alındı.

Bu karar kabul edildi. Bu karar `0006-yazi-tipi-outfit.md` kararının yerine geçer.

## Bağlam

Proje sahibi yazı tipinin her yerde Roboto olmasını istedi. Kapsam bütün yazılımdır: arayüz, e-posta ve PDF belgesi.

Türkçe metinde "ğ", "ş" ve "İ" gibi harfler vardır. Bu harfler Latin Extended harf kümesindedir. Roboto bu kümeyi içerir.

## Karar

- Arayüz Roboto ile yazılır. Dosyalar `@fontsource/roboto` paketinden gelir ve kendi sunucumuzdan sunulur.
- Kullanılan kalınlıklar 400, 500 ve 600 kalınlıklarıdır.
- Yazı ailesi `src/tasarim/tokenlar.ts` dosyasındaki `yazi.aile` değeridir. Bileşenler aileyi elle yazmaz.
- E-posta şablonu Roboto, Arial ve Helvetica sırasını kullanır. Posta programı Roboto'yu yükleyemezse Arial görünür.
- Teklif belgesi Roboto'yu belgeye gömer. Böylece PDF her yerde aynı görünür.
- En küçük okunur metin 14 pikseldir. Teklif belgesinde en küçük metin 16 pikseldir.

## Sonuç

- `@fontsource/outfit` paketi kaldırıldı.
- Yazı tipini sınayan testler Roboto'yu arar.
- Yönetim panelinin kendi yazı tipi bu kararın dışındadır. Proje sahibi bunu 23 Aralık 2026 Çarşamba günü onayladı.
- Panelin içindeki CRM modülü Roboto ile çizilir.
