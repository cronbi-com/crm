/**
 * Örnek izin sayfasının ViewModel kancası. Bu sayfa yalnız örnek veride çalışır.
 *
 * Gerçek kullanımda bu adımı Google ya da Microsoft kendi sayfasında yapar. Sunucu sonra
 * kullanıcıyı bağlantılar ekranına geri gönderir. Örnek veride sağlayıcı yoktur. Bu yüzden
 * sayfa örnek API'nin onay işlevini çağırır. İşlev yalnız gerek olunca indirilir.
 */
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ORNEK_VERI_ETKIN, sorguAnahtari } from '@/baglanti/api';
import { hataMesaji, sayfaDurumu } from '../ortak/model';
import { useBaglantilarSorgusu } from '../sorgular';
import { BAGLANTILAR_YOLU } from './baglantiModeli';

/**
 * Örnek API'nin onay işlevini çağırır. Kod yalnız örnek veri açıkken vardır.
 * Yayın derlemesinde koşul derleme anında yanlış olur. Örnek veri parçası çıktıya girmez.
 * İşlev yalnız kullanıcı onay düğmesine basınca indirilir.
 */
async function ornekOnayiCalistir(tur: string): Promise<boolean> {
  if (import.meta.env.VITE_ORNEK_VERI !== 'kapali') {
    const { ornekBaglantiyiOnayla } = await import('@/baglanti/api/mock/crmBaglanti');
    return ornekBaglantiyiOnayla(tur);
  }
  return false;
}

export function useOrnekBaglantiOnayi() {
  const { t } = useTranslation();
  const gezin = useNavigate();
  const istemci = useQueryClient();
  const arama: Record<string, unknown> = useSearch({ strict: false });
  const sorgu = useBaglantilarSorgusu();
  const [bekliyor, setBekliyor] = useState(false);
  const [hata, setHata] = useState<string | null>(null);
  const tur = typeof arama.tur === 'string' ? arama.tur : '';
  const baglanti = sorgu.data?.baglantilar.find((x) => x.tur === tur);

  async function onayla() {
    if (!baglanti || bekliyor) return;
    setBekliyor(true);
    setHata(null);
    const baglandi = await ornekOnayiCalistir(baglanti.tur);
    if (!baglandi) {
      setHata(t('crm:baglanti.ornekOnay.baglanamadi'));
      setBekliyor(false);
      return;
    }
    await istemci.invalidateQueries({ queryKey: sorguAnahtari.crm() });
    await gezin({ to: BAGLANTILAR_YOLU });
  }

  return {
    durum: sayfaDurumu(true, sorgu),
    hataMesaji: hataMesaji(sorgu.error),
    tekrarDene: () => void sorgu.refetch(),
    /** Örnek veri açıksa doğrudur. Kapalıysa sayfa yalnız geri bağlantısını gösterir. */
    ornekVeri: ORNEK_VERI_ETKIN,
    /** Sayfa yalnız örnek veride ve bilinen bir bağlantı türüyle çalışır. */
    gecerli: ORNEK_VERI_ETKIN && baglanti !== undefined,
    ad: baglanti?.ad ?? null,
    geriYolu: BAGLANTILAR_YOLU,
    onayla,
    bekliyor,
    hata,
  };
}

export type OrnekBaglantiOnayiModeli = ReturnType<typeof useOrnekBaglantiOnayi>;
