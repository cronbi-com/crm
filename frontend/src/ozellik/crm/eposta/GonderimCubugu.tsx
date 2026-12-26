import { useEffect, useId, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { AnaDugme } from '@/katalog/AnaDugme';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { UyariKutusu } from '@/katalog/UyariKutusu';
import { SabitAnaEylem } from '../ortak/altCubuk/AltEylemCubugu';
import { useKlavyePayi } from '../ortak/altCubuk/useKlavyePayi';
import { useAltCubukYuvasi } from '../ortak/altCubuk/yuva';
import { IslemDurumu } from '../ortak/GorevListesi';
import { Bolum } from '../ortak/parcalar';
import gonderim from './gonderim.module.css';
import type { EpostaGonderimModeli } from './useEpostaGonderimi';

/**
 * Gönderimin sonucu ve gönderme çubuğu. Gönder düğmesi sayfanın tek ana düğmesidir.
 * Çubuk ekranın altında durur. Kullanıcı uzun e-postanın her yerinden gönderebilir.
 * Telefonda düğme sayfanın ortak alt çubuğundadır. İkinci bir çubuk çizilmez.
 * Düğme kapalıysa nedeni "Gönderim" bölümünde yazar ve düğmenin açıklamasıdır.
 */
export function GonderimCubugu({ model }: { model: EpostaGonderimModeli }) {
  const { t } = useTranslation();
  const neden = useId();
  const cubuk = useKlavyePayi<HTMLDivElement>();
  const bilgi = useRef<HTMLDivElement>(null);
  const ortakCubuk = useAltCubukYuvasi() !== null;
  const cumle = model.sonuc ?? model.hata;

  // Kullanıcı sayfanın ortasından gönderebilir. Sonuç cümlesi o zaman ekrana getirilir.
  useEffect(() => {
    if (cumle) bilgi.current?.scrollIntoView?.({ block: 'nearest' });
  }, [cumle]);

  const bilgiVar =
    !model.hazir || model.onizlemeHatasi !== null || cumle !== null || model.gonderildi;
  return (
    <>
      <div ref={bilgi} className={gonderim.bilgi}>
        {bilgiVar ? (
          <Bolum baslik={t('crm:eposta.gonderimBasligi')}>
            {model.hazir ? null : (
              <div id={neden}>
                <UyariKutusu baslik={t('crm:eposta.hazirDegil')}>
                  {model.hazirCumlesi} {t('crm:eposta.hazirDegilAciklama')}
                </UyariKutusu>
              </div>
            )}
            {model.onizlemeHatasi ? <UyariKutusu>{model.onizlemeHatasi}</UyariKutusu> : null}
            <IslemDurumu sonuc={model.sonuc} hata={model.hata} />
            {model.gonderildi ? <BilgiKutusu>{t('crm:eposta.gonderildi')}</BilgiKutusu> : null}
          </Bolum>
        ) : null}
      </div>
      {model.gonderildi ? null : (
        <div
          ref={cubuk}
          className={ortakCubuk ? undefined : gonderim.cubuk}
          data-kabuk-cubugu={ortakCubuk ? undefined : 'alt'}
        >
          <SabitAnaEylem>
            <AnaDugme
              loading={model.bekliyor}
              disabled={!model.hazir}
              aria-describedby={model.hazir ? undefined : neden}
              onClick={() => void model.gonder()}
            >
              {t('crm:eposta.gonder')}
            </AnaDugme>
          </SabitAnaEylem>
        </div>
      )}
    </>
  );
}
