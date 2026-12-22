import { http, HttpResponse, type HttpHandler } from 'msw';
import type { Sema } from './tipler';
import {
  altOrtaklar,
  aylikOzetler,
  musteriler,
  ortakAyi,
  ortakAylari,
  ortakHaritasi,
  projeOrtaklari,
  turler,
} from './veri';
import { API, baglamAl, BU_AY, HATALAR, yanit, type Baglam } from './yardimci';
import { izinli, izinsiz } from './eylemler';

type Politika = Sema<'GorunurlukPolitikasi'>;

const PERSONEL_POLITIKASI: Politika = {
  alt_seviye_sayisi: 99,
  ad_gorunur: true,
  toplam_gorunur: true,
  musteri_adi_gorunur: true,
  aciklama: 'Yönetim ekibi bütün ağı görür.',
};

const YALNIZ_KENDI: Politika = {
  alt_seviye_sayisi: 0,
  ad_gorunur: false,
  toplam_gorunur: false,
  musteri_adi_gorunur: false,
  aciklama: 'Ortak yalnız kendi kayıtlarını görür.',
};

const toplamHakedis = new Map<string, number>(
  aylikOzetler.ortak_toplamlari.map((o) => [o.ortak_kodu, o.nakit_hakedis + (o.prim ?? 0)]),
);

/** Ortağın bütün aylardaki hakediş ve prim toplamı. Açıklama ucu da okur. */
export function toplamHakedisi(ortakKodu: string): number {
  return toplamHakedis.get(ortakKodu) ?? 0;
}

function musterileri(ortakKodu: string) {
  return musteriler.filter(
    (m) =>
      m.kapatan_kodu === ortakKodu || (m.tanistiran_kodu === ortakKodu && m.tanistirma_gecerli),
  );
}

/**
 * Rolün ağ politikası. Ortak ve ağ lideri kendi türünün politikasını alır.
 * Böylece ikisi de yalnız kendi alt ağını, politikanın izin verdiği kadar görür.
 */
export function politikaAl(b: Baglam): Politika {
  if (b.personel) return PERSONEL_POLITIKASI;
  if (!b.ortakKodu) return YALNIZ_KENDI;
  const tur = ortakHaritasi.get(b.ortakKodu)?.tur;
  return turler.find((t) => t.kod === tur)?.gorunurluk_politikasi ?? YALNIZ_KENDI;
}

function dugum(
  kod: string,
  seviye: number,
  politika: Politika,
  kalanSeviye: number,
): Sema<'AgDugumu'> {
  const ortak = ortakHaritasi.get(kod);
  const kendisi = seviye === 0;
  const toplamGorunur = kendisi || politika.toplam_gorunur;
  return {
    ortak_kodu: kod,
    ad: kendisi || politika.ad_gorunur ? (ortak?.ad ?? kod) : 'Gizli ortak',
    tur: ortak?.tur ?? '',
    tur_adi: ortak?.tur_adi ?? '',
    seviye,
    bu_ay_hakedis: toplamGorunur ? (ortakAyi(kod, BU_AY)?.toplam_hakedis ?? 0) : null,
    toplam_hakedis: toplamGorunur ? (toplamHakedis.get(kod) ?? 0) : null,
    musteri_sayisi: kendisi || politika.musteri_adi_gorunur ? musterileri(kod).length : null,
    // Tutarı gizli kişide ağ payı açıklanmaz ve raporlanmaz. Açıklama ve rapor tutarı gösterirdi.
    eylemler: [
      toplamGorunur
        ? izinli('acikla')
        : izinsiz('acikla', 'Ağ kuralı bu kişinin tutarlarını size göstermez.'),
      izinli('sor'),
      toplamGorunur
        ? izinli('rapor')
        : izinsiz('rapor', 'Ağ kuralı bu kişinin tutarlarını size göstermez.'),
    ],
    alt_ortaklar:
      kalanSeviye > 0
        ? (altOrtaklar.get(kod) ?? []).map((o) =>
            dugum(o.kod, seviye + 1, politika, kalanSeviye - 1),
          )
        : [],
  };
}

/** Bakan kişinin görebildiği alt ortakların kodları ve seviyeleri. Açıklama ucu da okur. */
export function gorunenler(kok: string, derinlik: number): Map<string, number> {
  const sonuc = new Map<string, number>([[kok, 0]]);
  const sira: Array<[string, number]> = [[kok, 0]];
  while (sira.length > 0) {
    const [kod, seviye] = sira.shift() ?? [kok, 0];
    if (seviye >= derinlik) continue;
    for (const alt of altOrtaklar.get(kod) ?? []) {
      sonuc.set(alt.kod, seviye + 1);
      sira.push([alt.kod, seviye + 1]);
    }
  }
  return sonuc;
}

export const agIsleyicileri: HttpHandler[] = [
  http.get(`${API}/ag`, () => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const politika = politikaAl(b);
    const dugumler =
      b.personel || !b.ortakKodu
        ? projeOrtaklari(b.proje)
            .filter((o) => o.ust_ortak_kodu === null)
            .map((o) => dugum(o.kod, 0, politika, politika.alt_seviye_sayisi))
        : [dugum(b.ortakKodu, 0, politika, politika.alt_seviye_sayisi)];
    return yanit({ dugumler, politika } satisfies Sema<'Ag'>);
  }),

  http.get(`${API}/ag/:ortak_kodu`, ({ params }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const kod = String(params.ortak_kodu);
    const ortak = ortakHaritasi.get(kod);
    if (!ortak || ortak.proje !== b.proje) return HATALAR.kayitYok();
    const politika = politikaAl(b);
    let seviye = 0;
    if (!b.personel) {
      if (!b.ortakKodu) return HATALAR.yetkiYok();
      const goren = gorunenler(b.ortakKodu, politika.alt_seviye_sayisi);
      const bulunan = goren.get(kod);
      if (bulunan === undefined) return HATALAR.yetkiYok();
      seviye = bulunan;
    }
    const kendisi = seviye === 0;
    const toplamGorunur = kendisi || politika.toplam_gorunur;
    // Üst zincir: ortağın üstünden yukarı çıkılır. Bakan ortağa ya da en üste gelince durulur.
    const ustZincir: Sema<'AgZincirHalkasi'>[] = [];
    if (b.personel || !kendisi) {
      let ust = ortak.ust_ortak_kodu;
      while (ust) {
        const ustKendisi = !b.personel && ust === b.ortakKodu;
        ustZincir.unshift({
          ortak_kodu: ust,
          ad:
            ustKendisi || politika.ad_gorunur ? (ortakHaritasi.get(ust)?.ad ?? ust) : 'Gizli ortak',
          kendisi: ustKendisi,
        });
        if (ustKendisi) break;
        ust = ortakHaritasi.get(ust)?.ust_ortak_kodu ?? null;
      }
    }
    const musteriGorunur = kendisi || politika.musteri_adi_gorunur;
    return yanit({
      dugum: dugum(kod, seviye, politika, 0),
      aylar: toplamGorunur
        ? (ortakAylari.get(kod) ?? [])
            .map((a) => ({ ay: a.ay, hakedis: a.toplam_hakedis }))
            .sort((x, y) => y.ay.localeCompare(x.ay))
        : [],
      musteriler: musteriGorunur ? musterileri(kod).map((m) => m.ad) : null,
      ust_zincir: ustZincir,
    } satisfies Sema<'AgOrtakAyrintisi'>);
  }),
];
