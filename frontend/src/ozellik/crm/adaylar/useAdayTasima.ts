/**
 * Aday panosunda taşımanın ViewModel kancası.
 * Kullanıcı kartı başka sütuna bırakır. Durumu sunucu değiştirir ve kuralı sunucu uygular.
 * Üç sütun yeni bilgi ister: Abonelik, Fırsat ve Kapalı. Bu sütunlara kart bırakılmaz.
 * Kullanıcı bu durumları adayın sayfasında seçer.
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CRM_KIPI } from '@/baglanti/kip';
import { adayAdimiCoz, adayDurumMetni, yazmaHatasi } from '../ortak/model';
import type { KayitModeli } from '../ortak/useKayitHali';
import {
  useAdayDurumSec,
  useAdayDurumTasi,
  type AdayAdimi,
  type AdayAyrintisi,
  type AdayDurumu,
  type DurumSecimi,
} from '../sorgular';

/** Kart bir sütuna bırakılınca seçilen durum: o grubun ilk durumu. */
const SUTUN_DURUMU: Partial<Record<AdayAdimi, Pick<DurumSecimi, 'grup' | 'durum'>>> = {
  arama: { grup: 'arama', durum: 'aranacak' },
  ilgi: { grup: 'ilgi', durum: 'anlatilmadi' },
  tanisma: { grup: 'tanisma', durum: 'planlanacak' },
};
/** Yalın Frappe CRM'de durum grupları yoktur. Orada genel durum değişir. */
const SUTUN_GENEL_DURUMU: Partial<Record<AdayAdimi, AdayDurumu>> = {
  arama: 'yeni',
  ilgi: 'gorusuluyor',
  tanisma: 'uygun',
  kapali: 'kayip',
};

/** `izle`: taşıma bir penceredeyse pencerenin kayıt hâline girer. */
export function useAdayTasima(izle?: KayitModeli['izle']) {
  const { t } = useTranslation();
  const secim = useAdayDurumSec();
  const genel = useAdayDurumTasi();
  const [sonuc, setSonuc] = useState<string | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const bekliyor = secim.isPending || genel.isPending;

  function tasi({ kod, surum }: { kod: string; surum: string }, kaynak: string, hedef: string) {
    const adim = adayAdimiCoz(hedef);
    if (bekliyor || !adim || kaynak === hedef) return;
    setSonuc(null);
    setHata(null);
    const bitince = {
      onSuccess: ({ aday }: AdayAyrintisi) =>
        setSonuc(t('crm:adaylar.pano.tasindi', { durum: adayDurumMetni(t, aday) })),
      onError: (h: Error) => setHata(yazmaHatasi(t, h)),
    };
    const durum = CRM_KIPI ? SUTUN_GENEL_DURUMU[adim] : undefined;
    const yeni = CRM_KIPI ? undefined : SUTUN_DURUMU[adim];
    let yazma: Promise<AdayAyrintisi> | null = null;
    if (durum) yazma = genel.mutateAsync({ kod, durum, surum }, bitince);
    else if (yeni) yazma = secim.mutateAsync({ kod, ...yeni, surum }, bitince);
    if (!yazma) setHata(t('crm:adaylar.pano.sayfadanSecin'));
    // Cümleyi ve hatayı `bitince` yazar.
    else (izle?.(yazma, { hatayiFormYazar: true }) ?? yazma).catch(() => undefined);
  }

  return { tasi, bekliyor, sonuc, hata };
}
