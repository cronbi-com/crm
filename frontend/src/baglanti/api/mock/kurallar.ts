/**
 * Kural sürümleri, örnek API'nin yazılabilir durumu ve senaryo hesabı.
 *
 * Örnek API tür, kural sürümü ve senaryo yazabilir. Bu kayıtlar bellekte durur.
 * Durum ilk istekte tohum veriden kopyalanır. `kuralDurumunuSifirla()` tohuma döner.
 * Türler, senaryolar ve şemalar bu dosyadaki durumu okur.
 */
import { http, HttpResponse, type HttpHandler } from 'msw';
import { ornekProjeMi } from './tipler';
import type { OrtakTuruKaydi, Proje, Rol, Sema } from './tipler';
import {
  aylikOzetler,
  kadrolu,
  kuralBloklari,
  kuralSetleri,
  meta,
  oduller,
  projeOrtaklari,
  senaryolar,
  turler,
} from './veri';
import { API, baglamAl, hata, HATALAR, personelBaglami, yanit, type OrnekYanit } from './yardimci';
import { ayEkle, tutarMetni } from './bicim';
import { hataYanitiMi, kuralIzi, taslakBaginiDenetle } from './taslakDeposu';
import { ornekProje } from './oturumDurumu';
import { odemeTakvimiDenetle, odemeTakvimiOzeti, type OdemeTakvimiAyari } from './odemeTakvimi';
import { kuralFarklari, kuralIziYaz, type KuralIzi } from './kuralGecmisi';

type BlokTuru = Sema<'KuralBloguTuru'>;
type Katki = Sema<'Katki'>;
type JsonSemasi = Sema<'JsonSemasi'>;
type Blok = Sema<'KuralBlogu'>;
type Senaryo = Sema<'Senaryo'>;
type SenaryoSatiri = Sema<'SenaryoSatiri'>;

/** Bellekteki kural sürümü. Görünüm alanları istek anında eklenir. */
export type KuralKaydi = Sema<'KuralSetiOzeti'> & {
  proje: Proje;
  degisiklikler: string[];
  bloklar: Blok[];
  son_senaryo_no: string | null;
  /** Değişiklik izi. En yeni satır sondadır. Yanıtta yeni satır önce gelir. */
  gecmis?: KuralIzi[];
};

export type KuralDurumu = {
  /**
   * Oturumdaki projenin gördüğü türler: dört hazır tür ve projenin kendi eklediği türler.
   * Hazır türler bütün projelerde ortaktır. Eklenen tür yalnız ekleyen projede görünür.
   */
  readonly turler: OrtakTuruKaydi[];
  /** Projelerin sonradan eklediği türler. Yeni tür buraya, ekleyen projenin listesine yazılır. */
  eklenenTurler: Record<Proje, OrtakTuruKaydi[]>;
  kurallar: KuralKaydi[];
  senaryolar: Senaryo[];
};

// ---------------------------------------------------------------------------
// Yetki ve istek yardımcıları
// ---------------------------------------------------------------------------

export const SAHIP_MESAJI = 'Bu işlemi yalnız işletme sahibi yapabilir.';

/** Yazma işleri için. Sahip değilse 403 döner. */
export function sahipBaglami() {
  const b = baglamAl();
  if (b instanceof HttpResponse) return b;
  if (b.rol !== 'sahip') return hata(403, 'yetki-yok', SAHIP_MESAJI);
  return b;
}

/** İstek gövdesini okur. Gövde JSON değilse `null` döner. */
export async function govdeOku(istek: Request): Promise<unknown> {
  return istek.json().catch(() => null);
}

export function nesneMi(x: unknown): x is Record<string, unknown> {
  return typeof x === 'object' && x !== null && !Array.isArray(x);
}

// ---------------------------------------------------------------------------
// Sayı ve cümle yardımcıları
// ---------------------------------------------------------------------------

/** Tutarı kuruşa yuvarlar. Üretici betikle aynı yuvarlamadır. */
export function kurus(sayi: number): number {
  return Math.round((sayi + Number.EPSILON) * 100) / 100;
}

const sayiBicimi = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 2 });

function sayiMetni(sayi: number): string {
  return sayiBicimi.format(sayi);
}

/** Tam tutar kuruşsuz yazılır, örneğin `30.000 ₺`. */
export function paraMetni(sayi: number): string {
  const k = kurus(sayi);
  const metin = tutarMetni(k);
  return Number.isInteger(k) ? metin.replace(/,00 ₺$/, ' ₺') : metin;
}

function yuzdeMetni(oran: number): string {
  return `%${sayiMetni(kurus(oran * 100))}`;
}

function liste(parcalar: string[]): string {
  if (parcalar.length < 2) return parcalar.join('');
  return `${parcalar.slice(0, -1).join(', ')} ve ${parcalar.at(-1) ?? ''}`;
}

function buyukHarf(metin: string): string {
  return metin.charAt(0).toLocaleUpperCase('tr') + metin.slice(1);
}

function kucukHarf(metin: string): string {
  return metin.charAt(0).toLocaleLowerCase('tr') + metin.slice(1);
}

function sayiMi(x: unknown): x is number {
  return typeof x === 'number' && Number.isFinite(x);
}

function oranMi(x: unknown): x is number {
  return sayiMi(x) && x >= 0 && x <= 1;
}

function tamSayiMi(x: unknown, enAz = 0): x is number {
  return typeof x === 'number' && Number.isInteger(x) && x >= enAz;
}

function oranListesiMi(x: unknown): x is number[] {
  return Array.isArray(x) && x.every(oranMi);
}

/** Anahtar sırasından bağımsız eşitlik. */
function esit(a: unknown, b: unknown): boolean {
  return siraliMetin(a) === siraliMetin(b);
}

function siraliMetin(x: unknown): string {
  if (Array.isArray(x)) return `[${x.map(siraliMetin).join(',')}]`;
  if (nesneMi(x)) {
    return `{${Object.keys(x)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${siraliMetin(x[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(x) ?? 'null';
}

function kopya<T>(x: T): T {
  return structuredClone(x);
}

// ---------------------------------------------------------------------------
// Koşullu kural şeması
// ---------------------------------------------------------------------------

type Degisken = {
  ad: string;
  etiket: string;
  tur: 'secim' | 'sayi' | 'tutar';
  secenekler?: Record<string, string>;
  birim?: string;
};

function tohumTurAdlari(): Record<string, string> {
  return Object.fromEntries(turler.map((t) => [t.kod, t.ad]));
}

/** Koşulda kullanılabilen değişkenler. Tür seçenekleri eklenen türleri de kapsar. */
export function kosulDegiskenleri(turAdlari: Record<string, string>): Degisken[] {
  return [
    { ad: 'ortak_turu', etiket: 'Ortak türü', tur: 'secim', secenekler: { ...turAdlari } },
    {
      ad: 'katki',
      etiket: 'Katkı',
      tur: 'secim',
      secenekler: { tanistir: 'Tanıştırma', kapatir: 'Satışı kapatma' },
    },
    {
      ad: 'tiklamadan_satisa_gun',
      etiket: 'Bağlantıya tıklamadan satışa geçen gün',
      tur: 'sayi',
      birim: 'gün',
    },
    { ad: 'musteri_yasi_ay', etiket: 'Müşterinin yaşı', tur: 'sayi', birim: 'ay' },
    { ad: 'aylik_tahsilat', etiket: 'Ortağın aylık tahsilatı', tur: 'tutar' },
  ];
}

const SONUC_OZELLIKLERI = {
  tanistirma_gecerli: { type: 'boolean', title: 'Tanıştırma geçerli olsun' },
  oran: {
    type: 'number',
    title: 'Uygulanacak oran',
    description: '0 ile 1 arasında yazın. Örneğin 0,1 yüzde 10 demektir.',
    minimum: 0,
    maximum: 1,
  },
  hakedis_dogmasin: { type: 'boolean', title: 'Hakediş doğmasın' },
};

/**
 * Koşullu kural şemasına düzenleyici bilgisini ekler.
 * Not: Bu bilgi ileride `scripts/fixtur-uret.mjs` tarafından üretilmeli.
 */
function kosulluSemayiZenginlestir(
  sema: JsonSemasi,
  turAdlari: Record<string, string>,
): JsonSemasi {
  const yeni = kopya(sema);
  const ozellikler = nesneMi(yeni.properties) ? yeni.properties : {};
  const kosul = nesneMi(ozellikler.kosul) ? ozellikler.kosul : {};
  const sonuc = nesneMi(ozellikler.sonuc) ? ozellikler.sonuc : {};
  ozellikler.kosul = {
    ...kosul,
    'x-duzenleyici': 'jsonlogic',
    'x-degiskenler': kosulDegiskenleri(turAdlari),
  };
  const { additionalProperties: _ek, ...sonucGeri } = sonuc;
  void _ek;
  ozellikler.sonuc = {
    title: 'Sonuç',
    description: 'Koşul doğruysa uygulanacak değerler.',
    ...sonucGeri,
    type: 'object',
    properties: kopya(SONUC_OZELLIKLERI),
  };
  yeni.properties = ozellikler;
  return yeni;
}

/** Blok türünün ayar şeması. Koşullu kural şeması güncel türlerle gelir. */
export function blokSemasi(tur: string): JsonSemasi | undefined {
  const tanim = kuralBloklari.find((k) => k.tur === tur);
  if (!tanim) return undefined;
  if (tur !== 'kosullu-kural') return tanim.ayar_semasi;
  return kosulluSemayiZenginlestir(tanim.ayar_semasi, turAdlari());
}

/** Blok kataloğu, zenginleştirilmiş şemalarla. */
export function blokKatalogu(): Sema<'KuralBloguTanimi'>[] {
  return kuralBloklari.map((b) => ({ ...b, ayar_semasi: blokSemasi(b.tur) ?? b.ayar_semasi }));
}

function blokAdi(tur: string): string {
  return kuralBloklari.find((k) => k.tur === tur)?.ad ?? tur;
}

// ---------------------------------------------------------------------------
// Blok anlatımları
// ---------------------------------------------------------------------------

export const KAYDEDILDI = 'Bu bloğun ayarları kaydedildi.';

export type OzetSecenekleri = {
  /** Türün katkıları. Anlatım yalnız bu katkıları söyler. Yoksa ikisi de söylenir. */
  katkilar?: readonly Katki[] | undefined;
  /** Tür kodundan tür adına. Yoksa tohum türler kullanılır. */
  turAdlari?: Record<string, string> | undefined;
};

const KATKI_SIRASI: readonly Katki[] = ['kapatir', 'tanistir'];
const KATKI_OZNESI: Record<Katki, string> = { kapatir: 'satışı kapatan', tanistir: 'tanıştıran' };

function katkiAnahtarlari(ayarlar: Record<string, unknown>, katkilar?: readonly Katki[]): Katki[] {
  return KATKI_SIRASI.filter((k) => k in ayarlar && (!katkilar || katkilar.includes(k)));
}

type Yazici = (ayarlar: Record<string, unknown>, secenek: OzetSecenekleri) => string | null;

function kotaOzeti(a: Record<string, unknown>, s: OzetSecenekleri): string | null {
  const cumleler: string[] = [];
  for (const k of katkiAnahtarlari(a, s.katkilar)) {
    const seviye = a[k];
    if (!nesneMi(seviye) || !Array.isArray(seviye.esikler)) return null;
    const ham: unknown[] = seviye.esikler;
    if (!ham.every(sayiMi)) return null;
    const esikler = (ham as number[]).map(paraMetni);
    // Tohum metniyle aynı kalsın diye yalnız kapatanın listesi "ve" ile biter.
    cumleler.push(
      k === 'kapatir'
        ? `Satışı kapatanın eşikleri ${liste(esikler)}.`
        : `Tanıştıranın eşikleri ${esikler.join(', ')}.`,
    );
  }
  return cumleler.length > 0 ? cumleler.join(' ') : null;
}

function kidemOzeti(a: Record<string, unknown>, s: OzetSecenekleri): string | null {
  const cumleler: string[] = [];
  for (const k of katkiAnahtarlari(a, s.katkilar)) {
    const oranlar = a[k];
    if (!oranListesiMi(oranlar)) return null;
    if (oranlar.length > 0) {
      cumleler.push(`${KATKI_OZNESI[k]} ${liste(oranlar.map(yuzdeMetni))} alır.`);
    }
  }
  if (cumleler.length === 0) return null;
  return cumleler.map((c, i) => (i === 0 ? `2. yıldan sonra ${c}` : buyukHarf(c))).join(' ');
}

function maasPrimOzeti(a: Record<string, unknown>): string | null {
  if (!sayiMi(a.kota_carpani) || a.kota_carpani < 0 || !oranMi(a.prim_orani)) return null;
  const cumleler: string[] = [];
  if (sayiMi(a.maas_alt) && sayiMi(a.maas_ust)) {
    cumleler.push(`Maaş ${paraMetni(a.maas_alt)} ile ${paraMetni(a.maas_ust)} arasıdır.`);
  }
  cumleler.push(`Kota maaşın ${sayiMetni(a.kota_carpani)} katıdır.`);
  cumleler.push(`Kotayı aşan cironun ${yuzdeMetni(a.prim_orani)} kısmı prim olur.`);
  return cumleler.join(' ');
}

const UST_ORTAK = ['Bir üst ortak', 'İki üst ortak', 'Üç üst ortak', 'Dört üst ortak'];

const YAZICILAR: Record<BlokTuru, Yazici> = {
  'takip-suresi': (a) =>
    tamSayiMi(a.gecerlilik_ay, 1)
      ? `Tanıştırma ${a.gecerlilik_ay} ay içinde satışa dönerse geçerlidir.`
      : null,

  'taban-oran': (a, s) => {
    const anahtarlar = katkiAnahtarlari(a, s.katkilar);
    const parcalar: string[] = [];
    for (const k of anahtarlar) {
      const oran = a[k];
      if (!oranMi(oran)) return null;
      parcalar.push(`${KATKI_OZNESI[k]} ${yuzdeMetni(oran)}`);
    }
    return parcalar.length > 0 ? `${buyukHarf(parcalar.join(', '))} ile başlar.` : null;
  },

  kota: kotaOzeti,
  kidem: kidemOzeti,

  'hak-kazanma': (a) =>
    tamSayiMi(a.olcum_suresi_ay, 1) && sayiMi(a.esik) && a.esik >= 0
      ? `Ortak ilk ${a.olcum_suresi_ay} ayında en az bir ay ${paraMetni(a.esik)} tahsilat yapmazsa 2. yıldan sonra pay almaz.`
      : null,

  'pay-bolme': (a) =>
    ({
      tanistiran_orani_dusulur: 'İki kişi varsa tanıştıranın oranı kapatanın oranından düşülür.',
      esit_bolunur: 'İki kişi varsa pay eşit bölünür.',
    })[String(a.yontem)] ?? null,

  'maas-prim': maasPrimOzeti,

  'ucretsiz-kullanim': (a) =>
    tamSayiMi(a.kalma_gun) && tamSayiMi(a.tavsiye_eden_ay) && tamSayiMi(a.yillik_sinir)
      ? `Yeni müşteri ${a.kalma_gun} gün kalırsa tavsiye eden ${a.tavsiye_eden_ay} ay ücretsiz kullanır. Yılda en çok ${a.yillik_sinir} tavsiye ödüllenir.`
      : null,

  'ag-payi': (a) => {
    const oranlar = a.seviye_oranlari;
    if (!oranListesiMi(oranlar)) return null;
    if (oranlar.length === 0) return 'Üst ortaklara pay verilmez.';
    return oranlar
      .map((o, i) => `${UST_ORTAK[i] ?? `${i + 1}. üst ortak`} ${yuzdeMetni(o)} alır.`)
      .join(' ');
  },

  'geri-alma': (a) =>
    ({
      hakedis_dogmaz: 'İade edilen ödemeden hakediş doğmaz.',
      ters_kayit: 'Ödenen hakediş ters kayıtla geri alınır.',
    })[String(a.iade_edilen_odeme)] ?? null,

  'odeme-takvimi': odemeTakvimiOzeti,

  'kosullu-kural': (a, s) => kosulluKuralOzeti(a, s.turAdlari ?? tohumTurAdlari()),
};

const KARSILASTIRMALAR: Record<string, (etiket: string, deger: string) => string> = {
  '==': (e, d) => `${e} ${d} ise`,
  '!=': (e, d) => `${e} ${d} değilse`,
  '<': (e, d) => `${e} ${d} değerinden azsa`,
  '<=': (e, d) => `${e} en çok ${d} ise`,
  '>': (e, d) => `${e} ${d} değerinden fazlaysa`,
  '>=': (e, d) => `${e} en az ${d} ise`,
};

function degerMetni(degisken: Degisken, deger: unknown): string | null {
  if (degisken.tur === 'secim') {
    return typeof deger === 'string' ? (degisken.secenekler?.[deger] ?? null) : null;
  }
  if (!sayiMi(deger)) return null;
  if (degisken.tur === 'tutar') return paraMetni(deger);
  return degisken.birim ? `${sayiMetni(deger)} ${degisken.birim}` : sayiMetni(deger);
}

function karsilastirmaMetni(ifade: unknown, degiskenler: Degisken[]): string | null {
  if (!nesneMi(ifade)) return null;
  const anahtarlar = Object.keys(ifade);
  const islem = anahtarlar[0];
  if (anahtarlar.length !== 1 || islem === undefined) return null;
  const yazici = KARSILASTIRMALAR[islem];
  const iki = ifade[islem];
  if (!yazici || !Array.isArray(iki) || iki.length !== 2) return null;
  const [sol, sag] = iki as [unknown, unknown];
  if (!nesneMi(sol) || typeof sol.var !== 'string') return null;
  const degisken = degiskenler.find((d) => d.ad === sol.var);
  if (!degisken) return null;
  const deger = degerMetni(degisken, sag);
  return deger === null ? null : yazici(kucukHarf(degisken.etiket), deger);
}

function kosulMetni(kosul: unknown, degiskenler: Degisken[]): string | null {
  if (nesneMi(kosul) && Object.keys(kosul).length === 1) {
    for (const [islem, bag] of [
      ['and', ' ve '],
      ['or', ' veya '],
    ] as const) {
      const parcalar = kosul[islem];
      if (parcalar === undefined) continue;
      if (!Array.isArray(parcalar) || parcalar.length === 0) return null;
      const metinler = parcalar.map((p) => karsilastirmaMetni(p, degiskenler));
      if (metinler.some((m) => m === null)) return null;
      return metinler.join(bag);
    }
  }
  return karsilastirmaMetni(kosul, degiskenler);
}

function sonucMetni(sonuc: unknown): string | null {
  if (!nesneMi(sonuc)) return null;
  const bilinen = new Set(['tanistirma_gecerli', 'oran', 'hakedis_dogmasin']);
  if (Object.keys(sonuc).some((k) => !bilinen.has(k))) return null;
  const parcalar: string[] = [];
  if ('tanistirma_gecerli' in sonuc) {
    if (typeof sonuc.tanistirma_gecerli !== 'boolean') return null;
    parcalar.push(
      sonuc.tanistirma_gecerli ? 'tanıştırma geçerli olsun' : 'tanıştırma geçersiz olsun',
    );
  }
  if ('oran' in sonuc) {
    if (!oranMi(sonuc.oran)) return null;
    parcalar.push(`oran ${yuzdeMetni(sonuc.oran)} olsun`);
  }
  if ('hakedis_dogmasin' in sonuc) {
    if (typeof sonuc.hakedis_dogmasin !== 'boolean') return null;
    if (sonuc.hakedis_dogmasin) parcalar.push('hakediş doğmasın');
  }
  return parcalar.length > 0 ? parcalar.join(' ve ') : null;
}

function kosulluKuralOzeti(
  ayarlar: Record<string, unknown>,
  turAdlari: Record<string, string>,
): string | null {
  const kosul = kosulMetni(ayarlar.kosul, kosulDegiskenleri(turAdlari));
  const sonuc = sonucMetni(ayarlar.sonuc);
  return kosul && sonuc ? `Eğer ${kosul} ${sonuc}.` : null;
}

/**
 * Bloğun bu sürümdeki işini yalın Türkçe yazar. Saf işlevdir.
 * Ayarlar anlaşılmazsa "Bu bloğun ayarları kaydedildi." döner.
 */
export function blokOzetiYaz(
  tur: BlokTuru,
  ayarlar: unknown,
  secenek: OzetSecenekleri = {},
): string {
  const yazici = YAZICILAR[tur] as Yazici | undefined;
  if (!yazici || !nesneMi(ayarlar)) return KAYDEDILDI;
  return yazici(ayarlar, secenek) ?? KAYDEDILDI;
}

// ---------------------------------------------------------------------------
// Değişiklik cümleleri
// ---------------------------------------------------------------------------

type BlokOzu = { tur: string; ayarlar: Record<string, unknown> };

function anahtarli(bloklar: readonly BlokOzu[]): Array<[string, BlokOzu]> {
  const sayac = new Map<string, number>();
  return bloklar.map((b) => {
    const n = (sayac.get(b.tur) ?? 0) + 1;
    sayac.set(b.tur, n);
    return [`${b.tur}#${n}`, b];
  });
}

/** Taslağı yürürlükteki sürümle karşılaştırır. Yürürlükte sürüm yoksa ilk sürümdür. */
export function degisiklikleriYaz(
  onceki: readonly BlokOzu[] | null,
  yeni: readonly BlokOzu[],
): string[] {
  if (onceki === null) return ['İlk sürüm.'];
  const eski = new Map(anahtarli(onceki));
  const simdi = new Map(anahtarli(yeni));
  const cumleler: string[] = [];
  for (const [k, b] of simdi) {
    if (!eski.has(k)) cumleler.push(`${blokAdi(b.tur)} bloğu eklendi.`);
  }
  for (const [k, b] of eski) {
    if (!simdi.has(k)) cumleler.push(`${blokAdi(b.tur)} bloğu çıkarıldı.`);
  }
  for (const [k, b] of simdi) {
    const o = eski.get(k);
    if (o && !esit(o.ayarlar, b.ayarlar)) {
      cumleler.push(`${blokAdi(b.tur)} bloğunun ayarları değişti.`);
    }
  }
  const ortakEski = [...eski.keys()].filter((k) => simdi.has(k));
  const ortakYeni = [...simdi.keys()].filter((k) => eski.has(k));
  if (ortakEski.join('|') !== ortakYeni.join('|')) cumleler.push('Blokların sırası değişti.');
  return cumleler.length > 0 ? cumleler : ['Önceki sürümle aynı.'];
}

// ---------------------------------------------------------------------------
// Bellekteki durum
// ---------------------------------------------------------------------------

let durum: KuralDurumu | null = null;

/** Bellekteki durum. İlk çağrıda tohum veriden kopyalanır. */
export function kuralDurumu(): KuralDurumu {
  durum ??= tohumDurumu();
  return durum;
}

/** Durumu tohum veriye döndürür. Testler her testten sonra çağırır. */
export function kuralDurumunuSifirla(): void {
  durum = null;
}

/** Tür kodundan tür adına. Eklenen türleri de kapsar. */
export function turAdlari(): Record<string, string> {
  return Object.fromEntries(kuralDurumu().turler.map((t) => [t.kod, t.ad]));
}

/** Örnek verideki projeler. */
export const PROJELER: readonly Proje[] = [...new Set(kuralSetleri.map((k) => k.proje))];

type TohumSenaryo = Omit<
  Senaryo,
  'kural_surumu' | 'turler' | 'sirket_toplami' | 'aylar' | 'en_buyuk_degisiklikler' | 'notlar'
>;

function tohumDurumu(): KuralDurumu {
  const hazirTurler = kopya(turler);
  const eklenenTurler: Record<Proje, OrtakTuruKaydi[]> = { istoc: [], segika: [], canli: [] };
  const d: KuralDurumu = {
    get turler() {
      return [...hazirTurler, ...eklenenTurler[ornekProje()]];
    },
    eklenenTurler,
    kurallar: kuralSetleri.map((k) => ({
      proje: k.proje,
      tur: k.tur,
      surum: k.surum,
      durum: k.durum,
      yururluk_tarihi: k.yururluk_tarihi,
      aciklama: k.aciklama,
      degisiklikler: [...k.degisiklikler],
      bloklar: kopya(k.bloklar),
      son_senaryo_no: null,
    })),
    senaryolar: [],
  };
  // Tohum senaryo, aynı projedeki türün taslağıyla çalıştı. Taslağın son senaryosu olur.
  // Tutarlar aynı hesapla zenginleşir. Tohumun satırları, toplamı ve cümlesi korunur.
  for (const s of senaryolar as unknown as TohumSenaryo[]) {
    const taslak = d.kurallar.find(
      (k) => k.proje === s.proje && k.tur === s.tur && k.durum === 'taslak',
    );
    if (taslak) taslak.son_senaryo_no = s.no;
    // Tohum senaryoların projesi örnek projelerden biridir. Tanınmayan kod atlanır.
    const tohumProjesi = ornekProjeMi(s.proje);
    if (!tohumProjesi) continue;
    const hesap = hesapla(d, tohumProjesi, s.tur, taslak?.surum ?? null);
    const satirlar = s.satirlar.map((r) => {
      const kod = hesap.satirlar.find((h) => h.etiket === r.etiket)?.kod;
      return kod === undefined ? { ...r } : { kod, ...r };
    });
    d.senaryolar.push({
      ...kopya(s),
      kural_surumu: taslak?.surum ?? null,
      satirlar,
      turler: hesap.turler,
      sirket_toplami: hesap.sirket_toplami,
      aylar: hesap.aylar,
      en_buyuk_degisiklikler: enBuyukler(satirlar),
      notlar: hesap.notlar,
    });
  }
  return d;
}

export function kuralBul(proje: Proje, tur: string, surum: number): KuralKaydi | undefined {
  return kuralDurumu().kurallar.find(
    (k) => k.proje === proje && k.tur === tur && k.surum === surum,
  );
}

/** Türün projedeki kural sürümleri. Yeni sürüm öncedir. */
export function turunKurallari(proje: Proje, tur: string): Sema<'KuralSetiOzeti'>[] {
  return kuralDurumu()
    .kurallar.filter((k) => k.proje === proje && k.tur === tur)
    .sort((x, y) => y.surum - x.surum)
    .map((k) => ({
      tur: k.tur,
      surum: k.surum,
      durum: k.durum,
      yururluk_tarihi: k.yururluk_tarihi,
      aciklama: k.aciklama,
    }));
}

export function yururluktekiKural(proje: Proje, tur: string): KuralKaydi | undefined {
  return kuralDurumu().kurallar.find(
    (k) => k.proje === proje && k.tur === tur && k.durum === 'yururlukte',
  );
}

/** Sürüm yayınlanamıyorsa ilk nedeni tek cümleyle söyler. Yayınlanabiliyorsa `null` döner. */
export function yayinEngeli(kural: KuralKaydi, rol: Rol): string | null {
  if (rol !== 'sahip') return 'Yalnız işletme sahibi yayınlayabilir.';
  if (kural.durum !== 'taslak') return 'Bu sürüm zaten yayınlandı.';
  if (kural.bloklar.length === 0) return 'Taslağa en az bir blok ekleyin.';
  const takvim = kural.bloklar.find((b) => b.tur === 'odeme-takvimi');
  if (takvim && typeof odemeTakvimiDenetle(takvim.ayarlar) === 'string') {
    return 'Ödeme takviminin ayarları eksik ya da yanlış. Takvimi düzeltip kaydedin.';
  }
  if (kural.yururluk_tarihi === null) return 'Önce yürürlük tarihini seçin.';
  if (kural.yururluk_tarihi <= meta.bugun) return 'Yürürlük tarihi bugünden sonra olmalı.';
  if (kural.son_senaryo_no === null) return 'Yayından önce senaryoyu çalıştırın.';
  // Gerçek sunucuda senaryo arka planda çalışır. Bitmeden yayın yapılmaz.
  const senaryo = kuralDurumu().senaryolar.find((s) => s.no === kural.son_senaryo_no);
  if (senaryo && senaryo.durum !== 'tamamlandi') return 'Senaryo henüz bitmedi. Sonucu bekleyin.';
  return null;
}

// ---------------------------------------------------------------------------
// Kota seviyeleri ve blok tablosu
// ---------------------------------------------------------------------------

const KADEME_BASLIGI: Record<Katki, string> = {
  kapatir: 'Satışı kapatanın seviyeleri',
  tanistir: 'Tanıştıranın seviyeleri',
};

const UYGULAMA_CUMLESI: Record<string, string> = {
  tum_ciroya: 'Ulaşılan oran ayın bütün cirosuna uygulanır.',
  dilim_bazinda: 'Her seviyenin oranı yalnız kendi dilimine uygulanır.',
};

/**
 * Kota bloğunun ayarlarından seviye tablolarını yazar.
 * İlk oran eşik altındaki orandır. Bu yüzden ilk seviyenin eşiği sıfırdır.
 * Ayarlar şemaya uymuyorsa o katkının tablosu yazılmaz.
 */
export function kademeTablolari(
  bloklar: readonly Blok[],
  katkilar?: readonly Katki[],
): Sema<'KademeTablosu'>[] {
  const kota = bloklar.find((b) => b.tur === 'kota');
  if (!kota) return [];
  const a = kota.ayarlar;
  const aciklama =
    (typeof a.uygulama === 'string' ? UYGULAMA_CUMLESI[a.uygulama] : undefined) ??
    UYGULAMA_CUMLESI.tum_ciroya ??
    '';
  const tablolar: Sema<'KademeTablosu'>[] = [];
  for (const k of katkiAnahtarlari(a, katkilar)) {
    const seviye = a[k];
    if (!nesneMi(seviye)) continue;
    const esikler: unknown = seviye.esikler;
    const oranlar: unknown = seviye.oranlar;
    if (!Array.isArray(esikler) || !esikler.every(sayiMi) || !oranListesiMi(oranlar)) continue;
    if (oranlar.length !== esikler.length + 1) continue;
    const sinirlar: number[] = [0, ...(esikler as number[])];
    tablolar.push({
      katki: k,
      baslik: KADEME_BASLIGI[k],
      aciklama,
      satirlar: oranlar.map((oran, i) => ({ seviye: i + 1, esik: sinirlar[i] ?? 0, oran })),
    });
  }
  return tablolar;
}

/** Türün geçerli kuralı: yürürlükteki sürüm, yoksa en yeni sürüm. */
function gecerliKural(proje: Proje, tur: string): KuralKaydi | undefined {
  const turKurallari = kuralDurumu()
    .kurallar.filter((k) => k.proje === proje && k.tur === tur)
    .sort((x, y) => y.surum - x.surum);
  return turKurallari.find((k) => k.durum === 'yururlukte') ?? turKurallari[0];
}

/** Bütün türlerin geçerli kurallarında hangi blokların olduğunu yazar. */
export function kuralMatrisi(proje: Proje): Sema<'KuralMatrisi'> {
  const katalog = blokKatalogu();
  return {
    bloklar: katalog.map((b) => ({ tur: b.tur, ad: b.ad, gorev: b.gorev })),
    turler: kuralDurumu().turler.map((tur) => {
      const kural = gecerliKural(proje, tur.kod);
      const bloklar = kural?.bloklar ?? [];
      return {
        kod: tur.kod,
        ad: tur.ad,
        surum: kural?.surum ?? null,
        surum_durumu: kural?.durum ?? null,
        bloklar: katalog.map((b) => {
          const blok = bloklar.find((x) => x.tur === b.tur);
          return { tur: b.tur, uygulanir: blok !== undefined, aciklama: blok?.aciklama ?? null };
        }),
        kademeler: kademeTablolari(bloklar, tur.katkilar),
      };
    }),
  };
}

/** Sürümün denetlenmiş ödeme takvimi. Blok yoksa ya da ayar yanlışsa boştur. */
function takvimAyari(bloklar: readonly Blok[]): OdemeTakvimiAyari | null {
  const blok = bloklar.find((b) => b.tur === 'odeme-takvimi');
  const ayar = blok ? odemeTakvimiDenetle(blok.ayarlar) : null;
  return typeof ayar === 'string' ? null : ayar;
}

/** Sözleşmedeki kural sürümü. Rol, düzenleme iznini ve yayın engelini belirler. */
export function kuralGorunumu(kural: KuralKaydi, rol: Rol): Sema<'KuralSeti'> {
  const { proje: _proje, ...geri } = kopya(kural);
  void _proje;
  const katkilar = kuralDurumu().turler.find((t) => t.kod === kural.tur)?.katkilar;
  return {
    ...geri,
    kademeler: kademeTablolari(geri.bloklar, katkilar),
    bloklar: geri.bloklar.map((b) => ({ ...b, ayar_semasi: blokSemasi(b.tur) ?? b.ayar_semasi })),
    duzenleyebilir: rol === 'sahip' && kural.durum === 'taslak',
    yayin_engeli: yayinEngeli(kural, rol),
    gecmis: [...(geri.gecmis ?? [])].reverse(),
    odeme_takvimi: takvimAyari(geri.bloklar),
  };
}

// ---------------------------------------------------------------------------
// Senaryo hesabı
// ---------------------------------------------------------------------------

type AyTutarlari = Map<string, number>;

function ekle(harita: AyTutarlari, ay: string, tutar: number): void {
  harita.set(ay, (harita.get(ay) ?? 0) + tutar);
}

function aylaraGrupla<T>(
  liste: readonly T[],
  ortak: (x: T) => string,
  ay: (x: T) => string,
  tutar: (x: T) => number,
): Map<string, AyTutarlari> {
  const dizin = new Map<string, AyTutarlari>();
  for (const x of liste) {
    const h = dizin.get(ortak(x)) ?? new Map<string, number>();
    ekle(h, ay(x), tutar(x));
    dizin.set(ortak(x), h);
  }
  return dizin;
}

type Dizinler = {
  nakit: Map<string, AyTutarlari>;
  odul: Map<string, AyTutarlari>;
  prim: Map<string, AyTutarlari>;
  kadrolu: Map<string, Sema<'KadroluAyi'>[]>;
};

let dizinler: Dizinler | null = null;

function veriDizinleri(): Dizinler {
  if (dizinler) return dizinler;
  const kadroluAylari = new Map<string, Sema<'KadroluAyi'>[]>();
  for (const k of kadrolu) {
    const liste = kadroluAylari.get(k.ortak_kodu) ?? [];
    liste.push(k);
    kadroluAylari.set(k.ortak_kodu, liste);
  }
  dizinler = {
    nakit: aylaraGrupla(
      aylikOzetler.ortaklar,
      (a) => a.ortak_kodu,
      (a) => a.ay,
      (a) => a.toplam_hakedis,
    ),
    odul: aylaraGrupla(
      oduller,
      (o) => o.ortak_kodu,
      (o) => o.tarih.slice(0, 7),
      // Değeri bilinmeyen ödül toplama eklenmez.
      (o) => o.deger ?? 0,
    ),
    prim: aylaraGrupla(
      kadrolu,
      (k) => k.ortak_kodu,
      (k) => k.ay,
      (k) => k.prim,
    ),
    kadrolu: kadroluAylari,
  };
  return dizinler;
}

/** Kayıtlı tutarlar: nakit hakediş, kadrolu primi ya da ücretsiz kullanım değeri. */
function eskiAylar(odemeBicimi: Sema<'OdemeBicimi'>, ortakKodu: string): AyTutarlari {
  const d = veriDizinleri();
  const dizin = { nakit: d.nakit, ucretsiz_kullanim: d.odul, bordro: d.prim }[odemeBicimi];
  return dizin.get(ortakKodu) ?? new Map();
}

type PrimAyari = { kota_carpani: number; prim_orani: number };

/** Kadrolu primini yeni ayarla hesaplar. Üretici betikle aynı yuvarlamadır. */
function yeniPrimAylari(ortakKodu: string, ayar: PrimAyari): AyTutarlari {
  const h: AyTutarlari = new Map();
  for (const k of veriDizinleri().kadrolu.get(ortakKodu) ?? []) {
    ekle(h, k.ay, kurus(Math.max(0, k.ciro - k.maas * ayar.kota_carpani) * ayar.prim_orani));
  }
  return h;
}

function toplamTutar(h: AyTutarlari): number {
  let t = 0;
  for (const v of h.values()) t += v;
  return t;
}

function satir(etiket: string, eski: number, yeni: number, kod?: string): SenaryoSatiri {
  const e = kurus(eski);
  const y = kurus(yeni);
  return {
    ...(kod === undefined ? {} : { kod }),
    etiket,
    eski_tutar: e,
    yeni_tutar: y,
    fark: kurus(y - e),
  };
}

/** Projenin ilk veri ayı. Senaryo dönemi bu aydan bu aya kadardır. */
export function ilkVeriAyi(proje: Proje): string {
  const aylar = aylikOzetler.projeler.filter((p) => p.proje === proje).map((p) => p.ay);
  return aylar.sort()[0] ?? meta.bu_ay;
}

function ayAraligi(ilk: string, son: string): string[] {
  const aylar: string[] = [];
  for (let ay = ilk; ay <= son; ay = ayEkle(ay, 1)) aylar.push(ay);
  return aylar;
}

function enBuyukler(satirlar: readonly SenaryoSatiri[]): SenaryoSatiri[] {
  return satirlar
    .filter((s) => s.fark !== 0)
    .sort((a, b) => Math.abs(b.fark) - Math.abs(a.fark))
    .slice(0, 5);
}

const MOTOR_YOK_NOTLARI = [
  'Örnek veride hesap motoru yoktur.',
  'Örnek sunucu yalnız maaş ve prim ayarlarının etkisini hesaplar.',
  'Bu taslağın öteki ayarları tutarı değiştirmez.',
];
const ODEME_TAKVIMI_NOTU = 'Ödeme takvimi yalnız ödeme gününü değiştirir. Toplam tutar değişmez.';

export type SenaryoHesabi = Pick<
  Senaryo,
  | 'satirlar'
  | 'toplam'
  | 'turler'
  | 'sirket_toplami'
  | 'aylar'
  | 'en_buyuk_degisiklikler'
  | 'notlar'
  | 'donem_baslangic'
  | 'donem_bitis'
>;

type TurHesabi = { satirlar: SenaryoSatiri[]; eskiAylar: AyTutarlari; yeniAylar: AyTutarlari };

function turHesapla(proje: Proje, tur: OrtakTuruKaydi, prim: PrimAyari | null): TurHesabi {
  const eskiToplam: AyTutarlari = new Map();
  const yeniToplam: AyTutarlari = new Map();
  const satirlar = projeOrtaklari(proje)
    .filter((o) => o.tur === tur.kod)
    .map((o) => {
      const eski = eskiAylar(tur.odeme_bicimi, o.kod);
      const yeni = prim ? yeniPrimAylari(o.kod, prim) : eski;
      for (const [ay, t] of eski) ekle(eskiToplam, ay, t);
      for (const [ay, t] of yeni) ekle(yeniToplam, ay, t);
      return satir(o.ad, toplamTutar(eski), toplamTutar(yeni), o.kod);
    });
  return { satirlar, eskiAylar: eskiToplam, yeniAylar: yeniToplam };
}

function primAyari(kural: KuralKaydi | undefined): PrimAyari | null {
  const ayarlar = kural?.bloklar.find((b) => b.tur === 'maas-prim')?.ayarlar;
  if (!nesneMi(ayarlar)) return null;
  const { kota_carpani, prim_orani } = ayarlar;
  if (!sayiMi(kota_carpani) || kota_carpani < 0 || !oranMi(prim_orani)) return null;
  return { kota_carpani, prim_orani };
}

function toplamSatiri(etiket: string, satirlar: readonly SenaryoSatiri[]): SenaryoSatiri {
  return satir(
    etiket,
    satirlar.reduce((t, s) => t + s.eski_tutar, 0),
    satirlar.reduce((t, s) => t + s.yeni_tutar, 0),
  );
}

function hesapla(
  d: KuralDurumu,
  proje: Proje,
  turKodu: string,
  surum: number | null,
): SenaryoHesabi {
  const tur = d.turler.find((t) => t.kod === turKodu);
  if (!tur) throw new Error(`Bilinmeyen ortak türü: ${turKodu}`);
  const kural =
    surum === null
      ? undefined
      : d.kurallar.find((k) => k.proje === proje && k.tur === turKodu && k.surum === surum);
  // Örnek sunucu yalnız kadrolu primini yeniden hesaplar.
  const prim = tur.odeme_bicimi === 'bordro' ? primAyari(kural) : null;

  const denenen = turHesapla(proje, tur, prim);
  const toplam = toplamSatiri('Toplam', denenen.satirlar);
  const turSatirlari = d.turler.map((t) => {
    if (t.kod === turKodu) return { ...toplam, kod: t.kod, etiket: t.ad };
    const eski = toplamSatiri(t.ad, turHesapla(proje, t, null).satirlar).eski_tutar;
    return satir(t.ad, eski, eski, t.kod);
  });
  const ilk = ilkVeriAyi(proje);
  const aylar = ayAraligi(ilk, meta.bu_ay).map((ay) => {
    const s = satir(ay, denenen.eskiAylar.get(ay) ?? 0, denenen.yeniAylar.get(ay) ?? 0);
    return { ay, eski_tutar: s.eski_tutar, yeni_tutar: s.yeni_tutar, fark: s.fark };
  });
  const notlar = prim ? [] : [...MOTOR_YOK_NOTLARI];
  if (kural?.bloklar.some((b) => b.tur === 'odeme-takvimi')) notlar.push(ODEME_TAKVIMI_NOTU);
  return {
    satirlar: denenen.satirlar,
    toplam,
    turler: turSatirlari,
    sirket_toplami: toplamSatiri('Bütün türler', turSatirlari),
    aylar,
    en_buyuk_degisiklikler: enBuyukler(denenen.satirlar),
    notlar,
    donem_baslangic: ilk,
    donem_bitis: meta.bu_ay,
  };
}

/**
 * Taslağı geçmiş veriyle dener.
 * Eski tutar kayıtlı tutardır. Yeni tutar yalnız maaş ve prim bloğu için yeniden hesaplanır.
 */
export function senaryoHesapla(proje: Proje, tur: string, surum: number): SenaryoHesabi {
  return hesapla(kuralDurumu(), proje, tur, surum);
}

// ---------------------------------------------------------------------------
// İşleyiciler
// ---------------------------------------------------------------------------

function surumOku(deger: unknown): number | OrnekYanit {
  const surum = Number(deger);
  if (!Number.isInteger(surum) || surum < 1) {
    return hata(400, 'surum-gecersiz', 'Sürüm numarası 1 ya da daha büyük bir tam sayı olmalı.');
  }
  return surum;
}

const TARIH_DESENI = /^(\d{4})-(\d{2})-(\d{2})$/;

function tarihGecerliMi(x: unknown): x is string | null {
  if (x === null) return true;
  if (typeof x !== 'string') return false;
  const p = TARIH_DESENI.exec(x);
  if (!p) return false;
  const [y, a, g] = [Number(p[1]), Number(p[2]), Number(p[3])];
  const t = new Date(Date.UTC(y, a - 1, g));
  return t.getUTCFullYear() === y && t.getUTCMonth() === a - 1 && t.getUTCDate() === g;
}

type TaslakIstegi = { yururluk_tarihi: string | null; bloklar: BlokOzu[] };

function taslakIsteginiDenetle(govde: unknown): TaslakIstegi | OrnekYanit {
  if (!nesneMi(govde) || !Array.isArray(govde.bloklar)) {
    return hata(400, 'govde-gecersiz', 'Blokları liste olarak gönderin.');
  }
  const tarih = govde.yururluk_tarihi;
  if (!('yururluk_tarihi' in govde) || !tarihGecerliMi(tarih)) {
    return hata(400, 'tarih-gecersiz', 'Yürürlük tarihini 2026-11-30 biçiminde yazın.');
  }
  const bloklar: BlokOzu[] = [];
  for (const b of govde.bloklar as unknown[]) {
    if (!nesneMi(b) || !kuralBloklari.some((k) => k.tur === b.tur)) {
      return hata(400, 'blok-gecersiz', 'Bilinmeyen bir blok türü gönderildi.');
    }
    if (!nesneMi(b.ayarlar)) {
      return hata(400, 'ayar-gecersiz', 'Her bloğun ayarlarını nesne olarak gönderin.');
    }
    if (b.tur === 'kosullu-kural') {
      if (kosulMetni(b.ayarlar.kosul, kosulDegiskenleri(turAdlari())) === null) {
        return hata(
          400,
          'kosul-gecersiz',
          'Koşullu kuralın koşulu eksik. Her koşula bir değer girin.',
        );
      }
      if (!nesneMi(b.ayarlar.sonuc)) {
        return hata(
          400,
          'kosul-gecersiz',
          'Koşullu kuralın sonucu eksik. Koşul doğruysa ne olacağını seçin.',
        );
      }
    }
    if (b.tur === 'odeme-takvimi') {
      if (bloklar.some((x) => x.tur === 'odeme-takvimi')) {
        return hata(400, 'takvim-gecersiz', 'Taslakta yalnız bir ödeme takvimi olabilir.');
      }
      const takvim = odemeTakvimiDenetle(b.ayarlar);
      if (typeof takvim === 'string') return hata(400, 'takvim-gecersiz', takvim);
      bloklar.push({ tur: 'odeme-takvimi', ayarlar: takvim });
      continue;
    }
    bloklar.push({ tur: String(b.tur), ayarlar: kopya(b.ayarlar) });
  }
  return { yururluk_tarihi: tarih, bloklar };
}

function bloklariKur(tur: string, bloklar: readonly BlokOzu[]): Blok[] {
  const katkilar = kuralDurumu().turler.find((t) => t.kod === tur)?.katkilar;
  const adlar = turAdlari();
  return bloklar.map((b, i) => {
    const blokTuru = b.tur as BlokTuru;
    return {
      sira: i + 1,
      tur: blokTuru,
      ad: blokAdi(b.tur),
      aciklama: blokOzetiYaz(blokTuru, b.ayarlar, { katkilar, turAdlari: adlar }),
      ayar_semasi: blokSemasi(b.tur) ?? {},
      ayarlar: b.ayarlar,
    };
  });
}

export const kurallarIsleyicileri: HttpHandler[] = [
  http.get(`${API}/turler/:tur/kurallar/:surum`, ({ params }) => {
    const b = personelBaglami();
    if (b instanceof HttpResponse) return b;
    const surum = surumOku(params.surum);
    if (surum instanceof HttpResponse) return surum;
    const kural = kuralBul(b.proje, String(params.tur), surum);
    if (!kural) return HATALAR.kayitYok();
    return yanit(kuralGorunumu(kural, b.rol) satisfies Sema<'KuralSeti'>);
  }),

  http.put(`${API}/turler/:tur/kurallar/:surum`, async ({ params, request }) => {
    const b = sahipBaglami();
    if (b instanceof HttpResponse) return b;
    const surum = surumOku(params.surum);
    if (surum instanceof HttpResponse) return surum;
    const kural = kuralBul(b.proje, String(params.tur), surum);
    if (!kural) return HATALAR.kayitYok();
    if (kural.durum !== 'taslak') {
      return hata(409, 'onayli-surum', 'Onaylı sürüm değişmez. Yeni taslak açın.');
    }
    const govde = await govdeOku(request);
    const istek = taslakIsteginiDenetle(govde);
    if (istek instanceof HttpResponse) return istek;
    // Kayıt bir asistan taslağından geliyorsa taslağın sürümü denetlenir.
    const taslak = taslakBaginiDenetle(b.proje, nesneMi(govde) ? govde.taslak : undefined, {
      tur: 'kural',
      kod: kural.tur,
      surum: kural.surum,
      iz: kuralIzi(kural),
      ayniMi: (u) => u.tur === 'kural' && kuralIzi(u) === kuralIzi(istek),
    });
    if (hataYanitiMi(taslak)) return taslak;
    const yururlukte = yururluktekiKural(b.proje, kural.tur);
    const onceki = { ...kural };
    kural.yururluk_tarihi = istek.yururluk_tarihi;
    kural.bloklar = bloklariKur(kural.tur, istek.bloklar);
    kural.son_senaryo_no = null;
    kural.degisiklikler = degisiklikleriYaz(yururlukte?.bloklar ?? null, istek.bloklar);
    const farklar = kuralFarklari(onceki, kural, esit);
    if (farklar.length > 0) {
      kural.gecmis = [
        ...(kural.gecmis ?? []),
        kuralIziYaz(b.oturum.kullanici.ad, 'kaydedildi', farklar),
      ];
    }
    taslak?.onaylandi();
    return yanit(kuralGorunumu(kural, b.rol) satisfies Sema<'KuralSeti'>);
  }),

  http.post(`${API}/turler/:tur/kurallar/:surum`, ({ params }) => {
    const b = sahipBaglami();
    if (b instanceof HttpResponse) return b;
    const surum = surumOku(params.surum);
    if (surum instanceof HttpResponse) return surum;
    const kaynak = kuralBul(b.proje, String(params.tur), surum);
    if (!kaynak) return HATALAR.kayitYok();
    const d = kuralDurumu();
    const turKurallari = d.kurallar.filter((k) => k.proje === b.proje && k.tur === kaynak.tur);
    if (turKurallari.some((k) => k.durum === 'taslak')) {
      return hata(409, 'taslak-var', 'Bu türün açık bir taslağı var. Önce o taslağı bitirin.');
    }
    const yeni: KuralKaydi = {
      proje: b.proje,
      tur: kaynak.tur,
      surum: Math.max(...turKurallari.map((k) => k.surum)) + 1,
      durum: 'taslak',
      yururluk_tarihi: null,
      aciklama: `Sürüm ${kaynak.surum} kopyasından açılan taslak.`,
      degisiklikler: ['Henüz değişiklik yok.'],
      bloklar: kopya(kaynak.bloklar),
      son_senaryo_no: null,
      gecmis: [kuralIziYaz(b.oturum.kullanici.ad, 'taslak_acildi')],
    };
    d.kurallar.push(yeni);
    return yanit(kuralGorunumu(yeni, b.rol) satisfies Sema<'KuralSeti'>, 201);
  }),

  http.patch(`${API}/turler/:tur/kurallar/:surum`, async ({ params, request }) => {
    const b = sahipBaglami();
    if (b instanceof HttpResponse) return b;
    const surum = surumOku(params.surum);
    if (surum instanceof HttpResponse) return surum;
    const kural = kuralBul(b.proje, String(params.tur), surum);
    if (!kural) return HATALAR.kayitYok();
    const govde = await govdeOku(request);
    if (!nesneMi(govde) || govde.durum !== 'onayli') {
      return hata(400, 'durum-gecersiz', 'Yayın için durumu "onayli" olarak gönderin.');
    }
    const engel = yayinEngeli(kural, b.rol);
    if (engel !== null) return hata(409, 'yayin-engeli', engel);
    // Yürürlük tarihi her zaman bugünden sonradır. Sürüm o güne kadar onaylı kalır.
    // Gerçek sunucu günü gelen sürümü okurken "yururlukte" gösterir. Örnek API'nin günü sabittir.
    const farklar = kuralFarklari(kural, { ...kural, durum: 'onayli' }, esit);
    kural.durum = 'onayli';
    kural.gecmis = [
      ...(kural.gecmis ?? []),
      kuralIziYaz(b.oturum.kullanici.ad, 'yayinlandi', farklar),
    ];
    return yanit(kuralGorunumu(kural, b.rol) satisfies Sema<'KuralSeti'>);
  }),

  http.get(`${API}/kural-matrisi`, () => {
    const b = personelBaglami();
    if (b instanceof HttpResponse) return b;
    return yanit(kuralMatrisi(b.proje) satisfies Sema<'KuralMatrisi'>);
  }),

  http.get(`${API}/kural-bloklari`, () => {
    const b = personelBaglami();
    if (b instanceof HttpResponse) return b;
    return yanit({ bloklar: blokKatalogu() } satisfies Sema<'KuralBloguKatalogu'>);
  }),
];
