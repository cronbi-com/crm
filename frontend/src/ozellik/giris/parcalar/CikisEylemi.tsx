import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { silinecekler, useSaha } from '@/baglanti/saha';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { UyariKutusu } from '@/katalog/UyariKutusu';
import { useOdakTasi } from '@/tasarim/odak/useOdakTasi';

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
  const { tasi, hedef } = useOdakTasi();
  const soruKimligi = useId();

  function sor(acik: boolean) {
    tasi();
    setSoruyor(acik);
  }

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
        duyurulur={false}
        eylem={
          <>
            <IkincilDugme
              ref={hedef}
              aria-describedby={soruKimligi}
              block={block}
              disabled={cikiliyor}
              onClick={() => sor(false)}
            >
              {t('saha:cikis.kal')}
            </IkincilDugme>
            <IkincilDugme block={block} loading={cikiliyor} onClick={cikisYap}>
              {t('saha:cikis.yineDeCik')}
            </IkincilDugme>
          </>
        }
      >
        {/* Odak düğmeye gelince ekran okuyucu soruyu da okur. */}
        <span id={soruKimligi}>{soru.join(' ')}</span>
      </UyariKutusu>
    );
  }
  return (
    <IkincilDugme
      key="cikis"
      ref={hedef}
      block={block}
      loading={cikiliyor}
      onClick={() => (uyarilar().length > 0 ? sor(true) : cikisYap())}
    >
      {t('giris:acikOturum.cikisYapin')}
    </IkincilDugme>
  );
}
