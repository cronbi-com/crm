import { useEffect, useId, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { AnaDugme } from '@/katalog/AnaDugme';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { UyariKutusu } from '@/katalog/UyariKutusu';
import { CubukSatiri, SabitAnaEylem } from '../ortak/altCubuk/AltEylemCubugu';
import { useKlavyePayi } from '../ortak/altCubuk/useKlavyePayi';
import { useAltCubukYuvasi } from '../ortak/altCubuk/yuva';
import stiller from '../ortak/crm.module.css';
import { GonderimSonucu } from '../ortak/gonderim/GonderimSonucu';
import { IslemDurumu } from '../ortak/GorevListesi';
import { Bolum } from '../ortak/parcalar';
import gonderim from './gonderim.module.css';
import { GonderimOzeti, OzetDugmesi } from './GonderimOzeti';
import type { EpostaGonderimModeli } from './useEpostaGonderimi';

/**
 * Gönderimin özeti, sonucu ve gönderme çubuğu. Gönder düğmesi sayfanın tek ana düğmesidir.
 * Çubuk ekranın altında durur. Kullanıcı uzun e-postanın her yerinden özeti okur ve gönderir.
 * Telefonda düğmeler sayfanın ortak alt çubuğundadır. İkinci bir çubuk çizilmez.
 * Düğme kapalıysa nedeni "Gönderim" bölümünde yazar ve düğmenin açıklamasıdır.
 */
export function GonderimCubugu({
  model,
  yeniEposta,
}: {
  model: EpostaGonderimModeli;
  /** Sayfayı yeni bir e-posta için baştan açar. */
  yeniEposta: () => void;
}) {
  const { t } = useTranslation();
  const neden = useId();
  const cubuk = useKlavyePayi<HTMLDivElement>();
  const bilgi = useRef<HTMLDivElement>(null);
  const ortakCubuk = useAltCubukYuvasi() !== null;
  const cumle = model.gonderim?.cumle ?? model.hata;

  // Kullanıcı sayfanın ortasından gönderebilir. Sonuç cümlesi o zaman ekrana getirilir.
  useEffect(() => {
    if (cumle) bilgi.current?.scrollIntoView?.({ block: 'nearest' });
  }, [cumle]);

  return (
    <>
      <div ref={bilgi} className={gonderim.bilgi}>
        <Bolum baslik={t('crm:eposta.gonderimBasligi')}>
          {model.hazir ? null : (
            <div id={neden}>
              <UyariKutusu baslik={t('crm:eposta.hazirDegil')}>
                {model.hazirCumlesi} {t('crm:eposta.hazirDegilAciklama')}
              </UyariKutusu>
            </div>
          )}
          {model.onizlemeHatasi ? <UyariKutusu>{model.onizlemeHatasi}</UyariKutusu> : null}
          <IslemDurumu sonuc={null} hata={model.hata} />
          {model.gonderim ? (
            <>
              <GonderimSonucu gonderim={model.gonderim} anaDugme />
              <div className={stiller.eylemler}>
                <IkincilDugme onClick={yeniEposta}>{t('crm:eposta.yeniEposta')}</IkincilDugme>
              </div>
            </>
          ) : model.ozet ? (
            <GonderimOzeti ozet={model.ozet} />
          ) : null}
        </Bolum>
      </div>
      {model.kilitli ? null : (
        <div
          ref={cubuk}
          className={ortakCubuk ? undefined : gonderim.cubuk}
          data-kabuk-cubugu={ortakCubuk ? undefined : 'alt'}
        >
          <SabitAnaEylem>
            <CubukSatiri>
              {model.ozet ? <OzetDugmesi ozet={model.ozet} /> : null}
              <AnaDugme
                loading={model.bekliyor}
                disabled={!model.hazir}
                aria-describedby={model.hazir ? undefined : neden}
                onClick={() => void model.gonder()}
              >
                {t('crm:eposta.gonder')}
              </AnaDugme>
            </CubukSatiri>
          </SabitAnaEylem>
        </div>
      )}
    </>
  );
}
