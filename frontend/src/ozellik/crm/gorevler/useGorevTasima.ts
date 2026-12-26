/**
 * Görev panosunda taşımanın ViewModel kancası.
 * Kullanıcı kartı bir sütuna bırakır. Kanca yalnız sütunu sunucuya söyler.
 * Görevde neyin değişeceğine sunucu karar verir. “Bugün” ve “Sonra” sütunu görevin gününü değiştirir.
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { hataMesaji } from '../ortak/model';
import { tarih } from '@/uygulama/bicim';
import { useGorevDegistir, type GorevDegisikligi } from '@/uygulama/hooks/useGorevYazma';

type GorevGrubuKodu = NonNullable<GorevDegisikligi['grup']>;

const GRUPLAR: readonly GorevGrubuKodu[] = ['gecikti', 'bugun', 'sonra', 'tamamlandi'];

export function useGorevTasima() {
  const { t } = useTranslation();
  const tasima = useGorevDegistir();
  const [sonuc, setSonuc] = useState<string | null>(null);
  const [hata, setHata] = useState<string | null>(null);

  function tasi(gorev: { kod: string; surum: string }, kaynak: string, hedef: string) {
    const grup = GRUPLAR.find((g) => g === hedef);
    if (tasima.isPending || !grup || kaynak === hedef) return;
    setSonuc(null);
    setHata(null);
    tasima.mutate(
      { kod: gorev.kod, surum: gorev.surum, degisiklik: { grup } },
      {
        onSuccess: (yeni) =>
          setSonuc(
            yeni.durum === 'tamamlandi'
              ? t('crm:gorevler.tamamlandi')
              : t('crm:gorevler.gunuDegisti', { tarih: tarih(yeni.bitis_tarihi) }),
          ),
        onError: (h) => setHata(hataMesaji(h) ?? t('crm:durum.islemHatasi')),
      },
    );
  }

  return { tasi, bekliyor: tasima.isPending, sonuc, hata };
}
