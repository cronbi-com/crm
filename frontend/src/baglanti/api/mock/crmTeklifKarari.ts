/**
 * Teklif kararının geçmişi ve gerekçeli düzeltmesi. Kurallar backend'deki `teklif_karari.py` ile aynıdır.
 * Kararı yönetim düzeltir. Müşterinin kendi onayı ve kapanan fırsatın teklifi düzeltilmez.
 */
import { http, HttpResponse, type HttpHandler } from 'msw';
import {
  acikMi,
  bildirimEkle,
  crmDeposu,
  denetimYaz,
  hareketCumlesi,
  hareketEkle,
  sonrakiSurum,
  SURUM_ESKI,
} from './crm';
import { kabuluSabitle } from './crmBaglantiKaydi';
import {
  DURUM_ADLARI,
  gorunenFirsat,
  kararDegerleri,
  kararFarklari,
  paketiDogrula,
  secimCumlesi,
  teklifSatiri,
} from './crmTeklif';
import type { FirsatKaydi, TeklifKaydi } from './crmVeri';
import type { Sema } from './tipler';
import { API, baglamAl, hata, HATALAR, yanit, type Baglam } from './yardimci';

type Durum = TeklifKaydi['durum'];
const SECENEKLER: Partial<Record<Durum, readonly Durum[]>> = {
  kabul: ['gonderildi', 'red'],
  red: ['gonderildi', 'kabul'],
};
const DUZELTEMEZ = 'Bu kararı yalnız yönetim düzeltir. Karar yanlışsa yöneticinize haber verin.';
const yonetimMi = (b: Baglam) => b.rol !== 'ortak' && b.rol !== 'ag-lideri';

function engel(b: Baglam, t: TeklifKaydi, firsat: FirsatKaydi): string | null {
  if (crmDeposu().teklifBaglantilari.some((x) => x.teklif_kodu === t.kod && x.onay_gunu)) {
    return 'Müşteri bu teklifi web sayfasından kendisi onayladı. Bu karar düzeltilmez. Koşullar değiştiyse teklifi kopyalayın.';
  }
  if (!yonetimMi(b)) return DUZELTEMEZ;
  return acikMi(firsat)
    ? null
    : 'Bu teklifin fırsatı kapandı. Önce fırsatı açık bir aşamaya taşıyın. Sonra kararı düzeltin.';
}

export function kararBilgisi(
  b: Baglam,
  t: TeklifKaydi,
  firsat: FirsatKaydi,
): Pick<Sema<'CrmTeklif'>, 'karar_duzeltme' | 'karar_gecmisi'> {
  const secenekler = SECENEKLER[t.durum];
  const neden = secenekler ? engel(b, t, firsat) : null;
  return {
    karar_duzeltme: secenekler
      ? {
          acik: neden === null,
          cumle:
            neden ??
            'Karar yanlışsa gerekçe yazın ve kararı düzeltin. Fırsatın tutarı ve aşaması kendiliğinden değişmez.',
          secenekler: neden ? [] : secenekler.map((durum) => ({ durum, ad: DURUM_ADLARI[durum] })),
        }
      : null,
    karar_gecmisi: crmDeposu()
      .hareketler.filter((h) => h.karar?.teklif === t.kod)
      .toReversed()
      .map((h) => ({
        kod: h.kod,
        cumle: hareketCumlesi(b, h),
        gerekce: h.ozet ?? null,
        tarih: h.tarih,
      })),
  };
}

export const crmTeklifKarariIsleyicileri: HttpHandler[] = [
  http.post(`${API}/crm/teklifler/:kod/karar-duzelt`, async ({ params, request }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    if (!yonetimMi(b)) return hata(403, 'yetki-yok', DUZELTEMEZ);
    const teklif = crmDeposu().teklifler.find((t) => t.kod === String(params.kod));
    const firsat = teklif ? gorunenFirsat(b, teklif.firsat_kodu) : null;
    if (!teklif || !firsat) return HATALAR.kayitYok();
    const ham: unknown = await request.json().catch(() => null);
    const govde = (typeof ham === 'object' && ham !== null ? ham : {}) as Record<string, unknown>;
    const gerekce = typeof govde.gerekce === 'string' ? govde.gerekce.trim() : '';
    if (gerekce.length < 5) {
      return hata(400, 'gerekce-gerekli', 'Kararı neden düzelttiğinizi yazın.');
    }
    if (gerekce.length > 500) {
      return hata(400, 'gerekce-uzun', 'Gerekçe en çok 500 karakter olabilir.');
    }
    if (govde.surum !== teklif.surum) return SURUM_ESKI();
    const bilgi = kararBilgisi(b, teklif, firsat).karar_duzeltme;
    if (!bilgi) return hata(409, 'karar-yok', 'Bu teklifte düzeltilecek bir karar yok.');
    if (!bilgi.acik) return hata(409, 'karar-duzeltilemez', bilgi.cumle);
    const secilen = bilgi.secenekler.find((s) => s.durum === govde.durum);
    if (!secilen) {
      return hata(400, 'durum-gecersiz', 'Durum listedeki durumlardan biri olmalı.');
    }
    const paket = secilen.durum === 'kabul' ? paketiDogrula(teklif, govde.paket) : null;
    if (paket instanceof Response) return paket;
    const onceki = teklif.durum;
    const eski = kararDegerleri(teklif);
    if (secilen.durum === 'kabul') kabuluSabitle(b, teklif, firsat);
    else Object.assign(teklif, { kabul_belgesi: null, kabul_tarihi: null });
    teklif.durum = secilen.durum;
    teklif.secilen_paket = paket;
    teklif.surum = sonrakiSurum(teklif.surum);
    hareketEkle(b, 'firsat', firsat.kod, firsat.sahip_kodu, {
      tur: 'teklif',
      ozet: gerekce,
      karar: { teklif: teklif.kod, durum: secilen.ad, duzeltme: true },
    });
    denetimYaz(
      b,
      'kayit-degisikligi',
      `${teklif.kod} numaralı teklifin kararını “${DURUM_ADLARI[onceki]}” iken “${secilen.ad}” yaptı.${secimCumlesi(teklif)} Gerekçe: ${gerekce}`,
      { kod: teklif.kod, ad: `${teklif.kod} numaralı teklif` },
      kararFarklari(eski, kararDegerleri(teklif)),
    );
    bildirimEkle(b, firsat.sahip_kodu, {
      tur: 'teklif',
      cumle: `${teklif.kod} numaralı teklifin kararı düzeltildi. Yeni durum “${secilen.ad}”.${secimCumlesi(teklif)}`,
      kayit_turu: 'teklif',
      kayit_kodu: teklif.kod,
    });
    return yanit(teklifSatiri(b, teklif, firsat));
  }),
];
