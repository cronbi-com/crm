/**
 * CRM dışa ve içe aktarma uçları.
 *
 * Dışa aktarma kullanıcının görebildiği kayıtları CSV ya da Excel dosyası olarak verir.
 * İki dosya aynı tablodan üretilir: aynı başlıklar, aynı satırlar, aynı sıra.
 * İçe aktarma aday, kişi ve kurum ekler. Dosya CSV metni ya da Excel'den çevrilmiş satır listesidir.
 * Her kayıt türünün kendi başlık kuralı ve kendi benzer kayıt denetimi vardır: `LISTE_KURALLARI`.
 * Başlığı şirketin açık bir özel alanının adı olan sütun o alana okunur. Değeri form doğrular.
 *
 * CSV dosyası noktalı virgülle ayrılır ve UTF-8 işaretiyle başlar. Böylece Excel Türkçe harfleri
 * doğru açar. Formül gibi başlayan hücrenin başına iki dosyada da kesme işareti konur.
 */
import { http, HttpResponse, type HttpHandler } from 'msw';
import {
  adayAlanlariniDogrula,
  adayOlustur,
  benzerKayitlar,
  crmDeposu,
  denetimYaz,
  etkinOzelAlanlar,
  hareketEkle,
  kayitAlanlariniDogrula,
  kurumBul,
  adayGruplari,
  listeSatirlari,
  ozelDegerleriOku,
  ozelDegerMetni,
  ozelHucre,
  sonrakiKod,
  suz,
  yazanBaglami,
} from './crm';
import { aramaOku } from './crmSayfalama';
import { excelYaz } from './crmExcelYaz';
import { ADAY_DURUM_ADLARI, ASAMALAR } from './crmVeri';
import { adimlar, durumEtiketi } from './durumGruplari';
import type { OzelAlanKaydi } from './crmYonetimVeri';
import { numaraAnahtari, telefonGecerli, turkiyeNumarasi } from './telefon';
import { ortakHaritasi } from './veri';
import type { Sema } from './tipler';
import { API, baglamAl, gorebilir, hata, yanit, type Baglam, type OrnekYanit } from './yardimci';

type Hucre = string | number | null | undefined;

const FORMUL = /^[=+\-@\t\r]/;

/** Dışa aktarılan tablo: başlık satırı ve kayıt satırları. CSV ve Excel aynı tabloyu yazar. */
type Tablo = { basliklar: readonly string[]; satirlar: Hucre[][] };

/** Formül gibi başlayan metnin başına kesme işareti koyar. Böylece Excel hücreyi çalıştırmaz. */
const guvenliMetin = (deger: string) => (FORMUL.test(deger) ? `'${deger}` : deger);

function hucre(deger: Hucre): string {
  if (deger === null || deger === undefined) return '';
  if (typeof deger === 'number') return String(deger);
  const guvenli = guvenliMetin(deger);
  return /[";\r\n]/.test(guvenli) || guvenli !== deger
    ? `"${guvenli.replace(/"/g, '""')}"`
    : guvenli;
}

export function csv({ basliklar, satirlar }: Tablo): string {
  return `\ufeff${[basliklar, ...satirlar].map((satir) => satir.map(hucre).join(';')).join('\r\n')}\r\n`;
}

/**
 * Tabloyu Excel dosyasına çevirir. Sayı sayı hücresi olur. Öteki değerler CSV hücresindeki metinle
 * metin hücresi olur. Boş değer boş hücredir.
 */
export function excel(sayfa: string, { basliklar, satirlar }: Tablo): Promise<ArrayBuffer> {
  return excelYaz(sayfa, [
    basliklar,
    ...satirlar.map((satir) =>
      satir.map((deger) => {
        if (deger === null || deger === undefined) return null;
        return typeof deger === 'number' ? deger : guvenliMetin(deger);
      }),
    ),
  ]);
}

const sorumlu = (kod: string) => ortakHaritasi.get(kod)?.ad ?? '';
const asamaAdi = new Map(ASAMALAR.map((a) => [a.kod, a.ad]));

/**
 * Dışa aktarılan listeler. `dosya` dosya adının uzantısız hâlidir. `sayfa` Excel sayfasının adıdır.
 * `ad` denetim kaydındaki cümlede yazar.
 */
export const LISTELER: Record<
  string,
  { dosya: string; sayfa: string; ad: string; uret: (b: Baglam) => Tablo }
> = {
  aday: {
    dosya: 'adaylar',
    sayfa: 'Adaylar',
    ad: 'aday',
    // Şirketin açık özel alanları da sütun olur. Tarih, kayıt günü gibi yıl-ay-gün yazılır.
    uret: (b) => {
      const ozel = etkinOzelAlanlar();
      return {
        basliklar: [
          'Kod',
          'Ad',
          'Kurum',
          'Telefon',
          'E-posta',
          'Durum',
          'Sorumlu',
          'Kayıt günü',
          ...ozel.map((tanim) => tanim.etiket),
        ],
        satirlar: crmDeposu()
          .adaylar.filter((a) => gorebilir(b, a.sahip_kodu))
          .map((a) => [
            a.kod,
            a.ad,
            a.kurum_adi,
            a.telefon,
            a.eposta,
            durumEtiketi(adayGruplari(a)),
            sorumlu(a.sahip_kodu),
            a.kayit_tarihi,
            ...ozel.map((tanim) => ozelHucre(tanim, a.ozel)),
          ]),
      };
    },
  },
  firsat: {
    dosya: 'firsatlar',
    sayfa: 'Fırsatlar',
    ad: 'fırsat',
    uret: (b) => {
      const ozel = etkinOzelAlanlar('firsat');
      return {
        basliklar: [
          'Kod',
          'Ad',
          'Kurum',
          'Aşama',
          'Tutar',
          'Beklenen kapanış',
          'Sorumlu',
          ...ozel.map((tanim) => tanim.etiket),
        ],
        satirlar: crmDeposu()
          .firsatlar.filter((f) => gorebilir(b, f.sahip_kodu))
          .map((f) => [
            f.kod,
            f.ad,
            kurumBul(f.kurum_kodu)?.ad,
            asamaAdi.get(f.asama),
            f.tutar,
            f.beklenen_kapanis,
            sorumlu(f.sahip_kodu),
            ...ozel.map((tanim) => ozelHucre(tanim, f.ozel)),
          ]),
      };
    },
  },
  kisi: {
    dosya: 'kisiler',
    sayfa: 'Kişiler',
    ad: 'kişi',
    uret: (b) => {
      const ozel = etkinOzelAlanlar('kisi');
      return {
        basliklar: [
          'Kod',
          'Ad',
          'Unvan',
          'Kurum',
          'Telefon',
          'E-posta',
          ...ozel.map((tanim) => tanim.etiket),
        ],
        satirlar: crmDeposu()
          .kisiler.filter((k) => gorebilir(b, k.sahip_kodu))
          .map((k) => [
            k.kod,
            k.ad,
            k.unvan,
            kurumBul(k.kurum_kodu)?.ad,
            k.telefon,
            k.eposta,
            ...ozel.map((tanim) => ozelHucre(tanim, k.ozel)),
          ]),
      };
    },
  },
  kurum: {
    dosya: 'kurumlar',
    sayfa: 'Kurumlar',
    ad: 'kurum',
    uret: (b) => {
      const ozel = etkinOzelAlanlar('kurum');
      return {
        basliklar: ['Kod', 'Ad', 'Sektör', 'Şehir', ...ozel.map((tanim) => tanim.etiket)],
        satirlar: crmDeposu()
          .kurumlar.filter((k) => gorebilir(b, k.sahip_kodu))
          .map((k) => [
            k.kod,
            k.ad,
            k.sektor,
            k.sehir,
            ...ozel.map((tanim) => ozelHucre(tanim, k.ozel)),
          ]),
      };
    },
  },
};

type DisaAktarilan = 'aday' | 'firsat' | 'kisi' | 'kurum';

/** Ekrandaki listenin kayıt kodları, ekrandaki sırayla. Hiçbir süzgeç yoksa `null` döner. */
function ekrandakiKodlar(
  b: Baglam,
  tur: DisaAktarilan,
  sorgu: URLSearchParams,
): string[] | null | OrnekYanit {
  if (!['durum', 'ara', 'kosul', 'sirala', 'adim'].some((ad) => sorgu.get(ad))) return null;
  const durum = tur === 'aday' ? sorgu.get('durum') : null;
  if (durum && !Object.hasOwn(ADAY_DURUM_ADLARI, durum)) {
    return hata(400, 'durum-gecersiz', 'Durum listedeki durumlardan biri olmalı.');
  }
  const adim = tur === 'aday' ? sorgu.get('adim') : null;
  if (adim && !adimlar(b.proje).some((x) => x.kod === adim)) {
    return hata(400, 'durum-gecersiz', 'Durum listedeki durumlardan biri olmalı.');
  }
  const satirlar: { kod: string; durum?: string; adim?: string }[] = listeSatirlari(
    b,
    tur,
    aramaOku(sorgu),
  );
  const suzulen = suz(
    tur,
    sorgu,
    satirlar.filter((s) => (!durum || s.durum === durum) && (!adim || s.adim === adim)),
  );
  return Array.isArray(suzulen) ? suzulen.map((s) => s.kod) : suzulen;
}

const EN_COK_SATIR = 500;
export const EN_COK_SUTUN = 50;
const HUCRE_EN_UZUN = 500;
const KAYNAKLAR = ['web-formu', 'tavsiye', 'fuar', 'telefon', 'diger'];

export type Liste = Sema<'CrmIceAktarmaListesi'>;
export type Satir = Sema<'CrmIceAktarmaSatiri'> & {
  alanlar: Record<string, unknown> | null;
  /** Telefonu "+90" ile tamamlandıysa doğrudur. */
  tamamlandi: boolean;
};
/** Özel alan sütunlarından okunan değerler. Anahtar alanın sabit adıdır. */
type OzelGirdi = Record<string, unknown>;
type Okuma = { tamam: true; liste: Liste; satirlar: Satir[] } | Ret;
export type Ret = { tamam: false; kod?: string; mesaj: string };
type Ham = Record<string, string>;
/** Bir satırın sonucu. `alanlar` doluysa satır eklenir. `iz` aynı kaydı dosyada ikinci kez yakalar. */
type SatirSonucu =
  | { durum: 'hatali'; cumle: string }
  | { durum: 'mukerrer'; iz: readonly string[] }
  | { durum: 'yeni'; iz: readonly string[]; alanlar: Record<string, unknown> };

export interface ListeKurali {
  /** Kayıt türünün cümlelerdeki adı: yalın hâli ve belirtme hâli. */
  ad: string;
  adi: string;
  /** Başlık ile alan eşlemesi. Başlık küçük harfe çevrilip karşılaştırılır. */
  basliklar: Record<string, string>;
  /** Dosyadan doldurulabilen temel alanlar: kodu ve ekranda yazan adı. */
  alanlar: readonly (readonly [string, string])[];
  zorunluBasliklar: readonly string[];
  baslikCumlesi: string;
  /** Satırın kime ait olduğunu söyleyen kısa metin için alanlar. */
  ozet: readonly string[];
  /** Örnek dosyadaki satır. Bu satır içe aktarılmaz. */
  ornek: Record<string, string>;
  /** `ozel` özel alan sütunlarının değerleridir. Form bu değerleri temel alanlarla birlikte doğrular. */
  denetle: (b: Baglam, ham: Ham, baglam: IstekBaglami, ozel: OzelGirdi) => SatirSonucu;
  ekle: (b: Baglam, alanlar: Record<string, unknown>, baglam: IstekBaglami) => void;
}

/** İsteğin satırlardan bağımsız bilgisi: adayın kaynağı ve kayıtların satış temsilcisi. */
interface IstekBaglami {
  kaynak?: string;
  /** Personelin seçtiği satış temsilcisi. Ortak kendi adına ekler. */
  temsilci?: string;
  /** Kayıtların sahibi: ortağın kendisi ya da seçilen temsilci. */
  sahip: string;
}

/** Karşılaştırma için sadeleştirir: küçük harf, baştaki ve sondaki boşluk yok, tek boşluk. */
const sadeAd = (metin: string | null | undefined) =>
  (metin ?? '').toLocaleLowerCase('tr').trim().replace(/\s+/g, ' ');

const KISI_BASLIKLARI = {
  ad: 'ad',
  'ad ve soyad': 'ad',
  kurum: 'kurum_adi',
  telefon: 'telefon',
  'e-posta': 'eposta',
  eposta: 'eposta',
};

export const LISTE_KURALLARI: Record<Liste, ListeKurali> = {
  aday: {
    ad: 'aday',
    adi: 'adayı',
    basliklar: KISI_BASLIKLARI,
    alanlar: [
      ['ad', 'Ad'],
      ['kurum_adi', 'Kurum'],
      ['telefon', 'Telefon'],
      ['eposta', 'E-posta'],
    ],
    zorunluBasliklar: ['ad'],
    baslikCumlesi: 'Dosyanın ilk satırında "Ad" başlığı olmalı.',
    ozet: ['ad', 'kurum_adi'],
    ornek: {
      ad: 'Örnek Kişi',
      kurum_adi: 'Örnek Kurum',
      telefon: '+90 555 000 00 00',
      eposta: 'ornek@ornek.test',
    },
    denetle: (b, ham, { kaynak, temsilci }, ozel) => {
      const dogrulama = adayAlanlariniDogrula(b, {
        ...ham,
        ...ozel,
        kaynak,
        ...(temsilci ? { sahip_kodu: temsilci } : {}),
      });
      if (!dogrulama.gecerli) return { durum: 'hatali', cumle: dogrulama.mesaj };
      const eposta = (ham.eposta ?? '').trim().toLowerCase();
      const telefon = numaraAnahtari(ham.telefon);
      // Kurumu yazılmamış iki adaşın aynı kişi olduğu bilinmez. Ad yalnız kurumla karşılaştırılır.
      const kurum = sadeAd(ham.kurum_adi);
      const iz = [
        ...(eposta ? [`e:${eposta}`] : []),
        ...(telefon ? [`t:${telefon}`] : []),
        ...(kurum ? [`a:${sadeAd(ham.ad)}|${kurum}`] : []),
      ];
      if (benzerKayitlar(b, dogrulama.alanlar).length > 0) return { durum: 'mukerrer', iz };
      return { durum: 'yeni', iz, alanlar: dogrulama.alanlar };
    },
    ekle: (b, alanlar) => {
      adayOlustur(b, alanlar);
    },
  },
  kisi: {
    ad: 'kişi',
    adi: 'kişiyi',
    basliklar: { ...KISI_BASLIKLARI, unvan: 'unvan', görevi: 'unvan', görev: 'unvan' },
    alanlar: [
      ['ad', 'Ad'],
      ['kurum_adi', 'Kurum'],
      ['unvan', 'Görevi'],
      ['telefon', 'Telefon'],
      ['eposta', 'E-posta'],
    ],
    zorunluBasliklar: ['ad'],
    baslikCumlesi: 'Dosyanın ilk satırında "Ad" başlığı olmalı.',
    ozet: ['ad', 'kurum_adi'],
    ornek: {
      ad: 'Örnek Kişi',
      kurum_adi: 'Örnek Kurum',
      unvan: 'Satın alma uzmanı',
      telefon: '+90 555 000 00 00',
      eposta: 'ornek@ornek.test',
    },
    denetle: (b, ham, { sahip }, ozel) => {
      const { kurum_adi: kurumAdi = '', ...alanlar } = ham;
      const dogrulama = kayitAlanlariniDogrula(b, 'kisi-duzenle', { ...alanlar, ...ozel });
      if (!dogrulama.gecerli) return { durum: 'hatali', cumle: dogrulama.mesaj };
      const depo = crmDeposu();
      // Kurum, kişinin satış temsilcisinin kurumlarında adıyla aranır.
      const kurum = depo.kurumlar.find(
        (k) => k.sahip_kodu === sahip && sadeAd(k.ad) === sadeAd(kurumAdi),
      );
      if (kurumAdi && !kurum) {
        return {
          durum: 'hatali',
          cumle: `“${kurumAdi}” adlı kurum kayıtlı değil. Önce kurumu ekleyin.`,
        };
      }
      // E-posta adresi Türkçe kurala göre küçültülmez. Yoksa "I" harfi "ı" olur ve adres eşleşmez.
      const epostaAnahtari = (adres: string | null | undefined) =>
        (adres ?? '').trim().toLowerCase();
      const eposta = epostaAnahtari(ham.eposta);
      const adVeKurum = `${sadeAd(ham.ad)}|${kurum?.kod ?? ''}`;
      const benzer = depo.kisiler.some(
        (k) =>
          gorebilir(b, k.sahip_kodu) &&
          ((eposta !== '' && epostaAnahtari(k.eposta) === eposta) ||
            `${sadeAd(k.ad)}|${k.kurum_kodu ?? ''}` === adVeKurum),
      );
      const iz = [...(eposta ? [`e:${eposta}`] : []), `a:${adVeKurum}`];
      if (benzer) return { durum: 'mukerrer', iz };
      return {
        durum: 'yeni',
        iz,
        alanlar: { ...dogrulama.alanlar, kurum_kodu: kurum?.kod ?? null },
      };
    },
    ekle: (b, alanlar, { sahip }) => {
      const depo = crmDeposu();
      const metin = (deger: unknown) => (typeof deger === 'string' && deger ? deger : null);
      const yeni = {
        kod: sonrakiKod(
          'KSI',
          depo.kisiler.map((k) => k.kod),
        ),
        ad: String(alanlar.ad),
        unvan: metin(alanlar.unvan),
        kurum_kodu: metin(alanlar.kurum_kodu),
        telefon: metin(alanlar.telefon),
        eposta: metin(alanlar.eposta),
        sahip_kodu: sahip,
        ozel: ozelDegerleriOku('kisi', alanlar),
      };
      depo.kisiler.push(yeni);
      hareketEkle(b, 'kisi', yeni.kod, sahip, { tur: 'kayit' });
    },
  },
  kurum: {
    ad: 'kurum',
    adi: 'kurumu',
    basliklar: {
      ad: 'ad',
      kurum: 'ad',
      'kurum adı': 'ad',
      sektör: 'sektor',
      sektor: 'sektor',
      şehir: 'sehir',
      sehir: 'sehir',
    },
    alanlar: [
      ['ad', 'Ad'],
      ['sektor', 'Sektör'],
      ['sehir', 'Şehir'],
    ],
    zorunluBasliklar: ['ad', 'sektor', 'sehir'],
    baslikCumlesi: 'Dosyanın ilk satırında "Ad", "Sektör" ve "Şehir" başlıkları olmalı.',
    ozet: ['ad', 'sektor', 'sehir'],
    ornek: { ad: 'Örnek Kurum', sektor: 'Züccaciye', sehir: 'İstanbul' },
    denetle: (b, ham, _baglam, ozel) => {
      const dogrulama = kayitAlanlariniDogrula(b, 'kurum-duzenle', { ...ham, ...ozel });
      if (!dogrulama.gecerli) return { durum: 'hatali', cumle: dogrulama.mesaj };
      const ad = sadeAd(ham.ad);
      const benzer = crmDeposu().kurumlar.some(
        (k) => gorebilir(b, k.sahip_kodu) && sadeAd(k.ad) === ad,
      );
      if (benzer) return { durum: 'mukerrer', iz: [ad] };
      return { durum: 'yeni', iz: [ad], alanlar: dogrulama.alanlar };
    },
    ekle: (b, alanlar, { sahip }) => {
      const depo = crmDeposu();
      const yeni = {
        kod: sonrakiKod(
          'KRM',
          depo.kurumlar.map((k) => k.kod),
        ),
        ad: String(alanlar.ad),
        sektor: String(alanlar.sektor),
        sehir: String(alanlar.sehir),
        sahip_kodu: sahip,
        ozel: ozelDegerleriOku('kurum', alanlar),
      };
      depo.kurumlar.push(yeni);
      hareketEkle(b, 'kurum', yeni.kod, sahip, { tur: 'kayit' });
    },
  },
};

/**
 * Dışa aktarma formül gibi başlayan hücrenin başına kesme işareti koyar. Örnek: `'+90 555…`.
 * İçe aktarma bu işareti geri alır. Böylece dışa aktarılan dosya değişmeden içe aktarılır.
 * Yalnız `'` işaretinden sonra `=`, `+`, `-`, `@`, sekme ya da satır başı gelen hücre değişir.
 */
const KORUMA = /^'(?=[=+\-@\t\r])/;
export const hucreOku = (deger: string | undefined) => (deger ?? '').trim().replace(KORUMA, '');

const SAYI = /^-?\d+(?:[.,]\d+)?$/;
const EVET = new Set(['evet', 'true']);
const HAYIR = new Set(['hayır', 'hayir', 'false']);
const kucuk = (metin: string) => metin.trim().toLocaleLowerCase('tr');

/**
 * Özel alan hücresinin metnini alanın türüne çevirir. Formun beklediği değeri üretir.
 * Çevrilemeyen metin olduğu gibi döner. Formun doğrulaması bu değeri kendi cümlesiyle reddeder.
 * - Sayı: `12`, `12.5` ya da `12,5`. Binlik ayracı yazılmaz.
 * - Seçim: seçeneğin adı ya da kodu. Adda büyük küçük harf Türkçe kurala göre yok sayılır.
 * - Evet ya da hayır: `Evet`, `Hayır`, `hayir`, `true` ya da `false`.
 * - Metin ve tarih: olduğu gibi. Tarih `2026-11-13` biçimindedir. Biçimi form denetler.
 */
function ozelDegerOku(tanim: OzelAlanKaydi, metin: string): unknown {
  switch (tanim.tur) {
    case 'sayi':
      return SAYI.test(metin) ? Number(metin.replace(',', '.')) : metin;
    case 'secim': {
      const aranan = kucuk(metin);
      return tanim.secenekler.find((s) => kucuk(s.ad) === aranan)?.kod ?? metin;
    }
    case 'evet-hayir': {
      const aranan = kucuk(metin);
      if (EVET.has(aranan)) return true;
      return HAYIR.has(aranan) ? false : metin;
    }
    case 'metin':
    case 'tarih':
      return metin;
  }
}

/** CSV metnini satırlara ve hücrelere böler. Tırnaklı hücreyi ve çift tırnağı tanır. */
function csvOku(metin: string, ayirici: string): string[][] {
  const satirlar: string[][] = [];
  let satir: string[] = [];
  let hucreMetni = '';
  let tirnakta = false;
  for (let i = 0; i < metin.length; i += 1) {
    const harf = metin[i];
    if (tirnakta) {
      if (harf === '"' && metin[i + 1] === '"') {
        hucreMetni += '"';
        i += 1;
      } else if (harf === '"') tirnakta = false;
      else hucreMetni += harf;
    } else if (harf === '"') tirnakta = true;
    else if (harf === ayirici) {
      satir.push(hucreMetni);
      hucreMetni = '';
    } else if (harf === '\n' || harf === '\r') {
      if (harf === '\r' && metin[i + 1] === '\n') i += 1;
      satir.push(hucreMetni);
      satirlar.push(satir);
      satir = [];
      hucreMetni = '';
    } else hucreMetni += harf;
  }
  if (hucreMetni !== '' || satir.length > 0) {
    satir.push(hucreMetni);
    satirlar.push(satir);
  }
  return satirlar;
}

/**
 * İstekteki dosyayı tabloya çevirir. Excel dosyası satır listesi olarak, CSV dosyası metin olarak
 * gelir. İkisi de gelirse satır listesi kullanılır. Bütünüyle boş satır atılır.
 */
export function tabloyuOku(govde: Record<string, unknown> | null): string[][] | Ret {
  let tablo: string[][];
  if (govde?.satirlar !== undefined) {
    const gelen = govde.satirlar;
    if (!Array.isArray(gelen) || !gelen.every((satir) => Array.isArray(satir))) {
      return { tamam: false, mesaj: 'Dosyanın her hücresi metin olmalı.' };
    }
    const hucreler = (gelen as unknown[][]).flat();
    if (!hucreler.every((h) => typeof h === 'string')) {
      return { tamam: false, mesaj: 'Dosyanın her hücresi metin olmalı.' };
    }
    if ((gelen as unknown[][]).some((satir) => satir.length > EN_COK_SUTUN)) {
      return { tamam: false, mesaj: `Dosya en çok ${EN_COK_SUTUN} sütun olabilir.` };
    }
    if ((hucreler as string[]).some((h) => h.length > HUCRE_EN_UZUN)) {
      return { tamam: false, mesaj: `Bir hücre en çok ${HUCRE_EN_UZUN} harf olabilir.` };
    }
    tablo = gelen as string[][];
  } else if (typeof govde?.csv === 'string') {
    const ham = govde.csv.replace(/^\ufeff/, '');
    const ilkSatir = ham.split(/\r?\n/)[0] ?? '';
    tablo = csvOku(ham, ilkSatir.includes(';') ? ';' : ',');
  } else {
    return { tamam: false, mesaj: 'Dosyanın satırlarını gönderin.' };
  }
  return tablo.filter((s) => s.some((h) => h.trim() !== ''));
}

/** Dosyadan doldurulabilen alanlar: listenin temel alanları ve şirketin açık özel alanları. */
export function dosyaAlanlari(liste: Liste): Sema<'CrmIceAktarmaAlani'>[] {
  const kural = LISTE_KURALLARI[liste];
  return [
    ...kural.alanlar.map(([kod, ad]) => ({
      kod,
      ad,
      zorunlu: kural.zorunluBasliklar.includes(kod),
    })),
    ...etkinOzelAlanlar(liste).map((tanim) => ({
      kod: tanim.anahtar,
      ad: tanim.etiket,
      zorunlu: tanim.zorunlu,
    })),
  ];
}

/** Kullanıcının seçtiği eşlemeyi doğrular. Her öğe bir sütunun alanıdır. Atlanan sütun boştur. */
function eslemeyiDogrula(liste: Liste, esleme: unknown): (string | null)[] | Ret {
  const ret = (mesaj: string): Ret => ({ tamam: false, kod: 'esleme-gecersiz', mesaj });
  const adlar = new Map(dosyaAlanlari(liste).map((alan) => [alan.kod, alan.ad]));
  if (
    !Array.isArray(esleme) ||
    esleme.length > EN_COK_SUTUN ||
    !esleme.every((alan) => alan === null || typeof alan === 'string')
  ) {
    return ret('Sütunların alanlarını yeniden seçin.');
  }
  const alanlar = esleme as (string | null)[];
  const secilen = alanlar.filter((alan): alan is string => Boolean(alan));
  if (secilen.some((alan) => !adlar.has(alan))) {
    return ret('Sütun için seçtiğiniz alan bu listede yok. Başka bir alan seçin.');
  }
  const tekrar = secilen.find((alan, sira) => secilen.indexOf(alan) !== sira);
  if (tekrar) {
    return ret(`“${adlar.get(tekrar)}” alanını iki sütun için seçtiniz. Birini değiştirin.`);
  }
  const eksik = LISTE_KURALLARI[liste].zorunluBasliklar.find((alan) => !secilen.includes(alan));
  return eksik ? ret(`“${adlar.get(eksik)}” alanı için bir sütun seçin.`) : alanlar;
}

/** Dosyayı okur ve her satırın sonucunu belirler. Önizleme ve içe aktarma aynı sonucu kullanır. */
export function dosyayiDenetle(
  b: Baglam,
  govde: Record<string, unknown> | null,
  onizleme = false,
  enCokSatir = EN_COK_SATIR,
): Okuma {
  const liste = (govde?.liste ?? 'aday') as Liste;
  const kural = typeof liste === 'string' ? LISTE_KURALLARI[liste] : undefined;
  if (!kural) {
    return { tamam: false, kod: 'liste-gecersiz', mesaj: 'Liste aday, kisi ya da kurum olmalı.' };
  }
  const kaynak = govde?.kaynak;
  if (liste === 'aday' && (typeof kaynak !== 'string' || !KAYNAKLAR.includes(kaynak))) {
    return { tamam: false, mesaj: 'Adayların nereden geldiğini seçin.' };
  }
  // Personel kayıtları başkası adına ekler. Bu yüzden üç listede de satış temsilcisini seçer.
  // Önizlemede seçim henüz yoktur. Satırlar ilk temsilciyle denetlenir, kayıt yazılmaz.
  let temsilci: string | undefined;
  if (b.personel) {
    const secilen = govde?.sahip_kodu;
    const gecerli =
      typeof secilen === 'string' && ortakHaritasi.has(secilen) && gorebilir(b, secilen);
    if (gecerli) temsilci = secilen;
    else if (onizleme) temsilci = [...ortakHaritasi.keys()].find((kod) => gorebilir(b, kod));
    if (!temsilci) return { tamam: false, mesaj: 'Satış temsilcisini seçin.' };
  }
  const tablo = tabloyuOku(govde);
  if (!Array.isArray(tablo)) return tablo;
  // Kullanıcı sütunları eşlediyse başlığın yazımına bakılmaz.
  const esleme =
    govde?.esleme === undefined || govde.esleme === null
      ? null
      : eslemeyiDogrula(liste, govde.esleme);
  if (esleme && !Array.isArray(esleme)) return esleme;
  const temelAlanlar = new Set(kural.alanlar.map(([kod]) => kod));
  const basliklar = (tablo[0] ?? []).map((h, i) => {
    if (!esleme) return kural.basliklar[kucuk(h)];
    const alan = esleme[i];
    return alan && temelAlanlar.has(alan) ? alan : undefined;
  });
  // Temel başlık değilse sütun, bu kayıt türünün açık özel alanlarında adıyla aranır.
  // Kapalı alan, başka kayıt türünün alanı ve başka projenin alanı burada yoktur. Sütun atlanır.
  const ozelTanimlar = etkinOzelAlanlar(liste);
  const ozelSutunlar = (tablo[0] ?? []).map((h, sira) =>
    basliklar[sira]
      ? undefined
      : ozelTanimlar.find((tanim) =>
          esleme ? tanim.anahtar === esleme[sira] : kucuk(tanim.etiket) === kucuk(h),
        ),
  );
  if (kural.zorunluBasliklar.some((alan) => !basliklar.includes(alan))) {
    return { tamam: false, mesaj: kural.baslikCumlesi };
  }
  const veri = tablo.slice(1);
  if (veri.length === 0) return { tamam: false, mesaj: `Dosyada ${kural.ad} satırı yok.` };
  if (veri.length > enCokSatir) {
    return { tamam: false, mesaj: `Dosya en çok ${enCokSatir} satır olabilir.` };
  }
  const baglam: IstekBaglami = {
    ...(typeof kaynak === 'string' ? { kaynak } : {}),
    ...(temsilci ? { temsilci } : {}),
    sahip: b.ortakKodu ?? temsilci ?? '',
  };
  const gorulen = new Set<string>();
  const satirlar = veri.map((hucreler, sira): Satir => {
    const ham: Ham = {};
    basliklar.forEach((alan, i) => {
      if (alan) ham[alan] = hucreOku(hucreler[i]);
    });
    // Boş hücre değer yazmaz. Aynı alan iki sütunda varsa son sütun geçerlidir.
    const ozelDegerler = new Map<string, unknown>();
    ozelSutunlar.forEach((tanim, i) => {
      if (!tanim) return;
      const metin = hucreOku(hucreler[i]);
      if (metin === '') ozelDegerler.delete(tanim.anahtar);
      else ozelDegerler.set(tanim.anahtar, ozelDegerOku(tanim, metin));
    });
    const ozel: OzelGirdi = Object.fromEntries(ozelDegerler);
    // Ülke kodu yazılmamış Türkiye numarası tamamlanır. Belirsiz numara yazıldığı gibi denetlenir.
    const tamamlanan = turkiyeNumarasi(ham.telefon);
    if (tamamlanan) ham.telefon = tamamlanan;
    const ortak = {
      sira: sira + 1,
      ozet: kural.ozet
        .map((alan) => ham[alan])
        .filter(Boolean)
        .join(', '),
      ad: ham.ad ?? '',
      kurum_adi: ham.kurum_adi ?? '',
      eposta: ham.eposta || null,
      telefon: ham.telefon || null,
      ozel_alanlar: [] as Sema<'CrmOzelAlan'>[],
      tamamlandi: tamamlanan !== null,
    };
    if (ham.ad && Object.entries(kural.ornek).every(([alan, d]) => (ham[alan] ?? d) === d)) {
      // Kullanıcı şablondaki örnek satırı silmeyi unutmuştur.
      const cumle = 'Bu satır şablondaki örnek satırdır. Eklenmeyecek.';
      return { ...ortak, durum: 'hatali', cumle, alanlar: null };
    }
    const denetim = kural.denetle(b, ham, baglam, ozel);
    const sonuc: SatirSonucu =
      denetim.durum === 'hatali' || telefonGecerli(ham.telefon)
        ? denetim
        : { durum: 'hatali', cumle: 'Telefon alanını düzeltin.' };
    if (sonuc.durum === 'hatali') {
      return { ...ortak, durum: 'hatali', cumle: sonuc.cumle, alanlar: null };
    }
    // Önce dosyanın kendi içindeki tekrar aranır, sonra kayıtlı benzer kayıt.
    if (sonuc.iz.some((iz) => gorulen.has(iz))) {
      return { ...ortak, durum: 'mukerrer', cumle: 'Bu satır dosyada iki kez var.', alanlar: null };
    }
    for (const iz of sonuc.iz) gorulen.add(iz);
    if (sonuc.durum === 'mukerrer') {
      return { ...ortak, durum: 'mukerrer', cumle: 'Benzer bir kayıt zaten var.', alanlar: null };
    }
    // Eklenecek satır, okunan özel değerleri kayıt sayfasındaki yazımıyla taşır.
    const okunan = ozelTanimlar.flatMap((tanim) => {
      const deger = sonuc.alanlar[tanim.anahtar];
      return typeof deger === 'string' || typeof deger === 'number' || typeof deger === 'boolean'
        ? [{ anahtar: tanim.anahtar, etiket: tanim.etiket, deger: ozelDegerMetni(tanim, deger) }]
        : [];
    });
    return {
      ...ortak,
      durum: 'yeni',
      cumle: `Bu ${kural.ad} eklenecek.`,
      ozel_alanlar: okunan,
      alanlar: sonuc.alanlar,
    };
  });
  return { tamam: true, liste, satirlar };
}

/** İstekteki satış temsilcisini ve kaynağı yeniden okur. Ekleme adımı aynı bağlamı kullanır. */
export function istekBaglami(b: Baglam, govde: Record<string, unknown> | null): IstekBaglami {
  const temsilci = b.personel && typeof govde?.sahip_kodu === 'string' ? govde.sahip_kodu : '';
  return {
    ...(typeof govde?.kaynak === 'string' ? { kaynak: govde.kaynak } : {}),
    ...(temsilci ? { temsilci } : {}),
    sahip: b.ortakKodu ?? temsilci,
  };
}

export async function govdeOku(request: Request): Promise<Record<string, unknown> | null> {
  const govde: unknown = await request.json().catch(() => null);
  return typeof govde === 'object' && govde !== null ? (govde as Record<string, unknown>) : null;
}

export const ret = (okuma: Ret) => hata(400, okuma.kod ?? 'dosya-gecersiz', okuma.mesaj);

export const crmAktarimIsleyicileri: HttpHandler[] = [
  http.post(`${API}/crm/ice-aktar/onizle`, async ({ request }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const okuma = dosyayiDenetle(b, await govdeOku(request), true);
    if (!okuma.tamam) return ret(okuma);
    const say = (durum: Satir['durum']) => okuma.satirlar.filter((s) => s.durum === durum).length;
    const yeni = say('yeni');
    return yanit({
      satirlar: okuma.satirlar.map((satir) => ({
        sira: satir.sira,
        ozet: satir.ozet,
        ad: satir.ad,
        kurum_adi: satir.kurum_adi,
        eposta: satir.eposta,
        telefon: satir.telefon,
        durum: satir.durum,
        cumle: satir.cumle,
        ozel_alanlar: satir.ozel_alanlar ?? [],
      })),
      yeni_sayisi: yeni,
      mukerrer_sayisi: say('mukerrer'),
      hatali_sayisi: say('hatali'),
      tamamlanan_telefon_sayisi: okuma.satirlar.filter(
        (satir) => satir.tamamlandi && satir.durum !== 'hatali',
      ).length,
      cumle: `${yeni} ${LISTE_KURALLARI[okuma.liste].ad} eklenecek. ${okuma.satirlar.length - yeni} satır eklenmeyecek.`,
    } satisfies Sema<'CrmIceAktarmaOnizleme'>);
  }),

  http.post(`${API}/crm/ice-aktar`, async ({ request }) => {
    const b = yazanBaglami();
    if (b instanceof HttpResponse) return b;
    const govde = await govdeOku(request);
    const okuma = dosyayiDenetle(b, govde);
    if (!okuma.tamam) return ret(okuma);
    const kural = LISTE_KURALLARI[okuma.liste];
    const baglam = istekBaglami(b, govde);
    let eklenen = 0;
    for (const satir of okuma.satirlar) {
      if (satir.alanlar) {
        kural.ekle(b, satir.alanlar, baglam);
        eklenen += 1;
      }
    }
    const atlanan = okuma.satirlar.length - eklenen;
    denetimYaz(b, 'ice-aktarma', `dosyadan ${eklenen} ${kural.ad} ekledi.`);
    return yanit(
      {
        eklenen_sayisi: eklenen,
        atlanan_sayisi: atlanan,
        cumle: `${eklenen} ${kural.adi} eklediniz. ${atlanan} satır eklenmedi.`,
      } satisfies Sema<'CrmIceAktarmaSonucu'>,
      201,
    );
  }),

  http.get(`${API}/crm/disa-aktar`, async ({ request }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const sorgu = new URL(request.url).searchParams;
    const tur = sorgu.get('tur') ?? '';
    const liste = Object.hasOwn(LISTELER, tur) ? LISTELER[tur] : undefined;
    if (!liste) return hata(400, 'liste-gecersiz', 'Dışa aktarılacak listeyi seçin.');
    // Biçim verilmezse CSV dosyası döner. Eski istemciler böyle çalışmaya devam eder.
    const bicim = sorgu.get('bicim') ?? 'csv';
    if (bicim !== 'csv' && bicim !== 'xlsx') {
      return hata(400, 'bicim-gecersiz', 'Dosya biçimini listeden seçin.');
    }
    const tablo = liste.uret(b);
    const ekrandaki = ekrandakiKodlar(b, tur as DisaAktarilan, sorgu);
    if (ekrandaki instanceof HttpResponse) return ekrandaki;
    if (ekrandaki) {
      // Her satırın ilk hücresi kaydın kodudur.
      const kodla = new Map(tablo.satirlar.map((satir) => [satir[0], satir]));
      tablo.satirlar = ekrandaki.flatMap((kod) => {
        const satir = kodla.get(kod);
        return satir ? [satir] : [];
      });
    }
    // Denetim cümlesi dosya türünü söylemez. İki dosya türünde de aynıdır.
    denetimYaz(b, 'disa-aktarma', `${liste.ad} listesini dışa aktardı.`);
    const govde = bicim === 'xlsx' ? await excel(liste.sayfa, tablo) : csv(tablo);
    return new HttpResponse(govde, {
      headers: {
        'Content-Type':
          bicim === 'xlsx'
            ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
            : 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${liste.dosya}.${bicim}"`,
        'Cache-Control': 'no-store',
        'X-Ornek-Veri': '1',
      },
    });
  }),
];
