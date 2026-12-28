"""Bugün ve Dashboard uçlarının sözleşme testi.

Kabul cümlesi: Uçların gerçek yanıtları frontend deposundaki OpenAPI şemalarına uyar. Sözleşme kayarsa test kalır.

Şemalar frontend deposundaki `api` klasöründen okunur: `openapi.yaml`, `schemas/bugun.yaml` ve `schemas/dashboard.yaml`.
Klasörün yeri `SP_SOZLESME_KLASORU` ortam değişkeninden okunur. Değişken yoksa olağan yer denenir.
Klasör yoksa testler atlanır. Atlama nedeni çıktıya `ATLANDI:` satırıyla yazılır.
Backend kabı frontend deposunu görmez. Bu yüzden klasör kaba kopyalanır ve yeri değişkenle verilir:

    docker cp <frontend deposu>/api <kap>:/tmp/sp-sozlesme
    docker compose exec -T -e SP_SOZLESME_KLASORU=/tmp/sp-sozlesme backend \\
      bench --site sales-partner.localhost run-tests --skip-before-tests \\
      --module sales_partner_core.crm.test_bugun_sozlesme

Şema fazladan alanı yasaklamaz. Test fazladan alanı ayrıca arar: yanıttaki her alan şemada tanımlı olmalıdır.
"""

import os
import pathlib
import sys
import unittest
from urllib.parse import urlparse

import frappe

from sales_partner_core import sinama
from sales_partner_core.crm import bugun_cumleleri as c
from sales_partner_core.crm.test_bugun_dashboard import ALTI_UC, BUGUN, GRAFIKLER, ROLLER, OzetTesti
from sales_partner_core.crm.test_crm import MUHASEBE, ORTAK, SAHIP

# Ürün deposunda frontend, kökteki `frontend` klasöründedir. Sözleşme o klasörün `api` klasöründe durur.
# Klasör yoksa test atlanır. Başka bir yer `SP_SOZLESME_KLASORU` ortam değişkeniyle verilir.
OLAGAN_KLASOR = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))), "frontend", "api")
KLASOR = os.environ.get("SP_SOZLESME_KLASORU", OLAGAN_KLASOR)
# Uç -> yanıtın şeması.
SEMALAR = {
    "bugun": "Bugun",
    "bugun/bolumler": "BugunBolumu",
    "dashboard": "Dashboard",
    "dashboard/gostergeler": "DashboardGostergeleri",
    "dashboard/grafikler": "DashboardGrafigi",
    "dashboard/hakedis": "DashboardHakedisi",
}
YOLLAR = ("/bugun", "/bugun/bolumler/{bolum}", "/dashboard", "/dashboard/gostergeler", "/dashboard/grafikler/{grafik}", "/dashboard/hakedis")
# Backend'in yazabildiği satır türleri, vurgular ve açıklanabilir kayıt türleri.
SATIR_TURLERI = {"gorev", "gorusme", "talep", "aday", "firsat", "karar", "odeme-bildirimi", "odeme-talebi", "ay-kapanisi", "hakedis", "tahsilat", "belge"}
VURGULAR = {"gecikti", "bugun", "bekliyor", "yeni", "bilgi"}
KAYIT_NESNELERI = {"karar", "ay-kapanisi", "odeme", "hakedis-ayi"}


def atla(neden: str):
    print(f"\nATLANDI: {neden}", file=sys.stderr, flush=True)
    raise unittest.SkipTest(neden)


def sema_adi(yol: str) -> str:
    return SEMALAR[yol] if yol in SEMALAR else SEMALAR[yol.rsplit("/", 1)[0]]


class Sozlesme:
    """Frontend deposundaki OpenAPI dosyaları. Dosyalar arası başvuruları dosya adresiyle çözer."""

    def __init__(self, klasor: str):
        import re

        import yaml
        from referencing import Registry, Resource
        from referencing.jsonschema import DRAFT202012

        class Yukleyici(yaml.SafeLoader):
            """Yalnız `true` ve `false` değerini mantıksal okur. Frontend'in YAML okuyucusu da böyle okur.

            PyYAML olağan hâlinde `no`, `yes`, `on` ve `off` kelimelerini de mantıksal değer sayar.
            Sözleşmede `no` bir alan adıdır: ödeme talebinin numarası. Olağan okuyucu bu adı `False` yapardı.
            """

        mantiksal = "tag:yaml.org,2002:bool"
        Yukleyici.yaml_implicit_resolvers = {
            harf: [(etiket, desen) for etiket, desen in cozuculer if etiket != mantiksal]
            for harf, cozuculer in yaml.SafeLoader.yaml_implicit_resolvers.items()
        }
        Yukleyici.add_implicit_resolver(mantiksal, re.compile(r"^(?:true|True|TRUE|false|False|FALSE)$"), list("tTfF"))

        def getir(adres: str):
            with open(urlparse(adres).path, encoding="utf-8") as dosya:
                return Resource.from_contents(yaml.load(dosya, Loader=Yukleyici), default_specification=DRAFT202012)  # noqa: S506

        self.kok = pathlib.Path(klasor, "openapi.yaml").resolve().as_uri()
        self.defter = Registry(retrieve=getir)
        self.belge = self.defter.get_or_retrieve(self.kok).value.contents

    def basvuru(self, ad: str) -> dict:
        return {"$ref": f"{self.kok}#/components/schemas/{ad}"}

    def sema(self, ad: str) -> dict:
        """Şemanın çözülmüş içeriği. Başvuru zinciri sonuna kadar izlenir."""
        cozulen = self.defter.resolver(self.kok).lookup(self.basvuru(ad)["$ref"])
        while "$ref" in cozulen.contents:
            cozulen = cozulen.resolver.lookup(cozulen.contents["$ref"])
        return cozulen.contents

    def hatalar(self, ad: str, govde) -> list[str]:
        """Gövdenin şemaya uymayan yerleri ve şemada olmayan alanları. Liste boşsa gövde sözleşmeye uyar."""
        from jsonschema import Draft202012Validator

        dogrulayici = Draft202012Validator(self.basvuru(ad), registry=self.defter)
        bulunan = [f"{'/'.join(str(p) for p in h.absolute_path)}: {h.message}" for h in dogrulayici.iter_errors(govde)]
        return [*bulunan, *self._fazla_alanlar(self.defter.resolver(self.kok), self.basvuru(ad), govde, ad)]

    def _fazla_alanlar(self, cozucu, sema: dict, deger, yol: str) -> list[str]:
        if "$ref" in sema:
            cozulen = cozucu.lookup(sema["$ref"])
            return self._fazla_alanlar(cozulen.resolver, cozulen.contents, deger, yol)
        if deger is None:
            return []
        if "oneOf" in sema:
            dallar = [d for d in sema["oneOf"] if d.get("type") != "null"]
            return [h for d in dallar for h in self._fazla_alanlar(cozucu, d, deger, yol)]
        bulunan = []
        if isinstance(deger, dict) and "properties" in sema:
            bulunan += [f"{yol}: şemada olmayan alan `{a}`" for a in sorted(set(deger) - set(sema["properties"]))]
            for alan, alt in sema["properties"].items():
                if alan in deger:
                    bulunan += self._fazla_alanlar(cozucu, alt, deger[alan], f"{yol}.{alan}")
        if isinstance(deger, list) and isinstance(sema.get("items"), dict):
            for sira, oge in enumerate(deger):
                bulunan += self._fazla_alanlar(cozucu, sema["items"], oge, f"{yol}[{sira}]")
        return bulunan


class SozlesmeTesti(OzetTesti):
    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        if not pathlib.Path(KLASOR, "openapi.yaml").is_file():
            atla(f"Sözleşme klasörü yok: {KLASOR}. Frontend deposunun `api` klasörünü `SP_SOZLESME_KLASORU` ile verin.")
        try:
            cls.sozlesme = Sozlesme(KLASOR)
            for yol in YOLLAR:
                if yol not in cls.sozlesme.belge["paths"]:
                    atla(f"Sözleşmede {yol} yolu yok. Klasör Bugün ve Dashboard sözleşmesini taşımıyor: {KLASOR}.")
        except ImportError as hata:
            atla(f"Şema doğrulama kütüphanesi yok: {hata}.")

    def uyar(self, ad: str, govde, etiket: str) -> None:
        self.assertEqual(self.sozlesme.hatalar(ad, govde), [], etiket)


class TestSozlesme(SozlesmeTesti):
    def test_sozlesmedeki_sabit_listeler_backenddeki_listelerle_aynidir(self):
        s = self.sozlesme
        self.assertEqual(tuple(s.sema("BugunBolumKimligi")["enum"]), c.BOLUM_KIMLIKLERI)
        self.assertEqual(tuple(s.sema("DashboardGrafikKimligi")["enum"]), c.GRAFIK_KIMLIKLERI)
        self.assertEqual(s.sema("DashboardDonemi")["enum"], [d["kod"] for d in c.DONEMLER])
        self.assertEqual(set(s.sema("BugunSatirTuru")["enum"]), SATIR_TURLERI)
        self.assertEqual(set(s.sema("BugunSatirVurgusu")["enum"]), VURGULAR)
        self.assertLessEqual(KAYIT_NESNELERI, set(s.sema("AciklamaNesnesi")["enum"]))
        self.assertEqual(s.sema("BugunBolumu")["properties"]["satirlar"]["maxItems"], c.SATIR_SINIRI)
        self.assertEqual(s.sema("DashboardKararlari")["properties"]["satirlar"]["maxItems"], c.KARAR_SINIRI)
        self.assertEqual(set(s.sema("DashboardGrafikTuru")["enum"]), {"huni", "cizgi", "cubuk", "halka"})
        # Sözleşmedeki altı yol yalnız `GET` yöntemini taşır.
        for yol in YOLLAR:
            self.assertEqual(sorted(s.belge["paths"][yol] if "$ref" not in s.belge["paths"][yol] else ["get"]), ["get"], yol)

    def test_gercek_yanitlar_semaya_uyar(self):
        """Her rolün her uçtaki yanıtı şemaya uyar. Hata yanıtı `Hata` şemasına uyar."""
        self.satir_turlerini_cogalt()
        segika = sinama.ikinci_proje_ekibini_kur()
        kullanicilar = {**ROLLER, **{f"segika-{rol}": k for rol, k in segika.items()}}
        gorulen_turler, gorulen_kayitlar, sayac = set(), set(), {200: 0, 403: 0, 404: 0}
        for etiket, kullanici in kullanicilar.items():
            for yol, sorgu in ALTI_UC:
                durum, govde = self.al(kullanici, yol, **(sorgu or {}))
                # Müşteri desteği hakediş kapısından geçemez ve 403 alır. Öteki roller görmediği parçada 404 alır.
                kapali = 403 if etiket.endswith("destek") and yol == "dashboard/hakedis" else 404
                self.assertIn(durum, (200, kapali), f"{etiket} {yol}: {govde}")
                sayac[durum] += 1
                self.uyar(sema_adi(yol) if durum == 200 else "Hata", govde, f"{etiket} {yol} {sorgu}")
                if durum == 200:
                    satirlar = govde.get("satirlar") or ((govde.get("kararlar") or {}).get("satirlar") if "kararlar" in govde else []) or []
                    gorulen_turler |= {s["tur"] for s in satirlar}
                    gorulen_kayitlar |= {s["kayit"]["nesne"] for s in satirlar if s["kayit"]}
                    if govde.get("kayit"):
                        gorulen_kayitlar.add(govde["kayit"]["nesne"])
        # Test bütün satır türlerini ve bütün açıklanabilir kayıt türlerini gerçekten doğruladı.
        self.assertEqual(gorulen_turler, SATIR_TURLERI)
        self.assertEqual(gorulen_kayitlar, KAYIT_NESNELERI)
        self.assertGreater(sayac[200], 150)
        self.assertGreater(sayac[404], 20)

    def test_bos_gun_ve_hata_yanitlari_semaya_uyar(self):
        segika = sinama.ikinci_proje_ekibini_kur()
        bos = self.govde(segika["operasyon"], "bugun")
        self.assertIsNotNone(bos["bos_gun"])
        self.uyar("Bugun", bos, "boş gün")
        for kimlik in ("once", "isler", "bekleyenler", "yeniler"):
            self.uyar("BugunBolumu", self.bolum(segika["operasyon"], kimlik), f"boş {kimlik}")
        for grafik in GRAFIKLER:
            govde = self.govde(segika["operasyon"], f"dashboard/grafikler/{grafik}", donem="bu-hafta")
            self.uyar("DashboardGrafigi", govde, f"boş {grafik}")
        for kullanici, yol, sorgu, beklenen in (
            (SAHIP, "dashboard", {"donem": "bu-yil"}, 400),
            (ORTAK, "dashboard/hakedis", {"donem": ""}, 400),
            (MUHASEBE, "bugun/bolumler/isler", {}, 404),
            (ORTAK, "dashboard/grafikler/temsilciler", {}, 404),
            ("Guest", "bugun", {}, 401),
        ):
            durum, govde = self.al(kullanici, yol, **sorgu)
            self.assertEqual(durum, beklenen, f"{kullanici} {yol}")
            self.uyar("Hata", govde, f"{kullanici} {yol} {durum}")

    def test_sema_kaymayi_yakalar(self):
        """Doğrulayıcının kendisi denenir: eksik alan, yanlış tür, sınır aşımı ve fazladan alan hata verir."""
        bolum = self.bolum(SAHIP, "once")
        self.assertEqual(self.sozlesme.hatalar("BugunBolumu", bolum), [])
        eksik = {k: v for k, v in bolum.items() if k != "tumu"}
        self.assertTrue(any("tumu" in h for h in self.sozlesme.hatalar("BugunBolumu", eksik)))
        yanlis = {**bolum, "toplam": "5"}
        self.assertTrue(self.sozlesme.hatalar("BugunBolumu", yanlis))
        fazla = {**bolum, "satirlar": [{**bolum["satirlar"][0], "ek_alan": 1}]}
        self.assertEqual(self.sozlesme.hatalar("BugunBolumu", fazla), ["BugunBolumu.satirlar[0]: şemada olmayan alan `ek_alan`"])
        tasan = {**bolum, "satirlar": bolum["satirlar"][:1] * 8}
        self.assertTrue(self.sozlesme.hatalar("BugunBolumu", tasan))
        bozuk_saat = {**bolum, "satirlar": [{**bolum["satirlar"][0], "saat": "9:5"}]}
        self.assertTrue(self.sozlesme.hatalar("BugunBolumu", bozuk_saat))
        bozuk_baglanti = {**bolum, "tumu": "/crm/gorevler"}
        self.assertTrue(self.sozlesme.hatalar("BugunBolumu", bozuk_baglanti))

    def satir_turlerini_cogalt(self) -> None:
        """Örnek veride olmayan satır türlerini ekler: takvim kaydı, ödeme bildirimi, geciken fırsat ve açılmış ödeme talepleri."""
        from unittest.mock import patch

        from sales_partner_core.hakedis import kapanis

        frappe.set_user("Administrator")
        belge = frappe.get_doc({"doctype": "Event", "subject": "Müşteriyle görüşün.", "starts_on": f"{BUGUN} 10:30:00", "event_type": "Private"})
        belge.insert(ignore_permissions=True)
        belge.db_set("owner", ORTAK, update_modified=False)
        self.yaz(SAHIP, "POST", "crm/abonelik/odemeler", {"alanlar": {"odeme_tarihi": BUGUN, "tutar": 4500, "dekont_no": "DKT-SOZLESME-1"}})
        # Fırsat 48 gün gecikmiş olur. Böylece "Önce bunlar" bölümünün ilk yedi satırına girer.
        frappe.db.set_value("CRM Deal", {"sp_kod": "FRS-0001"}, "expected_closure_date", "2026-10-01", update_modified=False)
        for sira in range(1, 8):
            self.gorev_ekle(ORTAK, "ADY-0001", f"Ek gecikmiş görev {sira}", f"2026-11-{sira:02d}")
        # Ödeme talepleri açılmış sayılır. Böylece muhasebenin ödeme satırı da doğrulanır.
        yama = patch.object(kapanis, "talepleri_acik_mi", lambda g, ay: True)
        yama.start()
        self.addCleanup(yama.stop)
