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
  acikAlan?: string | null,
  alanlar?: string,
) {
  // Kayıtlı tür koşulu aynı panelde başka bir alanın metinlerini açabilir.
  const metin = kosul ? JSON.stringify(kosul) : undefined;
  const [genis, setGenis] = useState<{
    panel: typeof acikAlan;
    alan: string;
    baslangic: number;
    metin: typeof metin;
  } | null>(null);
  if (genis && (!etkin || acikAlan !== genis.panel)) setGenis(null);
  else if (genis && genis.metin !== metin) setGenis({ ...genis, metin, baslangic: 0 });
  const [gonderilen, setGonderilen] = useState(metin);
  useEffect(() => {
    const zamanlayici = setTimeout(() => setGonderilen(metin), BEKLEME_MS);
    return () => clearTimeout(zamanlayici);
  }, [metin]);
  const baslangic = genis?.baslangic ?? 0;
  const { data, isError, isFetching, fetchStatus, refetch } = useListeOzetiSorgusu(
    denetim.liste,
    {
      ...denetim.baglam,
      ...(gonderilen ? { kosul: gonderilen } : {}),
      ...(genis ? { metin_alani: genis.alan } : {}),
      ...(baslangic ? { metin_baslangici: baslangic } : {}),
      ...(alanlar ? { alanlar } : {}),
    },
    etkin,
  );
  // İnternet yokken istek ne yoldadır ne de hatalıdır, duraklar. Eldeki sayı eski filtrenindir.
  const durakladi = etkin && fetchStatus === 'paused';
  return {
    genislet: (alan: string, baslangic = 0) =>
      setGenis({ panel: acikAlan, alan, baslangic, metin }),
    baslangic,
    yenidenDene: (etkin && isError) || durakladi ? refetch : undefined,
    /** Alanın verisi. Sunucu cevap vermediyse boştur, seçenekler sayısız görünür. */
    alan: (ad: string) => (isError ? undefined : data?.alanlar.find((a) => a.alan === ad)),
    toplam: isError || durakladi || !data ? null : data.toplam,
    /** Yeni sayı gelmediyse doğrudur. Eldeki sayı eski olabilir, ekranda yazılmaz. */
    bekliyor: gonderilen !== metin || isFetching || durakladi,
    /** İstek internet gelene kadar yola çıkmıyorsa doğrudur. */
    durakladi,
  };
}
