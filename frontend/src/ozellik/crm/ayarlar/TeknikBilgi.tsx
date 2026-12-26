import { Collapse } from 'antd';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import stiller from './TeknikBilgi.module.css';

/**
 * Kurulum yapan kişinin baktığı bilgiler. Kapalı başlar.
 * Bağlantı adresi gibi teknik sözler yalnız burada yazar.
 */
export function TeknikBilgi({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  return (
    <Collapse
      ghost
      className={stiller.teknik}
      items={[{ key: 'teknik', label: t('crm:eposta.ayar.ucBasligi'), children }]}
    />
  );
}
