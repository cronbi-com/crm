import { useNavigate } from '@tanstack/react-router';
import type { MouseEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { DotsThreeVerticalIcon, InfoIcon, PencilSimpleIcon, TrashIcon } from '@/tasarim/simge';
import { useYerlesim } from '@/uygulama/hooks/useYerlesim';
import { useIzinler } from '../useIzinler';
import { satirAc, silmeIste, type SilinecekKayit } from './depo';
import stiller from './silme.module.css';
import { kayitSayfasi } from './turler';
import { useSilmeYetkisi } from './useSilmeYetkisi';

export interface SatirIslemleriOzellikleri {
  kayit: SilinecekKayit;
  /**
   * Satırdan düzenleme. Verilmezse kaydın sayfası açılır ve form kendiliğinden gelir.
   * `engel` verilirse satır düzenlenmez. Düğmenin yerine nedeni açan düğme gelir.
   */
  duzenle?: (() => void) | { engel: string } | null | undefined;
}

/**
 * Listedeki satırın işleri: düzenleme ve silme. Geniş ekranda iki simgeli düğmedir.
 * Telefonda yer dardır, tek düğme iki işi pencerede açar.
 */
export function SatirIslemleri({ kayit, duzenle }: SatirIslemleriOzellikleri) {
  const { t } = useTranslation();
  const gezin = useNavigate();
  const telefonda = useYerlesim() === 'telefon';
  const izin = useIzinler();
  const silebilir = useSilmeYetkisi(kayit.tur);
  const { ad } = kayit;
  const sayfa = kayitSayfasi(kayit.tur, kayit.kod);
  const yazabilir =
    kayit.tur === 'firsatlar' || kayit.tur === 'teklifler' ? izin.firsatYazabilir : izin.yazabilir;

  let duzenleyen: (() => void) | null = null;
  const neden = yazabilir && typeof duzenle === 'object' ? (duzenle?.engel ?? null) : null;
  const engel = neden === null ? null : { neden, sayfa };
  if (yazabilir && duzenle !== null && neden === null) {
    if (typeof duzenle === 'function') duzenleyen = duzenle;
    else if (kayit.tur === 'teklifler') duzenleyen = () => void gezin({ to: `${sayfa}/duzenle` });
    else if (sayfa) duzenleyen = () => void gezin({ to: sayfa, state: { duzenle: true } });
  }
  if (!duzenleyen && !silebilir && !engel) return null;

  const pencereAc = (olay: MouseEvent<HTMLElement>) =>
    satirAc({ ad, duzenle: duzenleyen, engel, sil: silebilir ? kayit : null }, olay.currentTarget);

  if (telefonda) {
    // Görev kartında üç nokta öteki düğmelerin arasında kalır. Yazısı ne açtığını söyler.
    const yazili = kayit.tur === 'gorevler';
    return (
      <div className={stiller.satir}>
        <IkincilDugme
          yalnizSimge={!yazili}
          aria-haspopup="dialog"
          aria-label={t('crm:silme.islemlerAdi', { ad })}
          icon={<DotsThreeVerticalIcon aria-hidden size="1.5em" weight="bold" />}
          onClick={pencereAc}
        >
          {yazili ? t('crm:silme.islemler') : null}
        </IkincilDugme>
      </div>
    );
  }
  return (
    <div className={stiller.satir}>
      {duzenleyen ? (
        <IkincilDugme
          yalnizSimge
          aria-label={t('crm:silme.duzenleyinAdi', { ad })}
          title={t('crm:silme.duzenleyin')}
          icon={<PencilSimpleIcon aria-hidden size="1.25em" />}
          onClick={duzenleyen}
        />
      ) : null}
      {engel ? (
        <IkincilDugme
          yalnizSimge
          aria-haspopup="dialog"
          aria-label={t('crm:silme.nedenAdi', { ad })}
          title={engel.neden}
          icon={<InfoIcon aria-hidden size="1.25em" />}
          onClick={pencereAc}
        />
      ) : null}
      {silebilir ? (
        <IkincilDugme
          yalnizSimge
          data-ton="tehlike"
          aria-label={t('crm:silme.silinAdi', { ad })}
          title={t('crm:silme.sil')}
          icon={<TrashIcon aria-hidden size="1.25em" />}
          onClick={() => silmeIste(kayit)}
        />
      ) : null}
    </div>
  );
}
