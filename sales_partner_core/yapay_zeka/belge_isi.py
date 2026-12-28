"""Büyük belge çözümleme işinin Frappe tarafı: dosya izni, plan, kuyruk, durum ve sonuç.

Akış:
1. `planla`: dosya okunur, plan çıkar ve iş kaydı açılır. Sağlayıcıya istek gitmez.
2. `baslat`: kullanıcı planı görüp işi başlatır. İş arka plan kuyruğuna girer (`frappe.enqueue`).
3. `calistir`: arka plan işi parçaları anahtarlara dağıtır. Her parçanın sonucu hemen yazılır.
4. İş biter, duraklar ya da iptal olur. Duraklayan işi kullanıcı sürdürür. İş kendiliğinden uyanmaz, zamanlanmış iş yoktur.

Yetki: iş, dosyayı okuma izni olan kullanıcının adına ve onun projesinde çalışır. İşi yalnız başlatan kullanıcı görür.
Parça sonuçları projeye göre ayrılır: bir projenin sonucu başka projenin işine girmez.
Belgenin metni iş kaydına yazılmaz. Kayıtta yalnız modelin özeti, sayfa aralıkları ve sayılar vardır.
"""

from __future__ import annotations

import hashlib
import json
import os

import frappe
from frappe.utils import cint

from sales_partner_core.bicim import json_kaydi
from sales_partner_core.baglam import ApiHatasi, Baglam, denetim_yaz
from sales_partner_core.yapay_zeka import belge_okuyucu, cagri
from sales_partner_core.yapay_zeka import denetim as yz_denetim
from sales_partner_core.yapay_zeka import depo as depo_modulu
from sales_partner_core.yapay_zeka.cekirdek import belge
from sales_partner_core.yapay_zeka.cekirdek.turler import CagriBaglami
from sales_partner_core.yapay_zeka.depo import FrappeDeposu

ISI = "SP YZ Belge Isi"
PARCA = "SP YZ Belge Parcasi"
GOREV_EN_COK = 2000
# Bir parçanın en çok girdi belirteci. Sağlayıcıların fiyat basamaklarının çok altındadır: ayrıntı ARASTIRMA.md belgesindedir.
PARCA_BELIRTEC = 12000
DURUM_PLANLANDI, DURUM_KUYRUKTA, DURUM_CALISIYOR, DURUM_HATA = "planlandi", "kuyrukta", "calisiyor", "hata"
DURUM_PLANLANIYOR = "planlaniyor"
# Bu boyuttan büyük dosyanın sayfaları web isteğinde sayılmaz. Plan arka plan işinde hazırlanır.
BUYUK_DOSYA_BAYT = 20 * 1024 * 1024
# Plan işi ilerlemeyi bu kadar sayfada bir yazar ve kullanıcının iptal isteğine bakar.
PLAN_ILERLEME_ADIMI = 25
NEDEN_DOSYA_OKUNAMADI = "dosya-okunamadi"
PLAN_HATA_CUMLESI = "Dosya okunamadı. Dosya bozuk ya da şifreli olabilir. Plan hazırlanamadı."
SUREN_DURUMLAR = (DURUM_KUYRUKTA, DURUM_CALISIYOR)
ISTEK_ALANLARI = ["name", "okunan_sayfa", "proje", "kullanici", "dosya", "dosya_adi", "dosya_ozeti", "gorev", "durum", "istek", "neden", "en_erken", "sayfa_sayisi", "toplam_parca", "tamam_parca", "hata_parca", "tahmini_belirtec", "kullanilan_belirtec", "belirtec_tavani", "cumle"]
DURUM_CUMLELERI = {
    DURUM_PLANLANIYOR: "Plan hazırlanıyor. Sayfalar sayılıyor. Belirteç harcanmıyor.",
    DURUM_PLANLANDI: "Plan hazır. İş henüz başlamadı. Başlatırsanız belirteç harcanır.",
    DURUM_KUYRUKTA: "İş sırada bekliyor.",
    DURUM_CALISIYOR: "İş çalışıyor.",
    DURUM_HATA: "İş beklenmeyen bir hata verdi. Biten parçalar saklandı. İşi sürdürebilirsiniz.",
}


def _hata(durum: int, kod: str, mesaj: str) -> ApiHatasi:
    return ApiHatasi(durum, kod, mesaj)


def _yok() -> ApiHatasi:
    return _hata(404, "is-yok", "Bu iş bulunamadı.")


def dosyayi_al(dosya_adi) -> tuple:
    """Dosya kaydını ve diskteki yolunu döner. Kullanıcının okuma izni yoksa ya da dosya yoksa 404 verir.

    Okuma izni Frappe'nin kayıt izinleriyle denetlenir. Proje yalıtımı kancaları da bu denetimde çalışır.
    """
    if not isinstance(dosya_adi, str) or not frappe.db.exists("File", dosya_adi):
        raise _hata(404, "dosya-yok", "Bu dosya bulunamadı.")
    kayit = frappe.get_doc("File", dosya_adi)
    if not kayit.has_permission("read"):
        # Başkasının dosyasının varlığı söylenmez.
        raise _hata(404, "dosya-yok", "Bu dosya bulunamadı.")
    if not cint(kayit.is_private) or kayit.is_folder:
        raise _hata(400, "dosya-gecersiz", "Yalnız özel dosya çözümlenir. Dosyayı özel olarak yükleyin.")
    return kayit, kayit.get_full_path()


def _kaynak(kayit, yol: str):
    try:
        return belge_okuyucu.kaynak_ac(yol, kayit)
    except ValueError:
        turler = ", ".join(belge_okuyucu.DESTEKLENEN_UZANTILAR)
        raise _hata(400, "tur-desteklenmiyor", f"Bu dosya türü okunamıyor. Okunan türler: {turler}.") from None


def _ayar(tavan: int) -> belge.BelgeAyari:
    return belge.BelgeAyari(parca_belirtec=PARCA_BELIRTEC, belirtec_tavani=tavan)


def _isi_al(b: Baglam, kod: str, kilitle: bool = False):
    satir = frappe.db.get_value(ISI, kod, ISTEK_ALANLARI, as_dict=True, for_update=kilitle) if isinstance(kod, str) else None
    # İşi yalnız başlatan kullanıcı, kendi projesinde görür. Başkasının işinin varlığı söylenmez.
    if not satir or satir.kullanici != b.kullanici or (satir.proje or None) != (b.proje or None):
        raise _yok()
    return satir


def _proje_anahtari(proje: str | None, kullanici: str | None, anahtar: str) -> str:
    """Parça anahtarına projeyi ve kullanıcıyı katar. Bir kullanıcının sonucu başka kullanıcının ya da projenin işinde kullanılmaz."""
    return hashlib.sha256(f"{proje or ''}\x1f{kullanici or ''}\x1f{anahtar}".encode()).hexdigest()


def kuyruk_kimligi(kod: str) -> str:
    return f"sp-yz-belge::{kod}"


def isci_var(kod: str, kimlik=None) -> bool:
    """Bu işin arka plan işi kuyrukta ya da çalışıyor mu? İşçi ölürse kayıt "çalışıyor" görünür ama iş yoktur.

    Kuyruk sorulamazsa işçi var sayılır: aynı iş iki kez başlamaz.
    `kimlik` verilmezse çözümleme işine bakılır. Plan işi için `plan_kuyruk_kimligi` verilir.
    """
    try:
        from frappe.utils.background_jobs import is_job_enqueued

        return bool(is_job_enqueued((kimlik or kuyruk_kimligi)(kod)))
    except Exception:  # noqa: BLE001 - kuyruk sorulamadı: güvenli taraf işçinin var olduğunu saymaktır
        return True


class TazeDepo:
    """Uzun süren işte anahtar deposunu düzenli yeniler. Böylece iş sürerken değişen ayar ve anahtar görülür."""

    YENILEME = 60.0

    def __init__(self):
        self._depo, self._an = FrappeDeposu(), 0.0

    def simdi(self) -> float:
        simdi = self._depo.simdi()
        if simdi - self._an > self.YENILEME:
            self._depo, self._an = FrappeDeposu(), simdi
        return simdi

    def __getattr__(self, ad):
        return getattr(self._depo, ad)


class FrappeIsDeposu:
    """Parça sonuçlarının kalıcı deposu. Yazılar hemen kesinleşir: duraklayan iş biten parçaya yeniden ödeme yapmaz."""

    def __init__(self, isi: str, proje: str | None, kullanici: str | None):
        self.isi, self.proje, self.kullanici = isi, proje, kullanici
        # Bu çalışmanın yazdığı parçaların belirteci: `(girdi, çıktı)`. Denetim kaydı bu sayıyı yazar.
        self.calisma_belirteci = [0, 0]

    def parca_oku(self, anahtar: str) -> dict | None:
        # Sistem işi: parça kaydını sunucu okur. İşin sahibi `_isi_al` ile denetlendi.
        ham = frappe.db.get_value(PARCA, _proje_anahtari(self.proje, self.kullanici, anahtar), "kayit")
        return json.loads(ham) if ham else None

    def parca_yaz(self, anahtar: str, kayit: dict) -> None:
        # Yeniden denenen parçanın eski satırı ezilir. Harcama ise birikir: iki deneme de ödenmiştir.
        self.calisma_belirteci[0] += cint(kayit.get("girdi", 0))
        self.calisma_belirteci[1] += cint(kayit.get("cikti", 0))
        ad = _proje_anahtari(self.proje, self.kullanici, anahtar)
        alanlar = {
            "isi": self.isi,
            "durum": kayit.get("durum"),
            "bas": kayit.get("bas"),
            "son": kayit.get("son"),
            "girdi": kayit.get("girdi", 0),
            "cikti": kayit.get("cikti", 0),
            "kayit": json_kaydi(kayit),
        }
        if not frappe.db.exists(PARCA, ad):
            frappe.db.savepoint("yz_parca")
            try:
                # Sistem işi: parça kaydını sunucu yazar. Kullanıcıların tabloda yazma izni yoktur.
                frappe.get_doc({"doctype": PARCA, "anahtar": ad, "proje": self.proje, **alanlar}).insert(ignore_permissions=True)
                frappe.db.commit()
                return
            except (frappe.DuplicateEntryError, frappe.UniqueValidationError):
                # Aynı anda başka bir istek aynı parçayı yazdı. Satır aşağıda güncellenir.
                frappe.db.rollback(save_point="yz_parca")
        # Geçici hatayla kalan parça yeniden denendi: eski satırın yerine yeni sonuç yazılır.
        frappe.db.set_value(PARCA, ad, alanlar, update_modified=False)
        frappe.db.commit()

    def toplam_belirtec(self) -> int:
        """Bu işin harcadığı belirteç. Önceki bir işten hazır gelen parça sayılmaz: ona yeniden ödeme yapılmadı."""
        t = frappe.qb.DocType(PARCA)
        from frappe.query_builder.functions import Sum

        satir = frappe.qb.from_(t).select(Sum(t.girdi).as_("girdi"), Sum(t.cikti).as_("cikti")).where(t.isi == self.isi).run(as_dict=True)[0]
        return cint(satir.girdi) + cint(satir.cikti)


def _plan_gorunumu(plan: belge.Plan, tavan: int) -> dict:
    return {
        "sayfa_sayisi": plan.sayfa_sayisi,
        "parca_sayisi": len(plan.parcalar),
        "taranmis_sayfa_sayisi": plan.taranmis_sayfa_sayisi,
        "bos_sayfa_sayisi": len(plan.bos_sayfalar),
        "tahmini_girdi_belirtec": plan.tahmini_girdi,
        "tahmini_cikti_belirtec": plan.tahmini_cikti,
        "tahmini_toplam_belirtec": plan.tahmini_toplam,
        "belirtec_tavani": tavan,
        "tavani_asiyor": plan.tavani_asiyor,
        "cumle": plan.cumle,
    }


def _plan_sakla(plan: belge.Plan) -> str:
    return json.dumps({"sayfa_sayisi": plan.sayfa_sayisi, "parcalar": [[p.bas, p.son, p.tahmini_belirtec, int(p.taranmis)] for p in plan.parcalar], "bos": list(plan.bos_sayfalar), "girdi": plan.tahmini_girdi, "cikti": plan.tahmini_cikti, "taranmis": plan.taranmis_sayfa_sayisi, "asiyor": plan.tavani_asiyor, "cumle": plan.cumle})


def _plan_yukle(ham: str) -> belge.Plan:
    p = json.loads(ham)
    parcalar = tuple(belge.ParcaPlani(i + 1, bas, son, tahmin, bool(taranmis)) for i, (bas, son, tahmin, taranmis) in enumerate(p["parcalar"]))
    return belge.Plan(p["sayfa_sayisi"], parcalar, p["girdi"], p["cikti"], p["taranmis"], tuple(p["bos"]), p["asiyor"], p["cumle"])


def _ilerleme(satir, plan: belge.Plan) -> tuple:
    """Biten ve okunamayan parça sayısı. Sayılar saklanan parça kayıtlarından gelir, tahmin değildir."""
    kademe = belge.BelgeAyari().harita_kademesi
    adlar = [_proje_anahtari(satir.proje or None, satir.kullanici, belge.parca_anahtari(satir.dosya_ozeti, p.bas, p.son, satir.gorev, kademe)) for p in plan.parcalar]
    if not adlar:
        return 0, 0
    # Sistem işi: parça kayıtlarını sunucu sayar. İşin sahibi `_isi_al` ile denetlendi.
    durumlar = frappe.get_all(PARCA, filters={"name": ("in", adlar)}, pluck="durum", limit=0)
    return durumlar.count(belge.PARCA_TAMAM), durumlar.count(belge.PARCA_HATA)


def is_gorunumu(satir) -> dict:
    ham_plan = frappe.db.get_value(ISI, satir.name, "plan")
    # Plan arka planda hazırlanırken ya da yarıda kaldıysa plan yoktur. O zaman parça sayıları sıfırdır.
    plan = _plan_yukle(ham_plan) if ham_plan else None
    tamam, hata = _ilerleme(satir, plan) if plan else (0, 0)
    toplam = len(plan.parcalar) if plan else 0
    return {
        "kod": satir.name,
        "dosya": satir.dosya,
        "dosya_adi": satir.dosya_adi,
        "gorev": satir.gorev,
        "durum": satir.durum,
        "neden": satir.neden or None,
        # Planı hazırlanamayan işin cümlesi kayıttadır: genel hata cümlesi "işi sürdürün" der ve burada yanlış olur.
        "cumle": satir.cumle if satir.durum == DURUM_HATA and not plan and satir.cumle else DURUM_CUMLELERI.get(satir.durum) or satir.cumle,
        "en_erken": depo_modulu.iso_yerel(depo_modulu.yerel_an(satir.en_erken)) if satir.en_erken and satir.en_erken > 0 else None,
        # Gerçek sayılar: yüzde uydurulmaz.
        "ilerleme": {"toplam_parca": toplam, "tamam_parca": tamam, "okunamayan_parca": hata, "kalan_parca": toplam - tamam - hata},
        # Planın ilerlemesi: sayılan sayfa ve toplam sayfa. Toplam, dosya açılana kadar bilinmez.
        "plan_ilerleme": {"okunan_sayfa": cint(satir.okunan_sayfa), "sayfa_sayisi": cint(satir.sayfa_sayisi) or None},
        "kullanilan_belirtec": cint(satir.kullanilan_belirtec),
        # Geçici hatayla kalan parça varsa biten iş yeniden başlatılabilir. Yalnız o parçalar denenir.
        "yeniden_denenebilir": _yeniden_denenebilir(satir),
        "plan": _plan_gorunumu(plan, cint(satir.belirtec_tavani)) if plan else None,
    }


def _yeniden_denenebilir(satir) -> bool:
    if satir.durum != belge.IS_TAMAM:
        return False
    ham = frappe.db.get_value(ISI, satir.name, "sonuc")
    return bool(ham and json.loads(ham).get("yeniden_denenebilir"))


# ---------------------------------------------------------------------------
# Uçların iş kuralları
# ---------------------------------------------------------------------------


def tekil_anahtar(proje: str | None, kullanici: str | None, dosya_ozeti: str, gorev: str) -> str:
    """Aynı kullanıcının aynı dosya ve aynı görev için tek işi olur. Anahtar bu dört bilginin özetidir."""
    ham = json.dumps([proje or "", kullanici or "", dosya_ozeti, gorev], ensure_ascii=False)
    return hashlib.sha256(ham.encode()).hexdigest()


def _onceki_is(anahtar: str) -> str | None:
    return frappe.db.get_value(ISI, {"tekil_anahtar": anahtar}, "name")


def _anahtarsiz_eski_is(b: Baglam, dosya_ozeti: str, gorev: str) -> str | None:
    """Tekil anahtar alanı eklenmeden önce açılmış iş. O kayıtlarda anahtar boştur ve iş eski yolla bulunur."""
    filtre = {"kullanici": b.kullanici, "proje": b.proje, "dosya_ozeti": dosya_ozeti, "gorev": gorev, "durum": ("not in", (belge.IS_IPTAL,)), "tekil_anahtar": ("is", "not set"), "plan": ("is", "set")}
    return frappe.db.get_value(ISI, filtre, "name")


def _plan_alanlari(plan: belge.Plan) -> dict:
    return {
        "sayfa_sayisi": plan.sayfa_sayisi,
        "okunan_sayfa": plan.sayfa_sayisi,
        "toplam_parca": len(plan.parcalar),
        "tahmini_belirtec": plan.tahmini_toplam,
        "plan": _plan_sakla(plan),
    }


def planla(b: Baglam, govde) -> dict:
    """Dosyayı okur ve planı döner. Sağlayıcıya istek gitmez, belirteç harcanmaz.

    Küçük dosyanın planı hemen döner. Büyük dosyanın sayfaları web isteğinde sayılmaz:
    iş “planlanıyor” durumunda açılır ve plan arka plan işinde hazırlanır. Kullanıcı ilerlemeyi iş kaydından izler.
    Aynı dosya ve aynı görev için ikinci iş açılmaz. Bunu veritabanının tekil kilidi sağlar.
    """
    govde = govde if isinstance(govde, dict) else {}
    gorev = govde.get("gorev")
    if not isinstance(gorev, str) or not gorev.strip() or len(gorev.strip()) > GOREV_EN_COK:
        raise _hata(400, "gorev-gecersiz", f"Görev boş olamaz ve en çok {GOREV_EN_COK} harf olabilir.")
    gorev = gorev.strip()
    kayit, yol = dosyayi_al(govde.get("dosya"))
    tavan = depo_modulu.ayarlar()["belge_belirtec_tavani"]
    buyuk = os.path.getsize(yol) > BUYUK_DOSYA_BAYT
    kaynak, plan = None, None
    try:
        kaynak = _kaynak(kayit, yol)
        anahtar = tekil_anahtar(b.proje, b.kullanici, kaynak.ozet, gorev)
        onceki = _onceki_is(anahtar) or _anahtarsiz_eski_is(b, kaynak.ozet, gorev)
        if onceki:
            # Aynı dosya ve aynı görev için ikinci iş açılmaz. Önceki iş döner.
            return is_gorunumu(_isi_al(b, onceki))
        if not buyuk:
            plan = belge.planla(kaynak, _ayar(tavan))
    except ApiHatasi:
        raise
    except Exception:  # noqa: BLE001 - bozuk ya da şifreli dosya okuyucuda türlü hata verir: kullanıcı açık bir cümle alır
        raise _hata(400, "dosya-okunamadi", "Dosya okunamadı. Dosya bozuk ya da şifreli olabilir.") from None
    finally:
        if kaynak is not None and hasattr(kaynak, "kapat"):
            kaynak.kapat()
    kod = f"belge-{frappe.generate_hash(length=12)}"
    frappe.db.savepoint("sp_yz_belge_plani")
    try:
        frappe.get_doc(
            {
                "doctype": ISI,
                "kod": kod,
                "tekil_anahtar": anahtar,
                "proje": b.proje,
                "kullanici": b.kullanici,
                "dosya": kayit.name,
                "dosya_adi": kayit.file_name,
                "dosya_ozeti": kaynak.ozet,
                "gorev": gorev,
                "durum": DURUM_PLANLANDI if plan else DURUM_PLANLANIYOR,
                "istek": belge.KONTROL_SURDUR,
                "belirtec_tavani": tavan,
                **(_plan_alanlari(plan) if plan else {}),
            }
            # Sistem işi: iş kaydını sunucu yazar. Dosyanın okuma izni yukarıda denetlendi.
        ).insert(ignore_permissions=True)
    except (frappe.UniqueValidationError, frappe.DuplicateEntryError):
        # İki istek aynı anda geldi ve öteki istek kaydı önce açtı. Tekil kilit ikinci kaydı reddetti: önceki iş döner.
        frappe.db.rollback(save_point="sp_yz_belge_plani")
        onceki = frappe.db.get_value(ISI, {"tekil_anahtar": anahtar}, "name")
        if not onceki:
            raise
        return is_gorunumu(_isi_al(b, onceki))
    if plan:
        denetim_yaz(b, "yz.belge-planla", ISI, kod, "Belge çözümleme planı hazırlandı.", {"sayfa": plan.sayfa_sayisi, "parca": len(plan.parcalar)})
    else:
        denetim_yaz(b, "yz.belge-plan-sirada", ISI, kod, "Büyük belgenin planı sıraya alındı.")
        # Kullanıcının başlattığı tek seferlik iştir. Zamanlanmış iş değildir. Kuyruk kimliği sabittir: iş iki kez girmez.
        frappe.enqueue(
            "sales_partner_core.yapay_zeka.belge_isi.plani_hazirla",
            queue="long",
            timeout=2 * 3600,
            kod=kod,
            enqueue_after_commit=True,
            job_id=plan_kuyruk_kimligi(kod),
            deduplicate=True,
        )
    return is_gorunumu(_isi_al(b, kod))


def plan_kuyruk_kimligi(kod: str) -> str:
    return f"sp-yz-belge-plan::{kod}"


def _ilerleme_yaz(kod: str, okunan: int, toplam: int) -> None:
    """Planın ilerlemesini yazar ve hemen kesinleştirir: kullanıcı ilerlemeyi iş bitmeden görür."""
    frappe.db.set_value(ISI, kod, {"okunan_sayfa": okunan, "sayfa_sayisi": toplam}, update_modified=False)
    frappe.db.commit()


def _plani_birak(kod: str, durum: str, neden: str | None, cumle: str) -> None:
    """Plan hazırlanamadı ya da iptal edildi. Tekil kilit bırakılır: kullanıcı dosyayı yeniden planlayabilir."""
    frappe.db.set_value(ISI, kod, {"durum": durum, "neden": neden, "cumle": cumle, "tekil_anahtar": None})
    frappe.db.commit()


def plani_hazirla(kod: str) -> None:
    """Arka plan işi: büyük dosyanın sayfalarını sayar ve planı yazar. Sağlayıcıya istek gitmez.

    İş, planı isteyen kullanıcının adıyla çalışır ve dosya iznini yeniden denetler.
    İlerleme `PLAN_ILERLEME_ADIMI` sayfada bir yazılır. Kullanıcı iptal isterse iş bir sonraki yazıda durur.
    """
    satir = frappe.db.get_value(ISI, kod, ["name", "kullanici", "dosya", "dosya_ozeti", "durum", "belirtec_tavani"], as_dict=True, for_update=True)
    if not satir or satir.durum != DURUM_PLANLANIYOR:
        frappe.db.commit()
        return
    frappe.db.commit()
    if frappe.session.user != satir.kullanici:
        frappe.set_user(satir.kullanici)

    def ilerleme(okunan: int, toplam: int):
        if okunan % PLAN_ILERLEME_ADIMI and okunan != toplam:
            return True
        _ilerleme_yaz(kod, okunan, toplam)
        return frappe.db.get_value(ISI, kod, "istek") != belge.KONTROL_IPTAL

    kaynak = None
    try:
        kayit, yol = dosyayi_al(satir.dosya)
        kaynak = _kaynak(kayit, yol)
        if kaynak.ozet != satir.dosya_ozeti:
            raise _hata(409, "dosya-degisti", "Dosya değişti.")
        plan = belge.planla(kaynak, _ayar(cint(satir.belirtec_tavani)), ilerleme=ilerleme)
    except belge.PlanDurduruldu:
        _plani_birak(kod, belge.IS_IPTAL, None, "İş iptal edildi. Plan hazırlanmadı.")
        return
    except Exception:  # noqa: BLE001 - bozuk dosya ve kaldırılan izin dahil her hata işi açık bir cümleyle bitirir
        frappe.db.rollback()
        frappe.log_error(title="Belge planı hazırlanamadı", message=frappe.get_traceback(with_context=False))
        _plani_birak(kod, DURUM_HATA, NEDEN_DOSYA_OKUNAMADI, PLAN_HATA_CUMLESI)
        return
    finally:
        if kaynak is not None and hasattr(kaynak, "kapat"):
            kaynak.kapat()
    # Kullanıcı plan biterken iptal istediyse iş başlamaya hazır görünmez.
    if frappe.db.get_value(ISI, kod, "istek", for_update=True) == belge.KONTROL_IPTAL:
        _plani_birak(kod, belge.IS_IPTAL, None, "İş iptal edildi. Plan hazırlanmadı.")
        return
    frappe.db.set_value(ISI, kod, {"durum": DURUM_PLANLANDI, **_plan_alanlari(plan)})
    frappe.db.commit()


def baslat(b: Baglam, kod: str) -> dict:
    """İşi başlatır ya da duraklayan işi sürdürür. Çalışan iş ikinci kez başlamaz."""
    satir = _isi_al(b, kod, kilitle=True)
    # İşçisi ölen iş "çalışıyor" görünür ama iş yoktur. O iş yeniden başlatılabilir.
    suruyor = satir.durum in SUREN_DURUMLAR and isci_var(kod)
    if suruyor or (satir.durum == belge.IS_TAMAM and not _yeniden_denenebilir(satir)):
        return is_gorunumu(satir)
    if satir.durum == belge.IS_IPTAL:
        raise _hata(409, "is-iptal", "Bu iş iptal edildi. Yeni bir plan hazırlayın.")
    if satir.durum == DURUM_PLANLANIYOR:
        raise _hata(409, "plan-hazir-degil", "Plan henüz hazırlanıyor. Plan hazır olunca işi başlatın.")
    if not frappe.db.get_value(ISI, kod, "plan"):
        raise _hata(409, "plan-yok", "Bu işin planı hazırlanamadı. Yeni bir plan hazırlayın.")
    tavan = depo_modulu.ayarlar()["belge_belirtec_tavani"]
    plan = _plan_yukle(frappe.db.get_value(ISI, kod, "plan"))
    if tavan and plan.tahmini_toplam > tavan:
        raise _hata(409, "tavan-asiliyor", f"Tahmin işin {tavan} belirteçlik tavanını aşıyor. Sistem yöneticisi tavanı yükseltebilir.")
    durum = cagri.kullanilabilirlik(belge.BelgeAyari().harita_kademesi)
    if not durum.kullanilabilir:
        raise _hata(409, "yapay-zeka-yok", f"{durum.cumle} İş başlamadı.")
    dosyayi_al(satir.dosya)
    frappe.db.set_value(ISI, kod, {"durum": DURUM_KUYRUKTA, "istek": belge.KONTROL_SURDUR, "neden": None, "en_erken": 0, "belirtec_tavani": tavan})
    denetim_yaz(b, "yz.belge-baslat", ISI, kod, "Belge çözümleme işi sıraya alındı.")
    # Kuyruk kimliği sabittir: aynı iş kuyruğa iki kez girmez.
    frappe.enqueue("sales_partner_core.yapay_zeka.belge_isi.calistir", queue="long", timeout=6 * 3600, kod=kod, enqueue_after_commit=True, job_id=kuyruk_kimligi(kod), deduplicate=True)
    return is_gorunumu(_isi_al(b, kod))


def istek_yaz(b: Baglam, kod: str, istek: str) -> dict:
    """Kullanıcının duraklatma ya da iptal isteğini yazar. Çalışan iş isteği bir sonraki parçada görür."""
    satir = _isi_al(b, kod, kilitle=True)
    if satir.durum in SUREN_DURUMLAR and isci_var(kod):
        frappe.db.set_value(ISI, kod, "istek", istek)
    elif istek == belge.KONTROL_DURAKLAT and satir.durum in SUREN_DURUMLAR:
        # İşçisi ölen iş: istek doğrudan uygulanır.
        frappe.db.set_value(ISI, kod, {"durum": belge.IS_DURAKLADI, "neden": belge.NEDEN_KULLANICI, "cumle": belge.DURAKLAMA_CUMLELERI[belge.NEDEN_KULLANICI]})
    elif satir.durum == DURUM_PLANLANIYOR:
        # Plan işi isteği bir sonraki ilerleme yazısında görür ve durur. Duraklatma planı durdurmaz.
        if istek == belge.KONTROL_IPTAL and isci_var(kod, plan_kuyruk_kimligi):
            frappe.db.set_value(ISI, kod, "istek", istek)
        elif istek == belge.KONTROL_IPTAL:
            # Plan işçisi ölmüş: istek doğrudan uygulanır.
            frappe.db.set_value(ISI, kod, {"durum": belge.IS_IPTAL, "istek": istek, "cumle": "İş iptal edildi. Plan hazırlanmadı.", "tekil_anahtar": None})
    elif istek == belge.KONTROL_IPTAL and satir.durum != belge.IS_TAMAM:
        # İptal edilen iş tekil kilidi bırakır: aynı dosya yeniden planlanabilir.
        frappe.db.set_value(ISI, kod, {"durum": belge.IS_IPTAL, "istek": istek, "cumle": "İş iptal edildi. Biten parçaların sonucu saklandı.", "tekil_anahtar": None})
    denetim_yaz(b, f"yz.belge-{istek}", ISI, kod, "Belge çözümleme işine istek yazıldı.", {"istek": istek})
    return is_gorunumu(_isi_al(b, kod))


def durum(b: Baglam, kod: str) -> dict:
    return is_gorunumu(_isi_al(b, kod))


def sonuc(b: Baglam, kod: str) -> dict:
    satir = _isi_al(b, kod)
    if satir.durum != belge.IS_TAMAM:
        raise _hata(409, "sonuc-yok", "İş henüz bitmedi. Sonuç iş bitince hazır olur.")
    icerik = json.loads(frappe.db.get_value(ISI, kod, "sonuc"))
    return {
        "kod": kod,
        "uretim": "model",
        "metin": icerik["metin"],
        "okunan_araliklar": icerik["okunan_araliklar"],
        "okunamayan_araliklar": icerik["okunamayan_araliklar"],
        "basarisiz_parcalar": icerik["basarisiz_parcalar"],
        "okuma_cumlesi": icerik["okuma_cumlesi"],
        "kullanilan_belirtec": cint(satir.kullanilan_belirtec),
    }


# ---------------------------------------------------------------------------
# Arka plan işi
# ---------------------------------------------------------------------------


def calistir(kod: str) -> None:
    """Arka plan işi. İşi başlatan kullanıcının adıyla çalışır ve dosya iznini yeniden denetler."""
    # Satır kilitli okunur ve durum aynı işlemde yazılır: aynı iş iki işçide birden başlamaz.
    satir = frappe.db.get_value(ISI, kod, ISTEK_ALANLARI, as_dict=True, for_update=True)
    if not satir or satir.durum != DURUM_KUYRUKTA:
        frappe.db.commit()
        return
    frappe.db.set_value(ISI, kod, "durum", DURUM_CALISIYOR)
    frappe.db.commit()
    if frappe.session.user != satir.kullanici:
        frappe.set_user(satir.kullanici)
    kaynak = None
    # Çalışmanın parça deposu. Çalışma sağlayıcıya hiç gitmediyse `None` kalır.
    is_deposu = None
    try:
        kayit, yol = dosyayi_al(satir.dosya)
        kaynak = _kaynak(kayit, yol)
        if kaynak.ozet != satir.dosya_ozeti:
            raise _hata(409, "dosya-degisti", "Dosya plandan sonra değişti. Yeni bir plan hazırlayın.")
        plan = _plan_yukle(frappe.db.get_value(ISI, kod, "plan"))
        is_deposu = FrappeIsDeposu(kod, satir.proje or None, satir.kullanici)
        baglam = CagriBaglami(proje=satir.proje or None, kullanici=satir.kullanici, ozellik=belge.OZELLIK)

        def kontrol() -> str:
            # Depo her parçadan sonra işlemi kesinleştirir. Bu okuma bu yüzden kullanıcının son isteğini görür.
            return frappe.db.get_value(ISI, kod, "istek") or belge.KONTROL_SURDUR

        def hata_bildir(parca, hata) -> None:
            # Kayda belgenin metni yazılmaz. Yalnız parçanın sayfa aralığı ve hatanın türü yazılır.
            frappe.log_error(title=f"Belge parçası beklenmeyen hata verdi: {kod}", message=f"Sayfa {parca.bas}-{parca.son}: {type(hata).__name__}")

        s = belge.yurut(kaynak, plan, satir.gorev, TazeDepo(), is_deposu, baglam, tasiyici=cagri.tasiyici(), ayar=_ayar(cint(satir.belirtec_tavani)), kontrol=kontrol, hata_bildir=hata_bildir)
        frappe.db.set_value(
            ISI,
            kod,
            {
                "durum": s.durum,
                "neden": s.neden,
                "en_erken": s.en_erken or 0,
                "tamam_parca": s.tamam_parca,
                "hata_parca": s.hata_parca,
                "kullanilan_belirtec": s.kullanilan_belirtec,
                "sonuc": belge.sonuc_json(s.sonuc) if s.sonuc else None,
                "cumle": s.cumle,
            },
        )
        frappe.db.commit()
    except ApiHatasi as api_hatasi:
        frappe.db.rollback()
        frappe.db.set_value(ISI, kod, {"durum": belge.IS_DURAKLADI, "neden": api_hatasi.kod, "cumle": api_hatasi.mesaj})
        frappe.db.commit()
    except Exception:  # noqa: BLE001 - arka plan işi: hata kayda yazılır ve iş açık bir durumla kalır
        frappe.db.rollback()
        # Kayda değişken değerleri yazılmaz: çerçevelerde belgenin metni durur. Yalnız hatanın yeri ve türü yazılır.
        frappe.log_error(title=f"Belge çözümleme işi beklenmeyen hata verdi: {kod}", message=frappe.get_traceback(with_context=False))
        frappe.db.set_value(ISI, kod, {"durum": DURUM_HATA, "cumle": DURUM_CUMLELERI[DURUM_HATA]})
        frappe.db.commit()
    finally:
        if kaynak is not None and hasattr(kaynak, "kapat"):
            kaynak.kapat()
    _calismayi_denetime_yaz(satir, kod, is_deposu)


def _calismayi_denetime_yaz(satir, kod: str, is_deposu: FrappeIsDeposu | None) -> None:
    """Çalışmayı CRM denetim kaydına yazar: kim, hangi iş için ve kaç belirteç harcadı.

    Satır çalışma bitince yazılır: belirteç sayısı ancak o zaman bellidir. Sayı bu çalışmanın harcadığıdır.
    Çalışma sağlayıcıya gitmeden durduysa ve belirteç harcamadıysa satır yazılmaz.
    Denetim kaydı yazılamazsa iş yine biter: hata kayda geçer.
    """
    if is_deposu is None:
        return

    def harcanan() -> tuple[int, int] | None:
        girdi, cikti = is_deposu.calisma_belirteci
        if not girdi and not cikti and frappe.db.get_value(ISI, kod, "durum") != belge.IS_TAMAM:
            return None
        return girdi, cikti

    yz_denetim.belge_calismasini_yaz(satir.proje or None, kod, harcanan)
    frappe.db.commit()
