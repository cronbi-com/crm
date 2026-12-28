/** İki kaydın karşılaştırma modeli. Mükerrer kayıtlar sayfası ve benzer kayıt uyarısı bunu kullanır. */
import type { TFunction } from 'i18next';
import { sayi, tarih } from '@/uygulama/bicim';
import type { KarsilastirilanKayit, Karsilastirma, KarsilastirmaAlani } from './sorgular';

/** Kullanıcının penceredeki seçimleri. */
export interface KarsilastirmaSecimi {
  /** Kullanıcı seçmezse kalacak kaydın kodu. */
  ilkKalan: string;
  kalanSecimi: string | undefined;
  /** Alanın kodu ve değeri kalacak kaydın kodu. */
  secimler: Readonly<Record<string, string>>;
}

/** Bağlı kayıtların cümlesi. Her anahtar açık yazılır. Çeviri denetimi böyle ister. */
function bagliMetni(t: TFunction, { ad, sayi: adet }: KarsilastirilanKayit['baglilar'][number]) {
  const d = { sayi: sayi(adet) };
  switch (ad) {
    case 'not':
      return t('crm:mukerrer.bagli.not', d);
    case 'gorev':
      return t('crm:mukerrer.bagli.gorev', d);
    case 'randevu':
      return t('crm:mukerrer.bagli.randevu', d);
    case 'dosya':
      return t('crm:mukerrer.bagli.dosya', d);
    case 'eposta':
      return t('crm:mukerrer.bagli.eposta', d);
    case 'gecmis':
      return t('crm:mukerrer.bagli.gecmis', d);
    case 'sure':
      return t('crm:mukerrer.bagli.sure', d);
    case 'firsat':
      return t('crm:mukerrer.bagli.firsat', d);
    case 'kisi':
      return t('crm:mukerrer.bagli.kisi', d);
    case 'talep':
      return t('crm:mukerrer.bagli.talep', d);
  }
}

/** Bölge metninin öteki metinde olmayan parçaları. Örneğin şehir aynıysa yalnız ilçe kalır. */
export function yalnizBunda(deger: string, oteki: string | null | undefined): string {
  const otekiler = oteki?.split(', ') ?? [];
  return deger
    .split(', ')
    .filter((parca) => !otekiler.includes(parca))
    .join(', ');
}

/** Alanda değeri kalacak kaydın kodu. */
function kalanDeger(
  alan: KarsilastirmaAlani,
  kodlar: readonly string[],
  kalan: string,
  secilen: string | undefined,
): string {
  if (alan.zorunlu_kod) return alan.zorunlu_kod;
  if (alan.yalniz_kalan) return kalan;
  if (secilen) return secilen;
  if (alan.onerilen_kod) return alan.onerilen_kod;
  const deger = alan.degerler[kodlar.indexOf(kalan)];
  return deger === null ? (kodlar.find((kod) => kod !== kalan) ?? kalan) : kalan;
}

/** Sunucunun karşılaştırmasını ve kullanıcının seçimlerini ekranın okuduğu modele çevirir. */
export function karsilastirmaModeli(
  t: TFunction,
  veri: Karsilastirma,
  { ilkKalan, kalanSecimi, secimler }: KarsilastirmaSecimi,
) {
  const kodlar = veri.kayitlar.map((k) => k.kayit_kodu);
  const kalan = veri.kalmasi_gereken ?? kalanSecimi ?? ilkKalan;
  const silinen = kodlar.find((kod) => kod !== kalan) ?? kalan;
  const kaydi = (kod: string) => {
    const kayit = veri.kayitlar.find((k) => k.kayit_kodu === kod);
    return {
      kod,
      ad: kayit?.ad ?? '',
      surum: kayit?.surum,
      gun: kayit?.kayit_tarihi ? tarih(kayit.kayit_tarihi) : null,
      baglilar: (kayit?.baglilar ?? []).map((b) => bagliMetni(t, b)),
      isler: kayit?.durum_isleri ?? [],
      /** Kaydı ayırt eden bilgiler. Son onayda silinecek kaydın altında yazar. */
      bilgiler: veri.alanlar
        .filter((a) => ['kurum', 'telefon', 'eposta', 'sehir', 'sorumlu'].includes(a.kod))
        .flatMap((a) => {
          const deger = a.degerler[kodlar.indexOf(kod)];
          return deger ? [{ ad: a.ad, deger }] : [];
        }),
    };
  };
  const alanlar = veri.alanlar.map((alan) => {
    const secili = kalanDeger(alan, kodlar, kalan, secimler[alan.kod]);
    // Kayıtlar birleşmiyorsa birleşen değer de yazılmaz.
    const birlesen = veri.engel ? null : alan.birlesen;
    return {
      kod: alan.kod,
      ad: alan.ad,
      ayni: alan.degerler[0] === alan.degerler[1],
      kilitli: alan.yalniz_kalan || alan.zorunlu_kod !== null,
      aciklama: alan.aciklama,
      /** Çelişmeyen iki bilginin birleşimi. Doluysa kullanıcı seçmez, hiçbir bilgi kaybolmaz. */
      birlesen,
      secili,
      degerler: kodlar.map((kod, sira) => ({
        kod,
        deger: alan.degerler[sira] ?? null,
        /** Değerin nerede yazdığını söyler. */
        kaynak: kod,
      })),
    };
  });
  const farklar = alanlar.filter((a) => !a.ayni && !a.birlesen);
  const durum = farklar.find((a) => a.kod === 'durum');
  // Durum iki kayıtta aynıysa kalan kaydın durumu sürer. Öteki kaydın durum işleri iptal edilir.
  const durumuKalan = durum?.secili ?? kalan;
  return {
    engel: veri.engel,
    kayitlar: kodlar.map(kaydi),
    kalan: kaydi(kalan),
    silinen: kaydi(silinen),
    kalanKilitli: veri.kalmasi_gereken !== null,
    farklar,
    birlesenler: alanlar.flatMap((a) => (a.birlesen ? [{ ...a, deger: a.birlesen }] : [])),
    aynilar: alanlar.filter((a) => a.ayni && !a.birlesen),
    /** Hiçbir kayıtta kalmayacak bilgiler. Kullanıcı onaydan önce okur. */
    kaybolacaklar: farklar.flatMap((a) => {
      const oteki = a.degerler.find((d) => d.kod !== a.secili);
      if (!oteki?.deger) return [];
      const kalanMetin = a.degerler.find((d) => d.kod === a.secili)?.deger;
      // Bölge üç bilgidir. Kalan kayıtta da yazan şehir kaybolmaz.
      const deger = a.kod === 'sehir' ? yalnizBunda(oteki.deger, kalanMetin) : oteki.deger;
      return deger ? [{ ad: a.ad, deger, kod: oteki.kod }] : [];
    }),
    iptalIsler: kodlar.filter((kod) => kod !== durumuKalan).flatMap((kod) => kaydi(kod).isler),
  };
}

export type KarsilastirmaVerisi = ReturnType<typeof karsilastirmaModeli>;
