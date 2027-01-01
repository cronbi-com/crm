/**
 * Altı CRM listesinin alanları: hangi sütun var, türü ne, seçenekleri neler.
 * Tablo sunucudaki `crm/liste_alanlari.py` dosyasıyla aynıdır.
 * Sorumlu ve şehir gibi değişen seçenekler kullanıcının gördüğü satırlardan toplanır.
 */
import { trSirala, type AlanTuru, type ListeAdi, type ListeAlani } from '../crmListeIslemleri';
import { adimlar, grupBul, katalog } from './durumGruplari';
import { ornekProje } from './oturumDurumu';
import { ozetle } from './crmListeOzeti';
import {
  secimDegerleri,
  kosulOku,
  SuzgecGecersiz,
  suzVeSirala,
  type Satir,
} from './crmListeSuzgeci';
import { TALEP_DURUM_ADLARI, TALEP_KATEGORILERI, TALEP_ONCELIKLERI } from './crmSema';
import {
  ADAY_DURUM_ADLARI,
  ASAMALAR,
  KAYIP_NEDENLERI,
  KAYNAK_ADLARI,
  type OzelDegerler,
} from './crmVeri';
import { OZEL_ALAN_HEDEF_ADLARI, type OzelAlanKaydi } from './crmYonetimVeri';
import { meta } from './veri';
import { hata, type OrnekYanit } from './yardimci';

type Secenek = ListeAlani['secenekler'][number];
/** Seçenekleri satırlardan toplanan alan. */
const SATIRDAN = 'satirdan';
/** Seçenekleri projenin durum listesinden gelen alan. */
const GRUPTAN = 'gruptan';
const OZEL = 'ozel.';
const BELIRTILMEDI = 'Belirtilmedi';
/** Bu alanların seçeneği, görüldüğü şehirleri de taşır. */
const SEHRE_BAGLI = new Set(['ilce', 'is_merkezi']);

const secenekler = (adlar: Readonly<Record<string, string>>): Secenek[] =>
  Object.entries(adlar).map(([kod, ad]) => ({ kod, ad }));

type Tanim = readonly [
  alan: string,
  ad: string,
  tur: AlanTuru,
  secenekler: readonly Secenek[] | typeof SATIRDAN | typeof GRUPTAN | null,
  varsayilan: boolean,
];

/** Bölgenin üç alanı. Fırsat ve kişi bölgesini kurumundan alır. */
const BOLGE: readonly Tanim[] = [
  ['sehir', 'Şehir', 'secim', SATIRDAN, false],
  ['ilce', 'İlçe', 'secim', SATIRDAN, false],
  ['is_merkezi', 'İş merkezi', 'secim', SATIRDAN, false],
];

const SEGMENTLER: readonly Tanim[] = [
  ['taraf', 'Alıcı ya da satıcı', 'secim', secenekler({ Alıcı: 'Alıcı', Satıcı: 'Satıcı' }), false],
  ['sektor', 'Sektör', 'secim', SATIRDAN, false],
  ['isletme_turu', 'İşletme türü', 'secim', SATIRDAN, false],
  ['telefon_turu', 'Telefon türü', 'secim', SATIRDAN, false],
  ['etiket', 'Kaynak etiketi', 'metin', null, false],
  ['eposta_turu', 'E-posta türü', 'secim', SATIRDAN, false],
];

const ALANLAR: Record<ListeAdi, readonly Tanim[]> = {
  aday: [
    ['ad', 'Aday', 'metin', null, true],
    ...SEGMENTLER,
    ['unvan', 'Unvan', 'metin', null, false],
    ['kurum_adi', 'Kurum', 'metin', null, true],
    ['adim', 'Durum', 'secim', GRUPTAN, true],
    ['siradaki_is_tarihi', 'Sıradaki iş', 'tarih', null, true],
    ['sahip_adi', 'Sorumlu', 'secim', SATIRDAN, true],
    ['arama', 'Arama', 'secim', GRUPTAN, false],
    ['eposta_durumu', 'Tanıtım e-postası', 'secim', GRUPTAN, false],
    ['ilgi', 'İlgi', 'secim', GRUPTAN, false],
    ['tanisma', 'Kurulum', 'secim', GRUPTAN, false],
    ['abonelik', 'Abonelik', 'secim', GRUPTAN, false],
    ['konu', 'İlgi konusu', 'secim', GRUPTAN, false],
    ['neden', 'Kapanma nedeni', 'secim', GRUPTAN, false],
    ['durum', 'Genel durum', 'secim', secenekler(ADAY_DURUM_ADLARI), false],
    ['kaynak', 'Kaynak', 'secim', secenekler(KAYNAK_ADLARI), false],
    ...BOLGE,
    ['telefon', 'Telefon', 'metin', null, false],
    ['eposta', 'E-posta', 'metin', null, false],
    ['kayit_tarihi', 'Kayıt günü', 'tarih', null, false],
    ['son_temas_tarihi', 'Son görüşme günü', 'tarih', null, false],
    ['ihtiyac', 'İhtiyaç', 'metin', null, false],
  ],
  firsat: [
    ['ad', 'Fırsat', 'metin', null, true],
    ['kurum_adi', 'Kurum', 'metin', null, true],
    ['asama', 'Aşama', 'secim', ASAMALAR, true],
    ['tutar', 'Tutar', 'tutar', null, true],
    ['beklenen_kapanis', 'Beklenen kapanış', 'tarih', null, true],
    ['siradaki_is_tarihi', 'Sıradaki iş', 'tarih', null, true],
    ['sahip_adi', 'Sorumlu', 'secim', SATIRDAN, false],
    ['kisi_adi', 'Kişi', 'metin', null, false],
    ...BOLGE,
    ['beklenen_tutar', 'Beklenen tutar', 'tutar', null, false],
    ['kayit_tarihi', 'Kayıt günü', 'tarih', null, false],
    ['son_gorusme_tarihi', 'Son görüşme günü', 'tarih', null, false],
    ['ihtiyac', 'İhtiyaç', 'metin', null, false],
    ['kayip_nedeni', 'Kayıp nedeni', 'secim', KAYIP_NEDENLERI, false],
  ],
  kisi: [
    ['ad', 'Kişi', 'metin', null, true],
    ...SEGMENTLER,
    ['durum', 'Durum', 'secim', SATIRDAN, false],
    ['unvan', 'Unvan', 'metin', null, true],
    ['kurum_adi', 'Kurum', 'metin', null, true],
    ['telefon', 'Telefon', 'metin', null, true],
    ['eposta', 'E-posta', 'metin', null, true],
    ['acik_firsat_sayisi', 'Açık fırsat sayısı', 'sayi', null, true],
    ['sahip_adi', 'Sorumlu', 'secim', SATIRDAN, false],
    ...BOLGE,
  ],
  kurum: [
    ['ad', 'Kurum', 'metin', null, true],
    ['sektor', 'Sektör', 'secim', SATIRDAN, true],
    ['sehir', 'Şehir', 'secim', SATIRDAN, true],
    ...BOLGE.slice(1),
    ['kisi_sayisi', 'Kişi sayısı', 'sayi', null, true],
    ['acik_firsat_sayisi', 'Açık fırsat sayısı', 'sayi', null, true],
    ['acik_firsat_tutari', 'Açık fırsat tutarı', 'tutar', null, true],
    ['ust_kurum_adi', 'Üst kurum', 'metin', null, false],
    ['sahip_adi', 'Sorumlu', 'secim', SATIRDAN, false],
  ],
  gorev: [
    ['baslik', 'Görev', 'metin', null, true],
    ['kayit_adi', 'Bağlı kayıt', 'metin', null, true],
    ['bitis_tarihi', 'Görevin günü', 'tarih', null, true],
    [
      'zaman',
      'Zaman',
      'secim',
      secenekler({ gecikti: 'Gecikti', bugun: 'Bugün', sonra: 'Sonra' }),
      true,
    ],
    ['sorumlu_adi', 'Sorumlu', 'secim', SATIRDAN, true],
    [
      'kayit_turu',
      'Kaydın türü',
      'secim',
      secenekler({ aday: 'Aday', firsat: 'Fırsat', kisi: 'Kişi', kurum: 'Kurum' }),
      false,
    ],
    ['takvimde', 'Takvimde mi?', 'evet-hayir', null, false],
  ],
  talep: [
    ['konu', 'Talep', 'metin', null, true],
    ['musteri_adi', 'Müşteri', 'metin', null, true],
    ['durum', 'Durum', 'secim', secenekler(TALEP_DURUM_ADLARI), true],
    ['oncelik', 'Öncelik', 'secim', TALEP_ONCELIKLERI, true],
    ['sorumlu_adi', 'Sorumlu', 'secim', SATIRDAN, true],
    [
      'sla_durumu',
      'Çözüm süresi',
      'secim',
      secenekler({
        gecti: 'Süresi geçti',
        yaklasiyor: 'Süresi yaklaşıyor',
        zamaninda: 'Süresi var',
        yok: 'Süre sayılmıyor',
      }),
      true,
    ],
    ['acilis_zamani', 'Açıldığı gün', 'tarih', null, true],
    ['kurum_adi', 'Kurum', 'metin', null, false],
    ['kategori', 'Konu türü', 'secim', TALEP_KATEGORILERI, false],
    [
      'bekleyen',
      'Sıra kimde',
      'secim',
      secenekler({ biz: 'Sıra bizde', musteri: 'Sıra müşteride', yok: 'Bekleyen iş yok' }),
      false,
    ],
    ['son_hareket_zamani', 'Son yazışma günü', 'tarih', null, false],
    ['kod', 'Talep kodu', 'metin', null, false],
  ],
};

/** Durum grubu alanının seçenekleri. Oturumdaki projenin listesinden gelir. */
function gruptan(alan: string): readonly Secenek[] {
  const proje = ornekProje();
  if (alan === 'adim') return adimlar(proje);
  if (alan === 'konu') return katalog(proje).konular;
  if (alan === 'neden') return katalog(proje).nedenler;
  return grupBul(proje, alan)?.durumlar ?? [];
}

export function listeAdiMi(deger: string): deger is ListeAdi {
  return Object.hasOwn(ALANLAR, deger);
}

/** Kayıt türünün kendi özel alanları olabilir mi? Görevin ve talebin özel alanı yoktur. */
export function ozelAlanHedefi(liste: ListeAdi): keyof typeof OZEL_ALAN_HEDEF_ADLARI | null {
  return liste === 'gorev' || liste === 'talep' ? null : liste;
}

/** Listenin alanları. Değişen seçenekler verilen satırlardan toplanır. */
export function listeAlanlari(
  liste: ListeAdi,
  satirlar: readonly object[],
  ozelAlanlar: readonly OzelAlanKaydi[],
): ListeAlani[] {
  const gorulen = (alan: string) =>
    [
      ...new Set(
        satirlar.flatMap((s) => {
          const v = (s as Satir)[alan];
          return typeof v === 'string' ? secimDegerleri(alan, v) : [];
        }),
      ),
    ]
      .filter((x): x is string => typeof x === 'string' && x !== '' && x !== BELIRTILMEDI)
      .sort((x, y) => trSirala(x, y))
      .map((x) => ({
        kod: x,
        ad: x,
        ...(SEHRE_BAGLI.has(alan) ? { sehirler: sehirleri(alan, x) } : {}),
      }));
  const sehirleri = (alan: string, deger: string) =>
    [
      ...new Set(
        satirlar.filter((s) => (s as Satir)[alan] === deger).map((s) => (s as Satir).sehir),
      ),
    ]
      .filter((x): x is string => typeof x === 'string' && x !== '' && x !== BELIRTILMEDI)
      .sort(trSirala);
  return [
    ...ALANLAR[liste].map(([alan, ad, tur, secenek, varsayilan]) => ({
      alan,
      // Bu sütunun adı projeye göre değişir: Segika'da "Demo", iStoc'ta "Kurulum".
      ad: alan === 'tanisma' ? (grupBul(ornekProje(), alan)?.ad ?? ad) : ad,
      tur,
      secenekler:
        secenek === SATIRDAN
          ? gorulen(alan)
          : (secenek === GRUPTAN ? gruptan(alan) : (secenek ?? [])).map((s) => ({
              kod: s.kod,
              ad: s.ad,
            })),
      varsayilan,
      ozel: false,
    })),
    ...ozelAlanlar.map((a) => ({
      alan: OZEL + a.anahtar,
      ad: a.etiket,
      tur: a.tur,
      secenekler: a.tur === 'secim' ? a.secenekler.map(({ kod, ad }) => ({ kod, ad })) : [],
      varsayilan: false,
      ozel: true,
    })),
  ];
}

/** Satırın süzülen değerleri. "Belirtilmedi" yazan alan boş sayılır. Tamamlanan görevin zamanı yoktur. */
function degerler(satir: Satir, ozel: OzelDegerler | undefined): Satir {
  const sonuc: Satir = {};
  for (const [ad, deger] of Object.entries(satir)) {
    sonuc[ad] = deger === BELIRTILMEDI ? null : deger;
  }
  for (const [ad, deger] of Object.entries(ozel ?? {})) sonuc[OZEL + ad] = deger;
  if ('zaman' in satir && satir.durum === 'tamamlandi') sonuc.zaman = null;
  return sonuc;
}

/** Listeyi sorgudaki koşullu filtreyle süzer ve istenen sütuna göre sıralar. */
export function listeyiSuz<T extends { kod: string }>(
  liste: ListeAdi,
  sorgu: URLSearchParams,
  satirlar: readonly T[],
  ozelAlanlar: readonly OzelAlanKaydi[],
  ozelOku: (kod: string) => OzelDegerler | undefined,
): T[] | OrnekYanit {
  const hazir = satirlar.map((satir) => ({
    ...degerler(satir as unknown as Satir, ozelOku(satir.kod)),
    _satir: satir,
  }));
  const sonuc = suzVeSirala(
    sorgu,
    hazir,
    () => listeAlanlari(liste, satirlar, ozelAlanlar),
    meta.bugun,
  );
  return Array.isArray(sonuc) ? sonuc.map((x) => x._satir) : sonuc;
}

/** Filtre penceresinin kayıt sayıları. `satirlar` arama ve durum seçiminden geçmiş satırlardır. */
export function listeninOzeti<T extends { kod: string }>(
  liste: ListeAdi,
  sorgu: URLSearchParams,
  satirlar: readonly T[],
  ozelAlanlar: readonly OzelAlanKaydi[],
  ozelOku: (kod: string) => OzelDegerler | undefined,
): ReturnType<typeof ozetle> | OrnekYanit {
  const alanlar = listeAlanlari(liste, satirlar, ozelAlanlar);
  const hazir = satirlar.map((s) => degerler(s as unknown as Satir, ozelOku(s.kod)));
  try {
    const istek = sorgu.get('alanlar');
    const adlar = istek ? new Set(istek.split(',')) : null;
    if (
      istek &&
      adlar &&
      (istek.length > 2000 || [...adlar].some((ad) => !alanlar.some((a) => a.alan === ad)))
    ) {
      throw new SuzgecGecersiz('İstenen alan bu listede yok.');
    }
    const baslangic = sorgu.get('metin_baslangici') ?? '0';
    if (!/^[0-9]{1,9}$/.test(baslangic))
      throw new SuzgecGecersiz('Seçeneklerin başlangıç sırasını kontrol edin.');
    const sonuc = ozetle(
      alanlar,
      hazir,
      kosulOku(sorgu.get('kosul'), alanlar),
      meta.bugun,
      sorgu.get('metin_alani'),
      Number(baslangic),
    );
    return adlar ? { ...sonuc, alanlar: sonuc.alanlar.filter((a) => adlar.has(a.alan)) } : sonuc;
  } catch (h) {
    if (h instanceof SuzgecGecersiz) return hata(400, 'suzgec-gecersiz', h.message);
    throw h;
  }
}
