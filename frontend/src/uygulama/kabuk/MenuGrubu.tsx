import { DownOutlined } from '@ant-design/icons';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Acilir } from '@/katalog/Gecis';
import type { MenuSayaci } from './gezinme';
import stiller from './MenuGrubu.module.css';
import { MenuSayaciRozeti } from './MenuSayaciRozeti';

export interface MenuGrubuOzellikleri {
  /** Grubun kimliği. Başlığın öğe kimliği bundan kurulur. */
  kimlik: string;
  baslik: string;
  acik: boolean;
  degistir: () => void;
  /** Kapalı grubun içindeki okunmamış sayısı. Grup kapalıyken başlıkta görünür. */
  sayac?: MenuSayaci;
  children: ReactNode;
}

/**
 * Sol menünün açılıp kapanan grubu. Başlık bir düğmedir.
 * Kapalı grubun bağlantıları odak almaz. Okunmamış sayısı grup kapanınca kaybolmaz.
 */
export function MenuGrubu({
  kimlik,
  baslik,
  acik,
  degistir,
  sayac,
  children,
}: MenuGrubuOzellikleri) {
  const { t } = useTranslation();
  const kapaliSayac = acik ? undefined : sayac;
  return (
    <section aria-labelledby={`menu-${kimlik}`} className={stiller.kok}>
      <h2 className={stiller.baslik}>
        <button
          type="button"
          id={`menu-${kimlik}`}
          className={stiller.dugme}
          aria-expanded={acik}
          aria-controls={`menu-${kimlik}-icerik`}
          aria-label={
            kapaliSayac
              ? t('ortak:kabuk.okunmamisSekme', { etiket: baslik, sayi: kapaliSayac.sayi })
              : undefined
          }
          onClick={degistir}
        >
          <span className={stiller.ad}>{baslik}</span>
          <MenuSayaciRozeti sayac={kapaliSayac} />
          <DownOutlined aria-hidden className={stiller.ok} />
        </button>
      </h2>
      <div id={`menu-${kimlik}-icerik`}>
        <Acilir acik={acik}>{children}</Acilir>
      </div>
    </section>
  );
}
