/**
 * Liste hunisi: kişi, kurum ve görev listesinin hunisi.
 *
 * Bütün sayıları, oranları ve cümleleri burası hesaplar. Ön yüz yalnız çizer.
 * - Kişi ve kurum hunisi ilişkinin ne kadar ilerlediğini gösterir. Adımı kaydın en ileri fırsatı
 *   belirler. Kaybedilen fırsat yalnız "Fırsatı olan" adımında sayılır. Satış hunisi de böyle sayar.
 * - Görev hunisinde günü gelmeyen görev yalnız ilk adımda sayılır. Böylece her adım bir önceki
 *   adımın içinde kalır.
 * Yetki kuralı CRM'in diğer uçlarıyla aynıdır: ortak yalnız kendi kayıtlarını görür.
 */
import { http, HttpResponse, type HttpHandler } from 'msw';
import { crmDeposu, gorunenFirsatlar, gorunenGorevler, izinler } from './crm';
import type { FirsatKaydi } from './crmVeri';
import type { Sema } from './tipler';
import { meta } from './veri';
import { API, baglamAl, gorebilir, hata, HATALAR, yanit, type Baglam } from './yardimci';

type Huni = Sema<'CrmListeHunisi'>;
type Adim = Sema<'CrmListeHuniAdimi'>;
type Liste = Huni['liste'];

const BUGUN = meta.bugun;
/** Teklif adımına ulaşan aşamalar. Kaybedilen fırsat bu adıma ulaşmış sayılmaz. */
const TEKLIF_VE_SONRASI = new Set<FirsatKaydi['asama']>(['teklif', 'pazarlik', 'kazanildi']);

/** Oranı dört basamağa yuvarlar. İlk adımda kayıt yoksa oran yoktur. */
function oran(pay: number, payda: number): number | null {
  return payda > 0 ? Math.round((pay / payda) * 10000) / 10000 : null;
}

/** Adımları kurar. Her adımın oranı ilk adıma göredir. */
function adimlariKur(
  adimlar: ReadonlyArray<{ kod: string; ad: string; sayi: number; cumle: string }>,
): Adim[] {
  const ilk = adimlar[0]?.sayi ?? 0;
  return adimlar.map((adim) => ({
    kod: adim.kod,
    ad: adim.ad,
    ulasan_sayisi: adim.sayi,
    ilk_adima_orani: oran(adim.sayi, ilk),
    cumle: adim.cumle,
  }));
}

/** Kişi ve kurum hunisinin dile bağlı parçaları. */
const ILISKI_METINLERI = {
  kisi: {
    ilkAd: 'Kişi',
    listede: (n: number) => (n === 0 ? 'Listenizde kişi yok.' : `Listenizde ${n} kişi var.`),
    firsat: (n: number) => (n === 0 ? 'Fırsatı olan kişi yok.' : `${n} kişinin fırsatı var.`),
    teklif: (n: number) => (n === 0 ? 'Teklif alan kişi yok.' : `${n} kişi teklif aldı.`),
    kazanildi: (n: number) =>
      n === 0 ? 'Satış kazanılan kişi yok.' : `${n} kişiyle satış kazanıldı.`,
    ozet: (ilk: number, son: number) => {
      if (ilk === 0) return 'Henüz kişi yok.';
      if (son === 0) return `${ilk} kişiyle henüz satış kazanılmadı.`;
      return `${ilk} kişinin ${son} tanesiyle satış kazanıldı.`;
    },
  },
  kurum: {
    ilkAd: 'Kurum',
    listede: (n: number) => (n === 0 ? 'Listenizde kurum yok.' : `Listenizde ${n} kurum var.`),
    firsat: (n: number) => (n === 0 ? 'Fırsatı olan kurum yok.' : `${n} kurumun fırsatı var.`),
    teklif: (n: number) => (n === 0 ? 'Teklif alan kurum yok.' : `${n} kurum teklif aldı.`),
    kazanildi: (n: number) =>
      n === 0 ? 'Satış kazanılan kurum yok.' : `${n} kurumla satış kazanıldı.`,
    ozet: (ilk: number, son: number) => {
      if (ilk === 0) return 'Henüz kurum yok.';
      if (son === 0) return `${ilk} kurumla henüz satış kazanılmadı.`;
      return `${ilk} kurumun ${son} tanesiyle satış kazanıldı.`;
    },
  },
} as const;

/**
 * Kişi ve kurum hunisi. Kayıt, fırsatlarından en ileri olanın adımına kadar sayılır.
 * `firsatlari` kaydın görünen fırsatlarını verir.
 */
function iliskiHunisi(
  liste: 'kisi' | 'kurum',
  kayitlar: ReadonlyArray<{ kod: string }>,
  firsatlari: (kod: string) => readonly FirsatKaydi[],
): Huni {
  const metin = ILISKI_METINLERI[liste];
  let firsatli = 0;
  let teklifli = 0;
  let kazanilan = 0;
  for (const kayit of kayitlar) {
    const firsatlar = firsatlari(kayit.kod);
    if (firsatlar.length === 0) continue;
    firsatli += 1;
    if (firsatlar.some((f) => TEKLIF_VE_SONRASI.has(f.asama))) teklifli += 1;
    if (firsatlar.some((f) => f.asama === 'kazanildi')) kazanilan += 1;
  }
  return {
    liste,
    adimlar: adimlariKur([
      {
        kod: liste,
        ad: metin.ilkAd,
        sayi: kayitlar.length,
        cumle: metin.listede(kayitlar.length),
      },
      { kod: 'firsat', ad: 'Fırsatı olan', sayi: firsatli, cumle: metin.firsat(firsatli) },
      { kod: 'teklif', ad: 'Teklif alan', sayi: teklifli, cumle: metin.teklif(teklifli) },
      { kod: 'kazanildi', ad: 'Kazanılan', sayi: kazanilan, cumle: metin.kazanildi(kazanilan) },
    ]),
    cumle: metin.ozet(kayitlar.length, kazanilan),
  };
}

function kisiHunisi(b: Baglam): Huni {
  const firsatlar = gorunenFirsatlar(b);
  return iliskiHunisi(
    'kisi',
    crmDeposu().kisiler.filter((k) => gorebilir(b, k.sahip_kodu)),
    (kod) => firsatlar.filter((f) => f.kisi_kodu === kod),
  );
}

function kurumHunisi(b: Baglam): Huni {
  const firsatlar = gorunenFirsatlar(b);
  return iliskiHunisi(
    'kurum',
    crmDeposu().kurumlar.filter((k) => gorebilir(b, k.sahip_kodu)),
    (kod) => firsatlar.filter((f) => f.kurum_kodu === kod),
  );
}

/**
 * Görev hunisi. Günü gelen görev, günü bugün ya da daha önce olan görevdir.
 * Tamamlanan ve zamanında tamamlanan adımları yalnız günü gelen görevleri sayar.
 * Zamanında tamamlanan görev, gününde ya da daha önce tamamlanan görevdir.
 */
function gorevHunisi(b: Baglam): Huni {
  const gorevler = gorunenGorevler(b);
  const gunuGelen = gorevler.filter((g) => g.bitis_tarihi <= BUGUN);
  const tamamlanan = gunuGelen.filter((g) => g.durum === 'tamamlandi');
  const zamaninda = tamamlanan.filter(
    (g) => typeof g.tamamlanma_tarihi === 'string' && g.tamamlanma_tarihi <= g.bitis_tarihi,
  );
  const [acilanSayi, gelenSayi, bitenSayi, zamanindaSayi] = [
    gorevler.length,
    gunuGelen.length,
    tamamlanan.length,
    zamaninda.length,
  ];
  let ozet = `Günü gelen ${gelenSayi} görevin ${bitenSayi} tanesi tamamlandı.`;
  if (acilanSayi === 0) ozet = 'Henüz görev yok.';
  else if (gelenSayi === 0) ozet = 'Günü gelen görev yok.';
  else if (bitenSayi === 0) ozet = `Günü gelen ${gelenSayi} görevin hiçbiri tamamlanmadı.`;
  return {
    liste: 'gorev',
    adimlar: adimlariKur([
      {
        kod: 'acilan',
        ad: 'Açılan görev',
        sayi: acilanSayi,
        cumle: acilanSayi === 0 ? 'Henüz görev açılmadı.' : `${acilanSayi} görev açıldı.`,
      },
      {
        kod: 'gunu-gelen',
        ad: 'Günü gelen',
        sayi: gelenSayi,
        cumle: gelenSayi === 0 ? 'Günü gelen görev yok.' : `${gelenSayi} görevin günü geldi.`,
      },
      {
        kod: 'tamamlanan',
        ad: 'Tamamlanan',
        sayi: bitenSayi,
        cumle:
          bitenSayi === 0
            ? 'Günü gelen görevlerden tamamlanan yok.'
            : `Günü gelen görevlerin ${bitenSayi} tanesi tamamlandı.`,
      },
      {
        kod: 'zamaninda',
        ad: 'Zamanında tamamlanan',
        sayi: zamanindaSayi,
        cumle:
          zamanindaSayi === 0
            ? 'Gününde tamamlanan görev yok.'
            : `${zamanindaSayi} görev gününde ya da daha önce tamamlandı.`,
      },
    ]),
    cumle: ozet,
  };
}

const HUNILER: Record<Liste, (b: Baglam) => Huni> = {
  kisi: kisiHunisi,
  kurum: kurumHunisi,
  gorev: gorevHunisi,
};
const listeMi = (deger: string | null): deger is Liste => deger !== null && deger in HUNILER;

export const crmListeHunisiIsleyicileri: HttpHandler[] = [
  http.get(`${API}/crm/liste-hunisi`, ({ request }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const liste = new URL(request.url).searchParams.get('liste');
    if (!listeMi(liste)) {
      return hata(400, 'liste-gecersiz', 'Liste listedeki değerlerden biri olmalı.');
    }
    // Kişi ve kurum hunisi satışın kazanma oranını gösterir. Görev hunisi herkese açıktır.
    if (liste !== 'gorev' && !izinler(b).satis_raporu_gorebilir) return HATALAR.yetkiYok();
    return yanit(HUNILER[liste](b));
  }),
];
