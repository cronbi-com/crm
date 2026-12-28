import { useTranslation } from 'react-i18next';
import { HataDurumu } from '@/katalog/HataDurumu';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { useProfil } from '../useProfil';
import { OrtakFormu } from './OrtakFormu';
import { VergiOzeti } from './VergiOzeti';

/** İş ortağının türüne göre gelen bilgileri. Bu bölüm açılamazsa sayfanın geri kalanı çalışır. */
export function OrtakBolumu() {
  const { t } = useTranslation();
  const model = useProfil();
  if (model.hata) {
    return (
      <HataDurumu
        baslik={t('profil:hata.baslik')}
        aciklama={t('profil:hata.aciklama')}
        tekrarDene={model.yenidenDene}
      />
    );
  }
  if (model.yukleniyor) return <YukleniyorDurumu metin={t('profil:yukleniyor')} />;
  if (!model.ortak || !model.sema || !model.vergi) return null;
  return (
    <>
      <OrtakFormu
        turAdi={model.ortak.turAdi}
        sema={model.sema}
        baslangic={model.baslangic}
        kaydet={model.kaydet}
        kaydediliyor={model.kaydediliyor}
        sonucuSil={model.kayitSonucunuSil}
        kaydedildi={model.kaydedildi}
        kayitHatasi={model.kayitHatasi}
      />
      <VergiOzeti vergi={model.vergi} />
    </>
  );
}
