/**
 * CRM dışa ve içe aktarma uçları.
 *
 * Dışa aktarma kullanıcının görebildiği kayıtları CSV dosyası olarak verir.
 * İçe aktarma aday, kişi ve kurum ekler. Dosya CSV metni ya da Excel'den çevrilmiş satır listesidir.
 * Her kayıt türünün kendi başlık kuralı ve kendi benzer kayıt denetimi vardır: `LISTE_KURALLARI`.
 *
 * Dosya noktalı virgülle ayrılır ve UTF-8 işaretiyle başlar. Böylece Excel Türkçe harfleri doğru açar.
 * Formül gibi başlayan hücrenin başına kesme işareti konur. Böylece Excel hücreyi çalıştırmaz.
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
  ozelHucre,
  sonrakiKod,
  yazanBaglami,
} from './crm';
import { ADAY_DURUM_ADLARI, ASAMALAR } from './crmVeri';
import { ortakHaritasi } from './veri';
import type { Sema } from './tipler';
import { API, baglamAl, gorebilir, hata, yanit, type Baglam } from './yardimci';

type Hucre = string | number | null | undefined;

const FORMUL = /^[=+\-@\t\r]/;

function hucre(deger: Hucre): string {
  if (deger === null || deger === undefined) return '';
  if (typeof deger === 'number') return String(deger);
  const guvenli = FORMUL.test(deger) ? `'${deger}` : deger;
  return /[";\r\n]/.test(guvenli) || guvenli !== deger
    ? `"${guvenli.replace(/"/g, '""')}"`
    : guvenli;
}

function csv(basliklar: readonly string[], satirlar: readonly Hucre[][]): string {
  return `\ufeff${[basliklar, ...satirlar].map((satir) => satir.map(hucre).join(';')).join('\r\n')}\r\n`;
}

const sorumlu = (kod: string) => ortakHaritasi.get(kod)?.ad ?? '';
const asamaAdi = new Map(ASAMALAR.map((a) => [a.kod, a.ad]));

const LISTELER: Record<string, { dosya: string; ad: string; uret: (b: Baglam) => string }> = {
  aday: {
    dosya: 'adaylar.csv',
    ad: 'aday',
    // Şirketin açık özel alanları da sütun olur. Tarih, kayıt günü gibi yıl-ay-gün yazılır.
    uret: (b) => {
      const ozel = etkinOzelAlanlar();
      return csv(
        [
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
        crmDeposu()
          .adaylar.filter((a) => gorebilir(b, a.sahip_kodu))
          .map((a) => [
            a.kod,
            a.ad,
            a.kurum_adi,
            a.telefon,
            a.eposta,
            ADAY_DURUM_ADLARI[a.durum],
            sorumlu(a.sahip_kodu),
            a.kayit_tarihi,
            ...ozel.map((tanim) => ozelHucre(tanim, a.ozel)),
          ]),
      );
    },
  },
  firsat: {
    dosya: 'firsatlar.csv',
    ad: 'fırsat',
    uret: (b) => {
      const ozel = etkinOzelAlanlar('firsat');
      return csv(
        [
          'Kod',
          'Ad',
          'Kurum',
          'Aşama',
          'Tutar',
          'Beklenen kapanış',
          'Sorumlu',
          ...ozel.map((tanim) => tanim.etiket),
        ],
        crmDeposu()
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
      );
    },
  },
  kisi: {
    dosya: 'kisiler.csv',
    ad: 'kişi',
    uret: (b) => {
      const ozel = etkinOzelAlanlar('kisi');
      return csv(
        ['Kod', 'Ad', 'Unvan', 'Kurum', 'Telefon', 'E-posta', ...ozel.map((tanim) => tanim.etiket)],
        crmDeposu()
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
      );
    },
  },
  kurum: {
    dosya: 'kurumlar.csv',
    ad: 'kurum',
    uret: (b) => {
      const ozel = etkinOzelAlanlar('kurum');
      return csv(
        ['Kod', 'Ad', 'Sektör', 'Şehir', ...ozel.map((tanim) => tanim.etiket)],
        crmDeposu()
          .kurumlar.filter((k) => gorebilir(b, k.sahip_kodu))
          .map((k) => [
            k.kod,
            k.ad,
            k.sektor,
            k.sehir,
            ...ozel.map((tanim) => ozelHucre(tanim, k.ozel)),
          ]),
      );
    },
  },
};

const EN_COK_SATIR = 500;
const EN_COK_SUTUN = 50;
const HUCRE_EN_UZUN = 500;
const KAYNAKLAR = ['web-formu', 'tavsiye', 'fuar', 'telefon'];

type Liste = Sema<'CrmIceAktarmaListesi'>;
type Satir = Sema<'CrmIceAktarmaSatiri'> & { alanlar: Record<string, unknown> | null };
type Okuma = { tamam: true; liste: Liste; satirlar: Satir[] } | Ret;
type Ret = { tamam: false; kod?: string; mesaj: string };
type Ham = Record<string, string>;
/** Bir satırın sonucu. `alanlar` doluysa satır eklenir. `iz` aynı kaydı dosyada ikinci kez yakalar. */
type SatirSonucu =
  | { durum: 'hatali'; cumle: string }
  | { durum: 'mukerrer'; iz: readonly string[] }
  | { durum: 'yeni'; iz: readonly string[]; alanlar: Record<string, unknown> };

interface ListeKurali {
  /** Kayıt türünün cümlelerdeki adı: yalın hâli ve belirtme hâli. */
  ad: string;
  adi: string;
  /** Başlık ile alan eşlemesi. Başlık küçük harfe çevrilip karşılaştırılır. */
  basliklar: Record<string, string>;
  zorunluBasliklar: readonly string[];
  baslikCumlesi: string;
  /** Satırın kime ait olduğunu söyleyen kısa metin için alanlar. */
  ozet: readonly string[];
  denetle: (b: Baglam, ham: Ham, baglam: IstekBaglami) => SatirSonucu;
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

const LISTE_KURALLARI: Record<Liste, ListeKurali> = {
  aday: {
    ad: 'aday',
    adi: 'adayı',
    basliklar: KISI_BASLIKLARI,
    zorunluBasliklar: ['ad', 'kurum_adi'],
    baslikCumlesi: 'Dosyanın ilk satırında "Ad" ve "Kurum" başlıkları olmalı.',
    ozet: ['ad', 'kurum_adi'],
    denetle: (b, ham, { kaynak, temsilci }) => {
      const dogrulama = adayAlanlariniDogrula(b, {
        ...ham,
        kaynak,
        ...(temsilci ? { sahip_kodu: temsilci } : {}),
      });
      if (!dogrulama.gecerli) return { durum: 'hatali', cumle: dogrulama.mesaj };
      const iz = [sadeAd(ham.eposta || `${ham.ad}|${ham.kurum_adi}`)];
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
    zorunluBasliklar: ['ad'],
    baslikCumlesi: 'Dosyanın ilk satırında "Ad" başlığı olmalı.',
    ozet: ['ad', 'kurum_adi'],
    denetle: (b, ham, { sahip }) => {
      const { kurum_adi: kurumAdi = '', ...alanlar } = ham;
      const dogrulama = kayitAlanlariniDogrula(b, 'kisi-duzenle', alanlar);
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
    zorunluBasliklar: ['ad', 'sektor', 'sehir'],
    baslikCumlesi: 'Dosyanın ilk satırında "Ad", "Sektör" ve "Şehir" başlıkları olmalı.',
    ozet: ['ad', 'sektor', 'sehir'],
    denetle: (b, ham) => {
      const dogrulama = kayitAlanlariniDogrula(b, 'kurum-duzenle', ham);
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
      };
      depo.kurumlar.push(yeni);
      hareketEkle(b, 'kurum', yeni.kod, sahip, { tur: 'kayit' });
    },
  },
};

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
function tabloyuOku(govde: Record<string, unknown> | null): string[][] | Ret {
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

/** Dosyayı okur ve her satırın sonucunu belirler. Önizleme ve içe aktarma aynı sonucu kullanır. */
function dosyayiDenetle(b: Baglam, govde: Record<string, unknown> | null, onizleme = false): Okuma {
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
  const basliklar = (tablo[0] ?? []).map((h) => kural.basliklar[h.trim().toLocaleLowerCase('tr')]);
  if (kural.zorunluBasliklar.some((alan) => !basliklar.includes(alan))) {
    return { tamam: false, mesaj: kural.baslikCumlesi };
  }
  const veri = tablo.slice(1);
  if (veri.length === 0) return { tamam: false, mesaj: `Dosyada ${kural.ad} satırı yok.` };
  if (veri.length > EN_COK_SATIR) {
    return { tamam: false, mesaj: `Dosya en çok ${EN_COK_SATIR} satır olabilir.` };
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
      if (alan) ham[alan] = (hucreler[i] ?? '').trim();
    });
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
    };
    const sonuc = kural.denetle(b, ham, baglam);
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
    return { ...ortak, durum: 'yeni', cumle: `Bu ${kural.ad} eklenecek.`, alanlar: sonuc.alanlar };
  });
  return { tamam: true, liste, satirlar };
}

/** İstekteki satış temsilcisini ve kaynağı yeniden okur. Ekleme adımı aynı bağlamı kullanır. */
function istekBaglami(b: Baglam, govde: Record<string, unknown> | null): IstekBaglami {
  const temsilci = b.personel && typeof govde?.sahip_kodu === 'string' ? govde.sahip_kodu : '';
  return {
    ...(typeof govde?.kaynak === 'string' ? { kaynak: govde.kaynak } : {}),
    ...(temsilci ? { temsilci } : {}),
    sahip: b.ortakKodu ?? temsilci,
  };
}

async function govdeOku(request: Request): Promise<Record<string, unknown> | null> {
  const govde: unknown = await request.json().catch(() => null);
  return typeof govde === 'object' && govde !== null ? (govde as Record<string, unknown>) : null;
}

const ret = (okuma: Ret) => hata(400, okuma.kod ?? 'dosya-gecersiz', okuma.mesaj);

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
      })),
      yeni_sayisi: yeni,
      mukerrer_sayisi: say('mukerrer'),
      hatali_sayisi: say('hatali'),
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

  http.get(`${API}/crm/disa-aktar`, ({ request }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const tur = new URL(request.url).searchParams.get('tur') ?? '';
    const liste = Object.hasOwn(LISTELER, tur) ? LISTELER[tur] : undefined;
    if (!liste) return hata(400, 'liste-gecersiz', 'Dışa aktarılacak listeyi seçin.');
    denetimYaz(b, 'disa-aktarma', `${liste.ad} listesini dışa aktardı.`);
    return new HttpResponse(liste.uret(b), {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${liste.dosya}"`,
        'Cache-Control': 'no-store',
        'X-Ornek-Veri': '1',
      },
    });
  }),
];
