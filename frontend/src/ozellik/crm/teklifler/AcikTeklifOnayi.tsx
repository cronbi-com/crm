import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { AnaDugme } from '@/katalog/AnaDugme';
import { EylemSatiri } from '@/katalog/EylemSatiri';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import stiller from '../ortak/crm.module.css';
import type { AcikTeklifModeli } from './useAcikTeklif';

/** Müşterinin onay bölümü. Tutar her adımda görünür. İlk düğme yalnız soruyu açar. */
export function AcikTeklifOnayi({ model }: { model: AcikTeklifModeli }) {
  const { t } = useTranslation();
  const soru = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    // İlk düğme kaybolur. Odak yeni sorunun başına geçer.
    if (model.soruluyor) soru.current?.focus();
  }, [model.soruluyor]);
  if (!model.onay) return null;
  return (
    <section className={stiller.yuzey} aria-label={t('crm:acikTeklif.onayBolumu')}>
      <p className={stiller.kayitAdi}>{model.onay.toplam_cumlesi}</p>
      {model.soruluyor ? (
        <p ref={soru} tabIndex={-1} className={stiller.cumle}>
          {t('crm:acikTeklif.onaySorusu')}
        </p>
      ) : null}
      <p className={stiller.cumle} role="status">
        {model.onay.cumle}
      </p>
      {model.onayHatasi === null ? null : (
        <p className={stiller.hataSatiri} role="alert">
          {model.onayHatasi || t('crm:durum.islemHatasi')}
        </p>
      )}
      {!model.onaylanabilir ? null : model.soruluyor ? (
        <EylemSatiri>
          <AnaDugme loading={model.onayBekliyor} onClick={model.onayla}>
            {t('crm:acikTeklif.onayliyorum')}
          </AnaDugme>
          <IkincilDugme disabled={model.onayBekliyor} onClick={model.vazgec}>
            {t('crm:acikTeklif.vazgec')}
          </IkincilDugme>
        </EylemSatiri>
      ) : (
        <EylemSatiri>
          <AnaDugme onClick={model.onayIste}>{t('crm:acikTeklif.onayla')}</AnaDugme>
        </EylemSatiri>
      )}
    </section>
  );
}
