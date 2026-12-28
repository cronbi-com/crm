"""Önceki ve sıradaki aday: `GET /crm/adaylar/<kod>/komsular`.

Uç aday listesinin süzgeç, arama ve sıralama değerlerini alır. Sıra listenin sırasıyla aynıdır.
Süzgeç yoksa sırayı veritabanı bulur ve öteki adaylar okunmaz. Süzgeç varsa listenin dizini okunur.

Aday süzgeçten çıkmış olabilir. Örneğin temsilci durumunu değiştirdi. O zaman `sira` boştur ve
sıradaki aday listenin ilk adayıdır.
"""

import frappe
from frappe.query_builder.functions import Cast, Count, IfNull, Sum
from pypika import Case, Order

from sales_partner_core.baglam import Baglam
from sales_partner_core.crm import kayitlar, liste_alanlari, liste_sayfalari, sayfalama
from sales_partner_core.crm.sabitler import KAYIT_SINIRI


def _aday(k: dict | None) -> dict | None:
    return {"kod": k["kod"], "ad": k["ad"]} if k else None


def komsular(b: Baglam, kod: str, durum=None, ara=None, kosul=None, sirala=None, adim=None) -> dict:
    liste_sayfalari._aday_durumu_denetle(b, durum, adim)
    d, s = liste_sayfalari._sorgular(b, "CRM Lead")
    t, olcut = s.kapsam.kayit("CRM Lead")
    # Kapsam, kullanıcının göremediği adayı bulmaz.
    if not frappe.qb.from_(t).select(t.name).where(olcut & (t.sp_kod == kod)).limit(1).run():
        raise kayitlar.kayit_yok()
    aranan = sayfalama.arama_oku(ara)
    suzgec = liste_alanlari.suzgec_oku(d, "aday", kosul, sirala)
    if not suzgec and not aranan and durum is None and adim is None:
        hazir = _veritabanindan(s, kod)
        if hazir:
            return hazir
    _, bulunan = liste_sayfalari._bulunan_adaylar(d, s, durum, adim, aranan, suzgec)
    sira = next((i for i, a in enumerate(bulunan) if a["kod"] == kod), None)
    if sira is None:
        return {"onceki": None, "sonraki": _aday(bulunan[0] if bulunan else None), "sira": None, "toplam": len(bulunan)}
    return {
        "onceki": _aday(bulunan[sira - 1] if sira else None),
        "sonraki": _aday(bulunan[sira + 1] if sira + 1 < len(bulunan) else None),
        "sira": sira + 1,
        "toplam": len(bulunan),
    }


def _veritabanindan(s, kod: str) -> dict | None:
    """Süzgeçsiz listedeki komşular. Sıra `liste_sayfalari._aday_sayfasi` ile aynıdır.

    Kayıt sınırı aşılırsa `None` döner ve komşular dizinden bulunur.
    """
    t, olcut = s.kapsam.kayit("CRM Lead")
    is_ = liste_sayfalari._sonraki_is("CRM Lead")
    ikili = Cast(t.sp_kod, "BINARY")
    # Günü olmayan aday sona gelir. Bu değer gerçek bir günden her zaman büyüktür.
    gun = IfNull(is_.gun, "9999-12-31")
    kaynak = frappe.qb.from_(t).left_join(is_).on(is_.kayit == t.name).where(olcut)
    benim = kaynak.select(gun.as_("gun")).where(t.sp_kod == kod).run()[0][0]
    kod_ikili = Cast(kod, "BINARY")
    once = (gun < benim) | ((gun == benim) & (ikili < kod_ikili))
    sonra = (gun > benim) | ((gun == benim) & (ikili > kod_ikili))
    toplam, onceki_sayisi = kaynak.select(Count(t.name), IfNull(Sum(Case().when(once, 1).else_(0)), 0)).run()[0]
    if toplam > KAYIT_SINIRI:
        return None

    def komsu(kosul, yon):
        bulunan = (
            kaynak.select(t.sp_kod.as_("kod"), t.lead_name.as_("ad"))
            .where(kosul)
            .orderby(gun, order=yon)
            .orderby(ikili, order=yon)
            .limit(1)
            .run(as_dict=True)
        )
        return {"kod": bulunan[0].kod, "ad": bulunan[0].ad or ""} if bulunan else None

    return {
        "onceki": komsu(once, Order.desc),
        "sonraki": komsu(sonra, Order.asc),
        "sira": int(onceki_sayisi) + 1,
        "toplam": toplam,
    }
