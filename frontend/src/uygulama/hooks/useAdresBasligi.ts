import { useTranslation } from 'react-i18next';
import { useOturum, yonetimRoluMu } from '@/baglanti/oturum';
import { BULUNAMADI_KIMLIGI, adresBul } from '@/uygulama/adresler';

export interface AdresBasligi {
  /** Ekranın adı. */
  baslik: string;
  /** Ekranın cevapladığı soru. Soru role uyar. */
  soru: string;
}

/**
 * Adres kimliğinden ekran adını ve sorusunu çeviri dosyasından okur.
 * Yönetim ekibi için `rotalar.<kimlik>.soruPersonel` metni varsa o kullanılır.
 * Örneğin ortak "Bu ay ne kadar kazandım?" görür. Sahip ortakların kazancını sorar.
 */
export function useAdresBasligi(kimlik: string | null | undefined): AdresBasligi {
  const { t, i18n } = useTranslation();
  const { oturum } = useOturum();
  const ozellik =
    kimlik === BULUNAMADI_KIMLIGI ? 'hata' : kimlik ? adresBul(kimlik)?.ozellik : null;
  if (!kimlik || !ozellik) {
    return { baslik: t('ortak:uygulama.ad'), soru: '' };
  }
  const personelAnahtari = `${ozellik}:rotalar.${kimlik}.soruPersonel`;
  const personel = oturum ? yonetimRoluMu(oturum.aktifRol) : false;
  return {
    baslik: t(`${ozellik}:rotalar.${kimlik}.baslik`),
    soru:
      personel && i18n.exists(personelAnahtari)
        ? t(`${ozellik}:rotalar.${kimlik}.soruPersonel`)
        : t(`${ozellik}:rotalar.${kimlik}.soru`),
  };
}
