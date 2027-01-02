import { useTranslation } from 'react-i18next';
import type { TakipGunu } from '../saha/gunler';
import stiller from './DurumSecici.module.css';

/** Tek dokunuşla seçilen takip günleri. Seçili gün takvimdeki günle aynıdır. Gün yoksa çizilmez. */
export function HazirGunler({
  gunler,
  secili,
  sec,
  bekliyor = false,
}: {
  gunler: readonly TakipGunu[];
  secili: string | undefined;
  sec: (gun: string) => void;
  /** Kayıt sürüyor. Düğme basışı almaz, odağını korur. */
  bekliyor?: boolean;
}) {
  const { t } = useTranslation();
  if (gunler.length === 0) return null;
  const adi = (gun: TakipGunu) => {
    if (gun.kimlik === 'yarin') return t('crm:gorusmeSonucu.gunYarin');
    return gun.kimlik === 'haftaya' ? t('crm:gorusmeSonucu.gunHaftaya') : gun.gunAdi;
  };
  return (
    <div className={stiller.gunler} role="group" aria-label={t('crm:gorusmeSonucu.gunler')}>
      {gunler.map((gun) => (
        <button
          key={gun.kimlik}
          type="button"
          className={stiller.durum}
          data-gun={gun.tarih}
          aria-pressed={gun.tarih === secili}
          aria-disabled={bekliyor || undefined}
          onClick={() => sec(gun.tarih)}
        >
          <span>{adi(gun)}</span>{' '}
          <span className={stiller.altYazi}>
            {gun.kimlik === 'is-gunu' ? gun.gun : `${gun.gun} ${gun.gunAdi}`}
          </span>
        </button>
      ))}
    </div>
  );
}
