/**
 * İçe aktarmanın örnek dosyası, sütun eşlemesi ve büyük dosya aktarımı.
 *
 * Kurallar backend'in kurallarıdır. Kaynak: `crm/aktarim_esleme.py` ve `crm/aktarim_isi.py`.
 * Örnek API'de arka plan işçisi yoktur. İş, ekran durumu her sorduğunda bir adım ilerler:
 * ilk soruda satırların yarısı biter, ikinci soruda aktarım biter ve kayıtlar eklenir.
 */
import { http, HttpResponse, type HttpHandler } from 'msw';
import { crmDeposu, denetimYaz, etkinOzelAlanlar, iceAktaranBaglami } from './crm';
import {
  csv,
  dosyaAlanlari,
  dosyayiDenetle,
  excel,
  govdeOku,
  hucreOku,
  istekBaglami,
  LISTE_KURALLARI,
  LISTELER,
  ret,
  tabloyuOku,
  type Liste,
} from './crmAktarim';
import type { AktarimKaydi } from './crmVeri';
import type { Sema } from './tipler';
import { meta } from './veri';
import { API, hata, yanit, type Baglam } from './yardimci';

const EN_COK_IS_SATIRI = 50_000;
const SORUN_SINIRI = 200;
const LISTE_SINIRI = 5;
const ORNEK_SATIR_SAYISI = 20;
const ORNEK_EN_UZUN = 60;

const AD =
  'ad|adi|ad soyad|adi soyadi|ad ve soyad|isim|isim soyisim|musteri|musteri adi|yetkili|yetkili kisi|ilgili kisi|name|full name';
const KURUM =
  'kurum|kurum adi|firma|firma adi|sirket|sirket adi|isletme|isletme adi|magaza|magaza adi|ticari unvan|company|company name';
const KISI = {
  ad: AD,
  kurum_adi: KURUM,
  telefon:
    'telefon|telefon no|telefon numarasi|tel|tel no|cep|cep tel|cep telefonu|cep no|gsm|gsm no|mobil|phone|mobile',
  eposta: 'e posta|eposta|e posta adresi|eposta adresi|mail|e mail|email|mail adresi',
};
const BOLGE = {
  sehir: 'sehir|sehri|il|city',
  ilce: 'ilce|ilcesi|district',
  is_merkezi: 'is merkezi|is merkezi adi|ticaret merkezi|sanayi sitesi|carsi',
};
/** Başlığın yaygın yazımları. Yazımlar `sadeBaslik` ile sadeleşmiş hâldedir. */
const YAYGIN_BASLIKLAR: Record<Liste, Record<string, string>> = {
  aday: { ...KISI, ...BOLGE },
  kisi: { ...KISI, unvan: 'unvan|gorev|gorevi|pozisyon|title' },
  kurum: {
    ad: `ad|adi|${KURUM}`,
    sektor: 'sektor|sektoru|faaliyet alani|is kolu|industry',
    ...BOLGE,
  },
};
const HARFLER: Record<string, string> = {
  ç: 'c',
  ğ: 'g',
  ı: 'i',
  ö: 'o',
  ş: 's',
  ü: 'u',
  â: 'a',
  î: 'i',
  û: 'u',
};

const kucuk = (metin: string) => metin.trim().toLocaleLowerCase('tr');
const sadeBaslik = (metin: string) =>
  kucuk(metin)
    .replace(/[çğıöşüâîû]/g, (harf) => HARFLER[harf] ?? harf)
    .replace(/[^0-9a-z]+/g, ' ')
    .trim();

const listeMi = (deger: unknown): deger is Liste =>
  typeof deger === 'string' && Object.hasOwn(LISTE_KURALLARI, deger);
const listeHatasi = () => hata(400, 'liste-gecersiz', 'Liste aday, kisi ya da kurum olmalı.');

function sutunlariEsle(liste: Liste, tablo: string[][]): Sema<'CrmIceAktarmaSutunlari'> {
  const kural = LISTE_KURALLARI[liste];
  const basliklar = tablo[0] ?? [];
  const ornekler = tablo.slice(1, ORNEK_SATIR_SAYISI + 1);
  const ozel = new Map(etkinOzelAlanlar(liste).map((x) => [kucuk(x.etiket), x.anahtar]));
  const eslesen = new Map<number, { alan: string; durum: 'taninan' | 'onerilen' }>();
  const yaz = (sira: number, alan: string | undefined, durum: 'taninan' | 'onerilen') => {
    // Bir alan yalnız bir sütundan okunur. Önce gelen sütun kazanır.
    if (!alan || eslesen.has(sira) || [...eslesen.values()].some((x) => x.alan === alan)) return;
    eslesen.set(sira, { alan, durum });
  };
  basliklar.forEach((baslik, i) => {
    yaz(i, kural.basliklar[kucuk(baslik)] ?? ozel.get(kucuk(baslik)), 'taninan');
  });
  // Öneri, tanınan başlıklardan sonra verilir.
  for (const [alan, yazimlar] of Object.entries(YAYGIN_BASLIKLAR[liste])) {
    basliklar.forEach((baslik, i) => {
      if (yazimlar.split('|').includes(sadeBaslik(baslik))) yaz(i, alan, 'onerilen');
    });
  }
  const taninmayan = basliklar.flatMap((baslik, i) =>
    eslesen.has(i) ? [] : [baslik.trim() || `${i + 1}. sütun`],
  );
  return {
    sutunlar: basliklar.map((baslik, i) => ({
      sira: i + 1,
      baslik: baslik.trim(),
      ornek:
        ornekler
          .map((satir) => hucreOku(satir[i]))
          .find((deger) => deger !== '')
          ?.slice(0, ORNEK_EN_UZUN) ?? '',
      alan: eslesen.get(i)?.alan ?? null,
      durum: eslesen.get(i)?.durum ?? 'taninmayan',
    })),
    alanlar: dosyaAlanlari(liste),
    cumle: `Dosyada ${basliklar.length} sütun var. ${
      taninmayan.length > 0
        ? `Şu sütunları tanımadık: ${taninmayan.join(', ')}.`
        : 'Bütün sütunların alanı bulundu.'
    }`,
  };
}

function gorunum(kayit: AktarimKaydi): Sema<'CrmIceAktarmaIsi'> {
  const { ad, adi } = LISTE_KURALLARI[kayit.liste];
  const cumleler = {
    bekliyor: 'Aktarım sırada bekliyor. Bu sayfadan çıkabilirsiniz.',
    suruyor: `${kayit.toplam} satırın ${kayit.islenen} satırı bitti. Bu sayfadan çıkabilirsiniz.`,
    bitti: `${kayit.eklenen} ${adi} eklediniz. ${kayit.toplam - kayit.eklenen} satır eklenmedi.`,
    durdu:
      'Aktarım yarıda kaldı. Devam ederseniz aktarım kaldığı satırdan sürer. Eklenen kayıtlar yeniden eklenmez.',
    birakildi: `Aktarımı bıraktınız. ${
      kayit.eklenen > 0 ? `Eklediğiniz ${kayit.eklenen} ${ad} duruyor.` : 'Hiç kayıt eklenmedi.'
    } Dosyanın satırları silindi.`,
  };
  return {
    kod: kayit.kod,
    liste: kayit.liste,
    dosya_adi: kayit.dosya_adi,
    durum: kayit.durum,
    toplam: kayit.toplam,
    islenen: kayit.islenen,
    yuzde: Math.floor((kayit.islenen * 100) / kayit.toplam),
    eklenen_sayisi: kayit.eklenen,
    mukerrer_sayisi: kayit.mukerrer,
    hatali_sayisi: kayit.hatali,
    sorunlar: kayit.sorunlar,
    baslangic: kayit.baslangic,
    cumle: cumleler[kayit.durum],
  };
}

/** İşi bir adım ilerletir. Son adımda kayıtlar eklenir. */
function ilerlet(b: Baglam, kayit: AktarimKaydi): void {
  if (kayit.durum === 'bekliyor') {
    kayit.durum = 'suruyor';
    kayit.islenen = Math.floor(kayit.toplam / 2);
    return;
  }
  if (kayit.durum !== 'suruyor') return;
  const okuma = dosyayiDenetle(b, kayit.govde, false, EN_COK_IS_SATIRI);
  if (!okuma.tamam) {
    kayit.durum = 'durdu';
    return;
  }
  const kural = LISTE_KURALLARI[kayit.liste];
  const baglam = istekBaglami(b, kayit.govde);
  for (const satir of okuma.satirlar) {
    if (satir.alanlar) {
      kural.ekle(b, satir.alanlar, baglam);
      kayit.eklenen += 1;
    } else if (satir.durum !== 'yeni') {
      if (satir.durum === 'mukerrer') kayit.mukerrer += 1;
      else kayit.hatali += 1;
      if (kayit.sorunlar.length < SORUN_SINIRI) {
        const { sira, ozet, durum, cumle } = satir;
        kayit.sorunlar.push({ sira, ozet, durum, cumle });
      }
    }
  }
  kayit.islenen = kayit.toplam;
  kayit.durum = 'bitti';
  kayit.govde = {};
  denetimYaz(b, 'ice-aktarma', `dosyadan ${kayit.eklenen} ${kural.ad} ekledi.`);
}

/** İşi yalnız başlatan kullanıcı görür. Örnek API'de kullanıcıyı rol ve ortak kodu ayırır. */
const sahibi = (b: Baglam) => `${b.proje}|${b.rol}|${b.ortakKodu ?? ''}`;
const bul = (b: Baglam, kod: unknown) =>
  crmDeposu().aktarimlar.find((x) => x.kod === kod && x.sahibi === sahibi(b));
const bulunamadi = () => hata(404, 'aktarim-yok', 'Bu aktarım bulunamadı.');

export const crmAktarimIsiIsleyicileri: HttpHandler[] = [
  http.get(`${API}/crm/ice-aktar/sablon`, async ({ request }) => {
    const b = iceAktaranBaglami();
    if (b instanceof HttpResponse) return b;
    const sorgu = new URL(request.url).searchParams;
    const liste = sorgu.get('liste') ?? 'aday';
    if (!listeMi(liste)) return listeHatasi();
    const bicim = sorgu.get('bicim') ?? 'xlsx';
    if (bicim !== 'csv' && bicim !== 'xlsx') {
      return hata(400, 'bicim-gecersiz', 'Dosya biçimini listeden seçin.');
    }
    const alanlar = dosyaAlanlari(liste);
    const { ornek } = LISTE_KURALLARI[liste];
    const tablo = {
      basliklar: alanlar.map((alan) => alan.ad),
      satirlar: [alanlar.map((alan) => ornek[alan.kod])],
    };
    const tanim = LISTELER[liste];
    const govde = bicim === 'xlsx' ? await excel(tanim?.sayfa ?? 'Örnek', tablo) : csv(tablo);
    return new HttpResponse(govde, {
      headers: {
        'Content-Type':
          bicim === 'xlsx'
            ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
            : 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="ornek-${tanim?.dosya}.${bicim}"`,
        'Cache-Control': 'no-store',
        'X-Ornek-Veri': '1',
      },
    });
  }),

  http.post(`${API}/crm/ice-aktar/sutunlar`, async ({ request }) => {
    const b = iceAktaranBaglami();
    if (b instanceof HttpResponse) return b;
    const govde = await govdeOku(request);
    const liste = govde?.liste ?? 'aday';
    if (!listeMi(liste)) return listeHatasi();
    const tablo = tabloyuOku(govde);
    if (!Array.isArray(tablo)) return ret(tablo);
    if (tablo.length === 0) {
      return hata(400, 'dosya-gecersiz', `Dosyada ${LISTE_KURALLARI[liste].ad} satırı yok.`);
    }
    return yanit(sutunlariEsle(liste, tablo));
  }),

  http.get(`${API}/crm/ice-aktar/isler`, ({ request }) => {
    const b = iceAktaranBaglami();
    if (b instanceof HttpResponse) return b;
    const liste = new URL(request.url).searchParams.get('liste') ?? 'aday';
    if (!listeMi(liste)) return listeHatasi();
    const isler = crmDeposu()
      .aktarimlar.filter((x) => x.liste === liste && x.sahibi === sahibi(b))
      .slice(-LISTE_SINIRI)
      .reverse();
    return yanit({ isler: isler.map(gorunum) } satisfies Sema<'CrmIceAktarmaIsleri'>);
  }),

  http.post(`${API}/crm/ice-aktar/isler`, async ({ request }) => {
    const b = iceAktaranBaglami();
    if (b instanceof HttpResponse) return b;
    const govde = await govdeOku(request);
    const okuma = dosyayiDenetle(b, govde, false, EN_COK_IS_SATIRI);
    if (!okuma.tamam || !govde) {
      return okuma.tamam ? listeHatasi() : ret(okuma);
    }
    const depo = crmDeposu();
    const bitmeyenler = depo.aktarimlar.filter(
      (x) => x.sahibi === sahibi(b) && x.durum !== 'bitti' && x.durum !== 'birakildi',
    );
    const ayni = bitmeyenler.find((x) => JSON.stringify(x.govde) === JSON.stringify(govde));
    if (ayni) return yanit(gorunum(ayni), 202);
    if (bitmeyenler.some((x) => x.durum !== 'durdu')) {
      const cumle = 'Önceki aktarım sürüyor. Bitince yeni dosyayı aktarın.';
      return hata(409, 'aktarim-suruyor', cumle);
    }
    const kayit: AktarimKaydi = {
      kod: `aktarim-${depo.aktarimlar.length + 1}`,
      sahibi: sahibi(b),
      liste: okuma.liste,
      dosya_adi: typeof govde.dosya_adi === 'string' ? govde.dosya_adi : '',
      durum: 'bekliyor',
      toplam: okuma.satirlar.length,
      islenen: 0,
      eklenen: 0,
      mukerrer: 0,
      hatali: 0,
      sorunlar: [],
      baslangic: meta.bugun,
      govde,
    };
    depo.aktarimlar.push(kayit);
    denetimYaz(
      b,
      'ice-aktarma',
      `${kayit.toplam} satırlık ${LISTE_KURALLARI[kayit.liste].ad} dosyasının aktarımını başlattı.`,
    );
    return yanit(gorunum(kayit), 202);
  }),

  http.get(`${API}/crm/ice-aktar/isler/:kod`, ({ params }) => {
    const b = iceAktaranBaglami();
    if (b instanceof HttpResponse) return b;
    const kayit = bul(b, params.kod);
    if (!kayit) return bulunamadi();
    ilerlet(b, kayit);
    return yanit(gorunum(kayit));
  }),

  http.post(`${API}/crm/ice-aktar/isler/:kod/devam`, ({ params }) => {
    const b = iceAktaranBaglami();
    if (b instanceof HttpResponse) return b;
    const kayit = bul(b, params.kod);
    if (!kayit) return bulunamadi();
    if (kayit.durum === 'durdu') kayit.durum = 'bekliyor';
    return yanit(gorunum(kayit), 202);
  }),

  http.post(`${API}/crm/ice-aktar/isler/:kod/birak`, ({ params }) => {
    const b = iceAktaranBaglami();
    if (b instanceof HttpResponse) return b;
    const kayit = bul(b, params.kod);
    if (!kayit) return bulunamadi();
    if (kayit.durum === 'bitti') {
      const cumle = 'Bu aktarım zaten bitti. Dosyanın satırları silindi.';
      return hata(409, 'aktarim-bitti', cumle);
    }
    if (kayit.durum !== 'birakildi') {
      // Satırlar hemen silinir. Eklenen kayıtlar kalır.
      kayit.durum = 'birakildi';
      kayit.govde = {};
      kayit.sorunlar = [];
      const { ad } = LISTE_KURALLARI[kayit.liste];
      denetimYaz(
        b,
        'ice-aktarma',
        `${ad} dosyasının aktarımını bıraktı. Aktarım ${kayit.eklenen} ${ad} eklemişti.`,
      );
    }
    return yanit(gorunum(kayit));
  }),
];
