"""Çok projeli sitede proje dışına açılmış eski paylaşımları siler.

Frappe'de paylaşılan kayıt izin kancalarını aşar. Paylaşım kaydı `DocShare` tablosundadır.
Proje kuralı gelmeden önce açılmış bir paylaşım, kaydı başka projenin kullanıcısına açık bırakırdı.
Yeni paylaşımı `crm/proje_izni.py` dosyasındaki `paylasim_denetle` kancası zaten durdurur.

Temizlik yalnız birden çok projesi olan sitede çalışır. Baktığı tablolar `paylasim_denetle` kancasının tablolarıdır:
- CRM kayıt tabloları: aday, fırsat, kişi, kurum, ürün, görev, not, arama kaydı ve destek talebi,
- genel tablolardaki CRM kaydına bağlı satırlar: yorum, dosya, yapılacak iş, etiket, sürüm ve e-posta.
CRM kaydına bağlı olmayan genel satır pazaryerinindir. O satırın paylaşımına dokunulmaz.

Silinen paylaşımlar şunlardır:
- herkese açılmış paylaşım (`everyone = 1`),
- proje kullanıcısına açılmış ama kaydı o kullanıcının projesinde olmayan paylaşım.
Proje kullanıcısı olmayan birine açılmış paylaşım kalır. Örnek: site yöneticisi.

Temizlik tahmin yürütmez. Varsayılan proje belirsizse bazı paylaşımların projesi belirlenemez.
Örnek: kaydın sahibinin profili yoktur. O kayıt varsayılan projenindir ama varsayılan proje yazılmamıştır.
Böyle bir paylaşım varsa temizlik durur, hiçbir şeyi silmez ve ne yapılacağını söyler.

Üç giriş vardır:
- `execute`: yama. `bench migrate` çalıştırır. Bu yama `ayarlari_projeye_tasi` yamasından önce çalışır.
- `say`: yalnız sayar, hiçbir şeyi silmez. Yönetici önce bu işlevi çalıştırır:
  `bench --site <site> execute sales_partner_core.patches.proje_disi_paylasimlari_sil.say`
- `temizle`: ikinci `SP Proje` kaydı eklenince `crm/proje_izni.py` dosyasındaki `proje_eklendi` kancası çağırır.

Çıktı yalnız sayıları tabloya göre yazar. Kayıt adı ve kullanıcı adı yazmaz. Temizlik yeniden çalışınca zarar vermez.
"""

import frappe

BELIRSIZ = (
    "Proje dışına açılmış paylaşımlar temizlenecek. {sayi} paylaşımın projesi belirlenemedi. "
    "Temizlik hiçbir paylaşımı silmedi. Önce `sp_varsayilan_proje` site ayarını yazın, {sonra}"
)
YAMA_SONRASI = "sonra `bench migrate` komutunu yeniden çalıştırın."
TURLER = ("herkese_acik", "proje_disi", "karar_verilemeyen")


def execute() -> dict:
    from sales_partner_core.crm import kurulum

    # `sp_proje` alanlarını bu adım açar. Alan yoksa ürün ve destek talebi kurala girmez.
    kurulum.calistir()
    return temizle(sil=True)


def say() -> dict:
    """Silinecek paylaşımları sayar. Hiçbir şeyi silmez."""
    return temizle(sil=False)


def temizle(sil: bool, sonra: str = YAMA_SONRASI) -> dict:
    from sales_partner_core.crm import proje_izni

    proje_izni.onbellegi_temizle()
    sonuc = {tur: 0 for tur in TURLER} | {"tablolar": {}}
    if not proje_izni.cok_projeli_mi():
        return sonuc
    m = proje_izni.mevcut()
    tablolar = [*m["kayit"], *m["genel"]]
    if not tablolar:
        return sonuc
    # Sistem işi: paylaşım ve proje tabloları iç tablolardır. Çıktıya yalnız sayılar çıkar.
    projeler = frappe.get_all("SP Proje", pluck="name", limit=0)
    paylasimlar = frappe.get_all(
        "DocShare",
        filters={"share_doctype": ("in", tablolar)},
        fields=["name", "share_doctype", "share_name", "user", "everyone"],
        limit=0,
    )
    silinecek = []
    for p in paylasimlar:
        tur = _tur(proje_izni, m, projeler, p)
        if not tur:
            continue
        sonuc[tur] += 1
        sonuc["tablolar"].setdefault(p.share_doctype, {t: 0 for t in TURLER})[tur] += 1
        if tur != "karar_verilemeyen":
            silinecek.append(p.name)
    if sil and sonuc["karar_verilemeyen"]:
        frappe.throw(BELIRSIZ.format(sayi=sonuc["karar_verilemeyen"], sonra=sonra))
    if sil and silinecek:
        frappe.db.delete("DocShare", {"name": ("in", silinecek)})
    _yaz(sonuc, sil)
    return sonuc


def _tur(proje_izni, m: dict, projeler: list, paylasim) -> str | None:
    """Paylaşımın türü: herkese açık, proje dışı ya da karar verilemeyen. Dokunulmayacak paylaşımda `None` döner."""
    tablo, ad = paylasim.share_doctype, paylasim.share_name
    if tablo in m["genel"]:
        tablo_alani, ad_alani = m["genel"][tablo]
        bag = frappe.db.get_value(tablo, ad, [tablo_alani, ad_alani])
        # CRM kaydına bağlı olmayan genel satır pazaryerinindir.
        if not bag or bag[0] not in m["kayit"] or not bag[1]:
            return None
    elif not frappe.db.exists(tablo, ad):
        return None
    if paylasim.everyone:
        return "herkese_acik"
    kapsamda, kullanicinin_projesi = proje_izni.kapsam(paylasim.user)
    if not kapsamda:
        return None
    kaydin_projesi = next((p for p in projeler if proje_izni._saklanan_projede(tablo, ad, p, None)), None)
    if kullanicinin_projesi and kaydin_projesi:
        return None if kullanicinin_projesi == kaydin_projesi else "proje_disi"
    # Kullanıcının ya da kaydın projesi yok. Varsayılan proje yazılıysa kayıt hiçbir projenin değildir.
    return "karar_verilemeyen" if proje_izni.varsayilan() is None else "proje_disi"


def _yaz(sonuc: dict, sil: bool) -> None:
    if not any(sonuc[tur] for tur in TURLER):
        if not sil:
            print("Proje dışı paylaşım sayımı: silinecek paylaşım yok.")
        return
    print("Proje dışı paylaşım temizliği:" if sil else "Proje dışı paylaşım sayımı:")
    for tablo in sorted(sonuc["tablolar"]):
        s = sonuc["tablolar"][tablo]
        satir = f"  {tablo}: herkese açık {s['herkese_acik']}, başka projeye açık {s['proje_disi']}"
        if s["karar_verilemeyen"]:
            satir += f", karar verilemeyen {s['karar_verilemeyen']}"
        print(satir)
    toplam = sonuc["herkese_acik"] + sonuc["proje_disi"]
    if sil:
        print(f"  Toplam {toplam} paylaşım silindi.")
        return
    print(f"  Toplam {toplam} paylaşım silinecek. Hiçbir paylaşım silinmedi.")
    if sonuc["karar_verilemeyen"]:
        print(
            f"  {sonuc['karar_verilemeyen']} paylaşımın projesi belirlenemedi. "
            "Önce `sp_varsayilan_proje` site ayarını yazın. Ayar yazılmadan temizlik çalışmaz."
        )
