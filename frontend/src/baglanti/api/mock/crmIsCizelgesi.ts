/**
 * İş çizelgesi: bir haftanın görevleri, destek talepleri, kurum işleri ya da kişi görüşmeleri.
 *
 * Bütün yerleşimi burası hesaplar: hangi satır hangi günde ne gösterir.
 * Ön yüz yalnız çizer. Hücrenin metni ve satırın cümlesi de buradan gelir.
 * Yetki kuralı CRM'in diğer uçlarıyla aynıdır: ortak yalnız kendi kayıtlarını görür.
 */
import { http, HttpResponse, type HttpHandler } from 'msw';
import { haftaGunluTarih } from './bicim';
import {
  acikMi,
  crmDeposu,
  gorunenFirsatlar,
  gorunenGorevler,
  kayitBul,
  gitmeyenEposta,
} from './crm';
import { cozumBitisi, gorunenTalepler } from './crmDestek';
import { gunEkle, haftaBasi, haftaGunu } from './crmGorunum';
import type { Sema } from './tipler';
import { meta } from './veri';
import { API, baglamAl, gorebilir, hata, yanit, type Baglam } from './yardimci';

type Satir = Sema<'CrmIsCizelgesiSatiri'>;
type Hucre = Sema<'CrmIsCizelgesiHucresi'>;
type Liste = Sema<'CrmIsCizelgesi'>['liste'];

const BUGUN = meta.bugun;
const TARIH_DESENI = /^\d{4}-\d{2}-\d{2}$/;
const UC_SAAT_MS = 3 * 60 * 60 * 1000;

/** Anı Türkiye saatine göre güne çevirir. */
const gunYaz = (ms: number) => new Date(ms + UC_SAAT_MS).toISOString().slice(0, 10);
const bos = (tarih: string): Hucre => ({ tarih, isaret: 'bos', metin: '' });

/** Görevler: her açık görev kendi gününde tek işaret taşır. */
function gorevSatirlari(b: Baglam, gunler: readonly string[]): Satir[] {
  const hafta = new Set(gunler);
  return gorunenGorevler(b)
    .filter((g) => g.durum === 'acik' && hafta.has(g.bitis_tarihi))
    .sort((x, y) => x.bitis_tarihi.localeCompare(y.bitis_tarihi) || x.kod.localeCompare(y.kod))
    .map((g) => ({
      anahtar: g.kod,
      ad: g.baslik,
      kayit_turu: g.kayit_turu,
      kayit_kodu: g.kayit_kodu,
      cumle: `Görevin günü ${haftaGunluTarih(g.bitis_tarihi)}. Kayıt: ${kayitBul(g.kayit_turu, g.kayit_kodu)?.ad ?? ''}.`,
      hucreler: gunler.map((tarih) =>
        tarih === g.bitis_tarihi ? { tarih, isaret: 'gun' as const, metin: 'Günü' } : bos(tarih),
      ),
    }));
}

/** Destek talepleri: açılış gününden çözüm süresinin son gününe kadar süre çizilir. */
function talepSatirlari(b: Baglam, gunler: readonly string[]): Satir[] {
  const ilk = gunler[0] ?? '';
  const son = gunler.at(-1) ?? '';
  return gorunenTalepler(b)
    .flatMap((t) => {
      const bitis = cozumBitisi(t);
      if (bitis === null) return [];
      const acilis = t.acilis_zamani.slice(0, 10);
      const sonGun = gunYaz(bitis);
      if (sonGun < ilk || acilis > son) return [];
      const hucreler = gunler.map((tarih): Hucre => {
        if (tarih < acilis || tarih > sonGun) return bos(tarih);
        if (acilis === sonGun) return { tarih, isaret: 'gun', metin: 'Açıldı, son gün' };
        if (tarih === acilis) return { tarih, isaret: 'baslangic', metin: 'Açıldı' };
        if (tarih === sonGun) return { tarih, isaret: 'bitis', metin: 'Son gün' };
        return { tarih, isaret: 'sure', metin: 'Sürüyor' };
      });
      const satir: Satir = {
        anahtar: t.kod,
        ad: t.konu,
        kayit_turu: 'talep',
        kayit_kodu: t.kod,
        cumle: `Talep ${haftaGunluTarih(acilis)} günü açıldı. Çözüm için son gün ${haftaGunluTarih(sonGun)}.`,
        hucreler,
      };
      return [{ satir, sonGun }];
    })
    .sort(
      (x, y) => x.sonGun.localeCompare(y.sonGun) || x.satir.anahtar.localeCompare(y.satir.anahtar),
    )
    .map(({ satir }) => satir);
}

/**
 * Kurumlar: her gün kurumun kaç işi olduğunu gösterir.
 * Kurumun işi; kendi görevleri, kişilerinin ve fırsatlarının görevleri ve açık fırsatlarının
 * beklenen kapanış günleridir.
 */
function kurumSatirlari(b: Baglam, gunler: readonly string[]): Satir[] {
  const depo = crmDeposu();
  const hafta = new Set(gunler);
  const sayilar = new Map<string, Map<string, number>>();
  const say = (kurumKodu: string | null | undefined, tarih: string) => {
    if (!kurumKodu || !hafta.has(tarih)) return;
    const gunSayilari = sayilar.get(kurumKodu) ?? new Map<string, number>();
    gunSayilari.set(tarih, (gunSayilari.get(tarih) ?? 0) + 1);
    sayilar.set(kurumKodu, gunSayilari);
  };
  const firsatlar = gorunenFirsatlar(b);
  for (const g of gorunenGorevler(b)) {
    if (g.durum !== 'acik') continue;
    if (g.kayit_turu === 'kurum') say(g.kayit_kodu, g.bitis_tarihi);
    if (g.kayit_turu === 'kisi') {
      say(depo.kisiler.find((k) => k.kod === g.kayit_kodu)?.kurum_kodu, g.bitis_tarihi);
    }
    if (g.kayit_turu === 'firsat') {
      say(firsatlar.find((f) => f.kod === g.kayit_kodu)?.kurum_kodu, g.bitis_tarihi);
    }
  }
  for (const f of firsatlar) {
    if (acikMi(f) && f.beklenen_kapanis) say(f.kurum_kodu, f.beklenen_kapanis);
  }
  return depo.kurumlar
    .filter((k) => gorebilir(b, k.sahip_kodu) && sayilar.has(k.kod))
    .sort((x, y) => x.ad.localeCompare(y.ad, 'tr'))
    .map((k) => {
      const gunSayilari = sayilar.get(k.kod) ?? new Map<string, number>();
      const toplam = [...gunSayilari.values()].reduce((ara, adet) => ara + adet, 0);
      return {
        anahtar: k.kod,
        ad: k.ad,
        kayit_turu: 'kurum' as const,
        kayit_kodu: k.kod,
        cumle: `Bu hafta bu kurumla ${toplam} iş var.`,
        hucreler: gunler.map((tarih): Hucre => {
          const adet = gunSayilari.get(tarih) ?? 0;
          return adet === 0 ? bos(tarih) : { tarih, isaret: 'is', metin: `${adet} iş` };
        }),
      };
    });
}

/** Görüşme sayılan hareket türleri. Not, durum değişikliği ve kayıt açma görüşme değildir. */
const GORUSME_TURLERI = new Set(['arama', 'eposta', 'toplanti', 'ziyaret']);

/**
 * Kişiler: her gün kişiyle kaç görüşme yapıldığını gösterir.
 * Kişinin kendi kaydına ve görüşülen kişi olduğu fırsatlara yazılan görüşmeler sayılır.
 */
function kisiSatirlari(b: Baglam, gunler: readonly string[]): Satir[] {
  const depo = crmDeposu();
  const hafta = new Set(gunler);
  const firsatKisisi = new Map(gorunenFirsatlar(b).map((f) => [f.kod, f.kisi_kodu]));
  const sayilar = new Map<string, Map<string, number>>();
  for (const h of depo.hareketler) {
    if (!GORUSME_TURLERI.has(h.tur) || gitmeyenEposta(h) || !hafta.has(h.tarih)) continue;
    let kisiKodu: string | null | undefined = null;
    if (h.kayit_turu === 'kisi') kisiKodu = h.kayit_kodu;
    else if (h.kayit_turu === 'firsat') kisiKodu = firsatKisisi.get(h.kayit_kodu);
    if (!kisiKodu) continue;
    const gunSayilari = sayilar.get(kisiKodu) ?? new Map<string, number>();
    gunSayilari.set(h.tarih, (gunSayilari.get(h.tarih) ?? 0) + 1);
    sayilar.set(kisiKodu, gunSayilari);
  }
  return depo.kisiler
    .filter((k) => gorebilir(b, k.sahip_kodu) && sayilar.has(k.kod))
    .sort((x, y) => x.ad.localeCompare(y.ad, 'tr') || x.kod.localeCompare(y.kod))
    .map((k) => {
      const gunSayilari = sayilar.get(k.kod) ?? new Map<string, number>();
      const toplam = [...gunSayilari.values()].reduce((ara, adet) => ara + adet, 0);
      return {
        anahtar: k.kod,
        ad: k.ad,
        kayit_turu: 'kisi' as const,
        kayit_kodu: k.kod,
        cumle: `Bu hafta bu kişiyle ${toplam} görüşme yapıldı.`,
        hucreler: gunler.map((tarih): Hucre => {
          const adet = gunSayilari.get(tarih) ?? 0;
          return adet === 0 ? bos(tarih) : { tarih, isaret: 'gorusme', metin: `${adet} görüşme` };
        }),
      };
    });
}

const BOS_CUMLE: Record<Liste, string> = {
  gorev: 'Bu hafta günü gelen açık görev yok.',
  talep: 'Bu hafta süresi işleyen açık talep yok.',
  kurum: 'Bu hafta kurumlarla iş yok.',
  kisi: 'Bu hafta kişilerle görüşme yapılmadı.',
};
const DOLU_CUMLE: Record<Liste, (adet: number) => string> = {
  gorev: (adet) => `Bu hafta ${adet} açık görevin günü var.`,
  talep: (adet) => `Bu hafta ${adet} açık talebin süresi işliyor.`,
  kurum: (adet) => `Bu hafta ${adet} kurumla iş var.`,
  kisi: (adet) => `Bu hafta ${adet} kişiyle görüşme yapıldı.`,
};

function isCizelgesi(b: Baglam, liste: Liste, baslangic: string): Sema<'CrmIsCizelgesi'> {
  const gunler = Array.from({ length: 7 }, (_, sira) => gunEkle(baslangic, sira));
  let satirlar: Satir[];
  if (liste === 'gorev') satirlar = gorevSatirlari(b, gunler);
  else if (liste === 'talep') satirlar = talepSatirlari(b, gunler);
  else if (liste === 'kurum') satirlar = kurumSatirlari(b, gunler);
  else satirlar = kisiSatirlari(b, gunler);
  return {
    liste,
    hafta_baslangici: baslangic,
    onceki_hafta: gunEkle(baslangic, -7),
    sonraki_hafta: gunEkle(baslangic, 7),
    gunler: gunler.map((tarih, sira) => ({ tarih, hafta_gunu: sira + 1, bugun: tarih === BUGUN })),
    satirlar,
    cumle: satirlar.length === 0 ? BOS_CUMLE[liste] : DOLU_CUMLE[liste](satirlar.length),
  };
}

export const crmIsCizelgesiIsleyicileri: HttpHandler[] = [
  http.get(`${API}/crm/is-cizelgesi`, ({ request }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const sorgu = new URL(request.url).searchParams;
    const liste = sorgu.get('liste');
    if (liste !== 'gorev' && liste !== 'talep' && liste !== 'kurum' && liste !== 'kisi') {
      return hata(400, 'liste-gecersiz', 'Liste listedeki değerlerden biri olmalı.');
    }
    const hafta = sorgu.get('hafta') ?? haftaBasi(BUGUN);
    if (!TARIH_DESENI.test(hafta) || haftaGunu(hafta) !== 1) {
      return hata(400, 'hafta-gecersiz', 'Hafta bir Pazartesi günü olmalı.');
    }
    return yanit(isCizelgesi(b, liste, hafta));
  }),
];
