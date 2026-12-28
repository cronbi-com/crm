import { useEffect, useId, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import type { CikisDurumu } from '@/baglanti/oturum';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { UyariKutusu } from '@/katalog/UyariKutusu';
import { UZAK_KIP } from '@/baglanti/kip';
import stiller from './parcalar.module.css';

/**
 * Çıkışın sonucu. Sayfa açılınca odak buraya gelir ve ekran okuyucu sonucu bir kez okur.
 * Sayfa sunucudan yeni gelir. Canlı bölge o sırada güvenilir çalışmaz, bu yüzden odak kullanılır.
 * `cikildi`: kişi bu ekranda çıktı ve sunucunun ayrı bir sonucu yok.
 */
export function CikisSonucu({ durum }: { durum: CikisDurumu | 'cikildi' }) {
  const { t } = useTranslation();
  const alan = useRef<HTMLDivElement>(null);
  const icerik = useId();
  useEffect(() => {
    alan.current?.focus();
  }, [durum]);

  function kutular() {
    const cikildi = t('giris:cikisYapildi.baslik');
    switch (durum) {
      case 'cikildi':
        return (
          <BilgiKutusu baslik={cikildi}>
            {UZAK_KIP ? t('giris:frappe.cikisYapildi') : t('giris:cikisYapildi.metin')}
          </BilgiKutusu>
        );
      case 'tamam':
        return <BilgiKutusu baslik={cikildi}>{t('giris:cikisYapildi.parolaSorulur')}</BilgiKutusu>;
      case 'yarim':
        return (
          <UyariKutusu duyurulur={false} baslik={t('giris:yarimCikis.baslik')}>
            {t('giris:yarimCikis.metin')}
          </UyariKutusu>
        );
      case 'baska-hesap':
        return (
          <>
            <BilgiKutusu baslik={cikildi}>{t('giris:cikisYapildi.kendiHesabi')}</BilgiKutusu>
            <UyariKutusu duyurulur={false} baslik={t('giris:baskaHesap.baslik')}>
              {t('giris:baskaHesap.metin')}
            </UyariKutusu>
          </>
        );
      case 'acik-hesap':
        return (
          <UyariKutusu duyurulur={false} baslik={t('giris:acikHesap.baslik')}>
            {t('giris:acikHesap.metin')}
          </UyariKutusu>
        );
      case 'izinsiz-hesap':
        return (
          <UyariKutusu duyurulur={false} baslik={t('giris:izinsizHesap.baslik')}>
            {t('giris:izinsizHesap.metin')}
          </UyariKutusu>
        );
      case 'sunucuda-acik':
        return (
          <UyariKutusu duyurulur={false} baslik={t('giris:sunucudaAcik.baslik')}>
            <p className={stiller.paragraf}>{t('giris:sunucudaAcik.metin')}</p>
            <ol className={stiller.adimlar}>
              <li>{t('giris:sunucudaAcik.adim1')}</li>
              <li>{t('giris:sunucudaAcik.adim2')}</li>
              <li>{t('giris:sunucudaAcik.adim3')}</li>
              <li>{t('giris:sunucudaAcik.adim4')}</li>
            </ol>
            <p className={stiller.paragraf}>{t('giris:sunucudaAcik.sonrasi')}</p>
          </UyariKutusu>
        );
    }
  }

  return (
    <div ref={alan} role="group" tabIndex={-1} aria-labelledby={icerik}>
      <div id={icerik} className={stiller.bolum}>
        {kutular()}
      </div>
    </div>
  );
}
