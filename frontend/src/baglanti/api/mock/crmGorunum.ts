/**
 * CRM görünüm uçları: huni, özet tablo (pivot), takvim ve zaman çizelgesi.
 *
 * Bütün sayıları, toplamları ve oranları burası hesaplar. Ön yüz yalnız gösterir.
 * Yetki kuralı CRM'in diğer uçlarıyla aynıdır: ortak yalnız kendi kayıtlarını görür.
 */
import { http, HttpResponse, type HttpHandler } from 'msw';
import { AY_DESENI, ayEkle, ayMetni, kurus } from './bicim';
import { acikMi, crmDeposu, gorunenFirsatlar, kayitBul } from './crm';
import { talepTakvimOlaylari } from './crmDestek';
import {
  ADAY_DURUM_ADLARI,
  ASAMALAR,
  KAYIP_NEDENLERI,
  KURUMLAR,
  ZAMAN_KAYITLARI,
  type AdayKaydi,
  type FirsatKaydi,
} from './crmVeri';
import type { Sema } from './tipler';
import { meta, ortakHaritasi } from './veri';
import { API, aySorgusu, baglamAl, gorebilir, hata, HATALAR, yanit, type Baglam } from './yardimci';

const BUGUN = meta.bugun;
const GUN_MS = 24 * 60 * 60 * 1000;
const TARIH_DESENI = /^\d{4}-\d{2}-\d{2}$/;

function tarihOku(iso: string): Date {
  const [yil = 0, ay = 1, gun = 1] = iso.split('-').map(Number);
  return new Date(Date.UTC(yil, ay - 1, gun));
}

function tarihYaz(tarih: Date): string {
  return tarih.toISOString().slice(0, 10);
}

function gunEkle(iso: string, gun: number): string {
  return tarihYaz(new Date(tarihOku(iso).getTime() + gun * GUN_MS));
}

/** Haftanın günü. 1 Pazartesi, 7 Pazar demektir. */
function haftaGunu(iso: string): number {
  return ((tarihOku(iso).getUTCDay() + 6) % 7) + 1;
}

function haftaBasi(iso: string): string {
  return gunEkle(iso, 1 - haftaGunu(iso));
}

/** Oranı dört basamağa yuvarlar. Payda sıfırsa oran yoktur. */
function oran(pay: number, payda: number): number | null {
  return payda > 0 ? Math.round((pay / payda) * 10000) / 10000 : null;
}

function toplam(firsatlar: readonly FirsatKaydi[]): number {
  return kurus(firsatlar.reduce((ara, f) => ara + f.tutar, 0));
}

const SIRA = new Map(ASAMALAR.map((a) => [a.kod, a.sira]));
/** Huni adımları: süren aşamalar ve kazanılan aşama. Kaybedilen aşama huninin adımı değildir. */
const HUNI_ADIMLARI = ASAMALAR.filter((a) => a.kod !== 'kaybedildi');

function huni(b: Baglam): Sema<'CrmHuni'> {
  const firsatlar = gorunenFirsatlar(b);
  const kaybedilen = firsatlar.filter((f) => f.asama === 'kaybedildi');
  const adimlar: Sema<'CrmHuniAdimi'>[] = [];
  let onceki: number | null = null;
  for (const adim of HUNI_ADIMLARI) {
    // Kaybedilen fırsatın hangi aşamada kaybedildiği bilinmez. Bu yüzden yalnız ilk adımda sayılır.
    const ulasan = firsatlar.filter((f) =>
      f.asama === 'kaybedildi' ? adim.sira === 1 : (SIRA.get(f.asama) ?? 0) >= adim.sira,
    );
    adimlar.push({
      kod: adim.kod,
      ad: adim.ad,
      ulasan_sayisi: ulasan.length,
      ulasan_tutar: toplam(ulasan),
      gecis_orani: onceki === null ? null : oran(ulasan.length, onceki),
    });
    onceki = ulasan.length;
  }
  const kazanilan = firsatlar.filter((f) => f.asama === 'kazanildi').length;
  return {
    adimlar,
    kaybedilen_sayisi: kaybedilen.length,
    kazanma_orani: oran(kazanilan, firsatlar.length),
  };
}

function hucreler(firsatlar: readonly FirsatKaydi[]): Sema<'CrmPivotHucresi'>[] {
  return ASAMALAR.map((asama) => {
    const icindekiler = firsatlar.filter((f) => f.asama === asama.kod);
    return {
      sutun: asama.kod,
      firsat_sayisi: icindekiler.length,
      toplam_tutar: toplam(icindekiler),
    };
  });
}

const BELIRSIZ = 'belirsiz';

function pivot(b: Baglam, boyut: Sema<'CrmPivotBoyutu'>): Sema<'CrmPivot'> {
  const firsatlar = gorunenFirsatlar(b);
  const gruplar = new Map<string, FirsatKaydi[]>();
  for (const f of firsatlar) {
    const anahtar =
      boyut === 'kurum' ? f.kurum_kodu : (f.beklenen_kapanis?.slice(0, 7) ?? BELIRSIZ);
    gruplar.set(anahtar, [...(gruplar.get(anahtar) ?? []), f]);
  }
  const kurumAdi = new Map(KURUMLAR.map((k) => [k.kod, k.ad]));
  const satirlar = [...gruplar.entries()].map(([kod, grup]) => {
    let ad = 'Günü belirsiz';
    if (boyut === 'kurum') ad = kurumAdi.get(kod) ?? kod;
    else if (kod !== BELIRSIZ) ad = ayMetni(kod);
    return {
      kod,
      ad,
      hucreler: hucreler(grup),
      firsat_sayisi: grup.length,
      toplam_tutar: toplam(grup),
    };
  });
  satirlar.sort((x, y) => {
    if (boyut === 'kurum') return x.ad.localeCompare(y.ad, 'tr');
    // Günü belirsiz fırsatlar en sonda durur.
    if (x.kod === BELIRSIZ) return 1;
    if (y.kod === BELIRSIZ) return -1;
    return x.kod.localeCompare(y.kod);
  });
  return {
    satir_boyutu: boyut,
    sutunlar: ASAMALAR.map((a) => ({ kod: a.kod, ad: a.ad })),
    satirlar,
    sutun_toplamlari: hucreler(firsatlar),
    firsat_sayisi: firsatlar.length,
    toplam_tutar: toplam(firsatlar),
  };
}

function takvim(b: Baglam, ay: string, kayitTuru: string | null): Sema<'CrmTakvim'> {
  const depo = crmDeposu();
  const olaylar = new Map<string, Sema<'CrmTakvimOlayi'>[]>();
  const ekle = (tarih: string, olay: Sema<'CrmTakvimOlayi'>) =>
    olaylar.set(tarih, [...(olaylar.get(tarih) ?? []), olay]);

  // Talep takvimi yalnız çözüm süresinin bittiği günleri gösterir. Talebin görevi yoktur.
  if (kayitTuru === 'talep') {
    for (const { tarih, olay } of talepTakvimOlaylari(b, ay)) ekle(tarih, olay);
  }
  for (const g of depo.gorevler) {
    if (g.durum !== 'acik' || !g.bitis_tarihi.startsWith(ay)) continue;
    if (kayitTuru !== null && g.kayit_turu !== kayitTuru) continue;
    const kayit = kayitBul(g.kayit_turu, g.kayit_kodu);
    if (!kayit || !gorebilir(b, kayit.sahip)) continue;
    ekle(g.bitis_tarihi, {
      kimlik: g.kod,
      tur: 'gorev',
      baslik: g.baslik,
      kayit_turu: g.kayit_turu,
      kayit_kodu: g.kayit_kodu,
      kayit_adi: kayit.ad,
    });
  }
  // Kapanış günü yalnız fırsat takviminde ve ortak takvimde görünür.
  const kapanislar = kayitTuru === null || kayitTuru === 'firsat' ? gorunenFirsatlar(b) : [];
  for (const f of kapanislar) {
    if (!acikMi(f) || !f.beklenen_kapanis?.startsWith(ay)) continue;
    ekle(f.beklenen_kapanis, {
      kimlik: `KPN-${f.kod}`,
      tur: 'kapanis',
      baslik: 'Fırsatın beklenen kapanış günü.',
      kayit_turu: 'firsat',
      kayit_kodu: f.kod,
      kayit_adi: f.ad,
    });
  }

  const gunler: Sema<'CrmTakvimGunu'>[] = [];
  for (let tarih = `${ay}-01`; tarih.startsWith(ay); tarih = gunEkle(tarih, 1)) {
    gunler.push({
      tarih,
      hafta_gunu: haftaGunu(tarih),
      bugun: tarih === BUGUN,
      olaylar: (olaylar.get(tarih) ?? []).sort((x, y) => x.kimlik.localeCompare(y.kimlik)),
    });
  }
  return {
    ay,
    onceki_ay: ayEkle(ay, -1),
    sonraki_ay: ayEkle(ay, 1),
    gunler,
    olay_sayisi: gunler.reduce((ara, gun) => ara + gun.olaylar.length, 0),
  };
}

function zamanCizelgesi(b: Baglam, baslangic: string): Sema<'CrmZamanCizelgesi'> {
  const tarihler = Array.from({ length: 7 }, (_, sira) => gunEkle(baslangic, sira));
  const hafta = new Set(tarihler);
  const satirlar = new Map<string, Sema<'CrmZamanSatiri'>>();
  for (const z of ZAMAN_KAYITLARI) {
    if (!hafta.has(z.tarih)) continue;
    const kayit = kayitBul(z.kayit_turu, z.kayit_kodu);
    if (!kayit || !gorebilir(b, kayit.sahip)) continue;
    const anahtar = `${z.kayit_turu}:${z.kayit_kodu}`;
    const satir = satirlar.get(anahtar) ?? {
      kayit_turu: z.kayit_turu,
      kayit_kodu: z.kayit_kodu,
      kayit_adi: kayit.ad,
      hucreler: tarihler.map((tarih) => ({ tarih, dakika: 0 })),
      toplam_dakika: 0,
    };
    const hucre = satir.hucreler.find((h) => h.tarih === z.tarih);
    if (hucre) hucre.dakika += z.dakika;
    satir.toplam_dakika += z.dakika;
    satirlar.set(anahtar, satir);
  }
  const liste = [...satirlar.values()].sort(
    (x, y) => y.toplam_dakika - x.toplam_dakika || x.kayit_kodu.localeCompare(y.kayit_kodu),
  );
  return {
    hafta_baslangici: baslangic,
    onceki_hafta: gunEkle(baslangic, -7),
    sonraki_hafta: gunEkle(baslangic, 7),
    gunler: tarihler.map((tarih, sira) => ({
      tarih,
      hafta_gunu: sira + 1,
      bugun: tarih === BUGUN,
      toplam_dakika: liste.reduce((ara, satir) => ara + (satir.hucreler[sira]?.dakika ?? 0), 0),
    })),
    satirlar: liste,
    toplam_dakika: liste.reduce((ara, satir) => ara + satir.toplam_dakika, 0),
  };
}

const OLASILIK = new Map(ASAMALAR.map((a) => [a.kod, a.olasilik]));

/** Fırsatların beklenen değeri: tutar çarpı aşamanın kazanma olasılığı. */
function beklenen(firsatlar: readonly FirsatKaydi[]): number {
  return kurus(firsatlar.reduce((ara, f) => ara + f.tutar * (OLASILIK.get(f.asama) ?? 0), 0));
}

function performans(firsatlar: readonly FirsatKaydi[]) {
  const acik = firsatlar.filter(acikMi);
  const kazanilan = firsatlar.filter((f) => f.asama === 'kazanildi');
  const kaybedilen = firsatlar.filter((f) => f.asama === 'kaybedildi');
  return {
    acik_sayisi: acik.length,
    acik_tutar: toplam(acik),
    kazanilan_sayisi: kazanilan.length,
    kazanilan_tutar: toplam(kazanilan),
    kaybedilen_sayisi: kaybedilen.length,
    // Kazanma oranı kapanan fırsatlar içindir: kazanılan bölü kazanılan ve kaybedilen.
    kazanma_orani: oran(kazanilan.length, kazanilan.length + kaybedilen.length),
  };
}

function rapor(b: Baglam): Sema<'CrmRapor'> {
  const firsatlar = gorunenFirsatlar(b);
  const acik = firsatlar.filter(acikMi);
  const aylar = new Map<string, FirsatKaydi[]>();
  for (const f of acik) {
    const ay = f.beklenen_kapanis?.slice(0, 7) ?? BELIRSIZ;
    aylar.set(ay, [...(aylar.get(ay) ?? []), f]);
  }
  const sahipler = new Map<string, FirsatKaydi[]>();
  for (const f of firsatlar) sahipler.set(f.sahip_kodu, [...(sahipler.get(f.sahip_kodu) ?? []), f]);
  const kaybedilen = firsatlar.filter((f) => f.asama === 'kaybedildi');
  return {
    hat: { ...performans(firsatlar), beklenen_tutar: beklenen(acik) },
    tahmin: [...aylar.entries()]
      .sort(([x], [y]) => {
        if (x === BELIRSIZ) return 1;
        if (y === BELIRSIZ) return -1;
        return x.localeCompare(y);
      })
      .map(([kod, grup]) => ({
        kod,
        ad: kod === BELIRSIZ ? 'Günü belirsiz' : ayMetni(kod),
        firsat_sayisi: grup.length,
        toplam_tutar: toplam(grup),
        beklenen_tutar: beklenen(grup),
      })),
    sorumlular: [...sahipler.entries()]
      .map(([kod, grup]) => ({
        kod,
        ad: ortakHaritasi.get(kod)?.ad ?? 'Çözüm ortağı',
        ...performans(grup),
      }))
      .sort((x, y) => y.kazanilan_tutar - x.kazanilan_tutar || x.ad.localeCompare(y.ad, 'tr')),
    kayip_nedenleri: KAYIP_NEDENLERI.map((neden) => {
      const grup = kaybedilen.filter((f) => f.kayip_nedeni === neden.kod);
      return {
        kod: neden.kod,
        ad: neden.ad,
        firsat_sayisi: grup.length,
        toplam_tutar: toplam(grup),
      };
    })
      .filter((satir) => satir.firsat_sayisi > 0)
      .sort((x, y) => y.firsat_sayisi - x.firsat_sayisi || y.toplam_tutar - x.toplam_tutar),
  };
}

type AdayDurumu = Sema<'CrmAdayDurumu'>;
const ADAY_DURUMLARI = Object.keys(ADAY_DURUM_ADLARI) as AdayDurumu[];
const KAYNAK_ADLARI: Record<Sema<'CrmAdayKaynagi'>, string> = {
  'web-formu': 'Web formu',
  tavsiye: 'Tavsiye',
  fuar: 'Fuar',
  telefon: 'Telefon',
};
/** Aday hunisinin adımları. Kayıp aday adım değildir. */
const ADAY_HUNI_ADIMLARI: readonly AdayDurumu[] = ['yeni', 'gorusuluyor', 'uygun', 'donustu'];
const KURUMSUZ = 'kurumsuz';

function gorunenAdaylar(b: Baglam): AdayKaydi[] {
  return crmDeposu().adaylar.filter((a) => gorebilir(b, a.sahip_kodu));
}

const trSirasi = (x: { ad: string }, y: { ad: string }) => x.ad.localeCompare(y.ad, 'tr');

/** Panonun sütunları. Adaylar duruma, kişiler kuruma, kurumlar şehre göre gruplanır. */
function gruplar(b: Baglam, liste: string): Sema<'CrmGrupListesi'> | null {
  const depo = crmDeposu();
  let sonuc: Sema<'CrmGrup'>[];
  if (liste === 'aday') {
    const adaylar = gorunenAdaylar(b);
    sonuc = ADAY_DURUMLARI.map((durum) => {
      const kodlar = adaylar.filter((a) => a.durum === durum).map((a) => a.kod);
      return {
        kod: durum,
        ad: ADAY_DURUM_ADLARI[durum],
        sayi: kodlar.length,
        kayit_kodlari: kodlar,
      };
    });
  } else if (liste === 'kisi') {
    const kisiler = depo.kisiler.filter((k) => gorebilir(b, k.sahip_kodu));
    const kurumlar = depo.kurumlar.filter(
      (k) => gorebilir(b, k.sahip_kodu) && kisiler.some((kisi) => kisi.kurum_kodu === k.kod),
    );
    const kurumlular = new Set(kurumlar.map((k) => k.kod));
    const kurumsuzlar = kisiler.filter((k) => !k.kurum_kodu || !kurumlular.has(k.kurum_kodu));
    sonuc = [...kurumlar].sort(trSirasi).map((kurum) => {
      const kodlar = kisiler.filter((k) => k.kurum_kodu === kurum.kod).map((k) => k.kod);
      return { kod: kurum.kod, ad: kurum.ad, sayi: kodlar.length, kayit_kodlari: kodlar };
    });
    if (kurumsuzlar.length > 0) {
      sonuc.push({
        kod: KURUMSUZ,
        ad: 'Kurumu olmayanlar',
        sayi: kurumsuzlar.length,
        kayit_kodlari: kurumsuzlar.map((k) => k.kod),
      });
    }
  } else if (liste === 'kurum') {
    const kurumlar = depo.kurumlar.filter((k) => gorebilir(b, k.sahip_kodu));
    sonuc = [...new Set(kurumlar.map((k) => k.sehir))]
      .map((sehir) => ({ ad: sehir }))
      .sort(trSirasi)
      .map(({ ad }) => {
        const kodlar = kurumlar.filter((k) => k.sehir === ad).map((k) => k.kod);
        return { kod: ad, ad, sayi: kodlar.length, kayit_kodlari: kodlar };
      });
  } else return null;
  return { gruplar: sonuc, toplam: sonuc.reduce((ara, grup) => ara + grup.sayi, 0) };
}

/** Aday hunisi. Bir adıma ulaşan aday, o adımda ya da sonraki adımda olan adaydır. */
function adayHunisi(b: Baglam): Sema<'CrmAdayHunisi'> {
  const adaylar = gorunenAdaylar(b);
  const kayip = adaylar.filter((a) => a.durum === 'kayip').length;
  const sira = (durum: AdayDurumu) => ADAY_HUNI_ADIMLARI.indexOf(durum);
  let onceki: number | null = null;
  const adimlar = ADAY_HUNI_ADIMLARI.map((kod, adimSirasi) => {
    // Kayıp adayın hangi adımda kaybedildiği bilinmez. Bu yüzden yalnız ilk adımda sayılır.
    const ulasan =
      adaylar.filter((a) => a.durum !== 'kayip' && sira(a.durum) >= adimSirasi).length +
      (adimSirasi === 0 ? kayip : 0);
    const adim = {
      kod,
      ad: ADAY_DURUM_ADLARI[kod],
      ulasan_sayisi: ulasan,
      gecis_orani: onceki === null ? null : oran(ulasan, onceki),
    };
    onceki = ulasan;
    return adim;
  });
  return {
    adimlar,
    kayip_sayisi: kayip,
    donusum_orani: oran(adaylar.filter((a) => a.durum === 'donustu').length, adaylar.length),
  };
}

type Secenek = { kod: string; ad: string };

/** İki boyutlu sayım tablosu kurar. Satırı ve sütunu kaydın iki alanı belirler. */
function sayimKur<T>(
  kayitlar: readonly T[],
  basliklar: [satir: string, sutun: string],
  satirlar: readonly Secenek[],
  sutunlar: readonly Secenek[],
  alanlar: [satir: (kayit: T) => string, sutun: (kayit: T) => string],
): Sema<'CrmSayimTablosu'> {
  const say = (satir: string | null, sutun: string | null) =>
    kayitlar.filter(
      (k) =>
        (satir === null || alanlar[0](k) === satir) && (sutun === null || alanlar[1](k) === sutun),
    ).length;
  return {
    satir_basligi: basliklar[0],
    sutun_basligi: basliklar[1],
    sutunlar: [...sutunlar],
    satirlar: satirlar.map((satir) => ({
      kod: satir.kod,
      ad: satir.ad,
      hucreler: sutunlar.map((sutun) => ({ sutun: sutun.kod, sayi: say(satir.kod, sutun.kod) })),
      toplam: say(satir.kod, null),
    })),
    sutun_toplamlari: sutunlar.map((sutun) => ({ sutun: sutun.kod, sayi: say(null, sutun.kod) })),
    toplam: kayitlar.length,
  };
}

function sayim(b: Baglam, liste: string): Sema<'CrmSayimTablosu'> | null {
  if (liste === 'aday') {
    return sayimKur(
      gorunenAdaylar(b),
      ['Kaynak', 'Durum'],
      Object.entries(KAYNAK_ADLARI).map(([kod, ad]) => ({ kod, ad })),
      ADAY_DURUMLARI.map((kod) => ({ kod, ad: ADAY_DURUM_ADLARI[kod] })),
      [(a) => a.kaynak, (a) => a.durum],
    );
  }
  if (liste === 'kurum') {
    const kurumlar = crmDeposu().kurumlar.filter((k) => gorebilir(b, k.sahip_kodu));
    const benzersiz = (degerler: string[]) =>
      [...new Set(degerler)].map((ad) => ({ kod: ad, ad })).sort(trSirasi);
    return sayimKur(
      kurumlar,
      ['Sektör', 'Şehir'],
      benzersiz(kurumlar.map((k) => k.sektor)),
      benzersiz(kurumlar.map((k) => k.sehir)),
      [(k) => k.sektor, (k) => k.sehir],
    );
  }
  return null;
}

const LISTE_GECERSIZ = () =>
  hata(400, 'liste-gecersiz', 'Liste listedeki değerlerden biri olmalı.');

export const crmGorunumIsleyicileri: HttpHandler[] = [
  http.get(`${API}/crm/gruplar`, ({ request }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const sonuc = gruplar(b, new URL(request.url).searchParams.get('liste') ?? '');
    return sonuc ? yanit(sonuc) : LISTE_GECERSIZ();
  }),

  http.get(`${API}/crm/aday-hunisi`, () => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    return yanit(adayHunisi(b));
  }),

  http.get(`${API}/crm/sayim`, ({ request }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const sonuc = sayim(b, new URL(request.url).searchParams.get('liste') ?? '');
    return sonuc ? yanit(sonuc) : LISTE_GECERSIZ();
  }),

  http.get(`${API}/crm/rapor`, () => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    return yanit(rapor(b));
  }),

  http.get(`${API}/crm/huni`, () => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    return yanit(huni(b));
  }),

  http.get(`${API}/crm/pivot`, ({ request }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const satir = new URL(request.url).searchParams.get('satir') ?? 'kurum';
    if (satir !== 'kurum' && satir !== 'ay') {
      return hata(400, 'satir-gecersiz', 'Satır boyutu kurum ya da ay olmalı.');
    }
    return yanit(pivot(b, satir));
  }),

  http.get(`${API}/crm/takvim`, ({ request }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const ay = aySorgusu(new URL(request.url));
    if (ay === null || !AY_DESENI.test(ay)) return HATALAR.ayGecersiz();
    const kayitTuru = new URL(request.url).searchParams.get('kayit_turu');
    if (kayitTuru !== null && !['aday', 'firsat', 'kisi', 'kurum', 'talep'].includes(kayitTuru)) {
      return hata(400, 'tur-gecersiz', 'Kayıt türü aday, firsat, kisi, kurum ya da talep olmalı.');
    }
    return yanit(takvim(b, ay, kayitTuru));
  }),

  http.get(`${API}/crm/zaman-cizelgesi`, ({ request }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const hafta = new URL(request.url).searchParams.get('hafta') ?? haftaBasi(BUGUN);
    if (!TARIH_DESENI.test(hafta) || haftaGunu(hafta) !== 1) {
      return hata(400, 'hafta-gecersiz', 'Hafta bir Pazartesi günü olmalı.');
    }
    return yanit(zamanCizelgesi(b, hafta));
  }),
];
