/**
 * Frappe CRM kaydı ile uygulamanın sözleşmesi arasındaki eşleme.
 *
 * Bu dosya saftır: ağ isteği yapmaz. Frappe CRM'de olmayan bilgi uydurulmaz.
 * Karşılığı olmayan alan boş kalır ya da "Belirtilmedi" yazar.
 */
import type { AdayKaydi, FirsatKaydi, KisiKaydi, KurumKaydi } from '../api/mock/crmVeri';
import type { GorevKaydi, HareketKaydi, NotKaydi } from '../api/mock/crmVeri';
import type { Sema } from '../api/mock/tipler';
import { duzMetin, type Satir } from './istemci';

export type KayitTuru = 'aday' | 'firsat' | 'kisi' | 'kurum';
export type Durum = { ad: string; tur: string };

export const BELIRTILMEDI = 'Belirtilmedi';
const SAHIP_ONEKI = 'segika-';
export const SAHIPSIZ = `${SAHIP_ONEKI}atanmadi`;
export const IHTIYAC_BASLIGI = 'İhtiyaç';

/**
 * Kişi ve kurumların Frappe'deki kimliği düz addır. Boşluk, `/` ya da `?` içerebilir.
 * Kod sayfa adresinde durduğu için yalnız adreste bozulmayan harflerle yazılır.
 */
export const guvenliKod = (ad: string): string =>
  encodeURIComponent(ad).replace(/~/g, '~7E').replace(/%/g, '~');
export const frappeAdi = (kod: string): string => decodeURIComponent(kod.replace(/~/g, '%'));
const adiGuvenliMi = (tur: KayitTuru) => tur === 'aday' || tur === 'firsat';
/** Kaydın Frappe'deki adı. */
export const belgeAdi = (tur: KayitTuru, kod: string): string =>
  adiGuvenliMi(tur) ? kod : frappeAdi(kod);

export const DOCTYPE: Record<KayitTuru, string> = {
  aday: 'CRM Lead',
  firsat: 'CRM Deal',
  kisi: 'Contact',
  kurum: 'CRM Organization',
};
const TUR = new Map(Object.entries(DOCTYPE).map(([tur, ad]) => [ad, tur as KayitTuru]));

export const GORUSME_BASLIKLARI = {
  arama: 'Telefon görüşmesi',
  eposta: 'E-posta',
  toplanti: 'Toplantı',
  ziyaret: 'Ziyaret',
} as const;
export type GorusmeTuru = keyof typeof GORUSME_BASLIKLARI;

const yazi = (deger: unknown): string | null =>
  typeof deger === 'string' && deger.trim() !== '' ? deger.trim() : null;
const gun = (deger: unknown): string | null => yazi(deger)?.slice(0, 10) ?? null;
const sayiOku = (deger: unknown): number => (Number.isFinite(Number(deger)) ? Number(deger) : 0);

export const sahipKodu = (kullanici: unknown): string =>
  yazi(kullanici) ? `${SAHIP_ONEKI}${yazi(kullanici)}` : SAHIPSIZ;
/** Uygulamadaki sorumlunun Frappe kullanıcısı. "Atanmadı" seçimi boş değerdir. */
export const kullaniciKodu = (sahip: string): string | null =>
  sahip === SAHIPSIZ ? null : sahip.slice(SAHIP_ONEKI.length);

// ---------------------------------------------------------------------------
// Durumlar
// ---------------------------------------------------------------------------

type AdayDurumu = Sema<'CrmAdayDurumu'>;
type Asama = Sema<'CrmFirsat'>['asama'];

const ADAY_DURUMU: Record<string, AdayDurumu> = {
  New: 'yeni',
  Contacted: 'gorusuluyor',
  Nurture: 'gorusuluyor',
  Qualified: 'uygun',
  Converted: 'donustu',
  Unqualified: 'kayip',
  Junk: 'kayip',
};
const ADAY_TURU: Record<string, AdayDurumu> = {
  Open: 'yeni',
  Ongoing: 'gorusuluyor',
  'On Hold': 'gorusuluyor',
  Won: 'uygun',
  Lost: 'kayip',
};
const ASAMA: Record<string, Asama> = {
  Qualification: 'gorusme',
  'Demo/Making': 'gorusme',
  'Proposal/Quotation': 'teklif',
  Negotiation: 'pazarlik',
  'Ready to Close': 'pazarlik',
  Won: 'kazanildi',
  Lost: 'kaybedildi',
};
const ASAMA_TURU: Record<string, Asama> = {
  Open: 'gorusme',
  Ongoing: 'teklif',
  'On Hold': 'pazarlik',
  Won: 'kazanildi',
  Lost: 'kaybedildi',
};

const turu = (durumlar: readonly Durum[], ad: unknown) =>
  durumlar.find((d) => d.ad === ad)?.tur ?? '';

export function adayDurumu(satir: Satir, durumlar: readonly Durum[]): AdayDurumu {
  if (satir.converted === 1) return 'donustu';
  const ad = String(satir.status ?? '');
  return ADAY_DURUMU[ad] ?? ADAY_TURU[turu(durumlar, ad)] ?? 'yeni';
}

export function asama(satir: Satir, durumlar: readonly Durum[]): Asama {
  const ad = String(satir.status ?? '');
  return ASAMA[ad] ?? ASAMA_TURU[turu(durumlar, ad)] ?? 'gorusme';
}

/** Uygulamadaki durumun Frappe'deki adı. Önce bilinen ad, sonra aynı türden ilk durum aranır. */
function durumAdi<K extends string>(
  hedef: K,
  durumlar: readonly Durum[],
  adlar: Record<string, K>,
  turler: Record<string, K>,
): string | null {
  const bilinen = Object.keys(adlar).find(
    (ad) => adlar[ad] === hedef && durumlar.some((d) => d.ad === ad),
  );
  return (
    bilinen ??
    durumlar.find((d) => adlar[d.ad] === undefined && turler[d.tur] === hedef)?.ad ??
    null
  );
}
export const adayDurumAdiBul = (hedef: AdayDurumu, durumlar: readonly Durum[]) =>
  durumAdi(hedef, durumlar, ADAY_DURUMU, ADAY_TURU);
export const asamaAdiBul = (hedef: Asama, durumlar: readonly Durum[]) =>
  durumAdi(hedef, durumlar, ASAMA, ASAMA_TURU);

// ---------------------------------------------------------------------------
// Seçim listeleri
// ---------------------------------------------------------------------------

type Kaynak = Sema<'CrmAdayKaynagi'>;
const KAYNAK: Record<string, Kaynak> = {
  'Web Form': 'web-formu',
  Website: 'web-formu',
  'Segika Web Sitesi': 'web-formu',
  Reference: 'tavsiye',
  'Supplier Reference': 'tavsiye',
  Exhibition: 'fuar',
  'Cold Calling': 'telefon',
};
export const kaynakKodu = (ad: unknown): Kaynak => KAYNAK[String(ad ?? '')] ?? 'diger';
export const kaynakAdiBul = (kod: string, adlar: readonly string[]): string | null =>
  Object.keys(KAYNAK).find((ad) => KAYNAK[ad] === kod && adlar.includes(ad)) ?? null;

type KayipNedeni = Sema<'CrmKayipNedeniKodu'>;
const KAYIP_NEDENI: Record<string, KayipNedeni> = {
  Pricing: 'fiyat',
  'Budget Constraints': 'fiyat',
  Competition: 'rakip',
  'Long Sales Cycle': 'zamanlama',
  'Poor Fit': 'ihtiyac-yok',
  'Unresponsive Prospect': 'ulasilamadi',
  Other: 'diger',
};
const kayipNedeniKodu = (ad: unknown): KayipNedeni | null =>
  yazi(ad) ? (KAYIP_NEDENI[String(ad)] ?? 'diger') : null;
export const kayipNedeniAdiBul = (kod: string, adlar: readonly string[]): string | null =>
  Object.keys(KAYIP_NEDENI).find((ad) => KAYIP_NEDENI[ad] === kod && adlar.includes(ad)) ??
  adlar.find((ad) => ad === 'Other') ??
  null;

/** Son sözcük soyadıdır. Tek sözcüklü adın soyadı boştur. */
export function adiBol(ad: string): { first_name: string; last_name: string } {
  const parcalar = ad.trim().split(/\s+/);
  const soyad = parcalar.length > 1 ? (parcalar.pop() ?? '') : '';
  return { first_name: parcalar.join(' '), last_name: soyad };
}

// ---------------------------------------------------------------------------
// Kayıtlar
// ---------------------------------------------------------------------------

export function adayKaydi(s: Satir, durumlar: readonly Durum[]): AdayKaydi {
  return {
    kod: String(s.name),
    ad: yazi(s.lead_name) ?? yazi(s.organization) ?? String(s.name),
    kurum_adi: yazi(s.organization) ?? '',
    telefon: yazi(s.mobile_no) ?? yazi(s.phone),
    eposta: yazi(s.email),
    kaynak: kaynakKodu(s.source),
    durum: adayDurumu(s, durumlar),
    sahip_kodu: sahipKodu(s.lead_owner),
    kayit_tarihi: gun(s.creation) ?? '',
    son_temas_tarihi: null,
    ihtiyac: null,
    ozel: {},
    surum: String(s.modified),
  };
}

export function firsatKaydi(s: Satir, durumlar: readonly Durum[]): FirsatKaydi {
  const kod = asama(s, durumlar);
  return {
    kod: String(s.name),
    ad: yazi(s.lead_name) ?? yazi(s.organization) ?? String(s.name),
    kurum_kodu: guvenliKod(yazi(s.organization) ?? ''),
    kisi_kodu: yazi(s.kisi) ? guvenliKod(String(s.kisi)) : null,
    tutar: sayiOku(s.deal_value) || sayiOku(s.expected_deal_value),
    asama: kod,
    beklenen_kapanis: gun(s.expected_closure_date),
    sahip_kodu: sahipKodu(s.deal_owner),
    kayit_tarihi: gun(s.creation) ?? '',
    ihtiyac: null,
    kayip_nedeni: kod === 'kaybedildi' ? kayipNedeniKodu(s.lost_reason) : null,
    surum: String(s.modified),
  };
}

export function kisiKaydi(s: Satir): KisiKaydi {
  const kurum = yazi(s.company_name);
  const ad = [yazi(s.first_name), yazi(s.middle_name), yazi(s.last_name)].filter(Boolean).join(' ');
  return {
    kod: guvenliKod(String(s.name)),
    ad: ad || String(s.name),
    unvan: yazi(s.designation),
    kurum_kodu: kurum ? guvenliKod(kurum) : null,
    telefon: yazi(s.mobile_no) ?? yazi(s.phone),
    eposta: yazi(s.email_id),
    sahip_kodu: sahipKodu(s.owner),
    surum: String(s.modified),
  };
}

export function kurumKaydi(s: Satir): KurumKaydi {
  return {
    kod: guvenliKod(String(s.name)),
    ad: yazi(s.organization_name) ?? String(s.name),
    sektor: yazi(s.industry) ?? BELIRTILMEDI,
    // Frappe CRM kurumun şehrini değil satış bölgesini tutar.
    sehir: yazi(s.territory) ?? BELIRTILMEDI,
    sahip_kodu: sahipKodu(s.owner),
    surum: String(s.modified),
  };
}

function bagliKayit(s: Satir): { kayit_turu: KayitTuru; kayit_kodu: string } | null {
  const tur = TUR.get(String(s.reference_doctype ?? ''));
  const kod = yazi(s.reference_docname);
  return tur && kod
    ? { kayit_turu: tur, kayit_kodu: adiGuvenliMi(tur) ? kod : guvenliKod(kod) }
    : null;
}

/** Kayda bağlı olmayan, iptal edilen ya da günü olmayan görev listeye girmez. */
export function gorevKaydi(s: Satir): GorevKaydi | null {
  const kayit = bagliKayit(s);
  const bitis = gun(s.due_date);
  if (!kayit || !bitis || s.status === 'Canceled') return null;
  const bitti = s.status === 'Done';
  return {
    kod: String(s.name),
    baslik: yazi(s.title) ?? String(s.name),
    bitis_tarihi: bitis,
    durum: bitti ? 'tamamlandi' : 'acik',
    ...kayit,
    hatirlatma: false,
    surum: String(s.modified),
    tamamlanma_tarihi: bitti ? gun(s.modified) : null,
  };
}

export type CozulenNot =
  | { tur: 'ihtiyac'; kayit_turu: KayitTuru; kayit_kodu: string; metin: string }
  | { tur: 'gorusme'; hareket: HareketKaydi }
  | { tur: 'not'; not: NotKaydi };

const yalnizHarf = (metin: string) => metin.replace(/[^\p{L}\p{N}]/gu, '');

/** Frappe notu; ihtiyaç, görüşme ya da düz not olabilir. Türünü başlığı söyler. */
export function notuCoz(s: Satir, kisiAdi: (kullanici: string) => string): CozulenNot | null {
  const kayit = bagliKayit(s);
  if (!kayit) return null;
  const baslik = yazi(s.title) ?? '';
  const icerik = duzMetin(String(s.content ?? ''));
  if (baslik === IHTIYAC_BASLIGI) return { tur: 'ihtiyac', ...kayit, metin: icerik };
  const yazan = String(s.owner ?? '');
  const ortak = {
    kod: String(s.name),
    ...kayit,
    personel_adi: kisiAdi(yazan),
    personel_eposta: yazan,
    tarih: gun(s.creation) ?? '',
  };
  const gorusme = Object.entries(GORUSME_BASLIKLARI).find(([, ad]) => ad === baslik)?.[0];
  if (gorusme) {
    return {
      tur: 'gorusme',
      hareket: {
        ...ortak,
        tur: gorusme as GorusmeTuru,
        ozet: icerik,
        yapan_kodu: sahipKodu(yazan),
      },
    };
  }
  // Uygulamanın yazdığı notta başlık metnin başıdır. İki kez yazılmaz.
  const metin = yalnizHarf(icerik).startsWith(yalnizHarf(baslik)) ? icerik : `${baslik}\n${icerik}`;
  return {
    tur: 'not',
    not: {
      ...ortak,
      metin: metin.trim(),
      yazan_kodu: sahipKodu(yazan),
      // Frappe zamanı `2026-11-18 09:30:00.000000` biçiminde yazar.
      saat: /^\d{4}-\d\d-\d\d[ T](\d\d:\d\d)/.exec(String(s.creation ?? ''))?.[1] ?? '00:00',
    },
  };
}

/** Düz metni Frappe'nin zengin metin alanına güvenle yazar. */
export function htmlYap(metin: string): string {
  const kacis: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
  return `<p>${metin.replace(/[&<>"]/g, (k) => kacis[k] ?? k).replace(/\r?\n/g, '<br>')}</p>`;
}
