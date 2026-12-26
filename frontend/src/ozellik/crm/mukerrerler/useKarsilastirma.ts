/**
 * İki kaydı karşılaştırma penceresinin ViewModel kancası.
 *
 * Kullanıcı kalacak kaydı ve her farklı bilgide kalacak değeri seçer.
 * Kurallar sunucudan gelir: zorunlu kayıt, önerilen kayıt ve seçilemeyen alan.
 * Kullanıcı seçmezse kalan kaydın değeri kalır. O değer boşsa öteki kaydın değeri kalır.
 */
import type { TFunction } from 'i18next';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiHatasi } from '@/baglanti/api';
import { sayi, tarih } from '@/uygulama/bicim';
import { hataMesaji } from '../ortak/model';
import { useBirlestir } from '../sorgular';
import {
  useKarsilastirmaSorgusu,
  type KarsilastirilanKayit,
  type Karsilastirma,
  type KarsilastirmaAlani,
  type KayitCifti,
} from './sorgular';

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

export function useKarsilastirma(cift: KayitCifti, bitti: () => void) {
  const { t } = useTranslation();
  const sorgu = useKarsilastirmaSorgusu(cift);
  const birlestirme = useBirlestir();
  const [kalanSecimi, setKalanSecimi] = useState<string>();
  const [secimler, setSecimler] = useState<Record<string, string>>({});
  const [onayda, setOnayda] = useState(false);

  function kur(veri: Karsilastirma) {
    const kodlar = veri.kayitlar.map((k) => k.kayit_kodu);
    const kalan = veri.kalmasi_gereken ?? kalanSecimi ?? cift.bir;
    const silinen = kodlar.find((kod) => kod !== kalan) ?? cift.iki;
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
      return {
        kod: alan.kod,
        ad: alan.ad,
        ayni: alan.degerler[0] === alan.degerler[1],
        kilitli: alan.yalniz_kalan || alan.zorunlu_kod !== null,
        aciklama: alan.aciklama,
        secili,
        degerler: kodlar.map((kod, sira) => ({ kod, deger: alan.degerler[sira] ?? null })),
      };
    });
    const farklar = alanlar.filter((a) => !a.ayni);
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
      aynilar: alanlar.filter((a) => a.ayni),
      /** Hiçbir kayıtta kalmayacak bilgiler. Kullanıcı onaydan önce okur. */
      kaybolacaklar: farklar.flatMap((a) => {
        const oteki = a.degerler.find((d) => d.kod !== a.secili);
        return oteki?.deger ? [{ ad: a.ad, deger: oteki.deger, kod: oteki.kod }] : [];
      }),
      iptalIsler: kodlar.filter((kod) => kod !== durumuKalan).flatMap((kod) => kaydi(kod).isler),
    };
  }
  const model = sorgu.data ? kur(sorgu.data) : null;

  function birlestir() {
    if (!model || model.engel || birlestirme.isPending) return;
    birlestirme.mutate(
      {
        kayit_turu: cift.tur,
        kaynak_kodu: model.silinen.kod,
        hedef_kodu: model.kalan.kod,
        ...(model.silinen.surum ? { kaynak_surum: model.silinen.surum } : {}),
        ...(model.kalan.surum ? { hedef_surum: model.kalan.surum } : {}),
        alanlar: Object.fromEntries(model.farklar.map((a) => [a.kod, a.secili])),
      },
      {
        onSuccess: bitti,
        onError: (hata) => {
          // Kayıt bu arada değişti. Kullanıcı yeni bilgileri görür ve yeniden seçer.
          if (hata instanceof ApiHatasi && hata.durum === 409) {
            setOnayda(false);
            void sorgu.refetch();
          }
        },
      },
    );
  }

  return {
    sorgu,
    model,
    onayda,
    onayaGec: () => {
      birlestirme.reset();
      setOnayda(true);
    },
    geriDon: () => setOnayda(false),
    kalaniSec: setKalanSecimi,
    degerSec: (alan: string, kod: string) => setSecimler((eski) => ({ ...eski, [alan]: kod })),
    birlestir,
    birlesiyor: birlestirme.isPending,
    hata: birlestirme.error ? (hataMesaji(birlestirme.error) ?? t('crm:durum.islemHatasi')) : null,
  };
}

export type KarsilastirmaModeli = ReturnType<typeof useKarsilastirma>;
