import { http, HttpResponse, type HttpHandler } from 'msw';
import type { Proje, Sema } from './tipler';
import {
  baglantilar,
  kuralSetleri,
  musteriler,
  musteriOdemeleri,
  ortakHaritasi,
  projesi,
} from './veri';
import { API, baglamAl, gorebilir, yanit } from './yardimci';
import { izinli, izinsiz } from './eylemler';

export type TakipSuresi = Sema<'Baglanti'>['takip_suresi'];

/** Kural yoksa kullanılan süre. Simülasyonun takip süresi 6 aydır. */
const VARSAYILAN_SURE: TakipSuresi = { deger: 6, birim: 'ay' };

function tamSayi(deger: unknown): number | null {
  return typeof deger === 'number' && Number.isInteger(deger) && deger > 0 ? deger : null;
}

/**
 * Türün yürürlükteki kural setinden takip süresini okur.
 * Sunucu da süreyi takip süresi bloğundan alır. Ekran süreyi hesaplamaz.
 */
export function takipSuresi(proje: Proje, tur: string): TakipSuresi {
  const set = kuralSetleri.find(
    (k) => k.proje === proje && k.tur === tur && k.durum === 'yururlukte',
  );
  const blok = set?.bloklar.find((b) => b.tur === 'takip-suresi');
  const gun = tamSayi(blok?.ayarlar.gecerlilik_gun);
  if (gun !== null) return { deger: gun, birim: 'gun' };
  const ay = tamSayi(blok?.ayarlar.gecerlilik_ay);
  if (ay !== null) return { deger: ay, birim: 'ay' };
  return VARSAYILAN_SURE;
}

/** Ortağın türüne göre takip süresi. */
export function ortaginTakipSuresi(ortakKodu: string): TakipSuresi {
  const ortak = ortakHaritasi.get(ortakKodu);
  return ortak ? takipSuresi(projesi(ortakKodu), ortak.tur) : VARSAYILAN_SURE;
}

/** "2026-05-14" tarihine süre ekler. Ay sonu taşarsa ayın son günü seçilir. */
export function sureEkle(tarih: string, sure: TakipSuresi): string {
  const [yil = 0, ay = 1, gun = 1] = tarih.split('-').map(Number);
  let sonuc: Date;
  if (sure.birim === 'gun') {
    sonuc = new Date(Date.UTC(yil, ay - 1, gun + sure.deger));
  } else {
    const hedefAy = ay - 1 + sure.deger;
    const sonGun = new Date(Date.UTC(yil, hedefAy + 1, 0)).getUTCDate();
    sonuc = new Date(Date.UTC(yil, hedefAy, Math.min(gun, sonGun)));
  }
  return sonuc.toISOString().slice(0, 10);
}

type HuniAdimi = Sema<'HuniAdimi'>;

/** Bir ödemesi iade edilmemiş müşteriler. Tahsilat adımı bu kümeden sayılır. */
const odeyenMusteriler = new Set(
  musteriOdemeleri.filter((o) => !o.iade).map((o) => o.musteri_kodu),
);

/**
 * Sunucunun huni hesabını taklit eder.
 * Tıklama örnek veride ölçülmez. Bu yüzden tıklama adımı boş döner.
 * Kayıt bağlantıların tanıştırma sayısıdır. Müşteri satışa dönen tanıştırmadır.
 * Tahsilat, satışa dönen ve en az bir ödemesi alınmış müşteridir.
 */
export function huniAdimlari(ortakKodlari: ReadonlySet<string>): HuniAdimi[] {
  const liste = baglantilar.filter((x) => ortakKodlari.has(x.ortak_kodu));
  const tiklamalar = liste.map((x) => x.tiklama_sayisi);
  const tiklama = tiklamalar.some((x) => x !== null)
    ? tiklamalar.reduce<number>((t, x) => t + (x ?? 0), 0)
    : null;
  const kayit = liste.reduce((t, x) => t + x.tanistirma_sayisi, 0);
  const musteri = liste.reduce((t, x) => t + x.satis_sayisi, 0);
  const tahsilat = musteriler.filter(
    (m) =>
      m.tanistiran_kodu !== null &&
      ortakKodlari.has(m.tanistiran_kodu) &&
      m.tanistirma_gecerli &&
      odeyenMusteriler.has(m.kod),
  ).length;

  const sayilar: [Sema<'HuniAdimTuru'>, number | null][] = [
    ['tiklama', tiklama],
    ['kayit', kayit],
    ['musteri', musteri],
    ['tahsilat', tahsilat],
  ];
  return sayilar.map(([adim, sayi], sira) => {
    const onceki = sira > 0 ? (sayilar[sira - 1]?.[1] ?? null) : null;
    const olculdu = onceki !== null && sayi !== null;
    return {
      adim,
      sayi,
      kayip: olculdu ? Math.max(onceki - sayi, 0) : null,
      gecis_orani: olculdu && onceki > 0 ? Math.round((sayi / onceki) * 1000) / 1000 : null,
      eylemler: [
        sayi === null
          ? izinsiz('acikla', 'Bu adım ölçülmüyor. Bu yüzden açıklama yok.')
          : izinli('acikla'),
        izinli('sor'),
        sayi === null
          ? izinsiz('rapor', 'Bu adım ölçülmüyor. Bu yüzden rapor yok.')
          : izinli('rapor'),
      ],
    };
  });
}

/** Bağlantının hesap izi yoktur. Sayıların nedenini huni adımları açıklar. */
const BAGLANTI_EYLEMLERI = [
  izinsiz('acikla', 'Bağlantının hesap izi yok. Sayıları huni bölümü açıklar.'),
  izinli('sor'),
  izinli('rapor'),
];

export const baglantilarIsleyicileri: HttpHandler[] = [
  http.get(`${API}/baglantilar/huni`, () => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const kodlar = new Set(
      baglantilar.filter((x) => gorebilir(b, x.ortak_kodu)).map((x) => x.ortak_kodu),
    );
    return yanit({
      baglanti_sayisi: baglantilar.filter((x) => kodlar.has(x.ortak_kodu)).length,
      adimlar: huniAdimlari(kodlar),
    } satisfies Sema<'BaglantiHunisi'>);
  }),
  http.get(`${API}/baglantilar`, () => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    return yanit({
      baglantilar: baglantilar
        .filter((x) => gorebilir(b, x.ortak_kodu))
        .map((x) => ({
          ...x,
          takip_suresi: ortaginTakipSuresi(x.ortak_kodu),
          eylemler: BAGLANTI_EYLEMLERI,
        })),
    } satisfies Sema<'BaglantiListesi'>);
  }),
];
