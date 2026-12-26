import { Input } from 'antd';
import { useId, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { EylemSatiri } from '@/katalog/EylemSatiri';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { MarkaliSecim } from '@/katalog/MarkaliSecim';
import { HEPSI, type OrtaklarSayfasiModeli } from '../useOrtaklarSayfasi';
import stiller from '../Ortaklar.module.css';

/**
 * Tür, durum ve ad süzgeci. Seçim hemen adrese yazılır.
 * Ad araması "Arayın" düğmesiyle ya da Enter tuşuyla adrese yazılır.
 * Böylece her harf geçmişe ayrı bir adım eklemez.
 */
export function OrtaklarSuzgeci({ model }: { model: OrtaklarSayfasiModeli }) {
  const { t } = useTranslation();
  const baslikKimligi = useId();
  const araKimligi = useId();
  const [ara, setAra] = useState(model.suzgec.ara ?? '');

  function gonder(olay: FormEvent<HTMLFormElement>) {
    olay.preventDefault();
    model.aramaYap(ara);
  }

  return (
    <section className={stiller.bolum} aria-labelledby={baslikKimligi}>
      <h2 id={baslikKimligi} className={stiller.bolumBasligi}>
        {t('yonetim-ortaklar:liste.suzgecBasligi')}
      </h2>
      <form
        className={stiller.suzgec}
        role="search"
        aria-labelledby={baslikKimligi}
        onSubmit={gonder}
      >
        <MarkaliSecim
          etiket={t('yonetim-ortaklar:liste.turEtiketi')}
          value={model.suzgec.tur ?? HEPSI}
          onChange={model.turSec}
          options={[
            { value: HEPSI, label: t('yonetim-ortaklar:liste.butunTurler') },
            ...model.turSecenekleri.map((s) => ({ value: s.deger, label: s.ad })),
          ]}
        />
        <MarkaliSecim
          etiket={t('yonetim-ortaklar:liste.durumEtiketi')}
          value={model.suzgec.durum ?? HEPSI}
          onChange={model.durumSec}
          options={[
            { value: HEPSI, label: t('yonetim-ortaklar:liste.butunDurumlar') },
            { value: 'etkin', label: t('yonetim-ortaklar:durum.etkin') },
            { value: 'pasif', label: t('yonetim-ortaklar:durum.pasif') },
          ]}
        />
        <div className={stiller.alan}>
          <label htmlFor={araKimligi} className={stiller.etiket}>
            {t('yonetim-ortaklar:liste.araEtiketi')}
          </label>
          <div className={stiller.aramaSatiri}>
            <Input
              id={araKimligi}
              type="search"
              className={stiller.aramaKutusu}
              value={ara}
              placeholder={t('yonetim-ortaklar:liste.araIpucu')}
              autoComplete="off"
              onChange={(olay) => setAra(olay.target.value)}
            />
            <IkincilDugme htmlType="submit">{t('yonetim-ortaklar:liste.araDugmesi')}</IkincilDugme>
          </div>
        </div>
      </form>
      {model.suzgecVar ? (
        <EylemSatiri>
          <IkincilDugme onClick={model.suzgecleriTemizle}>
            {t('yonetim-ortaklar:liste.temizle')}
          </IkincilDugme>
        </EylemSatiri>
      ) : null}
    </section>
  );
}
