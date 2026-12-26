/**
 * Kartvizit fotoğrafları. Kural backend'deki `crm/ekler.py` dosyasının kuralıdır.
 *
 * - Kart, dosyanın adından değil `kart` alanından tanınır.
 * - Bir kayıtta birden çok kart olur. Aynı kartın iki yüzü aynı `kimlik` değerini taşır.
 * - Aynı fotoğraf birden çok kayda bağlı olabilir. Bağlı satırların `foto` değeri aynıdır.
 * - `ana` adayın kendi kartıdır, `kisi` öteki kişinin kodudur. İkisi de yoksa karttaki kişi bilinmez.
 */
import type { EkKaydi, KartBilgisi } from './crmYonetimVeri';
import type { Sema } from './tipler';

export type KartKaydi = EkKaydi & { kart: KartBilgisi };
type Tur = Sema<'CrmKayitTuru'>;
export type KartYeri = Pick<EkKaydi, 'kayit_turu' | 'kayit_kodu'>;

const YUZLER = ['on', 'arka'] as const;
export const KART_KIMLIGI = /^[A-Za-z0-9-]{8,64}$/;

export const ayniYer = (e: KartYeri, k: KartYeri) =>
  e.kayit_turu === k.kayit_turu && e.kayit_kodu === k.kayit_kodu;

export const kartSatirlari = (ekler: readonly EkKaydi[]): KartKaydi[] =>
  ekler.filter((e): e is KartKaydi => e.kart !== undefined);

/** Kaydın kartları. İlk eklenen önce gelir. `kisiBul` karttaki kişinin adını ve kodunu verir. */
export function kartvizitler(
  ekler: readonly EkKaydi[],
  yer: KartYeri,
  anaAdi: string,
  kisiBul: (kod: string) => Sema<'CrmKarttakiKisi'> | null,
): Sema<'CrmKartvizit'>[] {
  const buradakiler = kartSatirlari(ekler).filter((e) => ayniYer(e, yer));
  return [...new Set(buradakiler.map((e) => e.kart.kimlik))].map((kimlik) => {
    const satirlar = buradakiler.filter((e) => e.kart.kimlik === kimlik);
    const kart = satirlar[0]?.kart;
    const kisi = kart?.kisi ? kisiBul(kart.kisi) : null;
    return {
      kimlik,
      kisi: kart?.ana ? { kod: null, ad: anaAdi, ana: true } : kisi,
      yuzler: YUZLER.flatMap((yuz) => {
        const kod = satirlar.find((e) => e.kart.yuz === yuz)?.kod;
        return kod ? [{ kod, yuz }] : [];
      }),
    };
  });
}

/** Fotoğrafı başka kayda da bağlar. Aday dışındaki kayıtta kartın kişisi hep kişi kaydıdır. */
export function bagla(ekler: EkKaydi[], satir: KartKaydi, yer: KartYeri, kisi?: string): void {
  if (kartSatirlari(ekler).some((e) => e.kart.foto === satir.kart.foto && ayniYer(e, yer))) return;
  const enBuyuk = Math.max(0, ...ekler.map((e) => Number(e.kod.split('-')[1])));
  const kod = `EKL-${String(enBuyuk + 1).padStart(4, '0')}`;
  const adayda = yer.kayit_turu === 'aday';
  const kart = adayda ? satir.kart : { ...satir.kart, ana: false, kisi: kisi ?? satir.kart.kisi };
  ekler.push({ ...satir, ...yer, kod, kart });
}

/** Dönüşen adayın kartlarını yeni kayıtlara bağlar. `ana` adayın yeni kişi kaydıdır. */
export function kartlariBagla(
  ekler: EkKaydi[],
  aday: string,
  yeni: { firsat: string; kurum: string; ana: string },
): void {
  const yer = { kayit_turu: 'aday', kayit_kodu: aday } as const;
  for (const satir of kartSatirlari(ekler).filter((e) => ayniYer(e, yer))) {
    const kisi = satir.kart.ana ? yeni.ana : satir.kart.kisi;
    bagla(ekler, satir, { kayit_turu: 'firsat', kayit_kodu: yeni.firsat }, kisi);
    bagla(ekler, satir, { kayit_turu: 'kurum', kayit_kodu: yeni.kurum }, kisi);
    if (kisi) bagla(ekler, satir, { kayit_turu: 'kisi', kayit_kodu: kisi }, kisi);
  }
}

/** Kartı kişiye verir. `kisi` boşsa kart adayın ana kişisinindir. Dönen liste yeni ek listesidir. */
export function kartiVer(
  ekler: readonly EkKaydi[],
  kimlik: string,
  kisi: string | null,
): EkKaydi[] {
  const kalan = ekler
    .filter((e) => {
      const kisininKaydi = e.kart?.kimlik === kimlik && e.kayit_turu === 'kisi';
      return !kisininKaydi || e.kayit_kodu === kisi;
    })
    .map((e) => {
      if (e.kart?.kimlik !== kimlik) return e;
      const ana = kisi === null && e.kayit_turu === 'aday';
      return { ...e, kart: { ...e.kart, ana, kisi: kisi ?? undefined } };
    });
  if (kisi) {
    for (const satir of kartSatirlari(kalan).filter((e) => e.kart.kimlik === kimlik))
      bagla(kalan, satir, { kayit_turu: 'kisi', kayit_kodu: kisi }, kisi);
  }
  return kalan;
}

/** Yeni fotoğrafı, kartın öteki yüzünün olduğu kayıtlara ve kişinin kaydına da bağlar. */
export function kardeslereBagla(ekler: EkKaydi[], yeni: KartKaydi, kurum: string | null): void {
  const { kimlik, kisi, foto } = yeni.kart;
  const yerler: KartYeri[] = kartSatirlari(ekler)
    .filter((e) => e.kart.kimlik === kimlik && e.kart.foto !== foto)
    .map(({ kayit_turu, kayit_kodu }) => ({ kayit_turu, kayit_kodu }));
  if (kisi) yerler.push({ kayit_turu: 'kisi', kayit_kodu: kisi });
  if (kurum) yerler.push({ kayit_turu: 'kurum', kayit_kodu: kurum });
  for (const yer of yerler) bagla(ekler, yeni, yer, kisi);
}

export const kartYeri = (kayit_turu: Tur, kayit_kodu: string): KartYeri => ({
  kayit_turu,
  kayit_kodu,
});

/** Dosyanın gerçek türü. Uzantıya güvenilmez. */
export function fotografMi(icerik: Uint8Array): boolean {
  const bas = (sira: number, metin: string) =>
    [...metin].every((harf, i) => icerik[sira + i] === harf.charCodeAt(0));
  const jpeg = icerik[0] === 0xff && icerik[1] === 0xd8 && icerik[2] === 0xff;
  return jpeg || (icerik[0] === 0x89 && bas(1, 'PNG')) || (bas(0, 'RIFF') && bas(8, 'WEBP'));
}
