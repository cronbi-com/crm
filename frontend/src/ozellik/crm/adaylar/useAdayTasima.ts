/**
 * Aday panosunda taşımanın ViewModel kancası.
 * Kullanıcı kartı başka durumun üstüne bırakır. Durumu sunucu değiştirir ve kuralı sunucu uygular.
 * Örneğin "Fırsata dönüştü" durumu yalnız dönüştürme işlemiyle oluşur. Sunucu bu taşımayı reddeder.
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { adayDurumAdi, adayDurumuCoz, hataMesaji } from '../ortak/model';
import { useAdayDurumTasi } from '../sorgular';

export function useAdayTasima() {
  const { t } = useTranslation();
  const tasima = useAdayDurumTasi();
  const [sonuc, setSonuc] = useState<string | null>(null);
  const [hata, setHata] = useState<string | null>(null);

  function tasi(kart: { kod: string; surum: string }, kaynak: string, hedef: string) {
    const durum = adayDurumuCoz(hedef);
    if (tasima.isPending || !durum || kaynak === hedef) return;
    setSonuc(null);
    setHata(null);
    tasima.mutate(
      { kod: kart.kod, durum, surum: kart.surum },
      {
        onSuccess: (yeni) =>
          setSonuc(t('crm:adaylar.pano.tasindi', { durum: adayDurumAdi(t, yeni.aday.durum) })),
        onError: (h) => setHata(hataMesaji(h) ?? t('crm:durum.islemHatasi')),
      },
    );
  }

  return { tasi, bekliyor: tasima.isPending, sonuc, hata };
}
