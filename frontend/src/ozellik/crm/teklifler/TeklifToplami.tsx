import { useTranslation } from 'react-i18next';
import { paraMetni } from '../ortak/model';
import stiller from './TeklifToplami.module.css';
import type { TeklifHesabiModeli } from './useTeklifHesabi';

/**
 * Kaydetme düğmesinin hemen önünde duran toplam. Telefonda alt çubukta görünür.
 * Ekran okuyucu toplamı hesap bölümünde duyar. Bu yüzden buradaki toplam canlı duyurulmaz.
 */
export function TeklifToplami({ hesap }: { hesap: TeklifHesabiModeli['hesap'] }) {
  const { t } = useTranslation();
  // Hesap yokken de yeri boş kalır. Düğme toplam gelince yer değiştirmez.
  if (!hesap) return <span />;
  if (hesap.genel_toplam === null) {
    return (
      <div className={stiller.toplam} data-parca="teklif-toplami">
        <strong className={stiller.tutar}>
          {t('crm:teklif.paket.kisaSayi', { sayi: hesap.kalemler.length })}
        </strong>
      </div>
    );
  }
  return (
    <div className={stiller.toplam} data-parca="teklif-toplami">
      <span>{t('crm:teklif.kdvDahil')}</span>{' '}
      <strong className={stiller.tutar}>{paraMetni(hesap.genel_toplam, hesap.para_birimi)}</strong>
    </div>
  );
}
