/**
 * Panoda fırsat taşımanın ViewModel kancası.
 *
 * Kullanıcı kartı başka aşamanın üstüne bırakır. Taşımayı sunucu yapar ve kuralı sunucu uygular.
 * Örneğin kayıp nedeni olmadan "Kaybedildi" aşamasına taşımayı sunucu reddeder.
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { hataMesaji } from '../ortak/model';
import { useFirsatAsamaTasi, type AsamaKodu } from '../sorgular';

export interface TasinanKart {
  kod: string;
  surum: string;
  /** Kartın şimdiki aşaması. Aynı aşamaya bırakılan kart için istek gitmez. */
  asama?: AsamaKodu;
}

export function useFirsatTasima() {
  const { t } = useTranslation();
  const tasima = useFirsatAsamaTasi();
  const [sonuc, setSonuc] = useState<string | null>(null);
  const [hata, setHata] = useState<string | null>(null);

  function tasi(kart: TasinanKart, asama: AsamaKodu) {
    if (tasima.isPending || kart.asama === asama || kart.kod === '') return;
    setSonuc(null);
    setHata(null);
    tasima.mutate(
      { kod: kart.kod, asama, surum: kart.surum },
      {
        onSuccess: (yeni) =>
          setSonuc(t('crm:firsat.asamaDegisti', { asama: yeni.firsat.asama_adi })),
        onError: (h) => setHata(hataMesaji(h) ?? t('crm:durum.islemHatasi')),
      },
    );
  }

  return { tasi, bekliyor: tasima.isPending, sonuc, hata };
}

export type FirsatTasimaModeli = ReturnType<typeof useFirsatTasima>;
