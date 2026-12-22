/**
 * CRM dışa aktarma ucu. Kullanıcının görebildiği kayıtları CSV dosyası olarak verir.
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
  kurumBul,
  ozelDegerMetni,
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
            ...ozel.map((tanim): Hucre => {
              const deger = a.ozel[tanim.anahtar];
              if (deger === undefined) return null;
              if (typeof deger === 'number') return deger;
              return tanim.tur === 'tarih' ? String(deger) : ozelDegerMetni(tanim, deger);
            }),
          ]),
      );
    },
  },
  firsat: {
    dosya: 'firsatlar.csv',
    ad: 'fırsat',
    uret: (b) =>
      csv(
        ['Kod', 'Ad', 'Kurum', 'Aşama', 'Tutar', 'Beklenen kapanış', 'Sorumlu'],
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
          ]),
      ),
  },
  kisi: {
    dosya: 'kisiler.csv',
    ad: 'kişi',
    uret: (b) =>
      csv(
        ['Kod', 'Ad', 'Unvan', 'Kurum', 'Telefon', 'E-posta'],
        crmDeposu()
          .kisiler.filter((k) => gorebilir(b, k.sahip_kodu))
          .map((k) => [k.kod, k.ad, k.unvan, kurumBul(k.kurum_kodu)?.ad, k.telefon, k.eposta]),
      ),
  },
  kurum: {
    dosya: 'kurumlar.csv',
    ad: 'kurum',
    uret: (b) =>
      csv(
        ['Kod', 'Ad', 'Sektör', 'Şehir'],
        crmDeposu()
          .kurumlar.filter((k) => gorebilir(b, k.sahip_kodu))
          .map((k) => [k.kod, k.ad, k.sektor, k.sehir]),
      ),
  },
};

const EN_COK_SATIR = 500;
const KAYNAKLAR = ['web-formu', 'tavsiye', 'fuar', 'telefon'];
/** CSV başlığı ile aday alanı eşlemesi. Başlık küçük harfe çevrilip karşılaştırılır. */
const BASLIKLAR: Record<string, string> = {
  ad: 'ad',
  'ad ve soyad': 'ad',
  kurum: 'kurum_adi',
  telefon: 'telefon',
  'e-posta': 'eposta',
  eposta: 'eposta',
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
  return satirlar.filter((s) => s.some((h) => h.trim() !== ''));
}

type Satir = Sema<'CrmIceAktarmaSatiri'> & { alanlar: Record<string, unknown> | null };
type Okuma = { tamam: true; satirlar: Satir[] } | { tamam: false; mesaj: string };

/** Dosyayı okur ve her satırın sonucunu belirler. Önizleme ve içe aktarma aynı sonucu kullanır. */
function dosyayiDenetle(b: Baglam, govde: Record<string, unknown> | null, onizleme = false): Okuma {
  const kaynak = govde?.kaynak;
  if (typeof kaynak !== 'string' || !KAYNAKLAR.includes(kaynak)) {
    return { tamam: false, mesaj: 'Adayların nereden geldiğini seçin.' };
  }
  // Personel adayları başkası adına ekler. Bu yüzden satış temsilcisini seçer.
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
  const ham = typeof govde?.csv === 'string' ? govde.csv.replace(/^\ufeff/, '') : '';
  const ilkSatir = ham.split(/\r?\n/)[0] ?? '';
  const tablo = csvOku(ham, ilkSatir.includes(';') ? ';' : ',');
  const basliklar = (tablo[0] ?? []).map((h) => BASLIKLAR[h.trim().toLocaleLowerCase('tr')]);
  if (!basliklar.includes('ad') || !basliklar.includes('kurum_adi')) {
    return { tamam: false, mesaj: 'Dosyanın ilk satırında "Ad" ve "Kurum" başlıkları olmalı.' };
  }
  const veri = tablo.slice(1);
  if (veri.length === 0) return { tamam: false, mesaj: 'Dosyada aday satırı yok.' };
  if (veri.length > EN_COK_SATIR) {
    return { tamam: false, mesaj: `Dosya en çok ${EN_COK_SATIR} satır olabilir.` };
  }
  const gorulen = new Set<string>();
  const satirlar = veri.map((hucreler, sira): Satir => {
    const ham2: Record<string, string> = {};
    basliklar.forEach((alan, i) => {
      if (alan) ham2[alan] = (hucreler[i] ?? '').trim();
    });
    const ortak = {
      sira: sira + 1,
      ad: ham2.ad ?? '',
      kurum_adi: ham2.kurum_adi ?? '',
      eposta: ham2.eposta || null,
      telefon: ham2.telefon || null,
    };
    const dogrulama = adayAlanlariniDogrula(b, {
      ...ham2,
      kaynak,
      ...(temsilci ? { sahip_kodu: temsilci } : {}),
    });
    if (!dogrulama.gecerli) {
      return { ...ortak, durum: 'hatali', cumle: dogrulama.mesaj, alanlar: null };
    }
    const iz = [ham2.eposta || `${ham2.ad}|${ham2.kurum_adi}`].join('').toLocaleLowerCase('tr');
    if (gorulen.has(iz)) {
      return { ...ortak, durum: 'mukerrer', cumle: 'Bu satır dosyada iki kez var.', alanlar: null };
    }
    gorulen.add(iz);
    if (benzerKayitlar(b, dogrulama.alanlar).length > 0) {
      return { ...ortak, durum: 'mukerrer', cumle: 'Benzer bir kayıt zaten var.', alanlar: null };
    }
    return { ...ortak, durum: 'yeni', cumle: 'Bu aday eklenecek.', alanlar: dogrulama.alanlar };
  });
  return { tamam: true, satirlar };
}

async function govdeOku(request: Request): Promise<Record<string, unknown> | null> {
  const govde: unknown = await request.json().catch(() => null);
  return typeof govde === 'object' && govde !== null ? (govde as Record<string, unknown>) : null;
}

export const crmAktarimIsleyicileri: HttpHandler[] = [
  http.post(`${API}/crm/ice-aktar/onizle`, async ({ request }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const okuma = dosyayiDenetle(b, await govdeOku(request), true);
    if (!okuma.tamam) return hata(400, 'dosya-gecersiz', okuma.mesaj);
    const say = (durum: Satir['durum']) => okuma.satirlar.filter((s) => s.durum === durum).length;
    const yeni = say('yeni');
    return yanit({
      satirlar: okuma.satirlar.map((satir) => ({
        sira: satir.sira,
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
      cumle: `${yeni} aday eklenecek. ${okuma.satirlar.length - yeni} satır eklenmeyecek.`,
    } satisfies Sema<'CrmIceAktarmaOnizleme'>);
  }),

  http.post(`${API}/crm/ice-aktar`, async ({ request }) => {
    const b = yazanBaglami();
    if (b instanceof HttpResponse) return b;
    const okuma = dosyayiDenetle(b, await govdeOku(request));
    if (!okuma.tamam) return hata(400, 'dosya-gecersiz', okuma.mesaj);
    let eklenen = 0;
    for (const satir of okuma.satirlar) {
      if (satir.alanlar) {
        adayOlustur(b, satir.alanlar);
        eklenen += 1;
      }
    }
    const atlanan = okuma.satirlar.length - eklenen;
    denetimYaz(b, 'ice-aktarma', `dosyadan ${eklenen} aday ekledi.`);
    return yanit(
      {
        eklenen_sayisi: eklenen,
        atlanan_sayisi: atlanan,
        cumle: `${eklenen} adayı eklediniz. ${atlanan} satır eklenmedi.`,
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
