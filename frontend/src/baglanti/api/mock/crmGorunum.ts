/**
 * CRM görünüm uçları: huni, özet tablo (pivot), takvim ve zaman çizelgesi.
 *
 * Bütün sayıları, toplamları ve oranları burası hesaplar. Ön yüz yalnız gösterir.
 * Yetki kuralı CRM'in diğer uçlarıyla aynıdır: ortak yalnız kendi kayıtlarını görür.
 */
import { http, HttpResponse, type HttpHandler } from 'msw';
import { AY_DESENI, ayEkle, ayMetni, kurus } from './bicim';
import {
  acikMi,
  adayGruplari,
  crmDeposu,
  etkinOzelAlanlar,
  gorevGrubu,
  gorunenFirsatlar,
  gorunenGorevler,
  kayitBul,
  kullaniciKimligi,
  listeOzeti,
  listeSatirlari,
  suz,
} from './crm';
import type { ListeAdi } from '../crmListeIslemleri';
import { gorunenTalepler, talepSatirlari, talepTakvimOlaylari } from './crmDestek';
import { listeAdiMi, listeAlanlari, ozelAlanHedefi } from './crmListeAlanlari';
import { aramaOku, aramayaUyar } from './crmSayfalama';
import { TALEP_KATEGORILERI, TALEP_ONCELIKLERI } from './crmSema';
import {
  ASAMALAR,
  KAYIP_NEDENLERI,
  KAYNAK_ADLARI,
  ZAMAN_KAYITLARI,
  type AdayKaydi,
  type FirsatKaydi,
} from './crmVeri';
import { aralikta, kapanisGunu, raporSuzgeciOku, type RaporSuzgeci } from './crmTemsilciRaporu';
import { adimlar, grupBul, huniAdimi, katalog, kol, randevuVarMi } from './durumGruplari';
import type { Sema } from './tipler';
import { meta, ortakHaritasi } from './veri';
import { API, aySorgusu, baglamAl, gorebilir, hata, HATALAR, yanit, type Baglam } from './yardimci';
import { CRM_KIPI } from '../../kip';

const BUGUN = meta.bugun;
const GUN_MS = 24 * 60 * 60 * 1000;
const TARIH_DESENI = /^\d{4}-\d{2}-\d{2}$/;

function tarihOku(iso: string): Date {
  const [yil = 0, ay = 1, gun = 1] = iso.split('-').map(Number);
  return new Date(Date.UTC(yil, ay - 1, gun));
}

export function tarihYaz(tarih: Date): string {
  return tarih.toISOString().slice(0, 10);
}

export function gunEkle(iso: string, gun: number): string {
  return tarihYaz(new Date(tarihOku(iso).getTime() + gun * GUN_MS));
}

/** Haftanın günü. 1 Pazartesi, 7 Pazar demektir. */
export function haftaGunu(iso: string): number {
  return ((tarihOku(iso).getUTCDay() + 6) % 7) + 1;
}

export function haftaBasi(iso: string): string {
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
  const kurumAdi = new Map(crmDeposu().kurumlar.map((k) => [k.kod, k.ad]));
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

/**
 * Bağlı takvimde olayın ait olduğu kurum ya da kişi. Olay bu takvime girmiyorsa `undefined` döner.
 * Kurumun işi; kendi kaydına, kişilerine ve fırsatlarına bağlı iştir.
 * Kişinin işi; kendi kaydına ve görüşülen kişi olduğu fırsatlara bağlı iştir.
 */
function ilgiliAd(
  b: Baglam,
  hedef: 'kurum' | 'kisi',
  tur: string,
  kod: string,
): string | undefined {
  const depo = crmDeposu();
  const gorunenAd = (kayit: { ad: string; sahip_kodu: string } | undefined) =>
    kayit && gorebilir(b, kayit.sahip_kodu) ? kayit.ad : undefined;
  const firsat = tur === 'firsat' ? depo.firsatlar.find((f) => f.kod === kod) : undefined;
  if (hedef === 'kisi') {
    const kisiKodu = tur === 'kisi' ? kod : firsat?.kisi_kodu;
    return gorunenAd(depo.kisiler.find((k) => k.kod === kisiKodu));
  }
  let kurumKodu: string | null | undefined = firsat?.kurum_kodu;
  if (tur === 'kurum') kurumKodu = kod;
  if (tur === 'kisi') kurumKodu = depo.kisiler.find((k) => k.kod === kod)?.kurum_kodu;
  return gorunenAd(depo.kurumlar.find((k) => k.kod === kurumKodu));
}

function takvim(
  b: Baglam,
  ay: string,
  kayitTuru: string | null,
  bagli = false,
  yalnizGorev = false,
): Sema<'CrmTakvim'> {
  const depo = crmDeposu();
  const hedef = bagli && (kayitTuru === 'kurum' || kayitTuru === 'kisi') ? kayitTuru : null;
  const olaylar = new Map<string, Sema<'CrmTakvimOlayi'>[]>();
  const ekle = (tarih: string, olay: Sema<'CrmTakvimOlayi'>) =>
    olaylar.set(tarih, [...(olaylar.get(tarih) ?? []), olay]);

  // Talep takvimi yalnız çözüm süresinin bittiği günleri gösterir. Talebin görevi yoktur.
  if (kayitTuru === 'talep') {
    for (const { tarih, olay } of talepTakvimOlaylari(b, ay)) ekle(tarih, olay);
  }
  for (const g of depo.gorevler) {
    if (g.durum !== 'acik' || !g.bitis_tarihi.startsWith(ay)) continue;
    const ilgili = hedef ? ilgiliAd(b, hedef, g.kayit_turu, g.kayit_kodu) : undefined;
    if (hedef ? ilgili === undefined : kayitTuru !== null && g.kayit_turu !== kayitTuru) continue;
    const kayit = kayitBul(g.kayit_turu, g.kayit_kodu);
    if (!kayit || !gorebilir(b, kayit.sahip)) continue;
    ekle(g.bitis_tarihi, {
      kimlik: g.kod,
      tur: 'gorev',
      baslik: g.baslik,
      kayit_turu: g.kayit_turu,
      kayit_kodu: g.kayit_kodu,
      kayit_adi: kayit.ad,
      ...(ilgili === undefined ? {} : { ilgili_adi: ilgili }),
    });
  }
  // Kapanış günü fırsat takviminde, ortak takvimde ve kurumun bağlı takviminde görünür.
  const kapanisVar =
    !yalnizGorev && (kayitTuru === null || kayitTuru === 'firsat' || hedef === 'kurum');
  for (const f of kapanisVar ? gorunenFirsatlar(b) : []) {
    if (!acikMi(f) || !f.beklenen_kapanis?.startsWith(ay)) continue;
    const ilgili = hedef ? ilgiliAd(b, hedef, 'firsat', f.kod) : undefined;
    if (hedef && ilgili === undefined) continue;
    ekle(f.beklenen_kapanis, {
      kimlik: `KPN-${f.kod}`,
      tur: 'kapanis',
      baslik: 'Fırsatın beklenen kapanış günü.',
      kayit_turu: 'firsat',
      kayit_kodu: f.kod,
      kayit_adi: f.ad,
      ...(ilgili === undefined ? {} : { ilgili_adi: ilgili }),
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

function zamanCizelgesi(
  b: Baglam,
  baslangic: string,
  kayitTuru: string | null = null,
): Sema<'CrmZamanCizelgesi'> {
  const tarihler = Array.from({ length: 7 }, (_, sira) => gunEkle(baslangic, sira));
  const hafta = new Set(tarihler);
  const satirlar = new Map<string, Sema<'CrmZamanSatiri'>>();
  for (const z of ZAMAN_KAYITLARI) {
    if (!hafta.has(z.tarih)) continue;
    if (kayitTuru !== null && z.kayit_turu !== kayitTuru) continue;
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

/**
 * Satış raporu. Tarih aralığı kapanan fırsatları ve aday konularını süzer.
 * Açık fırsatlar ve tahmin bugünkü durumdur. Aralık bu ikisini değiştirmez.
 */
function rapor(b: Baglam, { aralik, sorumlu }: RaporSuzgeci): Sema<'CrmRapor'> {
  const firsatlar = gorunenFirsatlar(b).filter(
    (f) =>
      (sorumlu === null || f.sahip_kodu === sorumlu) &&
      (acikMi(f) || aralikta(kapanisGunu(f), aralik)),
  );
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
    donem: aralik,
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
    aday_konulari: adayKonulari(
      b,
      gorunenAdaylar(b).filter(
        (a) => (sorumlu === null || a.sahip_kodu === sorumlu) && aralikta(a.kayit_tarihi, aralik),
      ),
    ),
  };
}

type HuniAdimi = Sema<'CrmAdayHuniAdimi'>['kod'];
/** Aday hunisinin adımları. Kapanan aday, kapanmadan önce ulaştığı adımlarda sayılır. */
const ADAY_HUNI_ADIMLARI: readonly HuniAdimi[] = [
  'aday',
  'gorusuldu',
  'ilgileniyor',
  'tanisma',
  'ucretli',
];
const KURUMSUZ = 'kurumsuz';

function gorunenAdaylar(b: Baglam): AdayKaydi[] {
  return crmDeposu().adaylar.filter((a) => gorebilir(b, a.sahip_kodu));
}

const trSirasi = (x: { ad: string }, y: { ad: string }) => x.ad.localeCompare(y.ad, 'tr');

/** Görev panosunun sütunları. Açık görev gününe göre, tamamlanan görev ayrı sütunda durur. */
const GOREV_GRUPLARI = [
  { kod: 'gecikti', ad: 'Gecikmiş' },
  { kod: 'bugun', ad: 'Bugün' },
  { kod: 'sonra', ad: 'Sonra' },
  { kod: 'tamamlandi', ad: 'Tamamlandı' },
] as const;

/** Panonun sütunları. Adaylar yolun adımına, kişiler kuruma, kurumlar şehre göre gruplanır. */
function gruplar(b: Baglam, liste: string): Sema<'CrmGrupListesi'> | null {
  const depo = crmDeposu();
  let sonuc: Sema<'CrmGrup'>[];
  if (liste === 'aday') {
    const adaylar = gorunenAdaylar(b);
    sonuc = adimlar(b.proje).map(({ kod, ad }) => {
      const kodlar = adaylar.filter((a) => adayGruplari(a).adim === kod).map((a) => a.kod);
      return { kod, ad, sayi: kodlar.length, kayit_kodlari: kodlar };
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
  } else if (liste === 'gorev') {
    const gorevler = gorunenGorevler(b).sort(
      (x, y) => x.bitis_tarihi.localeCompare(y.bitis_tarihi) || x.kod.localeCompare(y.kod),
    );
    sonuc = GOREV_GRUPLARI.map((grup) => {
      const kodlar = gorevler.filter((g) => gorevGrubu(g) === grup.kod).map((g) => g.kod);
      return { kod: grup.kod, ad: grup.ad, sayi: kodlar.length, kayit_kodlari: kodlar };
    });
  } else return null;
  return { gruplar: sonuc, toplam: sonuc.reduce((ara, grup) => ara + grup.sayi, 0) };
}

/** Aday hunisi: müşterinin yolu. Bir adıma ulaşan aday, o adımda ya da sonraki adımda olan adaydır. */
function adayHunisi(b: Baglam): Sema<'CrmAdayHunisi'> {
  const adaylar = gorunenAdaylar(b).map((a) => ({ durum: a.durum, g: adayGruplari(a) }));
  const ulasilan = adaylar.map(({ g }) => ADAY_HUNI_ADIMLARI.indexOf(huniAdimi(b.proje, g)));
  const bitis = grupBul(b.proje, 'tanisma')?.durumlar.find((d) => d.bitirir)?.ad ?? '';
  const adlar: Record<HuniAdimi, string> = {
    aday: 'Aday',
    gorusuldu: 'Görüşüldü',
    ilgileniyor: 'İlgileniyor',
    tanisma: kol(b.proje) === 'segika' ? 'Demo yapıldı' : bitis,
    ucretli: 'Ücretli',
  };
  let onceki: number | null = null;
  const adimListesi = ADAY_HUNI_ADIMLARI.map((kod, sira) => {
    const ulasan = ulasilan.filter((u) => u >= sira).length;
    const adim = {
      kod,
      ad: adlar[kod],
      ulasan_sayisi: ulasan,
      gecis_orani: onceki === null ? null : oran(ulasan, onceki),
    };
    onceki = ulasan;
    return adim;
  });
  return {
    adimlar: adimListesi,
    kayip_sayisi: adaylar.filter(({ g }) => g.adim === 'kapali').length,
    donusum_orani: oran(adaylar.filter((a) => a.durum === 'donustu').length, adaylar.length),
  };
}

/** Müşterinin ilgisini çeken konular. En çok randevu getiren konu önce gelir. */
function adayKonulari(b: Baglam, adaylar: readonly AdayKaydi[]): Sema<'CrmAdayKonusu'>[] {
  const gruplar = adaylar.map(adayGruplari);
  return katalog(b.proje)
    .konular.map(({ kod, ad }) => {
      const grup = gruplar.filter((g) => g.konu === kod);
      return {
        kod,
        ad,
        aday_sayisi: grup.length,
        randevu_sayisi: grup.filter(randevuVarMi).length,
        ucretli_sayisi: grup.filter((g) => g.abonelik === 'ucretli').length,
      };
    })
    .filter((k) => k.aday_sayisi > 0)
    .sort(
      (x, y) =>
        y.randevu_sayisi - x.randevu_sayisi ||
        y.aday_sayisi - x.aday_sayisi ||
        x.ad.localeCompare(y.ad, 'tr'),
    );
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
    const adaylar = gorunenAdaylar(b);
    return sayimKur(
      adaylar,
      ['Kaynak', 'Durum'],
      Object.entries(KAYNAK_ADLARI)
        .filter(
          ([kod]) => !CRM_KIPI || kod !== 'diger' || adaylar.some((a) => a.kaynak === 'diger'),
        )
        .map(([kod, ad]) => ({ kod, ad })),
      adimlar(b.proje),
      [(a) => a.kaynak, (a) => adayGruplari(a).adim],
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
  if (liste === 'kisi') {
    // Satır kişinin kurumunun şehri, sütun kurumunun sektörüdür.
    // Kurumu olmayan ya da kurumu görünmeyen kişi "Kurumu yok" satırında ve sütununda sayılır.
    const depo = crmDeposu();
    const kisiler = depo.kisiler
      .filter((k) => gorebilir(b, k.sahip_kodu))
      .map((k) => {
        const kurum = depo.kurumlar.find((x) => x.kod === k.kurum_kodu);
        return kurum && gorebilir(b, kurum.sahip_kodu)
          ? { sehir: kurum.sehir, sektor: kurum.sektor }
          : { sehir: KURUMSUZ, sektor: KURUMSUZ };
      });
    const boyut = (degerler: string[]) => [
      ...[...new Set(degerler.filter((ad) => ad !== KURUMSUZ))]
        .map((ad) => ({ kod: ad, ad }))
        .sort(trSirasi),
      ...(degerler.includes(KURUMSUZ) ? [{ kod: KURUMSUZ, ad: 'Kurumu yok' }] : []),
    ];
    return sayimKur(
      kisiler,
      ['Şehir', 'Sektör'],
      boyut(kisiler.map((k) => k.sehir)),
      boyut(kisiler.map((k) => k.sektor)),
      [(k) => k.sehir, (k) => k.sektor],
    );
  }
  if (liste === 'gorev') {
    // Satır sorumlu, sütun görevin durumudur. Sorumlu, kaydın satış temsilcisidir.
    const gorevler = gorunenGorevler(b).map((g) => ({
      grup: gorevGrubu(g),
      sorumlu: kayitBul(g.kayit_turu, g.kayit_kodu)?.sahip ?? '',
    }));
    const sorumlular = [...new Set(gorevler.map((g) => g.sorumlu))]
      .map((kod) => ({ kod, ad: ortakHaritasi.get(kod)?.ad ?? 'Çözüm ortağı' }))
      .sort(trSirasi);
    return sayimKur(gorevler, ['Sorumlu', 'Durum'], sorumlular, GOREV_GRUPLARI, [
      (g) => g.sorumlu,
      (g) => g.grup,
    ]);
  }
  if (liste === 'talep') {
    // Satır talebin konusu, sütun önceliğidir.
    return sayimKur(
      gorunenTalepler(b),
      ['Konu', 'Öncelik'],
      TALEP_KATEGORILERI,
      TALEP_ONCELIKLERI,
      [(t) => t.kategori, (t) => t.oncelik],
    );
  }
  return null;
}

/** Kullanıcının gördüğü bütün satırlar. Talep listesi destek dosyasından gelir. */
const butunSatirlar = (b: Baglam, liste: ListeAdi): { kod: string }[] =>
  liste === 'talep' ? talepSatirlari(b) : listeSatirlari(b, liste);

/** Koşullu filtreden önce ekranda olan satırlar: durum, kapsam, öncelik ve arama uygulanmıştır. */
function listedekiSatirlar(b: Baglam, liste: ListeAdi, sorgu: URLSearchParams) {
  const [durum, oncelik, kapsam] = [sorgu.get('durum'), sorgu.get('oncelik'), sorgu.get('kapsam')];
  const adim = sorgu.get('adim');
  const ara = aramaOku(sorgu);
  const ben = kullaniciKimligi(b);
  return butunSatirlar(b, liste).filter((satir) => {
    const s = satir as Record<string, unknown>;
    const metin = (ad: string) => (typeof s[ad] === 'string' ? s[ad] : null);
    const kapsamda =
      liste !== 'talep' ||
      kapsam === null ||
      kapsam === 'hepsi' ||
      s.sorumlu_kodu === (kapsam === 'benim' ? ben : null);
    return (
      kapsamda &&
      (durum === null || !('durum' in s) || s.durum === durum) &&
      (adim === null || !('adim' in s) || s.adim === adim) &&
      (oncelik === null || !('oncelik' in s) || s.oncelik === oncelik) &&
      aramayaUyar(ara, ...ARANAN_ALANLAR[liste].map(metin))
    );
  });
}
const ARANAN_ALANLAR: Record<ListeAdi, readonly string[]> = {
  aday: ['ad', 'kurum_adi'],
  firsat: ['ad', 'kurum_adi'],
  kisi: ['ad', 'kurum_adi'],
  kurum: ['ad', 'sehir'],
  gorev: ['baslik', 'kayit_adi'],
  talep: ['konu', 'musteri_adi', 'kod'],
};

const LISTE_GECERSIZ = () =>
  hata(400, 'liste-gecersiz', 'Liste listedeki değerlerden biri olmalı.');

export const crmGorunumIsleyicileri: HttpHandler[] = [
  http.get(`${API}/crm/gruplar`, ({ request }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const sorgu = new URL(request.url).searchParams;
    const liste = sorgu.get('liste') ?? '';
    const sonuc = gruplar(b, liste);
    if (!sonuc || !listeAdiMi(liste)) return LISTE_GECERSIZ();
    if (!sorgu.get('kosul')) return yanit(sonuc);
    const suzulen = suz(liste, sorgu, butunSatirlar(b, liste));
    if (suzulen instanceof HttpResponse) return suzulen;
    const uyanlar = new Set(suzulen.map((s) => s.kod));
    // Filtreyle boşalan kurum ve şehir sütunu panodan çıkar. Durum ve gün sütunları kalır.
    const gruplarSuzulu = sonuc.gruplar
      .map((g) => {
        const kodlar = g.kayit_kodlari.filter((kod) => uyanlar.has(kod));
        return { ...g, sayi: kodlar.length, kayit_kodlari: kodlar };
      })
      .filter((g) => g.sayi > 0 || liste === 'aday' || liste === 'gorev');
    return yanit({
      gruplar: gruplarSuzulu,
      toplam: gruplarSuzulu.reduce((ara, g) => ara + g.sayi, 0),
    } satisfies Sema<'CrmGrupListesi'>);
  }),

  http.get(`${API}/crm/liste-alanlari`, ({ request }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const liste = new URL(request.url).searchParams.get('liste') ?? '';
    if (!listeAdiMi(liste)) return hata(400, 'liste-gecersiz', 'Liste bulunamadı.');
    const hedef = ozelAlanHedefi(liste);
    return yanit({
      liste,
      alanlar: listeAlanlari(liste, butunSatirlar(b, liste), hedef ? etkinOzelAlanlar(hedef) : []),
    } satisfies Sema<'CrmListeAlanlari'>);
  }),

  http.get(`${API}/crm/liste-ozeti`, ({ request }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const sorgu = new URL(request.url).searchParams;
    const liste = sorgu.get('liste') ?? '';
    if (!listeAdiMi(liste)) return hata(400, 'liste-gecersiz', 'Liste bulunamadı.');
    const ozet = listeOzeti(liste, sorgu, listedekiSatirlar(b, liste, sorgu));
    if (ozet instanceof HttpResponse) return ozet;
    return yanit({ liste, ...ozet } satisfies Sema<'CrmListeOzeti'>);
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

  http.get(`${API}/crm/rapor`, ({ request }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const suzgec = raporSuzgeciOku(b, new URL(request.url).searchParams);
    if (suzgec instanceof HttpResponse) return suzgec;
    return yanit(rapor(b, suzgec));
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
    const kapsam = new URL(request.url).searchParams.get('kapsam');
    const olay = new URL(request.url).searchParams.get('olay');
    if ((kapsam !== null && kapsam !== 'bagli') || (olay !== null && olay !== 'gorev')) {
      return hata(400, 'sorgu-gecersiz', 'Kapsam bagli, olay gorev olmalı.');
    }
    return yanit(takvim(b, ay, kayitTuru, kapsam === 'bagli', olay === 'gorev'));
  }),

  http.get(`${API}/crm/zaman-cizelgesi`, ({ request }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const hafta = new URL(request.url).searchParams.get('hafta') ?? haftaBasi(BUGUN);
    if (!TARIH_DESENI.test(hafta) || haftaGunu(hafta) !== 1) {
      return hata(400, 'hafta-gecersiz', 'Hafta bir Pazartesi günü olmalı.');
    }
    const kayitTuru = new URL(request.url).searchParams.get('kayit_turu');
    if (kayitTuru !== null && kayitTuru !== 'aday' && kayitTuru !== 'firsat') {
      return hata(400, 'tur-gecersiz', 'Kayıt türü aday ya da firsat olmalı.');
    }
    return yanit(zamanCizelgesi(b, hafta, kayitTuru));
  }),
];
