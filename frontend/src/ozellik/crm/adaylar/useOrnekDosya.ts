/** Örnek dosyayı indiren kanca. Dosyayı sunucu hazırlar. */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { dosyaIndir, hataMesaji } from '../ortak/model';
import { ornekDosyaGetir, type DisaAktarmaBicimi, type IceAktarmaListesi } from '../sorgular';

const DOSYA_ADLARI: Record<IceAktarmaListesi, string> = {
  aday: 'ornek-adaylar',
  kisi: 'ornek-kisiler',
  kurum: 'ornek-kurumlar',
};

export function useOrnekDosya(liste: IceAktarmaListesi) {
  const { t } = useTranslation();
  const [inen, setInen] = useState<DisaAktarmaBicimi | null>(null);
  const [sonuc, setSonuc] = useState<string | null>(null);
  const [hata, setHata] = useState<string | null>(null);

  async function indir(bicim: DisaAktarmaBicimi) {
    if (inen) return;
    setInen(bicim);
    setSonuc(null);
    setHata(null);
    try {
      dosyaIndir(await ornekDosyaGetir(liste, bicim), `${DOSYA_ADLARI[liste]}.${bicim}`);
      setSonuc(t('crm:aktarim.ornek.indirildi'));
    } catch (h) {
      setHata(hataMesaji(h) ?? t('crm:durum.islemHatasi'));
    } finally {
      setInen(null);
    }
  }

  return { indir, inen, sonuc, hata };
}
