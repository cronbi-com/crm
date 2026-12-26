import { useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useCikisYap } from '@/baglanti/oturum';
import { gitmeyenler, useSaha } from '@/baglanti/saha';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { UyariKutusu } from '@/katalog/UyariKutusu';
import { adresBul } from '@/uygulama/adresler';

/**
 * Kabuk için "Çıkış yapın" düğmesi.
 *
 * Kabuk bu düğmeyi menüye koyar. Düğme oturumu kapatır ve giriş sayfasını açar.
 * Önbellekteki kişisel veriyi `useCikisYap` siler.
 */
export function CikisDugmesi({ block = false }: { block?: boolean }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const cikis = useCikisYap();
  const kalan = gitmeyenler(useSaha()).length;
  const [soruyor, setSoruyor] = useState(false);

  async function cikisYap(): Promise<void> {
    try {
      await cikis.mutateAsync();
    } catch {
      return;
    }
    await navigate({ to: adresBul('giris')?.yol ?? '/giris', replace: true });
  }

  // Gönderilmeyen kayıt çıkışta silinir. Kişi bunu bilerek seçer.
  if (soruyor && kalan > 0) {
    return (
      <UyariKutusu
        eylem={
          <>
            <IkincilDugme block={block} onClick={() => setSoruyor(false)}>
              {t('saha:cikis.kal')}
            </IkincilDugme>
            <IkincilDugme block={block} loading={cikis.isPending} onClick={() => void cikisYap()}>
              {t('saha:cikis.yineDeCik')}
            </IkincilDugme>
          </>
        }
      >
        {t('saha:cikis.uyari', { sayi: kalan })}
      </UyariKutusu>
    );
  }

  return (
    <>
      <IkincilDugme
        block={block}
        loading={cikis.isPending}
        onClick={() => (kalan > 0 ? setSoruyor(true) : void cikisYap())}
      >
        {t('giris:acikOturum.cikisYapin')}
      </IkincilDugme>
      {cikis.isError ? <UyariKutusu>{t('giris:acikOturum.cikisHatasi')}</UyariKutusu> : null}
    </>
  );
}
