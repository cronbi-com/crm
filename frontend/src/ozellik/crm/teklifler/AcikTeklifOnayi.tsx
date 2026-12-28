import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { AnaDugme } from '@/katalog/AnaDugme';
import { EylemSatiri } from '@/katalog/EylemSatiri';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import stiller from '../ortak/crm.module.css';
import { PaketListesi, PaketSecimi } from './Paketler';
import paketStilleri from './Paketler.module.css';
import type { AcikTeklifModeli } from './useAcikTeklif';

/**
 * Müşterinin onay bölümü. Tutar ve koşullar düğmeden önce okunur. İlk düğme yalnız soruyu açar.
 * Paketli teklifin iki adımı sunucunun betiksiz sayfasıyla aynıdır: `teklif_onayi.onay_sayfasi`.
 */
export function AcikTeklifOnayi({ model }: { model: AcikTeklifModeli }) {
  const { t } = useTranslation();
  const baslik = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    // Basılan düğme kaybolur ya da işi biter. Odak yeni adımın başlığına geçer. Sayfa açılırken odak oynamaz.
    if (model.adimSirasi > 0) baslik.current?.focus();
  }, [model.adimSirasi]);
  if (!model.onay) return null;
  const { kosullar, durum, toplam_cumlesi: tutar } = model.onay;
  let baslikYazisi = tutar;
  if (model.soruluyor) {
    baslikYazisi = model.secilen
      ? t('crm:acikTeklif.paketOnaySorusu', {
          ad: model.secilen.ad,
          fiyat: model.secilen.fiyat_metni,
        })
      : t('crm:acikTeklif.onaySorusu');
  } else if (durum === 'onaylandi') baslikYazisi = t('crm:acikTeklif.onaylandi');
  else if (durum === 'kapali') baslikYazisi = t('crm:acikTeklif.kapandi');
  // Soru paketin fiyatını zaten yazar. Öteki adımlarda tutar başlığın altındadır.
  const tutarAyri = baslikYazisi !== tutar && !(model.soruluyor && model.secilen);
  return (
    <section className={stiller.yuzey} aria-label={t('crm:acikTeklif.onayBolumu')}>
      <h2 ref={baslik} tabIndex={-1} className={paketStilleri.vurgu}>
        {baslikYazisi}
      </h2>
      {model.onayHatasi === null ? null : (
        <p className={stiller.hataSatiri} role="alert">
          {model.onayHatasi || t('crm:durum.islemHatasi')}
        </p>
      )}
      {tutarAyri ? <p className={stiller.cumle}>{tutar}</p> : null}
      {!model.soruluyor && model.paketler.length > 0 ? (
        <PaketSecimi
          soru={t('crm:acikTeklif.paketSorusu')}
          paketler={model.paketler}
          secilen={model.paket}
          sec={model.paketSec}
          hata={model.paketUyarisi > 0 ? t('crm:teklif.paket.secin') : null}
          uyariSirasi={model.paketUyarisi}
          mesgul={model.onayBekliyor}
          ozellikli
        />
      ) : null}
      {model.soruluyor && model.secilen ? (
        <PaketListesi paketler={[model.secilen]} secilen={null} />
      ) : null}
      {durum !== 'kapali' && kosullar.length > 0 ? (
        <>
          <h3 className={stiller.kartAdi}>{t('crm:acikTeklif.kosullar')}</h3>
          <ul className={paketStilleri.kosullar}>
            {kosullar.map((kosul) => (
              <li key={kosul}>{kosul}</li>
            ))}
          </ul>
        </>
      ) : null}
      <p className={stiller.cumle} role="status">
        {model.onay.cumle}
      </p>
      {!model.onaylanabilir ? null : model.soruluyor ? (
        <EylemSatiri>
          <AnaDugme loading={model.onayBekliyor} onClick={model.onayla}>
            {model.secilen
              ? t('crm:acikTeklif.paketiOnayliyorum')
              : t('crm:acikTeklif.onayliyorum')}
          </AnaDugme>
          <IkincilDugme disabled={model.onayBekliyor} onClick={model.vazgec}>
            {model.secilen ? t('crm:acikTeklif.baskaPaket') : t('crm:acikTeklif.vazgec')}
          </IkincilDugme>
        </EylemSatiri>
      ) : (
        <EylemSatiri>
          <AnaDugme onClick={model.onayIste}>
            {model.paketler.length > 0 ? t('crm:acikTeklif.devam') : t('crm:acikTeklif.onayla')}
          </AnaDugme>
        </EylemSatiri>
      )}
    </section>
  );
}
