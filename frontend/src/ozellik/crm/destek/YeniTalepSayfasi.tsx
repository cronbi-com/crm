import { useNavigate, useSearch } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { FormSayfasi } from '../ortak/FormSayfasi';
import { gecerliKodMu } from '../ortak/model';
import { useTalepEkle, type FormVerisi } from '../sorgular';

/** Adres sorgusundaki bağ ile formdaki alanın eşlemesi. Örnek: `?kisi=KSI-0001`. */
const BAGLAR = [
  ['kisi', 'kisi_kodu'],
  ['kurum', 'kurum_kodu'],
  ['firsat', 'firsat_kodu'],
  ['aday', 'aday_kodu'],
] as const;

/**
 * Yeni destek talebi sayfası. Form sunucunun şemasından çizilir.
 * Kayıt sayfasından gelen kullanıcı için bağlı kayıt önceden seçilir. Seçimi sunucu yine denetler.
 */
export default function YeniTalepSayfasi({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  const gezin = useNavigate();
  const arama: Record<string, unknown> = useSearch({ strict: false });
  const ekleme = useTalepEkle();
  const baslangic: FormVerisi = {};
  for (const [sorgu, alan] of BAGLAR) {
    const kod = arama[sorgu];
    if (typeof kod === 'string' && gecerliKodMu(kod)) baslangic[alan] = kod;
  }

  async function kaydet(alanlar: FormVerisi) {
    const yeni = await ekleme.mutateAsync(alanlar);
    await gezin({ to: `/crm/destek/${yeni.talep.kod}` });
  }

  return (
    <FormSayfasi
      baslik={t(`crm:rotalar.${adresKimligi}.baslik`)}
      soru={t(`crm:rotalar.${adresKimligi}.soru`)}
      geri={{ adres: '/crm/destek', metin: t('crm:geri.talepler') }}
      form="destek-talep"
      baslangic={baslangic}
      gonderEtiketi={t('crm:destek.yeniKaydet')}
      gonder={kaydet}
    />
  );
}
