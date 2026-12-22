import { useNavigate } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { useCikisYap } from '@/baglanti/oturum';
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

  async function cikisYap(): Promise<void> {
    try {
      await cikis.mutateAsync();
    } catch {
      return;
    }
    await navigate({ to: adresBul('giris')?.yol ?? '/giris', replace: true });
  }

  return (
    <>
      <IkincilDugme block={block} loading={cikis.isPending} onClick={() => void cikisYap()}>
        {t('giris:acikOturum.cikisYapin')}
      </IkincilDugme>
      {cikis.isError ? <UyariKutusu>{t('giris:acikOturum.cikisHatasi')}</UyariKutusu> : null}
    </>
  );
}
