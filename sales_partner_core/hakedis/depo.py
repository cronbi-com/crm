"""Hakediş verisinin okunduğu ve yazıldığı arayüz.

İki uygulaması vardır:
- `bellek.BellekDepo`: veriyi bellekte tutar. Testler ve örnek veri bunu kullanır.
- `frappe_depo.FrappeDepo`: veriyi `SP HK ...` tablolarında tutar.

Kurallar:
- Okuma işlevleri sözleşmedeki alan adlarıyla sözlük listesi döner.
- Okuyan kod dönen sözlüğü değiştirmez. Değişiklik yalnız yazma işlevleriyle yapılır.
- Listeler eklenme sırasıyla döner. Toplamlar bu sırayla alınır.
- `proje` verilirse yalnız o projenin kayıtları döner.

Her kavramın tek deposu vardır. Aylık özet gibi türetilen bilgi depoda tutulmaz.
Özetleri `ozetler.py` satırlardan hesaplar.
"""

from __future__ import annotations


class Depo:
    """Arayüz. Alt sınıf her işlevi doldurur."""

    # -- saat ----------------------------------------------------------------

    def bugun(self) -> str:
        """Bugünün tarihi, `2026-11-18` biçiminde. Örnek veride gün sabittir."""
        raise NotImplementedError

    def simdi(self) -> str:
        """Şu anki zaman, `2026-11-18T09:00:00` biçiminde. Değişiklik izi bu zamanı yazar."""
        raise NotImplementedError

    def kilitle(self, proje: str) -> None:
        """Projenin para işlerini sıraya koyar. İade, ödeme, ay kapanışı ve onay yazmadan önce çağırır.

        Bekleme sırasında başka bir iş yazdıysa 409 verir. Bellek deposunda tek istek çalışır, kilit gerekmez.
        """

    def proje_bilgisi(self, proje: str) -> dict:
        """Projenin adı ve belgelerin kesileceği şirket: `{ad, alici: {unvan, vergi_dairesi, vergi_no, adres}}`."""
        raise NotImplementedError

    # -- ana kayıtlar ----------------------------------------------------------

    def ortaklar(self, proje=None) -> list:
        """Sözleşmedeki `Ortak` kayıtları. `k1_ilk_12_ay` alanı kayıtta durur."""
        raise NotImplementedError

    def turler(self, proje=None) -> list:
        """`OrtakTuru` kayıtları. `ortak_sayisi` alanı yoktur.

        Kurulumla gelen hazır türler bütün projelerde ortaktır. Bir projenin eklediği tür yalnız o projenindir.
        `proje` verilirse hazır türler ve o projenin türleri döner. Verilmezse bütün türler döner.
        """
        raise NotImplementedError

    def kural_setleri(self, proje=None) -> list:
        """Kural setleri, bloklarıyla. Alanlar: `proje`, `tur`, `surum`, `durum`, `yururluk_tarihi`,
        `aciklama`, `degisiklikler`, `bloklar`, `son_senaryo_no`, `gecmis` ve `yayin_zamani`.

        `durum` kayıttaki durumdur. Bugünkü durumu `motor.guncel_durumlar` hesaplar.
        """
        raise NotImplementedError

    def kural_bloklari(self) -> list:
        """Blok kataloğu. Katalog kodla birlikte gelir, tabloda durmaz."""
        raise NotImplementedError

    def vergi_profilleri(self) -> list:
        raise NotImplementedError

    def musteriler(self, proje=None) -> list:
        raise NotImplementedError

    def odemeler(self, proje=None) -> list:
        """Müşteri ödemeleri (gelir olayları). Alanlar: `id`, `musteri_kodu`, `tarih`, `tutar`, `iade`.

        Kısmi iadesi olan ödeme `iade_tutari` ve `iadeler` alanlarını da taşır.
        """
        raise NotImplementedError

    # -- defter ----------------------------------------------------------------

    def hakedis_satirlari(self, proje=None, ortak_kodu=None, ay=None, iz=True) -> list:
        """Hakediş satırları. Geri alma ve düzeltme satırları `satir_turu` ve `ilgili_id` taşır.

        `iz=False` verilirse `iz` alanı boş liste dönebilir. Özetler izi okumaz.
        """
        raise NotImplementedError

    def hakedis_satiri(self, kimlik: str):
        raise NotImplementedError

    def prim_satirlari(self, proje=None) -> list:
        """Kadrolu uzmanların aylık satırları: `ortak_kodu`, `ay`, `maas`, `kota`, `ciro`, `kota_tamam`, `prim`."""
        raise NotImplementedError

    def oduller(self, proje=None) -> list:
        """Ücretsiz kullanım ödülleri. `deger` alanı nakit karşılığıdır."""
        raise NotImplementedError

    # -- kapanış ve ödeme --------------------------------------------------------

    def ay_kapanislari(self, proje) -> list:
        """Projenin kapanış kayıtları. Her kayıt `farklar` ve `gecmis` listelerini taşır."""
        raise NotImplementedError

    def kapanis_duzeltmeleri(self, proje, ay) -> list:
        """Ön kapanışı bekleyen düzeltmeler: `ortak_kodu`, `fark` ve `neden` (`iade` ya da `gec_tahsilat`)."""
        raise NotImplementedError

    def odeme_talepleri(self, proje=None) -> list:
        """Ödeme talepleri. `durum`: `bekliyor`, `bekletildi`, `onaylandi` ya da `odendi`."""
        raise NotImplementedError

    def belge_dosyalari(self) -> dict:
        """Ödeme talebi numarasından yüklenen belgenin bilgisine."""
        raise NotImplementedError

    def baglantilar(self, proje=None) -> list:
        """Takip bağlantıları: `kod`, `ortak_kodu`, `adres`, `olusturma_tarihi`, `tiklama_sayisi`."""
        raise NotImplementedError

    def senaryolar(self, proje=None) -> list:
        """Senaryolar. Her kayıt `proje` alanını taşır."""
        raise NotImplementedError

    def kararlar(self, proje) -> list:
        """Projenin karar kuyruğundaki dosya kararları, güncel durumlarıyla."""
        raise NotImplementedError

    # -- yazma -----------------------------------------------------------------

    def ortak_alanlari_yaz(self, ortak_kodu: str, alanlar: dict) -> None:
        raise NotImplementedError

    def ortak_yaz(self, ortak: dict) -> None:
        """Ortağı ekler ya da günceller. Anahtar `kod` alanıdır."""
        raise NotImplementedError

    def tur_ekle(self, tur: dict, proje=None) -> None:
        """Türü ekler. `proje` verilirse tür o projenindir. Verilmezse tür bütün projelerde ortak hazır türdür."""
        raise NotImplementedError

    def kural_seti_yaz(self, kural: dict) -> None:
        """Kural setini ekler ya da günceller. Anahtar `proje`, `tur` ve `surum` üçlüsüdür."""
        raise NotImplementedError

    def senaryo_yaz(self, senaryo: dict) -> None:
        """Senaryoyu ekler ya da günceller. Anahtar `no` alanıdır."""
        raise NotImplementedError

    def musteri_yaz(self, musteri: dict) -> None:
        raise NotImplementedError

    def odeme_ekle(self, odeme: dict) -> bool:
        """Müşteri ödemesini ekler. Aynı `id` daha önce eklendiyse eklemez ve `False` döner."""
        raise NotImplementedError

    def odeme_iade_yaz(self, odeme_kimligi: str, alanlar=None) -> None:
        """Ödemenin iadesini yazar. `alanlar` verilmezse ödemenin tamamı iade edilmiş sayılır.

        Kısmi iadede `alanlar` şunları taşır: `iade`, `iade_tutari` ve `iadeler`.
        """
        raise NotImplementedError

    def hakedis_satirlarini_yenile(self, proje: str, ay: str, satirlar: list) -> None:
        """Açık ayın normal satırlarını yeni hesapla değiştirir. Kapanan ayda çağrılmaz.

        Satırın anahtarı `odeme_kimligi` ve `ortak_kodu` çiftidir. Var olan satır kimliğini korur.
        """
        raise NotImplementedError

    def hakedis_satiri_ekle(self, satir: dict) -> None:
        """Deftere satır ekler. Aynı kimlik varsa eklemez."""
        raise NotImplementedError

    def prim_satirlarini_yaz(self, satirlar: list) -> None:
        raise NotImplementedError

    def odulleri_yaz(self, oduller: list) -> None:
        raise NotImplementedError

    def ay_kapanisi_yaz(self, kayit: dict) -> None:
        """Kapanış kaydını ekler ya da günceller. Anahtar `proje` ve `ay` çiftidir."""
        raise NotImplementedError

    def kapanis_duzeltmesi_ekle(self, proje: str, ay: str, duzeltme: dict) -> None:
        raise NotImplementedError

    def odeme_talebi_yaz(self, talep: dict) -> None:
        """Ödeme talebini ekler ya da günceller. Anahtar `no` alanıdır."""
        raise NotImplementedError

    def belge_dosyasi_yaz(self, talep_no: str, dosya: dict) -> None:
        raise NotImplementedError

    def denetim_yaz(self, b, islem: str, belge_turu=None, belge_adi=None, ozet=None, veri=None) -> None:
        """Denetim kaydına satır ekler. Bellek deposu satırı listede tutar."""
        raise NotImplementedError
