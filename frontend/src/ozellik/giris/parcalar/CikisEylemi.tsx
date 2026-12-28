import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { silinecekler, useSaha } from '@/baglanti/saha';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { UyariKutusu } from '@/katalog/UyariKutusu';

/**
 * "Çıkış yapın" düğmesi. Çıkışta silinecek kayıt varsa önce sorar.
 * Kabuk ve giriş sayfası aynı düğmeyi çizer. Kişi iki yerde de aynı uyarıyı görür.
 */
export function CikisEylemi({
  block = false,
  cikiliyor,
  cikisYap,
}: {
  block?: boolean;
  cikiliyor: boolean;
  cikisYap: () => void;
}) {
  const { t } = useTranslation();
  // Kayıt giderse ya da silinirse soru yeniden sayılır.
  useSaha();
  const [soruyor, setSoruyor] = useState(false);

  function uyarilar(): string[] {
    const { isler, kartlar, yarim } = silinecekler();
    return [
      isler > 0 ? t('saha:cikis.uyari', { sayi: isler }) : null,
      kartlar > 0 ? t('saha:cikis.kartUyarisi', { sayi: kartlar }) : null,
      yarim > 0 ? t('saha:cikis.yarimUyarisi', { sayi: yarim }) : null,
    ].filter((u) => u !== null);
  }

  const soru = soruyor ? uyarilar() : [];
  if (soru.length > 0) {
    return (
      <UyariKutusu
        eylem={
          <>
            <IkincilDugme block={block} disabled={cikiliyor} onClick={() => setSoruyor(false)}>
              {t('saha:cikis.kal')}
            </IkincilDugme>
            <IkincilDugme block={block} loading={cikiliyor} onClick={cikisYap}>
              {t('saha:cikis.yineDeCik')}
            </IkincilDugme>
          </>
        }
      >
        {soru.join(' ')}
      </UyariKutusu>
    );
  }
  return (
    <IkincilDugme
      block={block}
      loading={cikiliyor}
      onClick={() => (uyarilar().length > 0 ? setSoruyor(true) : cikisYap())}
    >
      {t('giris:acikOturum.cikisYapin')}
    </IkincilDugme>
  );
}
