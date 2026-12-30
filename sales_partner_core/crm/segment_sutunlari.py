"""Göç öncesinde listelerin kullanabileceği alanlar."""

import frappe


def mevcut(tablo, alanlar):
    """Tanım ve gerçek sütunlar uyuşana kadar yeni alanları sorgudan çıkarır."""
    if getattr(frappe.local, "sp_segment_sutunlari", None) is None:
        frappe.local.sp_segment_sutunlari = {}
    onbellek = frappe.local.sp_segment_sutunlari
    if tablo not in onbellek:
        meta = frappe.get_meta(tablo)
        onbellek[tablo] = {ad for ad in frappe.db.get_table_columns(tablo) if meta.has_field(ad)}
    return tuple(ad for ad in alanlar if ad in onbellek[tablo])
