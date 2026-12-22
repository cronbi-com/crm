import { StopOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import type { NiyetYuzeyiModeli } from '../model/useNiyetYuzeyi';
import stiller from './parcalar.module.css';

/**
 * Süren çalışmanın durum satırı ve durdurma düğmesi.
 * Durumu sunucu bildirir. Satır yüzde ya da sahte ilerleme göstermez.
 * Satır `role="status"` taşır. Cevap metni ayrı bir `role="log"` bölgesindedir.
 */
export function CalismaDurumu({
  asama,
  durdur,
}: {
  asama: NiyetYuzeyiModeli['calismaAsamasi'];
  durdur: () => void;
}) {
  const { t } = useTranslation();
  const metinler: Record<NonNullable<NiyetYuzeyiModeli['calismaAsamasi']>, string> = {
    kuyrukta: t('asistan:panel.durum.kuyrukta'),
    calisiyor: t('asistan:panel.durum.calisiyor'),
    bekliyor: t('asistan:panel.durum.bekliyor'),
    yavas: t('asistan:panel.durum.yavas'),
    bilinmiyor: t('asistan:panel.durum.calisiyor'),
  };
  return (
    <div className={stiller.calismaDurumu}>
      <p role="status" className={stiller.durumSatiri}>
        {asama ? metinler[asama] : ''}
      </p>
      {asama ? (
        <IkincilDugme icon={<StopOutlined aria-hidden />} onClick={durdur}>
          {t('asistan:niyet.durdurun')}
        </IkincilDugme>
      ) : null}
    </div>
  );
}
