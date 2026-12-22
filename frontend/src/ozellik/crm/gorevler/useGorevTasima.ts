/**
 * Görev panosunda taşımanın ViewModel kancası.
 * Kullanıcı kartı bir sütuna bırakır. Kanca yalnız sütunu sunucuya söyler.
 * Görevde neyin değişeceğine sunucu karar verir. Örneğin sunucu görevin gününü panodan değiştirmez.
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { hataMesaji } from '../ortak/model';
import { useGorevGrubaTasi, type GorevGrubuKodu } from '../sorgular';

const GRUPLAR: readonly GorevGrubuKodu[] = ['gecikti', 'bugun', 'sonra', 'tamamlandi'];

export function useGorevTasima() {
  const { t } = useTranslation();
  const tasima = useGorevGrubaTasi();
  const [sonuc, setSonuc] = useState<string | null>(null);
  const [hata, setHata] = useState<string | null>(null);

  function tasi(gorev: { kod: string; surum: string }, kaynak: string, hedef: string) {
    const grup = GRUPLAR.find((g) => g === hedef);
    if (tasima.isPending || !grup || kaynak === hedef) return;
    setSonuc(null);
    setHata(null);
    tasima.mutate(
      { kod: gorev.kod, grup, surum: gorev.surum },
      {
        onSuccess: (yeni) =>
          setSonuc(
            yeni.durum === 'tamamlandi' ? t('crm:gorevler.tamamlandi') : t('crm:gorevler.acildi'),
          ),
        onError: (h) => setHata(hataMesaji(h) ?? t('crm:durum.islemHatasi')),
      },
    );
  }

  return { tasi, bekliyor: tasima.isPending, sonuc, hata };
}
