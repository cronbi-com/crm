import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';

/**
 * Yükleme sonucunu duyuran alan. Alan her zaman yerindedir.
 * Böylece ekran okuyucu yeni metni okur.
 * Yükleme bitince yükleme bölümü kapanır. Odak bu iletiye taşınır.
 */
export function YuklemeSonucu({ basarili }: { basarili: boolean }) {
  const { t } = useTranslation();
  const alan = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (basarili) alan.current?.focus();
  }, [basarili]);
  return (
    <div ref={alan} tabIndex={-1} aria-live="polite" data-bolum="yukleme-sonucu">
      {basarili ? <BilgiKutusu>{t('belgeler:yukleme.basarili')}</BilgiKutusu> : null}
    </div>
  );
}
