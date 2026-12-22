import { useTranslation } from 'react-i18next';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { MarkaliSecim } from '@/katalog/MarkaliSecim';
import type { OdemeSuzgeci } from '../model';
import type { Secenek, SuzgecAlani } from '../useOdemeTalepleri';
import stiller from './Suzgecler.module.css';

export interface SuzgeclerOzellikleri {
  suzgec: OdemeSuzgeci;
  secilenAy: string | undefined;
  aySecenekleri: Secenek[];
  durumSecenekleri: Secenek[];
  belgeSecenekleri: Secenek[];
  suzgecVar: boolean;
  degistir: (alan: SuzgecAlani, deger: string | undefined) => void;
  temizle: () => void;
}

/** Ay, durum ve belge süzgeçleri. Seçim adrese yazılır. */
export function Suzgecler({
  suzgec,
  secilenAy,
  aySecenekleri,
  durumSecenekleri,
  belgeSecenekleri,
  suzgecVar,
  degistir,
  temizle,
}: SuzgeclerOzellikleri) {
  const { t } = useTranslation();
  return (
    <section className={stiller.kok} aria-label={t('yonetim-odemeler:suzgec.bolum')}>
      <div className={stiller.alanlar}>
        <MarkaliSecim
          etiket={t('yonetim-odemeler:suzgec.ay')}
          options={aySecenekleri}
          value={secilenAy}
          onChange={(deger) => degistir('ay', deger)}
        />
        <MarkaliSecim
          etiket={t('yonetim-odemeler:suzgec.durum')}
          options={durumSecenekleri}
          value={suzgec.durum ?? ''}
          onChange={(deger) => degistir('durum', deger || undefined)}
        />
        <MarkaliSecim
          etiket={t('yonetim-odemeler:suzgec.belge')}
          options={belgeSecenekleri}
          value={suzgec.belge ?? ''}
          onChange={(deger) => degistir('belge', deger || undefined)}
        />
      </div>
      {suzgecVar ? (
        <div>
          <IkincilDugme onClick={temizle}>{t('yonetim-odemeler:suzgec.temizle')}</IkincilDugme>
        </div>
      ) : null}
    </section>
  );
}
