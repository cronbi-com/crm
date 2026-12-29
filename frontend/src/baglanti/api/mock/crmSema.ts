/**
 * CRM formlarının şemaları ve şemayla doğrulama.
 *
 * Gerçek sunucu şemayı kayıt türünün tanımından üretir. Örnek API aynı işi burada yapar.
 * Başlıklar ve yardım metinleri sunucu verisidir. Bu yüzden çeviri dosyasında değildir.
 * Şirketin kendi alanları da şemadadır. Yeni alan için ön yüz kodu değişmez.
 */
import { EN_COK_KART, KARTLAR, KITLELER, URUN_TANITIMLARI } from './crmEpostaVeri';
import { bolgeOku, bolgeyiDuzelt } from './crmBolge';
import { KAYIP_NEDENLERI } from './crmVeri';
import {
  OZEL_ALAN_HEDEF_ADLARI,
  OZEL_ALAN_TUR_ADLARI,
  ROL_ADLARI,
  type OzelAlanHedefi,
  type OzelAlanKaydi,
} from './crmYonetimVeri';
import type { Sema } from './tipler';

export type FormAdi =
  | 'aday'
  | 'firsat'
  | 'firsat-duzenle'
  | 'gorev'
  | 'gorusme'
  | 'donusum'
  | 'kayip'
  | 'teklif'
  | 'kurum-ust'
  | 'ice-aktar'
  | 'eposta'
  | 'eposta-teklif'
  | 'eposta-imza'
  | 'eposta-ayarlari'
  | AyarBolumu
  | 'ozel-alan'
  | 'ozel-alan-duzenle'
  | 'odeme-bildirimi'
  | 'destek-talep'
  | 'destek-talep-duzenle'
  | 'destek-yanit'
  | 'hazir-yanit'
  | 'kullanici-davet'
  | 'urun'
  | 'kurum-duzenle'
  | 'kisi-duzenle'
  | 'kurum'
  | 'kisi'
  | 'ice-aktar-kayit'
  | 'aday-duzenle'
  | 'donusum-kurumsuz';

/** Ayar kaydının bölümleri. Her bölümün kendi ekranı vardır. Bölüm yalnız kendi alanlarını taşır. */
export type AyarBolumu = 'eposta-gonderimi' | 'teklif-kosullari' | 'yardim-kisileri';

const bolumAlaniMi: Record<AyarBolumu, (ad: string) => boolean> = {
  'eposta-gonderimi': (ad) => ad !== 'teklif_kosullari' && !ad.startsWith('yardim_'),
  'teklif-kosullari': (ad) => ad === 'teklif_kosullari',
  'yardim-kisileri': (ad) => ad.startsWith('yardim_'),
};

export function ayarBolumuMu(deger: unknown): deger is AyarBolumu {
  return typeof deger === 'string' && Object.hasOwn(bolumAlaniMi, deger);
}

/** Davetle verilebilen roller. Ortak hesabı ortak kaydından açılır, davetle açılmaz. */
export const DAVET_ROLLERI = ['sahip', 'muhasebe', 'operasyon', 'destek'] as const;

type Alan = Record<string, unknown>;
type Secenek = { kod: string; ad: string };

export type FormSemasi = {
  type: 'object';
  required: string[];
  properties: Record<string, Alan>;
  /** Bu alanlardan en az biri dolu olmalı. Kural sağlanmazsa `mesaj` gösterilir. */
  'x-en-az-biri'?: { alanlar: string[]; mesaj: string };
};

/** Satış temsilcisi alanı. Yalnız yönetim ekibinin formunda vardır. */
function temsilciAlani(
  temsilciler: readonly Secenek[],
  sira: number,
  yardim: string,
): Record<string, Alan> {
  if (temsilciler.length === 0) return {};
  return {
    sahip_kodu: {
      ...secim('Satış temsilcisi', temsilciler, sira),
      'x-arama': true,
      'x-yardim': yardim,
    },
  };
}
export const ILETISIM_EKSIK = 'Telefon ya da e-posta yazın. Biri yeterli.';

function secim(baslik: string, secenekler: readonly Secenek[], sira: number): Alan {
  return {
    type: 'string',
    title: baslik,
    enum: secenekler.map((s) => s.kod),
    'x-etiketler': Object.fromEntries(secenekler.map((s) => [s.kod, s.ad])),
    'x-sira': sira,
  };
}

const TUTAR: Alan = { type: 'number', title: 'Tutar (₺)', minimum: 0 };
const KAPANIS: Alan = {
  type: 'string',
  format: 'date',
  title: 'Beklenen kapanış günü',
  'x-yardim': 'Satışın kapanmasını beklediğiniz günü seçin.',
};
const IHTIYAC: Alan = {
  type: 'string',
  title: 'Müşterinin ihtiyacı',
  maxLength: 300,
  'x-yardim': 'Müşterinin ne istediğini bir cümleyle yazın.',
};

export const TALEP_DURUM_ADLARI: Record<Sema<'CrmTalepDurumu'>, string> = {
  acik: 'Açık',
  yanitlandi: 'Yanıtlandı',
  beklemede: 'Beklemede',
  cozuldu: 'Çözüldü',
  kapali: 'Kapalı',
};
export const TALEP_KATEGORILERI: readonly Secenek[] = [
  { kod: 'satis-oncesi', ad: 'Satış öncesi soru' },
  { kod: 'satis-sonrasi', ad: 'Satış sonrası destek' },
];
export const TALEP_ONCELIKLERI: readonly Secenek[] = [
  { kod: 'dusuk', ad: 'Düşük' },
  { kod: 'orta', ad: 'Orta' },
  { kod: 'yuksek', ad: 'Yüksek' },
  { kod: 'acil', ad: 'Acil' },
];
export const TALEP_TURLERI: readonly Secenek[] = [
  { kod: 'soru', ad: 'Soru' },
  { kod: 'sorun', ad: 'Sorun' },
  { kod: 'istek', ad: 'İstek' },
];

/** Formun şemasını kurar. Tanınmayan form için `null` döner. */
/** E-postanın değiştirilebilen metinleri. Boş alan hazır metinle dolar. */
function epostaMetinAlanlari(ilkSira: number): Record<string, Alan> {
  const yardim = 'Boş bırakırsanız hazır metin yazılır.';
  return {
    konu: {
      type: 'string',
      title: 'Konu satırı',
      maxLength: 120,
      'x-yardim': yardim,
      'x-sira': ilkSira,
    },
    giris: {
      type: 'string',
      format: 'cok-satir',
      title: 'Giriş metni',
      maxLength: 1200,
      'x-yardim': yardim,
      'x-sira': ilkSira + 1,
    },
    kapanis: {
      type: 'string',
      format: 'cok-satir',
      title: 'Kapanış metni',
      maxLength: 1200,
      'x-yardim': yardim,
      'x-sira': ilkSira + 2,
    },
  };
}

function cokluSecim(
  baslik: string,
  secenekler: readonly Secenek[],
  sira: number,
  ek: Alan = {},
): Alan {
  return {
    type: 'array',
    title: baslik,
    items: {
      type: 'string',
      enum: secenekler.map((secenek) => secenek.kod),
      'x-etiketler': Object.fromEntries(secenekler.map((secenek) => [secenek.kod, secenek.ad])),
    },
    'x-sira': sira,
    ...ek,
  };
}

/**
 * Şirketin özel alanlarını form şemasına çevirir. Alanlar temel alanlardan sonra çizilir.
 * Kapalı alan buraya verilmez. Böylece formda görünmez ve doğrulanmaz.
 */
export function ozelAlanSemalari(tanimlar: readonly OzelAlanKaydi[]): {
  required: string[];
  properties: Record<string, Alan>;
} {
  const properties: Record<string, Alan> = {};
  tanimlar.forEach((tanim, sira) => {
    const ortak = { title: tanim.etiket, 'x-sira': 20 + sira };
    switch (tanim.tur) {
      case 'metin':
        properties[tanim.anahtar] = { type: 'string', maxLength: 200, ...ortak };
        break;
      case 'sayi':
        properties[tanim.anahtar] = { type: 'number', minimum: 0, ...ortak };
        break;
      case 'secim':
        properties[tanim.anahtar] = secim(tanim.etiket, tanim.secenekler, 20 + sira);
        break;
      case 'tarih':
        properties[tanim.anahtar] = { type: 'string', format: 'date', ...ortak };
        break;
      case 'evet-hayir':
        properties[tanim.anahtar] = { type: 'boolean', ...ortak };
        break;
    }
  });
  return { required: tanimlar.filter((t) => t.zorunlu).map((t) => t.anahtar), properties };
}

/** Özel alan formunun ortak alanları. Düzenleme formunda tür yoktur. Tür sonradan değişmez. */
function ozelAlanFormu(turIle: boolean): FormSemasi {
  return {
    type: 'object',
    required: turIle ? ['etiket', 'tur'] : ['etiket'],
    properties: {
      etiket: {
        type: 'string',
        title: 'Alanın adı',
        minLength: 1,
        maxLength: 60,
        'x-yardim': 'Bu ad formda yazar. Örneğin: Çalışan sayısı.',
        'x-sira': 1,
      },
      ...(turIle
        ? {
            // Alanın formu ve türü sonradan değişmez. Bu yüzden yalnız ekleme formunda sorulur.
            hedef: {
              ...secim(
                'Alan hangi formda görünsün?',
                Object.entries(OZEL_ALAN_HEDEF_ADLARI).map(([kod, ad]) => ({
                  kod,
                  ad: `${ad} formu`,
                })),
                0,
              ),
              default: 'aday',
            },
            tur: secim(
              'Alanın türü',
              Object.entries(OZEL_ALAN_TUR_ADLARI).map(([kod, ad]) => ({ kod, ad })),
              2,
            ),
          }
        : {}),
      secenekler: {
        type: 'string',
        format: 'cok-satir',
        title: 'Seçenekler',
        maxLength: 1200,
        'x-yardim': 'Yalnız seçim alanında doldurun. Her seçeneği ayrı satıra yazın.',
        'x-sira': 3,
      },
      zorunlu: {
        type: 'boolean',
        title: 'Alanı doldurmak zorunlu olsun',
        default: false,
        'x-sira': 4,
      },
    },
  };
}

type SemaUyarlayicisi = (form: string, sema: FormSemasi) => FormSemasi;
let semaUyarlayicisi: SemaUyarlayicisi | null = null;
/** Başka bir arka uca bağlanan kurulum, o arka uçta yeri olmayan alanları formdan çıkarır. */
export function semaUyarlayicisiAyarla(uyarlayici: SemaUyarlayicisi | null): void {
  semaUyarlayicisi = uyarlayici;
}

/** Formun şemasını kurar. Tanınmayan form için `null` döner. */
export function formSemasi(
  form: string,
  secenekler: Parameters<typeof temelSema>[1],
): FormSemasi | null {
  const sema = temelSema(form, secenekler);
  return sema && semaUyarlayicisi ? semaUyarlayicisi(form, sema) : sema;
}

/** Kurumun adı. Alan serbest metindir. `x-oneri` ekrana var olan kurumları önermesini söyler. */
const KURUM_ADI: Alan = {
  type: 'string',
  title: 'Kurum',
  minLength: 1,
  maxLength: 100,
  'x-oneri': 'kurum',
};

/** Şehir alanını tamamlayan iki isteğe bağlı alan. Öneriler `GET /crm/bolgeler` ucundan gelir. */
function ilceVeMerkez(sira: number): Record<string, Alan> {
  return {
    ilce: { type: 'string', title: 'İlçe', maxLength: 60, 'x-oneri': 'ilce', 'x-sira': sira },
    is_merkezi: {
      type: 'string',
      title: 'İş merkezi',
      maxLength: 80,
      'x-oneri': 'is_merkezi',
      'x-yardim': 'Müşteri bir iş merkezindeyse yazın. Örneğin İSTOÇ ya da PERPA.',
      'x-sira': sira + 0.1,
    },
  };
}

/** Talep ekleme ve düzenleme formunun ortak alanları. */
function talepAlanlari(secenekler: {
  kurumlar: readonly Secenek[];
  kisiler: readonly Secenek[];
  firsatlar?: readonly Secenek[];
  adaylar?: readonly Secenek[];
}): Record<string, Alan> {
  return {
    kategori: secim('Talep hangi konuda?', TALEP_KATEGORILERI, 3),
    oncelik: { ...secim('Öncelik', TALEP_ONCELIKLERI, 4), default: 'orta' },
    tur: secim('Talebin türü', TALEP_TURLERI, 5),
    musteri_eposta: {
      type: 'string',
      format: 'email',
      title: 'Müşterinin e-posta adresi',
      maxLength: 120,
      'x-yardim': 'E-postası olan bir kişi ya da aday seçerseniz boş bırakabilirsiniz.',
      'x-sira': 6,
    },
    kisi_kodu: secim('Bağlı kişi', secenekler.kisiler, 7),
    kurum_kodu: secim('Bağlı kurum', secenekler.kurumlar, 8),
    firsat_kodu: secim('Bağlı fırsat', secenekler.firsatlar ?? [], 9),
    aday_kodu: secim('Bağlı aday', secenekler.adaylar ?? [], 10),
  };
}

/**
 * Talebin değişebilen alanları. Konuyu ve mesajı müşteri yazdı.
 * Yazışma müşterinin adresiyle eşlenir. Bu yüzden üçü de formda yoktur.
 */
function talepDuzenleAlanlari(secenekler: Parameters<typeof talepAlanlari>[0]) {
  const alanlar = talepAlanlari(secenekler);
  return Object.fromEntries(Object.entries(alanlar).filter(([ad]) => ad !== 'musteri_eposta'));
}

/** Aday ekleme ve düzenleme formunun ortak alanları. */
const ADAY_ALANLARI: Record<string, Alan> = {
  ad: { type: 'string', title: 'Ad ve soyad', minLength: 1, maxLength: 100, 'x-sira': 1 },
  kurum_adi: {
    ...KURUM_ADI,
    'x-yardim': 'Kurumu bilmiyorsanız boş bırakabilirsiniz.',
    'x-sira': 2,
  },
  unvan: { type: 'string', title: 'Görevi', maxLength: 100, 'x-sira': 2.5 },
  telefon: {
    type: 'string',
    format: 'telefon',
    title: 'Telefon',
    maxLength: 20,
    pattern: '^[+0-9 ()-]{7,20}$',
    'x-yardim': 'Ülkeyi seçin. Numarayı 555 000 00 00 gibi yazın.',
    'x-sira': 3,
  },
  eposta: { type: 'string', format: 'email', title: 'E-posta', maxLength: 120, 'x-sira': 4 },
  sehir: { type: 'string', title: 'Şehir', maxLength: 60, 'x-oneri': 'sehir', 'x-sira': 4.5 },
  ...ilceVeMerkez(4.6),
  kaynak: secim(
    'Aday nereden geldi?',
    [
      { kod: 'web-formu', ad: 'Web formu' },
      { kod: 'tavsiye', ad: 'Tavsiye' },
      { kod: 'fuar', ad: 'Fuar' },
      { kod: 'telefon', ad: 'Telefon' },
      { kod: 'diger', ad: 'Diğer' },
    ],
    5,
  ),
  ihtiyac: { ...IHTIYAC, title: 'Adayın ihtiyacı', 'x-sira': 7 },
};

function temelSema(
  form: string,
  secenekler: {
    kurumlar: readonly Secenek[];
    kisiler: readonly Secenek[];
    /** Açık özel alanlar. Her form kendi kayıt türünün alanlarını alır. */
    ozelAlanlar?: readonly OzelAlanKaydi[];
    /** Destek talebinin bağlanabileceği fırsatlar ve adaylar. */
    firsatlar?: readonly Secenek[];
    adaylar?: readonly Secenek[];
    /**
     * Kaydın satış temsilcisi olabilecek kişiler. Yalnız personel için doludur.
     * Ortak kendi adına kaydeder, bu yüzden ortağın formunda alan yoktur.
     */
    temsilciler?: readonly Secenek[];
    /** Teklifte seçilebilen açık ürünler. */
    urunler?: readonly Secenek[];
  },
): FormSemasi | null {
  const temsilciler = secenekler.temsilciler ?? [];
  const hedefinAlanlari = (hedef: OzelAlanHedefi) =>
    ozelAlanSemalari(
      (secenekler.ozelAlanlar ?? []).filter(
        // Şirket bu alanları daha önce kendi açmış olabilir. Formda CRM'in kendi alanı kalır.
        (a) =>
          a.hedef === hedef &&
          !((hedef === 'aday' || hedef === 'kurum') && a.anahtar in bolgeOku({})),
      ),
    );
  const ozel = hedefinAlanlari('aday');
  const firsatOzel = hedefinAlanlari('firsat');
  const kurumOzel = hedefinAlanlari('kurum');
  const kisiOzel = hedefinAlanlari('kisi');
  switch (form as FormAdi) {
    case 'destek-talep':
      return {
        type: 'object',
        required: ['konu', 'aciklama', 'kategori'],
        properties: {
          konu: {
            type: 'string',
            title: 'Talebin konusu',
            minLength: 1,
            maxLength: 140,
            'x-sira': 1,
          },
          aciklama: {
            type: 'string',
            format: 'cok-satir',
            title: 'Müşteri ne istiyor?',
            minLength: 1,
            maxLength: 4000,
            'x-yardim': 'Müşterinin sorusunu ya da sorununu yazın.',
            'x-sira': 2,
          },
          ...talepAlanlari(secenekler),
        },
      };
    case 'destek-talep-duzenle':
      return {
        type: 'object',
        required: ['kategori'],
        properties: talepDuzenleAlanlari(secenekler),
      };
    case 'destek-yanit':
      return {
        type: 'object',
        required: ['tur', 'metin'],
        properties: {
          tur: {
            ...secim(
              'Ne yazıyorsunuz?',
              [
                { kod: 'yanit', ad: 'Müşteriye yanıt' },
                { kod: 'ic-not', ad: 'İç not' },
              ],
              1,
            ),
            default: 'yanit',
            'x-yardim': 'Yanıt müşteriye e-postayla gider. İç notu yalnız ekip görür.',
          },
          metin: {
            type: 'string',
            format: 'cok-satir',
            title: 'Metin',
            minLength: 1,
            maxLength: 5000,
            'x-sira': 2,
          },
        },
      };
    case 'hazir-yanit':
      return {
        type: 'object',
        required: ['baslik', 'icerik'],
        properties: {
          baslik: { type: 'string', title: 'Başlık', minLength: 1, maxLength: 80, 'x-sira': 1 },
          icerik: {
            type: 'string',
            format: 'cok-satir',
            title: 'Yanıtın metni',
            minLength: 1,
            maxLength: 2000,
            'x-yardim':
              'Şu yer tutucuları yazabilirsiniz: {musteri_adi}, {talep_kodu}, {sorumlu_adi}. Sunucu bunları talebe göre doldurur.',
            'x-sira': 2,
          },
          kategori: {
            ...secim('Hangi konuda kullanılır?', TALEP_KATEGORILERI, 3),
            'x-yardim': 'Boş bırakırsanız her konuda kullanılır.',
          },
        },
      };
    case 'kullanici-davet':
      return {
        type: 'object',
        required: ['ad', 'eposta', 'rol'],
        properties: {
          ad: {
            type: 'string',
            title: 'Adı ve soyadı',
            minLength: 1,
            maxLength: 80,
            'x-sira': 1,
          },
          eposta: {
            type: 'string',
            format: 'email',
            title: 'E-posta adresi',
            maxLength: 120,
            'x-yardim': 'Davet bu adrese gider.',
            'x-sira': 2,
          },
          rol: {
            ...secim(
              'Rolü',
              DAVET_ROLLERI.map((rol) => ({ kod: rol, ad: ROL_ADLARI[rol] })),
              3,
            ),
            'x-yardim':
              'Rol, kullanıcının ne yapabileceğini belirler. Rolü sonra değiştirebilirsiniz.',
          },
        },
      };
    case 'odeme-bildirimi':
      return {
        type: 'object',
        required: ['odeme_tarihi', 'tutar', 'dekont_no'],
        properties: {
          odeme_tarihi: {
            type: 'string',
            format: 'date',
            title: 'Ödeme günü',
            'x-yardim': 'Havaleyi ya da EFT işlemini yaptığınız günü seçin.',
            'x-sira': 1,
          },
          tutar: { type: 'number', title: 'Ödediğiniz tutar (₺)', minimum: 1, 'x-sira': 2 },
          dekont_no: {
            type: 'string',
            title: 'Dekont numarası',
            minLength: 1,
            maxLength: 40,
            'x-yardim': 'Numara bankanın verdiği dekontta yazar.',
            'x-sira': 3,
          },
          aciklama: {
            type: 'string',
            format: 'cok-satir',
            title: 'Notunuz',
            maxLength: 300,
            'x-sira': 4,
          },
        },
      };
    case 'urun':
      return {
        type: 'object',
        required: ['ad', 'birim_fiyat', 'kdv_yuzdesi'],
        properties: {
          ad: { type: 'string', title: 'Ürünün adı', minLength: 1, maxLength: 100, 'x-sira': 1 },
          birim_fiyat: {
            type: 'number',
            title: 'Birim fiyat (₺)',
            minimum: 0,
            'x-yardim': 'Fiyatı KDV eklemeden yazın.',
            'x-sira': 2,
          },
          kdv_yuzdesi: {
            type: 'number',
            title: 'KDV yüzdesi',
            minimum: 0,
            maximum: 100,
            default: 20,
            'x-sira': 3,
          },
          ozellikler: {
            type: 'string',
            format: 'cok-satir',
            title: 'Özellikler',
            maxLength: 4000,
            'x-yardim':
              'Her özelliği ayrı satıra yazın. Özellikler teklifte ürün adının altında yazar.',
            'x-sira': 4,
          },
        },
      };
    case 'ozel-alan':
      return ozelAlanFormu(true);
    case 'ozel-alan-duzenle':
      return ozelAlanFormu(false);
    case 'aday':
      return {
        type: 'object',
        required: [
          'ad',
          'kaynak',
          ...(temsilciler.length > 0 ? ['sahip_kodu'] : []),
          ...ozel.required,
        ],
        'x-en-az-biri': { alanlar: ['telefon', 'eposta'], mesaj: ILETISIM_EKSIK },
        properties: {
          ...ADAY_ALANLARI,
          // Kaydı giren kişi ile satışı getiren kişi farklı olabilir. Hakediş bu alana göre yazılır.
          ...(temsilciler.length > 0
            ? {
                sahip_kodu: {
                  ...secim('Satış temsilcisi', temsilciler, 6),
                  'x-arama': true,
                  'x-yardim':
                    'Adayı getiren kişiyi seçin. Müşteri satın alırsa hakediş bu kişiye yazılır.',
                },
              }
            : {}),
          ...ozel.properties,
        },
      };
    case 'aday-duzenle':
      // Satış temsilcisi ve durum kendi yoluyla değişir. Bu yüzden formda yoktur.
      return {
        type: 'object',
        required: ['ad', 'kaynak', ...ozel.required],
        properties: { ...ADAY_ALANLARI, ...ozel.properties },
      };
    case 'firsat':
      return {
        type: 'object',
        required: ['ad', 'kurum_kodu', 'tutar', ...firsatOzel.required],
        properties: {
          ad: { type: 'string', title: 'Fırsatın adı', minLength: 1, maxLength: 120, 'x-sira': 1 },
          kurum_kodu: secim('Kurum', secenekler.kurumlar, 2),
          kisi_kodu: secim('Görüşülen kişi', secenekler.kisiler, 3),
          tutar: { ...TUTAR, 'x-sira': 4 },
          beklenen_kapanis: { ...KAPANIS, 'x-sira': 5 },
          ihtiyac: { ...IHTIYAC, 'x-sira': 6 },
          ...(temsilciler.length > 0
            ? {
                sahip_kodu: {
                  ...secim('Satış temsilcisi', temsilciler, 7),
                  'x-arama': true,
                  'x-yardim':
                    'Satış kapanırsa hakediş bu kişiye yazılır. Seçmezseniz kurumun satış temsilcisi yazılır.',
                },
              }
            : {}),
          ...firsatOzel.properties,
        },
      };
    case 'firsat-duzenle':
      // Aşama ve satış temsilcisi kendi yoluyla değişir. Kurumsuz eski fırsat da düzenlenebilir.
      return {
        type: 'object',
        required: ['ad', 'tutar', ...firsatOzel.required],
        properties: {
          ad: { type: 'string', title: 'Fırsatın adı', minLength: 1, maxLength: 120, 'x-sira': 1 },
          kurum_kodu: secim('Kurum', secenekler.kurumlar, 2),
          kisi_kodu: secim('Görüşülen kişi', secenekler.kisiler, 3),
          tutar: { ...TUTAR, 'x-sira': 4 },
          beklenen_kapanis: { ...KAPANIS, 'x-sira': 5 },
          ihtiyac: { ...IHTIYAC, 'x-sira': 6 },
          ...firsatOzel.properties,
        },
      };
    case 'kurum':
    case 'kurum-duzenle': {
      // Yeni kurumun formunda satış temsilcisi de vardır. Düzenleme formu temsilciyi değiştirmez.
      const temsilci =
        form === 'kurum' ? temsilciAlani(temsilciler, 4, 'Kurumla ilgilenecek kişiyi seçin.') : {};
      return {
        type: 'object',
        required: ['ad', 'sektor', 'sehir', ...Object.keys(temsilci), ...kurumOzel.required],
        properties: {
          ad: { type: 'string', title: 'Kurumun adı', minLength: 1, maxLength: 120, 'x-sira': 1 },
          sektor: { type: 'string', title: 'Sektör', minLength: 1, maxLength: 60, 'x-sira': 2 },
          sehir: {
            type: 'string',
            title: 'Şehir',
            minLength: 1,
            maxLength: 60,
            'x-oneri': 'sehir',
            'x-sira': 3,
          },
          ...ilceVeMerkez(3.1),
          ...temsilci,
          ...kurumOzel.properties,
        },
      };
    }
    case 'kisi':
    case 'kisi-duzenle': {
      const temsilci =
        form === 'kisi' ? temsilciAlani(temsilciler, 6, 'Kişiyle ilgilenecek kişiyi seçin.') : {};
      return {
        type: 'object',
        required: ['ad', ...Object.keys(temsilci), ...kisiOzel.required],
        properties: {
          ad: { type: 'string', title: 'Ad ve soyad', minLength: 1, maxLength: 100, 'x-sira': 1 },
          unvan: { type: 'string', title: 'Kurumdaki görevi', maxLength: 100, 'x-sira': 2 },
          telefon: {
            type: 'string',
            format: 'telefon',
            title: 'Telefon',
            maxLength: 20,
            pattern: '^[+0-9 ()-]{7,20}$',
            'x-yardim': 'Ülkeyi seçin. Numarayı 555 000 00 00 gibi yazın.',
            'x-sira': 3,
          },
          eposta: {
            type: 'string',
            format: 'email',
            title: 'E-posta',
            maxLength: 120,
            'x-sira': 4,
          },
          kurum_kodu: {
            ...secim('Kurum', secenekler.kurumlar, 1.5),
            'x-arama': true,
            'x-yardim': 'Kişinin çalıştığı kurumu seçin. Kurum yoksa boş bırakın.',
          },
          ...temsilci,
          ...kisiOzel.properties,
        },
      };
    }
    case 'gorev':
      return {
        type: 'object',
        required: ['baslik', 'bitis_tarihi'],
        properties: {
          baslik: {
            type: 'string',
            title: 'Görev',
            minLength: 1,
            maxLength: 200,
            'x-yardim': 'Görevi bir cümleyle yazın. Örneğin teklifi gönderin.',
            'x-sira': 1,
          },
          bitis_tarihi: { type: 'string', format: 'date', title: 'Görevin günü', 'x-sira': 2 },
          hatirlatma: {
            type: 'boolean',
            title: 'Görev gününde hatırlatılsın',
            default: true,
            'x-sira': 3,
          },
        },
      };
    case 'gorusme':
      return {
        type: 'object',
        required: ['tur', 'ozet'],
        properties: {
          tur: {
            ...secim(
              'Nasıl görüştünüz?',
              [
                { kod: 'arama', ad: 'Telefon' },
                { kod: 'toplanti', ad: 'Toplantı' },
                { kod: 'eposta', ad: 'E-posta' },
                { kod: 'ziyaret', ad: 'Ziyaret' },
              ],
              1,
            ),
            default: 'arama',
          },
          ozet: {
            type: 'string',
            title: 'Görüşmede ne oldu?',
            minLength: 1,
            maxLength: 500,
            'x-yardim': 'Sonucu bir iki cümleyle yazın.',
            'x-sira': 2,
          },
        },
      };
    case 'donusum':
    case 'donusum-kurumsuz':
      return {
        type: 'object',
        required: ['firsat_adi', ...(form === 'donusum' ? [] : ['kurum_adi']), 'tutar'],
        properties: {
          firsat_adi: {
            type: 'string',
            title: 'Fırsatın adı',
            minLength: 1,
            maxLength: 120,
            'x-sira': 1,
          },
          ...(form === 'donusum'
            ? {}
            : {
                kurum_adi: {
                  ...KURUM_ADI,
                  'x-yardim': 'Fırsat bu kuruma bağlanır.',
                  'x-sira': 1.5,
                },
              }),
          tutar: { ...TUTAR, 'x-sira': 2 },
          beklenen_kapanis: { ...KAPANIS, 'x-sira': 3 },
        },
      };
    case 'kayip':
      return {
        type: 'object',
        required: ['kayip_nedeni'],
        properties: { kayip_nedeni: secim('Fırsat neden kaybedildi?', KAYIP_NEDENLERI, 1) },
      };
    case 'teklif':
      return {
        type: 'object',
        required: ['para_birimi', 'kalemler'],
        properties: {
          para_birimi: {
            ...secim(
              'Para birimi',
              [
                { kod: 'TRY', ad: 'Türk lirası' },
                { kod: 'USD', ad: 'ABD doları' },
                { kod: 'EUR', ad: 'Avro' },
              ],
              1,
            ),
            default: 'TRY',
          },
          gecerlilik_tarihi: {
            type: 'string',
            format: 'date',
            title: 'Teklif hangi güne kadar geçerli?',
            'x-sira': 2,
          },
          sunum: {
            ...secim(
              'Fiyat nasıl gösterilsin?',
              [
                { kod: 'toplam', ad: 'Tek toplam' },
                { kod: 'secenek', ad: 'Paket seçenekleri' },
              ],
              3,
            ),
            default: 'toplam',
            'x-yardim':
              '“Tek toplam” kalemleri toplar. “Paket seçenekleri” her kalemi ayrı paket yapar. Müşteri paketlerden birini seçer.',
          },
          kalemler: {
            type: 'array',
            title: 'Kalemler',
            'x-paket-adi': { alan: 'sunum', deger: 'secenek', baslik: 'Paketler' },
            minItems: 1,
            'x-sira': 4,
            items: {
              type: 'object',
              required: ['urun_kodu', 'miktar'],
              properties: {
                urun_kodu: secim('Ürün', secenekler.urunler ?? [], 1),
                miktar: { type: 'integer', title: 'Miktar', minimum: 1, default: 1, 'x-sira': 2 },
                kapsam: {
                  type: 'string',
                  title: 'Kapsam',
                  maxLength: 80,
                  'x-yardim':
                    'Fiyatın neyi kapsadığını kısaca yazın. Örneğin: Aylık, 100 kullanıcı. Bu yazı fiyatı değiştirmez. Başka çalışan sayısı için yöneticiniz fiyatı ürün listesinde değiştirir.',
                  'x-sira': 3,
                },
                iskonto_yuzdesi: {
                  type: 'number',
                  title: 'İskonto yüzdesi',
                  minimum: 0,
                  maximum: 100,
                  default: 0,
                  'x-sira': 4,
                },
              },
            },
          },
          kapak_yazisi: {
            type: 'string',
            format: 'cok-satir',
            title: 'Kapak yazısı',
            maxLength: 600,
            'x-yardim':
              'En çok 5 paragraf ve 600 karakter yazın. Boş bırakırsanız belgede ortak giriş yazısı görünür. Yazı “Sayın Yetkili,” diye başlayabilir. Belge müşterinin adını biliyorsa onun yerine adı yazar.',
            'x-sira': 5,
          },
          kosullar: {
            type: 'string',
            format: 'cok-satir',
            title: 'Bu teklifin koşulları',
            maxLength: 1000,
            'x-yardim':
              'Her koşulu ayrı satıra yazın. Boş bırakırsanız ayarlardaki ortak koşullar kullanılır.',
            'x-sira': 6,
          },
        },
      };
    case 'ice-aktar-kayit':
      // Kişi ve kurum içe aktarma formu. Ortak kendi adına ekler, bu yüzden ortağın formu boştur.
      return {
        type: 'object',
        required: temsilciler.length > 0 ? ['sahip_kodu'] : [],
        properties:
          temsilciler.length > 0
            ? {
                sahip_kodu: {
                  ...secim('Satış temsilcisi', temsilciler, 1),
                  'x-arama': true,
                  'x-yardim': 'Bu kayıtların satış temsilcisini seçin. Kayıtları bu kişi görür.',
                },
              }
            : {},
      };
    case 'ice-aktar':
      return {
        type: 'object',
        required: ['kaynak', ...(temsilciler.length > 0 ? ['sahip_kodu'] : [])],
        properties: {
          kaynak: secim(
            'Bu adaylar nereden geldi?',
            [
              { kod: 'web-formu', ad: 'Web formu' },
              { kod: 'tavsiye', ad: 'Tavsiye' },
              { kod: 'fuar', ad: 'Fuar' },
              { kod: 'telefon', ad: 'Telefon' },
              { kod: 'diger', ad: 'Diğer' },
            ],
            1,
          ),
          ...(temsilciler.length > 0
            ? {
                sahip_kodu: {
                  ...secim('Satış temsilcisi', temsilciler, 2),
                  'x-arama': true,
                  'x-yardim':
                    'Bu adayları getiren kişiyi seçin. Müşteri satın alırsa hakediş bu kişiye yazılır.',
                },
              }
            : {}),
        },
      };
    case 'kurum-ust':
      return {
        type: 'object',
        required: [],
        properties: {
          ust_kurum_kodu: {
            ...secim('Bu kurum hangi kuruma bağlı?', secenekler.kurumlar, 1),
            'x-yardim': 'Boş bırakırsanız kurum hiçbir kuruma bağlı olmaz.',
          },
        },
      };
    case 'eposta':
      return {
        type: 'object',
        required: ['kitle'],
        properties: {
          kitle: {
            ...secim(
              'Kime yazıyorsunuz?',
              KITLELER.map((k) => ({ kod: k.kod, ad: k.ad })),
              1,
            ),
            default: KITLELER[0]?.kod,
          },
          talep: {
            type: 'boolean',
            title: 'Alıcı önce bilgi istedi mi?',
            default: false,
            'x-sira': 2,
          },
          kartlar: cokluSecim(
            'Değer kartları',
            KARTLAR.map((k) => ({ kod: k.kod, ad: k.baslik })),
            6,
            {
              maxItems: EN_COK_KART,
              'x-yardim': `En çok ${EN_COK_KART} kart seçin. Boş bırakırsanız kitlenin kartları eklenir.`,
            },
          ),
          urunler: cokluSecim(
            'Ürün tanıtımı',
            URUN_TANITIMLARI.map((u) => ({ kod: u.kod, ad: u.ad })),
            7,
            { 'x-yardim': 'Boş bırakırsanız kitlenin ürünleri eklenir.' },
          ),
        },
      };
    case 'eposta-imza':
      return {
        type: 'object',
        required: [],
        properties: {
          ad: { type: 'string', title: 'Adınız ve soyadınız', maxLength: 80, 'x-sira': 0 },
          unvan: {
            type: 'string',
            title: 'Unvanınız',
            maxLength: 80,
            'x-yardim': 'Örneğin: Satış danışmanı',
            'x-sira': 1,
          },
          telefon: {
            type: 'string',
            title: 'Telefonunuz',
            maxLength: 40,
            'x-yardim': 'Örneğin: 0 (532) 000 00 00',
            'x-sira': 2,
          },
          eposta: {
            type: 'string',
            format: 'email',
            title: 'İmzada görünen e-posta adresiniz',
            maxLength: 120,
            'x-sira': 3,
          },
        },
      };
    case 'eposta-teklif':
      return { type: 'object', required: [], properties: epostaMetinAlanlari(1) };
    case 'eposta-ayarlari':
      return {
        type: 'object',
        required: ['gonderim_yolu', 'gonderen_adi', 'gonderen_adresi'],
        properties: {
          gonderim_yolu: {
            ...secim(
              'E-posta hangi yoldan gönderilsin?',
              [
                { kod: 'frappe-hesabi', ad: 'Kayıtlı e-posta hesabıyla' },
                { kod: 'mailgun-api', ad: 'Doğrudan Mailgun ile' },
              ],
              1,
            ),
            default: 'frappe-hesabi',
          },
          eposta_hesabi: {
            type: 'string',
            title: 'Kayıtlı e-posta hesabının adı',
            maxLength: 140,
            'x-yardim': 'Örneğin: Mailgun. Bu hesabı sistem yöneticiniz önceden kaydeder.',
            'x-sira': 2,
          },
          gonderen_adi: { type: 'string', title: 'Gönderen adı', 'x-sira': 3, maxLength: 80 },
          gonderen_adresi: {
            type: 'string',
            title: 'Gönderen e-posta adresi',
            'x-sira': 4,
            format: 'email',
          },
          gonderen_kisi: {
            ...secim(
              'E-posta kimin adresinden gitsin?',
              [
                { kod: 'kullanici', ad: 'Oturum açan kullanıcının adresinden' },
                { kod: 'sabit', ad: 'Her zaman gönderen adresinden' },
              ],
              4.5,
            ),
            default: 'kullanici',
            'x-yardim':
              'Kullanıcının adresi gönderen alan adında değilse e-posta gönderen adresinden gider. Yanıt yine kullanıcıya döner.',
          },
          yanit_adresi: {
            type: 'string',
            title: 'Yanıtların gideceği adres',
            'x-sira': 5,
            format: 'email',
          },
          api_tabani: {
            ...secim(
              'Mailgun hesabınız hangi bölgede?',
              [
                { kod: 'https://api.mailgun.net', ad: 'ABD bölgesi' },
                { kod: 'https://api.eu.mailgun.net', ad: 'Avrupa bölgesi' },
              ],
              6,
            ),
            default: 'https://api.mailgun.net',
          },
          alan_adi: {
            type: 'string',
            title: 'Mailgun alan adı',
            maxLength: 120,
            pattern: '^[a-z0-9.-]+$',
            'x-yardim': 'Örneğin: mg.firmaniz.com',
            'x-sira': 7,
          },
          api_anahtari: {
            type: 'string',
            format: 'password',
            title: 'Mailgun gönderim anahtarı',
            maxLength: 200,
            'x-yardim': 'Boş bırakırsanız kayıtlı anahtar değişmez. Anahtar bir daha gösterilmez.',
            'x-sira': 8,
          },
          webhook_anahtari: {
            type: 'string',
            format: 'password',
            title: 'Mailgun bildirim anahtarı',
            maxLength: 200,
            'x-yardim':
              'Mailgun teslim sonucunu bu anahtarla bildirir. Boş bırakırsanız kayıtlı anahtar değişmez.',
            'x-sira': 9,
          },
          imza_unvani: { type: 'string', title: 'İmzadaki unvan', 'x-sira': 10, maxLength: 80 },
          imza_telefonu: { type: 'string', title: 'İmzadaki telefon', 'x-sira': 11, maxLength: 40 },
          firma_adi: { type: 'string', title: 'Firma adı', 'x-sira': 12, maxLength: 120 },
          firma_adresi: {
            type: 'string',
            title: 'Firma adresi',
            'x-sira': 13,
            format: 'cok-satir',
            maxLength: 400,
          },
          firma_telefonu: { type: 'string', title: 'Firma telefonu', 'x-sira': 14, maxLength: 40 },
          firma_sitesi: { type: 'string', title: 'Firma sitesi', 'x-sira': 15, format: 'uri' },
          posta_sunuculari: {
            type: 'string',
            format: 'cok-satir',
            title: 'Şirket posta sunucuları',
            maxLength: 2000,
            'x-yardim':
              'Her satıra bir alan adı ve posta sunucusu yazın. Örneğin: ornek.com = mail.ornek.com',
            'x-sira': 15.5,
          },
          teklif_kosullari: {
            type: 'string',
            format: 'cok-satir',
            title: 'Teklif koşulları',
            maxLength: 1000,
            'x-yardim': 'Her koşulu ayrı satıra yazın. Koşullar teklif belgesinde madde olur.',
            'x-sira': 16,
          },
          // Yardım ekranının üç iletişim kişisi. Ortaklar bu adresleri Yardım ekranında görür.
          yardim_muhasebe_adi: {
            type: 'string',
            title: 'Yardım ekranında muhasebe kişisinin adı',
            maxLength: 80,
            'x-yardim':
              'Ortaklar bu kişileri Yardım ekranında görür. Adresi boş bırakırsanız ekran adresin girilmediğini söyler.',
            'x-sira': 17,
          },
          yardim_muhasebe_eposta: {
            type: 'string',
            title: 'Yardım ekranında muhasebe e-posta adresi',
            format: 'email',
            'x-sira': 18,
          },
          yardim_operasyon_adi: {
            type: 'string',
            title: 'Yardım ekranında operasyon kişisinin adı',
            maxLength: 80,
            'x-sira': 19,
          },
          yardim_operasyon_eposta: {
            type: 'string',
            title: 'Yardım ekranında operasyon e-posta adresi',
            format: 'email',
            'x-sira': 20,
          },
          yardim_sahip_adi: {
            type: 'string',
            title: 'Yardım ekranında işletme sahibinin adı',
            maxLength: 80,
            'x-sira': 21,
          },
          yardim_sahip_eposta: {
            type: 'string',
            title: 'Yardım ekranında işletme sahibinin e-posta adresi',
            format: 'email',
            'x-sira': 22,
          },
        },
      };
    case 'eposta-gonderimi':
    case 'teklif-kosullari':
    case 'yardim-kisileri': {
      const butun = formSemasi('eposta-ayarlari', secenekler);
      if (!butun) return null;
      const properties = Object.fromEntries(
        Object.entries(butun.properties).filter(([ad]) => bolumAlaniMi[form as AyarBolumu](ad)),
      );
      return { ...butun, required: butun.required.filter((ad) => ad in properties), properties };
    }
    default:
      return null;
  }
}

export type DogrulamaSonucu =
  { gecerli: true; alanlar: Record<string, unknown> } | { gecerli: false; mesaj: string };

const TARIH = /^\d{4}-\d{2}-\d{2}$/;
const EPOSTA = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Değerleri şemayla doğrular. Şemada olmayan alanı atar. Boş metni yok sayar.
 * Hata cümlesi alanın başlığıyla kurulur. Böylece kullanıcı hangi alanı düzelteceğini bilir.
 */
export function semaylaDogrula(
  sema: FormSemasi | null,
  gelen: Record<string, unknown>,
): DogrulamaSonucu {
  if (!sema) return { gecerli: false, mesaj: 'Bu form tanınmıyor.' };
  const alanlar: Record<string, unknown> = {};
  for (const [ad, tanim] of Object.entries(sema.properties)) {
    const baslik = String(tanim.title ?? ad);
    let deger = gelen[ad];
    if (typeof deger === 'string') deger = deger.trim();
    if (deger === undefined || deger === null || deger === '') {
      if (sema.required.includes(ad))
        return { gecerli: false, mesaj: `${baslik} alanını doldurun.` };
      continue;
    }
    const hatali = { gecerli: false as const, mesaj: `${baslik} alanını düzeltin.` };
    if (tanim.type === 'string') {
      if (typeof deger !== 'string') return hatali;
      if (typeof tanim.maxLength === 'number' && deger.length > tanim.maxLength) return hatali;
      if (Array.isArray(tanim.enum) && !tanim.enum.includes(deger)) return hatali;
      if (tanim.format === 'date' && !TARIH.test(deger)) return hatali;
      if (tanim.format === 'email' && !EPOSTA.test(deger)) return hatali;
      if (typeof tanim.pattern === 'string' && !new RegExp(tanim.pattern).test(deger))
        return hatali;
    } else if (tanim.type === 'number' || tanim.type === 'integer') {
      if (typeof deger !== 'number' || !Number.isFinite(deger)) return hatali;
      if (tanim.type === 'integer' && !Number.isInteger(deger)) return hatali;
      if (typeof tanim.minimum === 'number' && deger < tanim.minimum) return hatali;
      if (typeof tanim.maximum === 'number' && deger > tanim.maximum) return hatali;
    } else if (tanim.type === 'boolean' && typeof deger !== 'boolean') {
      return hatali;
    }
    alanlar[ad] = deger;
  }
  const biri = sema['x-en-az-biri'];
  if (biri && !biri.alanlar.some((ad) => ad in alanlar)) {
    return { gecerli: false, mesaj: biri.mesaj };
  }
  if ('ilce' in sema.properties && 'sehir' in sema.properties) {
    const sonuc = bolgeyiDuzelt(alanlar);
    if ('mesaj' in sonuc) return { gecerli: false, mesaj: sonuc.mesaj };
    for (const [ad, deger] of Object.entries(sonuc.yer)) if (deger) alanlar[ad] = deger;
  }
  return { gecerli: true, alanlar };
}
