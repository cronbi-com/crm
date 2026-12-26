import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  fotoEkle,
  isSil,
  kimlikUret,
  sahaDurumu,
  useSahaYerYok,
  type SahaKisisi,
  type Taslak,
  type Yuz,
} from '@/baglanti/saha';
import type { KartvizitModeli } from '../ortak/kartvizit/useKartvizitler';
import { fotografiKucult } from './fotograf';
import { degistir, EN_COK_KISI, kartliMi, yuzuKoy } from './kartlar';

/** Kart fotoğraflarını çeken, yenileyen ve silen işler. Fotoğraf önce cihaza yazılır, sonra taslağa girer. */
export function useCekim(guncelle: (degisim: (t: Taslak) => Partial<Taslak>) => void) {
  const { t } = useTranslation();
  const [bekliyor, setBekliyor] = useState(false);
  const [hata, setHata] = useState<string | null>(null);
  const yerYok = useSahaYerYok();

  async function hazirla(dosya: File): Promise<string | null> {
    // Kişi yazmayı bıraktı. İmleç eski alanda kalırsa o alan karttan dolmaz.
    if (document.activeElement instanceof HTMLInputElement) document.activeElement.blur();
    setBekliyor(true);
    setHata(null);
    try {
      return await fotoEkle(await fotografiKucult(dosya));
    } catch {
      setHata(t('saha:kart.fotografHatasi'));
      return null;
    } finally {
      setBekliyor(false);
    }
  }

  /** Her fotoğraf yeni bir kişinin kartıdır. */
  async function kartEkle(dosyalar: readonly File[]): Promise<void> {
    for (const dosya of dosyalar) {
      const foto = await hazirla(dosya);
      if (!foto) return;
      guncelle((taslak) => {
        if (taslak.kisiler.length >= EN_COK_KISI) return {};
        // İlk ekranda yazılmış numara kaybolmaz, ilk kartın kişisine geçer.
        const alanlar =
          taslak.kisiler.length === 0 && taslak.telefon ? { telefon: taslak.telefon } : {};
        const yeni: SahaKisisi = { kimlik: kimlikUret(), yuzler: {}, alanlar };
        return { kisiler: [...taslak.kisiler, yuzuKoy(yeni, 'on', foto)], silinen: undefined };
      });
    }
  }

  async function yuzCek(kimlik: string, yuz: Yuz, dosya: File): Promise<string | null> {
    const foto = await hazirla(dosya);
    if (!foto) return null;
    guncelle(({ kisiler }) => {
      const kisi = kisiler.find((k) => k.kimlik === kimlik);
      if (!kisi) return {};
      return { kisiler: degistir(kisiler, yuzuKoy(kisi, yuz, foto)), silinen: undefined };
    });
    return foto;
  }

  /** Fotoğrafı siler. Fotoğrafı kalmayan kart listeden çıkar. "Geri alın" ikisini de getirir. */
  function fotoSil(foto: string): Promise<string | null> {
    // Müşteri daha kaydedilmediyse fotoğraf gönderme sırasından da çıkar.
    for (const { kimlik, govde, durum } of sahaDurumu().isler)
      if (govde.tur === 'foto' && govde.foto === foto && durum !== 'bitti') isSil(kimlik);
    guncelle(({ kisiler, adim }) => ({
      silinen: { kisiler },
      kisiler: kisiler
        .map((k) => ({
          ...k,
          yuzler: Object.fromEntries(Object.entries(k.yuzler).filter(([, y]) => y.foto !== foto)),
        }))
        .filter((k) => adim !== 'telefon' || kartliMi(k)),
    }));
    return Promise.resolve(foto);
  }

  const pencere: KartvizitModeli = {
    yazabilir: true,
    silinebilir: () => true,
    bekliyor,
    sonuc: null,
    hata,
    cek: yuzCek,
    sil: fotoSil,
    geriAlinir: true,
  };

  /** Silinen fotoğrafı eski yerine koyar. Kişinin bu arada yazdığı bilgi kalır. */
  function geriAl() {
    guncelle(({ silinen, kisiler }) => ({
      kisiler: (silinen?.kisiler ?? kisiler).map((eski) => {
        const simdiki = kisiler.find((k) => k.kimlik === eski.kimlik);
        return simdiki ? { ...simdiki, yuzler: { ...eski.yuzler, ...simdiki.yuzler } } : eski;
      }),
      silinen: undefined,
    }));
  }

  return {
    bekliyor,
    hata,
    /** Telefonda yer kalmadı. Son fotoğraf yalnız sayfa açıkken durur. */
    yerYok,
    kartEkle,
    yuzCek,
    geriAl,
    pencere,
  };
}
