import { useCallback, useState } from 'react';
import { ApiHatasi } from '@/baglanti/api';
import { useTalepIslemi as useTalepIslemiIstegi, type TalepIslemi } from './model';
import type { TalepSatiri } from './useOdemeTalepleri';

/** Açık onay adımı. Hangi talepte hangi işin onaylanacağını söyler. */
export interface AcikIslem {
  talep: TalepSatiri;
  islem: TalepIslemi;
}

/** Son başarılı iş. Sonuç cümlesi bundan kurulur. */
export interface SonIslem {
  ortakAdi: string;
  islem: TalepIslemi;
}

/**
 * Tek talepte onay ve bekletme işinin görünüm modeli.
 * Para işi her zaman iki adımdır: önce işi seçin, sonra onay adımında onaylayın.
 */
export function useTalepIslemi() {
  const istek = useTalepIslemiIstegi();
  const [acik, setAcik] = useState<AcikIslem | null>(null);
  const [son, setSon] = useState<SonIslem | null>(null);
  const [hata, setHata] = useState<string | null>(null);

  const ac = useCallback((talep: TalepSatiri, islem: TalepIslemi) => {
    setHata(null);
    setAcik({ talep, islem });
  }, []);

  const kapat = useCallback(() => setAcik(null), []);

  const { mutateAsync } = istek;
  /** Açık işi gönderir. Başarıda `true` döner ve onay adımı kapanır. */
  const onayla = useCallback(async (): Promise<boolean> => {
    if (!acik) return false;
    setHata(null);
    setSon(null);
    try {
      await mutateAsync({ no: acik.talep.no, islem: acik.islem });
      setSon({ ortakAdi: acik.talep.ortakAdi, islem: acik.islem });
      setAcik(null);
      return true;
    } catch (e) {
      setHata(e instanceof ApiHatasi ? e.mesaj : '');
      return false;
    }
  }, [acik, mutateAsync]);

  return {
    acik,
    ac,
    kapat,
    onayla,
    gonderiliyor: istek.isPending,
    /** Sunucu mesajı. Mesaj yoksa boş metindir. Hata yoksa `null` olur. */
    hata,
    son,
  };
}
