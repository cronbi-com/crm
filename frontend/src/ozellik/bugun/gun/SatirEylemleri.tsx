import { Checkbox } from 'antd';
import { useTranslation } from 'react-i18next';
import { EylemSatiri } from '@/katalog/EylemSatiri';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { PhoneIcon } from '@/tasarim/simge';
import type { SatirModeli } from '../ortak/satir';
import stiller from './bugun.module.css';
import type { GunBolumu, GunIslemi, SatirIslemi } from './useGunIslemi';

/** Kutunun kimliği. "Geri alın" düğmesi kaybolunca odak bu kutuya döner. */
const kutuKimligi = (satir: SatirModeli) => `bugun-kutu-${satir.anahtar}`;

/**
 * Görevi bitirme kutusu. Kutu işaretlenince görev biter ve satır yerinde kalır.
 * Kullanıcı işareti kaldırınca görev yeniden açılır.
 */
export function GorevKutusu({
  satir,
  islemi,
  degis,
}: {
  satir: SatirModeli;
  islemi: SatirIslemi;
  degis: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Checkbox
      id={kutuKimligi(satir)}
      className={stiller.gorevKutusu}
      checked={islemi.tamam}
      aria-busy={islemi.bekliyor}
      aria-label={t('bugun:satir.bitirin', { ad: satir.baslik })}
      onChange={degis}
    />
  );
}

/**
 * Satırın işlemleri. Açık görevde arama ve erteleme durur.
 * Biten görevde geri alma ve gerekiyorsa sıradaki takip görevi durur.
 */
export function SatirEylemleri({
  satir,
  bolum,
  sira,
  islem,
}: {
  satir: SatirModeli;
  bolum: GunBolumu;
  sira: number;
  islem: GunIslemi;
}) {
  const { t } = useTranslation();
  const { tamam, bekliyor, siradaki } = islem.islemi(satir);
  const ad = satir.baslik;
  if (tamam) {
    return (
      <EylemSatiri>
        {siradaki ? (
          <IkincilDugme onClick={() => islem.takip.ac(satir)}>
            {t('bugun:satir.takip')}
          </IkincilDugme>
        ) : null}
        <IkincilDugme
          aria-label={t('bugun:satir.geriAlAdi', { ad })}
          disabled={bekliyor}
          onClick={() => {
            document.getElementById(kutuKimligi(satir))?.focus();
            islem.bitir(satir, bolum, sira);
          }}
        >
          {t('bugun:satir.geriAl')}
        </IkincilDugme>
      </EylemSatiri>
    );
  }
  const ertelenir = satir.gorev?.ertelenebilir ?? false;
  return (
    <EylemSatiri>
      {/* Arama düğmesi ilk sıradadır. Bütün iş listelerinde ve kartlarda yeri aynıdır. */}
      {satir.ara ? (
        <IkincilDugme
          href={satir.ara}
          icon={<PhoneIcon aria-hidden size="1.25em" />}
          aria-label={t('bugun:satir.araAdi', { ad: satir.kayit ?? ad })}
        >
          {t('bugun:satir.ara')}
        </IkincilDugme>
      ) : null}
      {ertelenir ? (
        <IkincilDugme
          aria-label={t('bugun:satir.yarinaAdi', { ad })}
          onClick={() => islem.ertele(satir, bolum, sira, 'yarin')}
        >
          {t('bugun:satir.yarina')}
        </IkincilDugme>
      ) : null}
      {ertelenir ? (
        <IkincilDugme
          aria-label={t('bugun:satir.haftayaAdi', { ad })}
          onClick={() => islem.ertele(satir, bolum, sira, 'haftaya')}
        >
          {t('bugun:satir.haftaya')}
        </IkincilDugme>
      ) : null}
    </EylemSatiri>
  );
}
