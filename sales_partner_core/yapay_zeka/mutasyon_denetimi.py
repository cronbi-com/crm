"""Geçiş mantığının mutasyon denetimi. Frappe gerekmez.

Çalıştırma (depo kökünden): `python3.12 -m sales_partner_core.yapay_zeka.mutasyon_denetimi`

Betik çekirdek klasörünü geçici bir klasöre kopyalar. Her turda koda bilerek bir hata koyar ve testleri çalıştırır.
Testler hatayı yakalamalıdır. Yakalanmayan hata testin eksik olduğunu gösterir.
Betik önce bozulmamış kopyada testleri çalıştırır: kopya uygulamanın dışında da çalışmalıdır.
Betik depodaki dosyalara dokunmaz.
"""

from __future__ import annotations

import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

KAYNAK = Path(__file__).resolve().parent / "cekirdek"

# (dosya, aranan metin, yerine konan metin, bozulan kural)
MUTASYONLAR = [
    ("havuz.py", "saglayici_sorunu = sinif in (hatalar.ASIRI_YUK, hatalar.IZIN_YA_DA_MODEL)", "saglayici_sorunu = False", "Aşırı yükte ve model hatasında aynı sağlayıcının öteki anahtarı denenmez."),
    ("havuz.py", "sir_surumu=aday.anahtar.sir_surumu)\n        haric_anahtar.add(aday.anahtar.kimlik)\n", "sir_surumu=aday.anahtar.sir_surumu)\n", "Hata veren anahtar aynı istekte yeniden denenmez."),
    ("havuz.py", "if not istek.tekrar_yok and deneme < ayar.en_cok_deneme:", "if deneme < ayar.en_cok_deneme:", "Yan etkili istek yeniden denenmez."),
    ("havuz.py", "if not istek.tekrar_yok and deneme < ayar.en_cok_deneme:", "if not istek.tekrar_yok:", "Deneme sayısı sınırlıdır."),
    ("havuz.py", "if sinif in hatalar.ISTEK_SINIFLARI:", "if False:", "İsteğin kendi hatasında geçiş yapılmaz."),
    ("havuz.py", "durum.hata(hata.siniflama, simdi), sir_surumu=aday.anahtar.sir_surumu)", "durum.hata(hata.siniflama, simdi))", "Eski anahtarın hatası yeni anahtarı işaretlemez."),
    ("havuz.py", "and durum.kullanilabilir(aday.anahtar.durum, simdi):", "and True:", "Yalnız hazır anahtar denenir."),
    ("havuz.py", "if anahtar.etkin and (not anahtar.izinli_modeller or model in anahtar.izinli_modeller):", "if not anahtar.izinli_modeller or model in anahtar.izinli_modeller:", "Kapalı anahtar denenmez."),
    ("havuz.py", "if anahtar.etkin and (not anahtar.izinli_modeller or model in anahtar.izinli_modeller):", "if anahtar.etkin:", "Model izin listesi uygulanır."),
    ("havuz.py", "if not ayar.etkin or ayar.kod in haric_saglayici:", "if ayar.kod in haric_saglayici:", "Kapalı sağlayıcı denenmez."),
    ("havuz.py", "sinir.proje_sayisi >= sinir.proje_siniri", "sinir.proje_sayisi > sinir.proje_siniri", "Proje sınırı dolunca istek gitmez."),
    ("havuz.py", "sinir.kullanici_sayisi >= sinir.kullanici_siniri", "sinir.kullanici_sayisi > sinir.kullanici_siniri", "Kullanıcı sınırı dolunca istek gitmez."),
    ("havuz.py", "0 < kalan <= ayar.bekleme_butcesi", "0 < kalan", "Bütçeyi aşan bekleme yapılmaz."),
    ("havuz.py", "    if not depo.acik_mi():\n        raise _kullanilamaz(hatalar.KOD_KAPALI)\n", "", "Kapalı katman sağlayıcıya istek göndermez."),
    ("havuz.py", "sonraki_saglayici=aday.ayar.kod if aday else None,", "sonraki_saglayici=onceki.ayar.kod,", "Geçiş kaydı sıradaki sağlayıcıyı yazar."),
    ("havuz.py", "            depo.durum_guncelle(aday.anahtar.kimlik, durum.basari(simdi))\n", "", "Başarı sayaçları sıfırlar ve son kullanımı yazar."),
    ("durum.py", "DEVRE_ESIGI = 3", "DEVRE_ESIGI = 1", "Tek geçici hata anahtarı kapatmaz."),
    ("durum.py", "bekleme = min(max(siniflama.bekleme, BEKLEME_EN_AZ), BEKLEME_EN_COK)", "bekleme = siniflama.bekleme", "Bildirilen süre sınırlara çekilir."),
    ("durum.py", "    if _AGIRLIK[yeni] < _AGIRLIK[d.durum]:\n        return d\n", "", "Ağır durum hafif hatayla hafiflemez."),
    ("durum.py", "return replace(d, bitis=max(bitis, d.bitis or bitis))", "return replace(d, bitis=bitis)", "Eş zamanlı iki sınırda uzun bekleme kalır."),
    ("durum.py", "        d = _suresi_biteni_temizle(d, simdi)\n        return replace(d, ardisik_hata=0", "        d = replace(d, durum=DURUM_HAZIR, bitis=None)\n        return replace(d, ardisik_hata=0", "Geç gelen başarı ağır durumu kaldırmaz."),
    ("durum.py", "d.bitis is not None and d.bitis <= simdi:", "d.bitis is not None and d.bitis < simdi:", "Bekleme, bildirilen anda biter."),
    ("durum.py", "return d.devre_bitis is not None and d.devre_bitis > simdi", "return d.devre_bitis is not None and d.devre_bitis >= simdi", "Devre, süresi dolduğu anda kapanır."),
    ("durum.py", "sure = min(DEVRE_ILK_SURE * 2 ** min(sayac - 1, EN_BUYUK_US), DEVRE_EN_UZUN_SURE)", "sure = DEVRE_ILK_SURE", "Devre süresi katlanır ve sınırda durur."),
    ("durum.py", "bekleme = min(SINIR_ILK_BEKLEME * 2 ** min(d.sinir_sayaci, EN_BUYUK_US), SINIR_EN_UZUN_BEKLEME)", "bekleme = SINIR_ILK_BEKLEME", "Süre bildirilmezse bekleme katlanır."),
    ("durum.py", "            return _agirlastir(d, DURUM_TUKENDI, siniflama.sifirlanma)", "            return _agirlastir(d, DURUM_BEKLIYOR, siniflama.sifirlanma)", "Biten kota `tukendi` durumudur."),
    ("durum.py", "            return _agirlastir(d, DURUM_GECERSIZ, None)", "            return d", "Geçersiz anahtar işaretlenir."),
    ("siniflandir.py", "        if kod in ANTHROPIC_KOTA_KODLARI:", "        if False:", "Anthropic harcama sınırı kısa sınır değildir."),
    ("siniflandir.py", "        if kota or (bekleme is None and any(soz in secret_ileti for soz in BAKIYE_SOZLERI)):", "        if False:", "OpenAI kota kodları kısa sınır değildir."),
    ("siniflandir.py", '        if kod == "quota_exceeded":', "        if False:", "Gemini günlük kotası kısa sınır değildir."),
    ("siniflandir.py", '    if basliklar.get("retry-after-ms") is not None:', "    if False:", "Milisaniye başlığı önce okunur."),
    ("depo.py", "if sir_surumu is not None and sir_surumu != eski.sir_surumu:", "if False:", "Sürüm uyuşmazsa durum değişmez."),
    ("tasima.py", "        except Exception:  # noqa: BLE001", "        except requests.RequestException:", "Taşıma kitaplığının hiçbir hatası dışarı çıkmaz."),
    ("uyarlayici.py", "        secret_ham = tasiyici.gonder(", "        secret_ham = acik_ham = tasiyici.gonder(", "Sağlayıcının ham cevabı gizlenen adla tutulur."),
    ("siniflandir.py", "    secret_govde = _govde(secret_metin)\n", "    secret_govde = acik_govde = _govde(secret_metin)\n", "Sınıflandırma ham gövdeyi gizlenen adla tutar."),
    ("havuz.py", "            key_degeri = depo.anahtar_degeri(aday.anahtar.kimlik)\n", "            key_degeri = acik_deger = depo.anahtar_degeri(aday.anahtar.kimlik)\n", "Anahtar gizlenen adla tutulur."),
    ("durum.py", "EN_BUYUK_US = 10", "EN_BUYUK_US = 100000", "Büyük sayaç taşmaz."),
    ("siniflandir.py", "        if kota or (bekleme is None and any(soz in secret_ileti for soz in BAKIYE_SOZLERI)):", "        if kota or any(soz in secret_ileti for soz in BAKIYE_SOZLERI):", "Bekleme bildiren sınır kota sayılmaz."),
    ("siniflandir.py", "    if 300 <= durum < 400:", "    if False:", "Yönlendirme yanıtında sıradaki sağlayıcı denenir."),
    ("havuz.py", "            if kalan_sure <= 0:", "            if False:", "Toplam süre dolunca yeni deneme başlamaz."),
    ("havuz.py", "        except (LookupError, ValueError):", "        except ZeroDivisionError:", "Değeri okunamayan anahtar atlanır."),
    ("belge.py", "    bekleyen = [p for p in plan.parcalar if bekliyor_mu(is_deposu.parca_oku(anahtarlar[p.sira]))]", "    bekleyen = list(plan.parcalar)", "Biten parça yeniden ödenmez."),
    ("belge.py", "    return kayit is None or (kayit[\"durum\"] == PARCA_HATA and not kayit.get(\"kalici\"))", "    return kayit is None or kayit[\"durum\"] == PARCA_HATA", "Kalıcı hata yeniden denenmez."),
    ("belge.py", "            if aday.anahtar.kimlik in denenen.get(parca.sira, ()):\n                continue\n", "", "Bir parça aynı anahtarla iki kez denenmez."),
    ("belge.py", "                if hata.sinif == hatalar.IZIN_YA_DA_MODEL:\n                    haric_saglayici.add(aday.ayar.kod)\n", "", "Yanlış modelli sağlayıcı çalışmanın dışına alınır."),
    ("belge.py", "                dur = _dur_nedeni(depo, is_deposu, baglam, ayar, kontrol)\n                if dur:\n                    raise _Dur(*dur)\n", "", "Birleştirme adımı iptal ve duraklatmayı uygular."),
    ("belge.py", "and yuk.get(kimlik, 0) < _kapasite(aday, ayar):", "and True:", "Anahtar başına eş zamanlı istek sınırlıdır."),
    ("belge.py", "                if hata.sinif in hatalar.ISTEK_SINIFLARI:", "                if False:", "Kalıcı olarak reddedilen parça yeniden denenmez."),
    ("belge.py", "    if ayar.belirtec_tavani and is_deposu.toplam_belirtec() >= ayar.belirtec_tavani:", "    if False:", "Belirteç tavanı işi durdurur."),
    ("belge.py", "    istek = kontrol()\n", "    istek = KONTROL_SURDUR\n", "İptal ve duraklatma isteği uygulanır."),
    ("belge.py", "            if parca.taranmis and not uyarlayici.ek_destekler(aday.ayar.api):", "            if False:", "Taranmış parça ek okuyamayan anahtara gitmez."),
    ("belge.py", "            bos.append(no)\n", "            pass\n", "Boş sayfa okunamayan sayfa olarak yazılır."),
    ("belge.py", "    parca_siniri = min(ayar.parca_belirtec, saglayicilar.parca_ust_siniri())", "    parca_siniri = ayar.parca_belirtec", "Parça fiyat basamağının altında kalır."),
    ("istem.py", "    for harf, kacis in _KACISLAR.items():\n        govde = govde.replace(harf, kacis)\n", "", "Verideki etiket bloğu kapatamaz."),
    ("dongu.py", "        if yazanlar:", "        if False:", "Yazan araç onaysız çalışmaz."),
    ("dongu.py", "            if tanim is None:", "            if False:", "İzin listesinde olmayan araç çalışmaz."),
    ("istem.py", "        if proje != self.proje:", "        if False:", "Başka projenin kaydı bağlama giremez."),
    # --- 3. tur: üretim etiketi, alan önerisi ve metin denetimi ---
    ("uretim.py", 'if (surum or "").strip() == ESKI_SURUM and yeni == URETIM_MODEL:', "if yeni == URETIM_MODEL:", "Eski ad yalnız uyumluluk başlığıyla döner."),
    ("uretim.py", "hatalar.KOD_AYAR_YOK: NEDEN_ANAHTAR_YOK,", "hatalar.KOD_AYAR_YOK: NEDEN_KAPALI,", "Anahtar yokken neden doğru yazılır."),
    ("uretim.py", "    if kod in hatalar.ISTEK_SINIFLARI:\n        return NEDEN_REDDEDILDI\n", "", "Sağlayıcının reddi ayrı bir nedendir."),
    ("uretim.py", '"uretim_nedeni": neden(neden_kodu_) if neden_kodu_ else None}', '"uretim_nedeni": None}', "Yedek kurallı cevap nedenini taşır."),
    ("alan.py", 'if ad in KISISEL_ALAN_ADLARI or tanim.get("format") == "email" or tanim.get("x-kisisel"):', 'if tanim.get("x-kisisel"):', "Telefon ve e-posta alanı önerilmez."),
    ("alan.py", '            if deger not in tanim["enum"]:\n                raise OneriGecersiz(HATA_SECENEK)\n', "", "Seçenekte olmayan değer atılır."),
    ("alan.py", 'if isinstance(tanim.get("maxLength"), int) and len(deger) > tanim["maxLength"]:', "if False:", "Uzun değer atılır."),
    ("alan.py", "                datetime.date.fromisoformat(deger)\n", "                pass\n", "Tarih gerçek bir gün olmalıdır."),
    ("alan.py", 'if _sayi_mi(tanim.get("minimum")) and deger < tanim["minimum"]:', "if False:", "Aralığın altındaki sayı atılır."),
    ("alan.py", "    if mevcut is not None and deger == mevcut:\n        raise OneriGecersiz(HATA_AYNI)\n", "", "Mevcut değerle aynı öneri atılır."),
    ("alan.py", '    if not yapi["oneri_var"]:\n        return None\n', "", "Model öneri yok dediyse değer kullanılmaz."),
    ("alan.py", "isinstance(deger, (int, float)) and not isinstance(deger, bool) and math.isfinite(deger)", "isinstance(deger, (int, float)) and math.isfinite(deger)", "Evet-hayır değeri sayı sayılmaz."),
    ("alan.py", "    if len(metin) > NEDEN_EN_COK:\n        raise OneriGecersiz(HATA_NEDEN)\n", "", "Nedeni çok uzun öneri atılır."),
    ("dogrulama.py", '    if uydurma_sayilar(metin, veri):\n        raise MetinGecersiz("uydurma-sayi")\n', "", "Veride olmayan sayı taşıyan metin atılır."),
    ("dogrulama.py", "if isinstance(no, bool) or not isinstance(no, int) or not 1 <= no <= adim_sayisi:", "if isinstance(no, bool) or not isinstance(no, int):", "Dayanak izdeki bir adımı göstermelidir."),
    ("dogrulama.py", "    metin = _EPOSTA.sub(EPOSTA_MASKESI, metin)\n", "", "Serbest metindeki e-posta maskelenir."),
    ("dogrulama.py", '    if "<veri" in metin or "</veri>" in metin:\n        raise MetinGecersiz("bicim")\n', "", "Veri bloğu işareti taşıyan metin atılır."),
    ("dogrulama.py", "if len(birlesik) == 1 and int(birlesik) <= SERBEST_SINIR:", "if True:", "Yalnız tek rakam serbesttir."),
    ("dogrulama.py", "        if _TARIHE_BENZER.search(parca) or len(re.sub(r\"\\D\", \"\", parca)) < 10:", "        if _TARIHE_BENZER.search(parca) or True:", "Uzun numara maskelenir."),
    ("belge.py", "        if ilerleme is not None and ilerleme(no, sayfa_sayisi) is False:\n            raise PlanDurduruldu(no)\n", "        if ilerleme is not None:\n            ilerleme(no, sayfa_sayisi)\n", "İlerleme işlevi planı durdurabilir."),
]


def testleri_calistir(kok: Path) -> bool:
    sonuc = subprocess.run(
        [sys.executable, "-m", "unittest", "discover", "-s", "yz/cekirdek", "-t", ".", "-p", "test_*.py"],
        cwd=kok,
        capture_output=True,
        text=True,
        timeout=300,
    )
    return sonuc.returncode == 0


def main() -> int:
    with tempfile.TemporaryDirectory() as gecici:
        kok = Path(gecici)
        hedef = kok / "yz" / "cekirdek"
        shutil.copytree(KAYNAK, hedef, ignore=shutil.ignore_patterns("__pycache__"))
        (kok / "yz" / "__init__.py").write_text("")
        if not testleri_calistir(kok):
            print("Bozulmamış kopyada testler geçmedi. Çekirdek uygulamanın dışında çalışmıyor.")
            return 2
        print("Bozulmamış kopyada testler geçti. Çekirdek uygulamanın dışında çalışıyor.")
        yakalanmayan = []
        for no, (dosya, aranan, yeni, kural) in enumerate(MUTASYONLAR, start=1):
            yol = hedef / dosya
            asil = yol.read_text(encoding="utf-8")
            if asil.count(aranan) != 1:
                print(f"{no:2d}. UYGULANAMADI ({dosya}): aranan metin {asil.count(aranan)} kez bulundu. {kural}")
                yakalanmayan.append(kural)
                continue
            yol.write_text(asil.replace(aranan, yeni), encoding="utf-8")
            try:
                gecti = testleri_calistir(kok)
            finally:
                yol.write_text(asil, encoding="utf-8")
            print(f"{no:2d}. {'YAKALANMADI' if gecti else 'yakalandı'} ({dosya}): {kural}")
            if gecti:
                yakalanmayan.append(kural)
        toplam = len(MUTASYONLAR)
        print(f"{toplam} bozmanın {toplam - len(yakalanmayan)} tanesini testler yakaladı.")
        return 1 if yakalanmayan else 0


if __name__ == "__main__":
    sys.exit(main())
