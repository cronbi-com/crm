import { useNavigate } from '@tanstack/react-router';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useCikisYap } from '@/baglanti/oturum';
import { UyariKutusu } from '@/katalog/UyariKutusu';
import { odaktaGetir } from '@/tasarim/odak/kaydirmaPayi';
import { adresBul } from '@/uygulama/adresler';
import stiller from './GirisSayfasi.module.css';
import { cikisHataMetni } from './girisModeli';
import { CikisEylemi } from './parcalar/CikisEylemi';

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
  const uyari = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (cikis.isError && uyari.current) odaktaGetir(uyari.current, window.innerHeight);
  }, [cikis.isError]);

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
      {/* Uyarı düğmenin üstündedir. Menünün ve sayfanın altındaki düğmede uyarı ekrandan taşmaz. */}
      <div ref={uyari} aria-live="polite" className={stiller.cikisUyarisi}>
        {cikis.isError ? (
          <UyariKutusu duyurulur={false}>{cikisHataMetni(cikis.error, t)}</UyariKutusu>
        ) : null}
      </div>
      <CikisEylemi block={block} cikiliyor={cikis.isPending} cikisYap={() => void cikisYap()} />
    </>
  );
}
