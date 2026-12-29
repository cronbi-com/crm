/**
 * Özel alan tanımları: işletme sahibi bir kayıt formuna alan ekler, alanı düzenler, kapatır ve açar.
 * Alan aday, fırsat, kurum ya da kişi formuna eklenir. Alanın formu ve türü sonradan değişmez.
 *
 * Örnek API sunucu gibi davranır:
 * - Tanımları yalnız işletme sahibi görür ve değiştirir.
 * - Alanın sabit adını sunucu üretir. Aynı formda aynı adla ikinci alan açılmaz.
 * - Sabit ad bütün formlarda tektir. Ad başka formda kullanılıyorsa sabit ada formun adı eklenir.
 * - Seçim alanı en az 2 seçenek ister. Eski seçeneğin kodu değişmez. Böylece kayıtlı değer bozulmaz.
 * - Alan önce kapatılır. Kapalı alanın değerleri kayıtta kalır. Hiçbir kayıtta dolu olmayan
 *   kapalı alan silinir (`crmSilme.ts`).
 */
import { http, HttpResponse, type HttpHandler } from 'msw';
import { crmDeposu, denetimYaz, sahipBaglami, sonrakiSurum, SURUM_ESKI } from './crm';
import { formSemasi, semaylaDogrula } from './crmSema';
import {
  OZEL_ALAN_HEDEF_ADLARI,
  OZEL_ALAN_TUR_ADLARI,
  type OzelAlanHedefi,
  type OzelAlanKaydi,
  type OzelAlanTuru,
} from './crmYonetimVeri';
import type { Sema } from './tipler';
import { API, hata, HATALAR, yanit, type OrnekYanit } from './yardimci';

const BOS_SECENEK = { kurumlar: [], kisiler: [] };
const EN_COK_SECENEK = 20;
const SECENEK_EN_UZUN = 60;
/** Formların temel alanları. Özel alan kendi formunda bu adları alamaz. */
const TEMEL_ALANLAR: Readonly<Record<OzelAlanHedefi, ReadonlySet<string>>> = {
  aday: new Set([
    'ad',
    'kurum_adi',
    'telefon',
    'eposta',
    'kaynak',
    'ihtiyac',
    'sahip_kodu',
    'unvan',
    'sehir',
    'ilce',
    'is_merkezi',
  ]),
  firsat: new Set([
    'ad',
    'kurum_kodu',
    'kisi_kodu',
    'tutar',
    'beklenen_kapanis',
    'ihtiyac',
    'sahip_kodu',
  ]),
  kurum: new Set(['ad', 'sektor', 'sehir', 'ilce', 'is_merkezi', 'ust_kurum_kodu']),
  kisi: new Set(['ad', 'unvan', 'telefon', 'eposta', 'kurum_kodu']),
};
const HEDEFLER = Object.keys(OZEL_ALAN_HEDEF_ADLARI) as OzelAlanHedefi[];
const TURKCE_HARFLER: Record<string, string> = { ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u' };

const AD_VAR = () => hata(409, 'ad-var', 'Bu formda bu adla bir alan zaten var.');

/** Addan sabit ad üretir: küçük harf, Türkçe harfsiz, kelimeler alt çizgiyle ayrılır. */
function sabitAd(ad: string): string {
  return (
    ad
      .toLocaleLowerCase('tr')
      .replace(/[çğıöşü]/g, (harf) => TURKCE_HARFLER[harf] ?? harf)
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 40) || 'alan'
  );
}

const kucuk = (metin: string) => metin.toLocaleLowerCase('tr');

/** Çok satırlı metni seçeneklere çevirir. Boş ve yinelenen satır atılır. */
function secenekleriOku(
  metin: unknown,
  eskiler: OzelAlanKaydi['secenekler'],
): OzelAlanKaydi['secenekler'] | OrnekYanit {
  const adlar: string[] = [];
  for (const satir of typeof metin === 'string' ? metin.split(/\r?\n/) : []) {
    const ad = satir.trim();
    if (ad && !adlar.some((x) => kucuk(x) === kucuk(ad))) adlar.push(ad);
  }
  if (adlar.length < 2) {
    return hata(
      400,
      'secenek-eksik',
      'Seçim alanı için en az 2 seçenek yazın. Her seçeneği ayrı satıra yazın.',
    );
  }
  if (adlar.length > EN_COK_SECENEK || adlar.some((ad) => ad.length > SECENEK_EN_UZUN)) {
    return hata(
      400,
      'secenek-cok',
      `En çok ${EN_COK_SECENEK} seçenek yazın. Bir seçenek en çok ${SECENEK_EN_UZUN} harf olabilir.`,
    );
  }
  const kodlar = new Set<string>();
  return adlar.map((ad) => {
    let kod = eskiler.find((s) => kucuk(s.ad) === kucuk(ad))?.kod ?? sabitAd(ad);
    for (let ek = 2; kodlar.has(kod); ek += 1) kod = `${sabitAd(ad)}_${ek}`;
    kodlar.add(kod);
    return { kod, ad };
  });
}

/** Kayıtlarda dolu olan alan silinmez. Listede ve silme ucunda aynı cümle yazar. */
export function doluAlanEngeli(anahtar: string): string | null {
  const depo = crmDeposu();
  const kayitlar = [...depo.adaylar, ...depo.firsatlar, ...depo.kisiler, ...depo.kurumlar];
  const dolu = kayitlar.filter((k) => k.ozel?.[anahtar] !== undefined).length;
  return dolu > 0
    ? `Bu alan ${dolu} kayıtta dolu. Alan silinirse bilgi kaybolur. Alanı kapalı bırakın.`
    : null;
}

function tanimSatiri(a: OzelAlanKaydi): Sema<'CrmOzelAlanTanimi'> {
  return {
    hedef: a.hedef,
    hedef_adi: OZEL_ALAN_HEDEF_ADLARI[a.hedef],
    anahtar: a.anahtar,
    etiket: a.etiket,
    tur: a.tur,
    tur_adi: OZEL_ALAN_TUR_ADLARI[a.tur],
    secenekler: a.secenekler.map((s) => s.ad),
    zorunlu: a.zorunlu,
    etkin: a.etkin,
    cumle: `${OZEL_ALAN_TUR_ADLARI[a.tur]} alanı. Doldurmak zorunlu${a.zorunlu ? '' : ' değil'}.`,
    silme_engeli: a.etkin ? null : doluAlanEngeli(a.anahtar),
    surum: a.surum,
  };
}

function listeYaniti(): Sema<'CrmOzelAlanListesi'> {
  const alanlar = crmDeposu().ozelAlanlar;
  // Alanlar kayıt türüne göre gruplanır. Alanı olmayan grup da listededir.
  const gruplar = HEDEFLER.map((hedef) => {
    const grup = alanlar.filter((a) => a.hedef === hedef);
    const acik = grup.filter((a) => a.etkin).length;
    const ad = OZEL_ALAN_HEDEF_ADLARI[hedef];
    return {
      hedef,
      hedef_adi: ad,
      cumle:
        acik === 0
          ? `${ad} formunda açık özel alan yok.`
          : `${ad} formunda ${acik} özel alan açık.`,
      alanlar: grup.map(tanimSatiri),
    };
  });
  const acik = alanlar.filter((a) => a.etkin).length;
  return {
    gruplar,
    alanlar: gruplar.flatMap((g) => g.alanlar),
    cumle:
      acik === 0 ? 'Hiçbir formda açık özel alan yok.' : `Bütün formlarda ${acik} özel alan açık.`,
  };
}

async function govdeOku(request: Request): Promise<Record<string, unknown>> {
  const govde: unknown = await request.json().catch(() => null);
  return typeof govde === 'object' && govde !== null ? (govde as Record<string, unknown>) : {};
}

const nesne = (deger: unknown): Record<string, unknown> =>
  typeof deger === 'object' && deger !== null && !Array.isArray(deger)
    ? (deger as Record<string, unknown>)
    : {};

export const crmOzelAlanIsleyicileri: HttpHandler[] = [
  http.get(`${API}/crm/ozel-alanlar`, () => {
    const b = sahipBaglami();
    if (b instanceof HttpResponse) return b;
    return yanit(listeYaniti());
  }),

  http.post(`${API}/crm/ozel-alanlar`, async ({ request }) => {
    const b = sahipBaglami();
    if (b instanceof HttpResponse) return b;
    const govde = await govdeOku(request);
    const sonuc = semaylaDogrula(formSemasi('ozel-alan', BOS_SECENEK), nesne(govde.alanlar));
    if (!sonuc.gecerli) return hata(400, 'alan-gecersiz', sonuc.mesaj);
    const etiket = String(sonuc.alanlar.etiket);
    const tur = sonuc.alanlar.tur as OzelAlanTuru;
    // Hedef verilmezse alan aday formuna eklenir. Eski istemciler böyle çalışmaya devam eder.
    const hedef = (sonuc.alanlar.hedef ?? 'aday') as OzelAlanHedefi;
    const temelAd = sabitAd(etiket);
    const depo = crmDeposu();
    if (
      TEMEL_ALANLAR[hedef].has(temelAd) ||
      depo.ozelAlanlar.some((a) => a.hedef === hedef && kucuk(a.etiket) === kucuk(etiket))
    ) {
      return AD_VAR();
    }
    // Sabit ad bütün formlarda tektir. Ad başka formda varsa sabit ada formun adı eklenir.
    const dolu = (ad: string) => depo.ozelAlanlar.some((a) => a.anahtar === ad);
    let anahtar = dolu(temelAd) ? `${temelAd}_${hedef}` : temelAd;
    for (let ek = 2; dolu(anahtar); ek += 1) anahtar = `${temelAd}_${hedef}_${ek}`;
    const secenekler = tur === 'secim' ? secenekleriOku(sonuc.alanlar.secenekler, []) : [];
    if (secenekler instanceof HttpResponse) return secenekler;
    const yeni: OzelAlanKaydi = {
      hedef,
      anahtar,
      etiket,
      tur,
      secenekler,
      zorunlu: sonuc.alanlar.zorunlu === true,
      etkin: true,
      surum: '1',
    };
    depo.ozelAlanlar.push(yeni);
    denetimYaz(b, 'ayar', `“${etiket}” adlı özel alanı ekledi.`);
    return yanit(tanimSatiri(yeni), 201);
  }),

  http.patch(`${API}/crm/ozel-alanlar/:anahtar`, async ({ params, request }) => {
    const b = sahipBaglami();
    if (b instanceof HttpResponse) return b;
    const depo = crmDeposu();
    const alan = depo.ozelAlanlar.find((a) => a.anahtar === String(params.anahtar));
    if (!alan) return HATALAR.kayitYok();
    const govde = await govdeOku(request);
    const etkin = govde.etkin;
    if (govde.alanlar === undefined && typeof etkin !== 'boolean') {
      return hata(400, 'alan-eksik', 'Değişecek bilgiyi gönderin.');
    }
    let yeniEtiket: string | null = null;
    let yeniSecenekler: OzelAlanKaydi['secenekler'] | null = null;
    let yeniZorunlu: boolean | null = null;
    if (govde.alanlar !== undefined) {
      const sonuc = semaylaDogrula(
        formSemasi('ozel-alan-duzenle', BOS_SECENEK),
        nesne(govde.alanlar),
      );
      if (!sonuc.gecerli) return hata(400, 'alan-gecersiz', sonuc.mesaj);
      yeniEtiket = String(sonuc.alanlar.etiket);
      const etiket = yeniEtiket;
      const ayniAd = depo.ozelAlanlar.some(
        (a) => a !== alan && a.hedef === alan.hedef && kucuk(a.etiket) === kucuk(etiket),
      );
      if (ayniAd) return AD_VAR();
      if (alan.tur === 'secim') {
        const okunan = secenekleriOku(sonuc.alanlar.secenekler, alan.secenekler);
        if (okunan instanceof HttpResponse) return okunan;
        yeniSecenekler = okunan;
      }
      yeniZorunlu = sonuc.alanlar.zorunlu === true;
    }
    if (govde.surum !== alan.surum) return SURUM_ESKI();
    if (yeniEtiket !== null) alan.etiket = yeniEtiket;
    if (yeniSecenekler !== null) alan.secenekler = yeniSecenekler;
    if (yeniZorunlu !== null) alan.zorunlu = yeniZorunlu;
    if (typeof etkin === 'boolean') alan.etkin = etkin;
    alan.surum = sonrakiSurum(alan.surum);
    let yapilan = 'değiştirdi';
    if (govde.alanlar === undefined) yapilan = alan.etkin ? 'açtı' : 'kapattı';
    denetimYaz(b, 'ayar', `“${alan.etiket}” adlı özel alanı ${yapilan}.`);
    return yanit(tanimSatiri(alan));
  }),
];
