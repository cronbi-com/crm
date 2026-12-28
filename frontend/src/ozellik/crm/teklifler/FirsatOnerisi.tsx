import { useEffect, useId, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { AnaDugme } from '@/katalog/AnaDugme';
import { EylemSatiri } from '@/katalog/EylemSatiri';
import stiller from '../ortak/crm.module.css';
import { IslemDurumu } from '../ortak/GorevListesi';
import { paraMetni } from '../ortak/model';
import type { TeklifModeli } from './useTeklif';

/**
 * Kabul edilen teklifin fırsata etkisini tek adımda sorar. Fırsat kendiliğinden değişmez.
 * Soru kullanıcının kabul işlemiyle belirdiyse odak başlığa geçer. Soru ekranın üstündedir.
 */
export function FirsatOnerisi({ model }: { model: TeklifModeli }) {
  const { t } = useTranslation();
  const baslikKimligi = useId();
  const baslik = useRef<HTMLHeadingElement>(null);
  const oneri = model.firsatOnerisi;
  const odaklan = oneri !== null && model.simdiKabulEdildi;
  useEffect(() => {
    if (odaklan) baslik.current?.focus();
  }, [odaklan]);
  if (!oneri) return <IslemDurumu sonuc={model.firsatSonucu} hata={null} />;
  const yeni = paraMetni(oneri.yeni_tutar, 'TRY');
  const { teklif } = model;
  const paket = teklif?.kalemler.find(
    (k) => k.sira !== undefined && k.sira === teklif.secilen_paket,
  );
  const ayni = oneri.yeni_tutar === oneri.firsat_tutari;
  return (
    <section className={stiller.yuzey} aria-labelledby={baslikKimligi}>
      <h2 id={baslikKimligi} ref={baslik} tabIndex={-1} className={stiller.bolumBasligi}>
        {t('crm:teklif.oneri.baslik')}
      </h2>
      <div className={stiller.cumleler}>
        <p className={stiller.cumle}>
          {ayni
            ? t('crm:teklif.oneri.ayni', { yeni }) +
              (paket?.kapsam ? ` ${t('crm:teklif.oneri.kapsam', { kapsam: paket.kapsam })}` : '')
            : paket
              ? t('crm:teklif.oneri.farkPaket', {
                  paket: paket.urun_adi,
                  eski: paraMetni(oneri.firsat_tutari, 'TRY'),
                  yeni,
                }) +
                (paket.kapsam ? ` ${t('crm:teklif.oneri.kapsam', { kapsam: paket.kapsam })}` : '')
              : t('crm:teklif.oneri.fark', { eski: paraMetni(oneri.firsat_tutari, 'TRY'), yeni })}
        </p>
        <p className={stiller.ikincilCumle}>{t('crm:teklif.oneri.aciklama')}</p>
      </div>
      <EylemSatiri>
        <AnaDugme loading={model.firsatBekliyor} onClick={model.firsataIsle}>
          {ayni ? t('crm:teklif.oneri.kazan') : t('crm:teklif.oneri.guncelle')}
        </AnaDugme>
      </EylemSatiri>
      <IslemDurumu sonuc={null} hata={model.firsatHatasi} />
    </section>
  );
}
