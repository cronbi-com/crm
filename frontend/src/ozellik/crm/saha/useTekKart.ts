import { useCallback, useEffect, useRef, useState } from 'react';
import {
  fotoSil,
  kimlikUret,
  yeniTaslak,
  type CekilenYuz,
  type SahaKisisi,
  type Taslak,
  type Yuz,
} from '@/baglanti/saha';
import { degistir, yuzleri, yuzuKoy } from './kartlar';
import { useCekim } from './useCekim';
import type { HizliKayitModeli } from './useHizliKayit';

/** Kart çeken ve kişi yazan ekranların ortak modeli. Hızlı kayıt da kayıt sayfası da bunu verir. */
export type KartAkisi = Pick<
  HizliKayitModeli,
  'taslak' | 'guncelle' | 'cekim' | 'kilitli' | 'kisiyiYaz'
>;

/**
 * Kayıt sayfasında yazılan tek kişi ve kartı. Hızlı kaydın parçaları bu modelle de çalışır.
 * Taslak yalnız pencere açıkken durur. Fotoğraf iş bitince cihazdan silinir.
 */
export function useTekKart(kilitli: boolean): KartAkisi & {
  kisi: SahaKisisi;
  /** Sunucudaki fotoğrafı karta koyar. Kart okunur, fotoğraf yeniden gönderilmez. */
  sunucudan: (yuz: Yuz, foto: string) => void;
} {
  const [taslak, setTaslak] = useState<Taslak>(() => ({
    ...yeniTaslak(),
    adim: 'kartvizit',
    kisiler: [{ kimlik: kimlikUret(), yuzler: {}, alanlar: {} }],
  }));
  const guncelle = useCallback(
    (degisim: (t: Taslak) => Partial<Taslak>) => setTaslak((t) => ({ ...t, ...degisim(t) })),
    [],
  );
  const cekim = useCekim(guncelle);
  const kisiyiYaz = useCallback(
    (kimlik: string, degisim: (k: SahaKisisi) => SahaKisisi) =>
      guncelle(({ kisiler }) => ({
        kisiler: kisiler.map((k) => (k.kimlik === kimlik ? degisim(k) : k)),
      })),
    [guncelle],
  );
  const [kisi] = taslak.kisiler;
  if (!kisi) throw new Error('Taslakta her zaman bir kişi vardır.');

  const fotolar = useRef<string[]>([]);
  useEffect(() => {
    const simdiki = [...taslak.kisiler, ...(taslak.silinen?.kisiler ?? [])]
      .flatMap(yuzleri)
      .map((y: CekilenYuz) => y.foto);
    fotolar.current = [...new Set([...fotolar.current, ...simdiki])];
  }, [taslak]);
  useEffect(
    () => () => {
      if (fotolar.current.length > 0) void fotoSil(fotolar.current);
    },
    [],
  );

  return {
    taslak,
    guncelle,
    cekim,
    kilitli,
    kisiyiYaz,
    kisi,
    sunucudan: (yuz, foto) =>
      guncelle(({ kisiler }) => {
        const [ilk] = kisiler;
        return ilk ? { kisiler: degistir(kisiler, yuzuKoy(ilk, yuz, foto)) } : {};
      }),
  };
}
