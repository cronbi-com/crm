/**
 * Adayın bilgilerini değiştirme. Kurallar sunucudaki `aday_duzenle.py` ile aynıdır:
 * - Form bütün alanlarıyla gelir. Gelmeyen isteğe bağlı alan boşalır.
 * - Adayın telefonu ya da e-postası varsa ikisi birden silinemez.
 * - "Aramayın" diyen müşterinin bilgilerini yalnız yönetim değiştirir.
 * - Fırsata dönüşen aday düzenlenmez.
 * - Değişen telefon ya da e-posta başka kayıtta varsa kullanıcıdan onay istenir.
 */
import {
  adayGruplari,
  benzerKayitlar,
  denetimYaz,
  formuDogrula,
  metin,
  nesne,
  ozelDegerleriOku,
  ozelHamDegerler,
  sade,
  sonrakiSurum,
  SURUM_ESKI,
} from './crm';
import { bolgeOku } from './crmBolge';
import { ILETISIM_EKSIK } from './crmSema';
import type { AdayKaydi } from './crmVeri';
import type { Sema } from './tipler';
import { hata, type Baglam, type OrnekYanit } from './yardimci';

type Alanlar = Record<string, unknown>;

const ARAMAYIN = 'Bu müşteri aranmak istemiyor. Bilgilerini yalnız yönetim değiştirir.';
const DONUSTU = 'Bu aday fırsata dönüştü. Bilgileri kişinin ve kurumun sayfasından değiştirin.';
/** Formdaki alan ve denetim cümlesindeki adı. Değerin kendisi denetim kaydına yazılmaz. */
const ALAN_ADLARI = {
  ad: 'ad',
  kurum_adi: 'kurum',
  telefon: 'telefon',
  eposta: 'e-posta',
  kaynak: 'kaynak',
  ihtiyac: 'ihtiyaç',
  unvan: 'görev',
  sehir: 'şehir',
  ilce: 'ilçe',
  is_merkezi: 'iş merkezi',
} as const;
const ALANLAR = Object.keys(ALAN_ADLARI) as (keyof typeof ALAN_ADLARI)[];

/** Aday şu an düzenlenebilir mi? Düzenlenemiyorsa `cumle` nedeni söyler. */
export function adayDuzenlemesi(b: Baglam, a: AdayKaydi): Sema<'CrmAdayAyrintisi'>['duzenleme'] {
  if (a.durum === 'donustu') return { acik: false, cumle: DONUSTU };
  if (adayGruplari(a).arama === 'aramayin' && b.ortakKodu !== null) {
    return { acik: false, cumle: ARAMAYIN };
  }
  return { acik: true, cumle: null };
}

/** Düzenleme formunun ilk değerleri. Değeri olmayan alanın anahtarı yoktur. */
export function adayFormDegerleri(a: AdayKaydi): Alanlar {
  const temel = ALANLAR.filter((ad) => a[ad]).map((ad) => [ad, a[ad]]);
  return { ...Object.fromEntries(temel), ...ozelHamDegerler('aday', a.ozel) };
}

/** Değişen telefon ve e-postaya benzeyen kayıtlar. Aday kendisine benzemez. */
export function degisenBenzerler(b: Baglam, a: AdayKaydi, alanlar: Alanlar) {
  const degisen = Object.fromEntries(
    (['telefon', 'eposta'] as const)
      .filter((ad) => sade(metin(alanlar[ad])) !== sade(a[ad]))
      .map((ad) => [ad, alanlar[ad]]),
  );
  return benzerKayitlar(b, degisen, a.kod);
}

/** Adayı değiştirir. Hata varsa hata yanıtını, yoksa `null` döner. */
export function adayDuzenle(b: Baglam, a: AdayKaydi, govde: Alanlar): OrnekYanit | null {
  if (govde.durum !== undefined || govde.sahip_kodu !== undefined) {
    return hata(
      400,
      'alan-gecersiz',
      'Bilgileri, durumu ve satış temsilcisini ayrı ayrı değiştirin.',
    );
  }
  if (a.durum === 'donustu') return hata(409, 'durum-uygun-degil', DONUSTU);
  if (!adayDuzenlemesi(b, a).acik) return hata(403, 'aramayin', ARAMAYIN);
  const sonuc = formuDogrula(b, 'aday-duzenle', nesne(govde.alanlar));
  if (!sonuc.gecerli) return hata(400, 'alan-gecersiz', sonuc.mesaj);
  const { alanlar } = sonuc;
  if ((a.telefon ?? a.eposta) && !alanlar.telefon && !alanlar.eposta) {
    return hata(400, 'alan-gecersiz', ILETISIM_EKSIK);
  }
  if (govde.surum !== a.surum) return SURUM_ESKI();
  if (govde.mukerrer_onayi !== true && degisenBenzerler(b, a, alanlar).length > 0) {
    return hata(409, 'mukerrer', 'Benzer bir kayıt var. Önce o kaydı inceleyin.');
  }
  const degisenler = ALANLAR.filter((ad) => (metin(alanlar[ad]) ?? '') !== (a[ad] ?? ''));
  const ozel = ozelDegerleriOku('aday', alanlar, a.ozel);
  const ozelDegisti = JSON.stringify(sirali(ozel)) !== JSON.stringify(sirali(a.ozel ?? {}));
  if (degisenler.length === 0 && !ozelDegisti) return null;
  a.ad = String(alanlar.ad);
  a.kurum_adi = metin(alanlar.kurum_adi) ?? '';
  a.telefon = metin(alanlar.telefon);
  a.eposta = metin(alanlar.eposta);
  a.kaynak = alanlar.kaynak as AdayKaydi['kaynak'];
  a.ihtiyac = metin(alanlar.ihtiyac);
  a.unvan = metin(alanlar.unvan);
  Object.assign(a, bolgeOku(alanlar));
  a.ozel = ozel;
  a.surum = sonrakiSurum(a.surum);
  const adlar = [
    ...degisenler.map((ad) => ALAN_ADLARI[ad]),
    ...(ozelDegisti ? ['ek alanlar'] : []),
  ];
  denetimYaz(
    b,
    'kayit-degisikligi',
    `“${a.ad}” adlı adayın bilgilerini değiştirdi. Değişen bilgiler: ${adlar.join(', ')}.`,
    a,
  );
  return null;
}

const sirali = (deger: Alanlar) =>
  Object.entries(deger).sort(([x], [y]) => (x < y ? -1 : x > y ? 1 : 0));
