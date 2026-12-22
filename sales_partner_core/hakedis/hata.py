"""Uçların hata türü. Gövdesi sözleşmedeki `{kod, mesaj}` gövdesidir.

`baglam.ApiHatasi` Frappe ister. Bu dosya Frappe istemez.
`yollar.py` bu hatayı `ApiHatasi` türüne çevirir.
"""

from __future__ import annotations


class Hata(Exception):
    def __init__(self, durum: int, kod: str, mesaj: str):
        super().__init__(mesaj)
        self.durum = durum
        self.kod = kod
        self.mesaj = mesaj

    def govde(self) -> dict:
        return {"kod": self.kod, "mesaj": self.mesaj}


def oturum_yok() -> Hata:
    return Hata(401, "oturum-yok", "Oturumunuz kapalı. Lütfen giriş yapın.")


def yetki_yok() -> Hata:
    return Hata(403, "yetki-yok", "Bu bilgiyi görme izniniz yok.")


def kayit_yok() -> Hata:
    return Hata(404, "kayit-yok", "Aradığınız kayıt bulunamadı.")


def ay_gecersiz() -> Hata:
    return Hata(400, "ay-gecersiz", "Ayı 2026-11 biçiminde yazın.")


def gecersiz_govde() -> Hata:
    return Hata(400, "gecersiz-govde", "İstek eksik ya da yanlış.")


def yalniz_sahip() -> Hata:
    return Hata(403, "yalniz-sahip", "Bu işi yalnız Sahip rolü yapar.")
