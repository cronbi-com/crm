/**
 * Ürün kataloğu: ürünleri listeler, ekler, düzenler, kapatır ve açar.
 *
 * Örnek API sunucu gibi davranır:
 * - Her projenin kataloğu ayrıdır. Proje oturumdan gelir. Başka projenin ürünü listede yoktur
 *   ve kodu bilinmeyen kod gibi 404 alır. Aynı ad iki projede ayrı ayrı kullanılabilir.
 * - Oturumu açık her kullanıcı kendi projesinin kataloğunu okur.
 * - Ürünü yalnız işletme sahibi ve operasyon rolü ekler ve değiştirir. İzin `/crm/izinler` ucundadır.
 * - Ürün silinmez, kapatılır. Kapalı ürün yeni teklifte seçilemez.
 * - Kayıtlı teklif ürünün o günkü adını, fiyatını ve özelliklerini saklar. Ürün değişince teklif değişmez.
 */
import { http, HttpResponse, type HttpHandler } from 'msw';
import { kurussuzTutarMetni } from './bicim';
import {
  butunUrunKodlari,
  crmDeposu,
  denetimYaz,
  formAlanlari,
  izinliBaglam,
  secenekler,
  sonrakiKod,
  sonrakiSurum,
  SURUM_ESKI,
} from './crm';
import { fark, formFarklari } from './crmDenetimDegerleri';
import { formSemasi, semaylaDogrula } from './crmSema';
import type { UrunKaydi } from './crmVeri';
import type { Sema } from './tipler';
import { API, baglamAl, hata, HATALAR, yanit, type Baglam, type OrnekYanit } from './yardimci';

const EN_COK_OZELLIK = 30;
const OZELLIK_EN_UZUN = 120;

const YONETEMEZ = () =>
  hata(403, 'urun-yonetemez', 'Ürünleri yalnız işletme sahibi ve operasyon ekibi değiştirebilir.');
const AD_VAR = () => hata(409, 'ad-var', 'Bu adla bir ürün zaten var.');

const kucuk = (metin: string) => metin.toLocaleLowerCase('tr');
const yuzdeMetni = (oran: number) => String(Math.round(oran * 10_000) / 100).replace('.', ',');

/** Çok satırlı metni özellik listesine çevirir. Boş ve yinelenen satır atılır. */
function ozellikleriOku(metin: unknown): string[] | OrnekYanit {
  const ozellikler: string[] = [];
  for (const satir of typeof metin === 'string' ? metin.split(/\r?\n/) : []) {
    const ad = satir.trim();
    if (ad && !ozellikler.some((x) => kucuk(x) === kucuk(ad))) ozellikler.push(ad);
  }
  if (ozellikler.length > EN_COK_OZELLIK || ozellikler.some((ad) => ad.length > OZELLIK_EN_UZUN)) {
    return hata(
      400,
      'ozellik-cok',
      `En çok ${EN_COK_OZELLIK} özellik yazın. Bir özellik en çok ${OZELLIK_EN_UZUN} harf olabilir.`,
    );
  }
  return ozellikler;
}

function urunSatiri(u: UrunKaydi): Sema<'CrmUrun'> {
  return {
    ...u,
    ozellikler: [...u.ozellikler],
    cumle: `Birim fiyatı ${kurussuzTutarMetni(u.birim_fiyat)}. Fiyata yüzde ${yuzdeMetni(u.kdv_orani)} KDV eklenir.`,
    form_degerleri: {
      ad: u.ad,
      birim_fiyat: u.birim_fiyat,
      kdv_yuzdesi: Math.round(u.kdv_orani * 10_000) / 100,
      ...(u.ozellikler.length > 0 ? { ozellikler: u.ozellikler.join('\n') } : {}),
    },
  };
}

function listeYaniti(): Sema<'CrmUrunListesi'> {
  const urunler = crmDeposu().urunler;
  const acik = urunler.filter((u) => u.etkin).length;
  return {
    urunler: urunler.map(urunSatiri),
    cumle: acik === 0 ? 'Katalogda açık ürün yok.' : `Katalogda ${acik} ürün açık.`,
  };
}

/** Formu doğrular ve ürünün alanlarını verir. Hata varsa yanıtı döner. */
function alanlariOku(
  b: Baglam,
  alanlar: unknown,
): Pick<UrunKaydi, 'ad' | 'birim_fiyat' | 'kdv_orani' | 'ozellikler'> | OrnekYanit {
  const gelen =
    typeof alanlar === 'object' && alanlar !== null && !Array.isArray(alanlar)
      ? (alanlar as Record<string, unknown>)
      : {};
  const sonuc = semaylaDogrula(formSemasi('urun', secenekler(b)), gelen);
  if (!sonuc.gecerli) return hata(400, 'alan-gecersiz', sonuc.mesaj);
  const ozellikler = ozellikleriOku(sonuc.alanlar.ozellikler);
  if (ozellikler instanceof HttpResponse) return ozellikler;
  return {
    ad: String(sonuc.alanlar.ad),
    birim_fiyat: Number(sonuc.alanlar.birim_fiyat),
    kdv_orani: Number(sonuc.alanlar.kdv_yuzdesi) / 100,
    ozellikler,
  };
}

async function govdeOku(request: Request): Promise<Record<string, unknown>> {
  const govde: unknown = await request.json().catch(() => null);
  return typeof govde === 'object' && govde !== null ? (govde as Record<string, unknown>) : {};
}

export const crmUrunIsleyicileri: HttpHandler[] = [
  http.get(`${API}/crm/urunler`, () => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    return yanit(listeYaniti());
  }),

  http.post(`${API}/crm/urunler`, async ({ request }) => {
    const b = izinliBaglam('urun_yonetebilir', YONETEMEZ);
    if (b instanceof HttpResponse) return b;
    const govde = await govdeOku(request);
    const alanlar = alanlariOku(b, govde.alanlar);
    if (alanlar instanceof HttpResponse) return alanlar;
    const depo = crmDeposu();
    if (depo.urunler.some((u) => kucuk(u.ad) === kucuk(alanlar.ad))) return AD_VAR();
    const yeni: UrunKaydi = {
      // Kod bütün projelerde tektir. Başka projenin ürün kodu yeniden verilmez.
      kod: sonrakiKod('URN', butunUrunKodlari()),
      ...alanlar,
      etkin: true,
      surum: '1',
    };
    depo.urunler.push(yeni);
    denetimYaz(b, 'ayar', `“${yeni.ad}” adlı ürünü kataloğa ekledi.`);
    return yanit(urunSatiri(yeni), 201);
  }),

  http.patch(`${API}/crm/urunler/:kod`, async ({ params, request }) => {
    const b = izinliBaglam('urun_yonetebilir', YONETEMEZ);
    if (b instanceof HttpResponse) return b;
    const depo = crmDeposu();
    const urun = depo.urunler.find((u) => u.kod === String(params.kod));
    if (!urun) return HATALAR.kayitYok();
    const govde = await govdeOku(request);
    const etkin = govde.etkin;
    if (govde.alanlar === undefined && typeof etkin !== 'boolean') {
      return hata(400, 'alan-eksik', 'Değişecek bilgiyi gönderin.');
    }
    const alanlar = govde.alanlar === undefined ? null : alanlariOku(b, govde.alanlar);
    if (alanlar instanceof HttpResponse) return alanlar;
    if (alanlar && depo.urunler.some((u) => u !== urun && kucuk(u.ad) === kucuk(alanlar.ad))) {
      return AD_VAR();
    }
    if (govde.surum !== urun.surum) return SURUM_ESKI();
    const degerler = () => urunSatiri(urun).form_degerleri;
    const eski = { form: degerler(), etkin: urun.etkin };
    if (alanlar) Object.assign(urun, alanlar);
    if (typeof etkin === 'boolean') urun.etkin = etkin;
    urun.surum = sonrakiSurum(urun.surum);
    let yapilan = 'değiştirdi';
    if (!alanlar) yapilan = urun.etkin ? 'açtı' : 'kapattı';
    denetimYaz(b, 'ayar', `“${urun.ad}” adlı ürünü ${yapilan}.`, undefined, [
      ...formFarklari(formAlanlari(b, 'urun'), eski.form, degerler()),
      ...fark('Ürünün durumu', eski.etkin ? 'Açık' : 'Kapalı', urun.etkin ? 'Açık' : 'Kapalı'),
    ]);
    return yanit(urunSatiri(urun));
  }),
];
