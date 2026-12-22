/**
 * Kural sürümü için asistan taslağının ViewModel kancası.
 *
 * Asistan yalnız değişiklik taslağı hazırlar. Kural taslağı değişmez.
 * Onaylayınca taslağın blokları normal kural taslağı ucuna, taslağın sürümüyle gider.
 * Taslak ya da kural bu arada değiştiyse sunucu 409 döner. Akış yeni hâli okur.
 * Yayın bu akışın parçası değildir. Yayını kullanıcı ayrıca, iki adımla yapar.
 */
import { useCallback, useMemo, useState } from 'react';
import { taslakBagi, useTaslakAkisi, type Taslak } from '@/baglanti/api/taslaklar';
import { useTaslakKaydet } from './sorgular';

export function useKuralTaslagi(tur: string, surum: number) {
  const [acik, setAcik] = useState(false);
  const kaydet = useTaslakKaydet(tur, surum);
  const { mutateAsync } = kaydet;

  const uygula = useCallback(
    async (taslak: Taslak) => {
      const u = taslak.uygulama;
      if (u.tur !== 'kural') throw new Error('Taslak bir kural taslağı değil.');
      await mutateAsync({
        yururluk_tarihi: u.yururluk_tarihi,
        bloklar: u.bloklar,
        taslak: taslakBagi(taslak),
      });
    },
    [mutateAsync],
  );

  const hedef = useMemo(() => ({ kod: tur, surum }), [tur, surum]);
  const akis = useTaslakAkisi({ tur: 'kural', hedef, uygula });
  const { yenidenBasla } = akis;

  const ac = useCallback(() => {
    setAcik(true);
    yenidenBasla();
  }, [yenidenBasla]);
  const kapat = useCallback(() => setAcik(false), []);

  return { acik, akis, ac, kapat };
}

export type KuralTaslagiGorunumu = ReturnType<typeof useKuralTaslagi>;
