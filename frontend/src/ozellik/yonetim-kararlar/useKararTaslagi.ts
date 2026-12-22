/**
 * Karar için asistan taslağının ViewModel kancası.
 *
 * Asistan yalnız cevap taslağı hazırlar. Onay normal karar ucundan, taslağın sürümüyle gider.
 * Taslak bu arada değiştiyse sunucu 409 döner. Akış yeni hâli okur ve kullanıcı yeniden inceler.
 */
import { useCallback, useMemo, useState } from 'react';
import { taslakBagi, useTaslakAkisi, type Taslak } from '@/baglanti/api/taslaklar';
import { useKararSec } from './model';
import type { KararKartVerisi } from './useKararlar';

export function useKararTaslagi() {
  const [karar, setKarar] = useState<KararKartVerisi | null>(null);
  const [acik, setAcik] = useState(false);
  const secim = useKararSec();
  const { mutateAsync } = secim;

  const uygula = useCallback(
    async (taslak: Taslak) => {
      const u = taslak.uygulama;
      if (u.tur !== 'karar') throw new Error('Taslak bir karar taslağı değil.');
      await mutateAsync({ no: u.no, secim: u.secim, taslak: taslakBagi(taslak) });
    },
    [mutateAsync],
  );

  const hedef = useMemo(() => ({ kod: karar?.no ?? '' }), [karar?.no]);
  const akis = useTaslakAkisi({ tur: 'karar', hedef, uygula });
  const { yenidenBasla } = akis;

  const ac = useCallback(
    (yeni: KararKartVerisi) => {
      setKarar(yeni);
      setAcik(true);
      yenidenBasla();
    },
    [yenidenBasla],
  );
  const kapat = useCallback(() => setAcik(false), []);

  return { acik, karar, akis, ac, kapat };
}

export type KararTaslagiGorunumu = ReturnType<typeof useKararTaslagi>;
