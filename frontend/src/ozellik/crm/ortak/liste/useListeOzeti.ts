import { useEffect, useState } from 'react';
import type { ListeKosulu } from '@/baglanti/api/crmListeIslemleri';
import { useListeOzetiSorgusu } from '../../sorgular';
import type { ListeDenetimi } from './useListeDenetimi';

/** Kullanıcı yazarken her harfte istek gitmez. */
const BEKLEME_MS = 200;

/** Kurulan filtrenin canlı özeti: her seçenekte kaç kayıt var, filtreye kaç kayıt uyuyor. */
export function useListeOzeti(
  denetim: Pick<ListeDenetimi, 'liste' | 'baglam'>,
  kosul: ListeKosulu | null,
  etkin: boolean,
  /** Virgülle ayrılmış alan adları. Verilirse sunucu yalnız bu alanları sayar ve çabuk cevap verir. */
  alanlar?: string,
) {
  const metin = kosul ? JSON.stringify(kosul) : undefined;
  const [gonderilen, setGonderilen] = useState(metin);
  useEffect(() => {
    const zamanlayici = setTimeout(() => setGonderilen(metin), BEKLEME_MS);
    return () => clearTimeout(zamanlayici);
  }, [metin]);
  const { data, isError, isFetching } = useListeOzetiSorgusu(
    denetim.liste,
    {
      ...denetim.baglam,
      ...(gonderilen ? { kosul: gonderilen } : {}),
      ...(alanlar ? { alanlar } : {}),
    },
    etkin,
  );
  return {
    /** Alanın verisi. Sunucu cevap vermediyse boştur, seçenekler sayısız görünür. */
    alan: (ad: string) => (isError ? undefined : data?.alanlar.find((a) => a.alan === ad)),
    toplam: isError || !data ? null : data.toplam,
    /** Yeni sayı yoldaysa doğrudur. Ekrandaki sayı eski olabilir. */
    bekliyor: gonderilen !== metin || isFetching,
  };
}
