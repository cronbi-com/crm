import { useParams } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { BosDurum } from '@/katalog/BosDurum';
import { HataDurumu } from '@/katalog/HataDurumu';
import { SayfaBasligi } from '@/katalog/SayfaBasligi';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { BelgeOnizleme } from '../ortak/BelgeOnizleme';
import stiller from '../ortak/crm.module.css';
import { AcikTeklifOnayi } from './AcikTeklifOnayi';
import { useAcikTeklif } from './useAcikTeklif';

/**
 * Müşterinin oturum açmadan gördüğü teklif sayfası. Menü yoktur. Tek işlem teklifi onaylamaktır.
 * Sayfa toplamı, onay bölümünü, bağlantının geçerlilik cümlesini ve teklif belgesini gösterir.
 * Belge betik çalıştırmayan yalıtılmış çerçevede durur.
 */
export default function AcikTeklifSayfasi({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  const parametreler: Record<string, string | undefined> = useParams({ strict: false });
  const model = useAcikTeklif(parametreler.belirtec ?? '');

  let govde: ReactNode;
  if (model.durum === 'yukleniyor') {
    govde = <YukleniyorDurumu metin={t('crm:acikTeklif.yukleniyor')} />;
  } else if (model.durum === 'gecersiz') {
    govde = (
      <BosDurum
        baslik={t('crm:acikTeklif.gecersizBaslik')}
        aciklama={t('crm:acikTeklif.gecersizAciklama')}
      />
    );
  } else if (model.durum === 'hata' || model.belge === null) {
    govde = (
      <HataDurumu
        baslik={t('crm:acikTeklif.hataBaslik')}
        aciklama={model.hataMesaji}
        tekrarDene={model.tekrarDene}
      />
    );
  } else {
    govde = (
      <>
        <AcikTeklifOnayi model={model} />
        <p className={stiller.cumle}>{model.cumle}</p>
        <p className={stiller.ikincilCumle}>{t('crm:acikTeklif.buyut')}</p>
        <BelgeOnizleme html={model.belge} etiket={t('crm:acikTeklif.belge')} tamBoy />
      </>
    );
  }

  return (
    <div className={stiller.acikBelge}>
      <SayfaBasligi
        baslik={t(`crm:rotalar.${adresKimligi}.baslik`)}
        aciklama={t(`crm:rotalar.${adresKimligi}.soru`)}
      />
      {govde}
    </div>
  );
}
