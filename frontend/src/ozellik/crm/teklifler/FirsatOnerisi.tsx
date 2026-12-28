import { Radio } from 'antd';
import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AnaDugme } from '@/katalog/AnaDugme';
import { EylemSatiri } from '@/katalog/EylemSatiri';
import stiller from '../ortak/crm.module.css';
import { IslemDurumu } from '../ortak/GorevListesi';
import { SayiKutusu } from '../ortak/liste/KuralDegeri';
import { paraMetni } from '../ortak/model';
import karar from './TeklifKarari.module.css';
import type { TeklifModeli } from './useTeklif';

/** Fırsata yazılacak tutar: şimdiki tutar, teklifin önerdiği tutar ya da satışçının yazdığı tutar. */
type Secim = 'firsat' | 'oneri' | 'yaz';

/**
 * Kabul edilen teklifin fırsata etkisini sorar. Fırsat kendiliğinden değişmez.
 * Paketin fiyatı ile fırsatın tutarı ayrı süreler için olabilir. Kapsam serbest yazıdır, ekran süre tahmin etmez.
 * Bu yüzden paketli teklifte iki tutar farklıysa seçim hazır gelmez. Seçimi satışçı yapar.
 */
export function FirsatOnerisi({ model }: { model: TeklifModeli }) {
  const { t } = useTranslation();
  const kimlik = useId();
  const baslik = useRef<HTMLHeadingElement>(null);
  const secenekler = useRef<HTMLDivElement>(null);
  const [secilen, setSecilen] = useState<Secim | null>(null);
  const [yazilan, setYazilan] = useState<number | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const oneri = model.firsatOnerisi;
  const odaklan = oneri !== null && model.simdiKabulEdildi;
  useEffect(() => {
    if (odaklan) baslik.current?.focus();
  }, [odaklan]);
  if (!oneri) return <IslemDurumu sonuc={model.firsatSonucu} hata={null} />;

  const { teklif } = model;
  const paket = teklif?.kalemler.find(
    (k) => k.sira !== undefined && k.sira === teklif.secilen_paket,
  );
  const { firsat_tutari: simdiki, yeni_tutar: yeni } = oneri;
  const ayni = yeni === simdiki;
  const secim: Secim | null = secilen ?? (ayni ? 'firsat' : paket ? null : 'oneri');
  const hataKimligi = `${kimlik}-hata`;
  const yaz = (tutar: number) => paraMetni(tutar, 'TRY');

  const sec = (deger: Secim) => {
    setSecilen(deger);
    setHata(null);
  };
  const hatayiGoster = (yazi: string, alan: string) => {
    setHata(yazi);
    secenekler.current?.querySelector<HTMLInputElement>(alan)?.focus();
  };
  const kazan = () => {
    if (secim === null) {
      hatayiGoster(t('crm:teklif.oneri.tutarSecin'), 'input[type="radio"]');
      return;
    }
    const tutar = secim === 'yaz' ? yazilan : secim === 'oneri' ? yeni : simdiki;
    if (secim === 'yaz' && !(tutar !== null && tutar > 0)) {
      hatayiGoster(t('crm:teklif.oneri.tutarYazin'), 'input:not([type="radio"])');
      return;
    }
    if (tutar !== null) model.firsataIsle(tutar);
  };

  return (
    <section className={stiller.yuzey} aria-labelledby={`${kimlik}-baslik`}>
      <h2 id={`${kimlik}-baslik`} ref={baslik} tabIndex={-1} className={stiller.bolumBasligi}>
        {t('crm:teklif.oneri.baslik')}
      </h2>
      <div className={stiller.cumleler}>
        <p className={stiller.cumle}>
          {paket
            ? t('crm:teklif.oneri.paketSecildi', { paket: paket.urun_adi })
            : t('crm:teklif.oneri.kabulEdildi')}
        </p>
        <p className={stiller.cumle}>
          {paket
            ? t('crm:teklif.oneri.paketFiyati', { tutar: yaz(yeni) })
            : t('crm:teklif.oneri.teklifTutari', { tutar: yaz(yeni) })}
          {paket?.kapsam ? ` ${t('crm:teklif.oneri.kapsam', { kapsam: paket.kapsam })}` : ''}
        </p>
        <p className={stiller.cumle}>{t('crm:teklif.oneri.simdiki', { tutar: yaz(simdiki) })}</p>
        <p className={stiller.cumle}>{t('crm:teklif.oneri.hakedis')}</p>
        {paket ? <p className={stiller.cumle}>{t('crm:teklif.oneri.sureUyarisi')}</p> : null}
      </div>
      <div ref={secenekler} className={karar.alan}>
        <p id={`${kimlik}-soru`} className={`${stiller.cumle} ${karar.etiket}`}>
          {t('crm:teklif.oneri.soru')}
        </p>
        {hata ? (
          <p id={hataKimligi} className={stiller.hataSatiri} role="alert">
            {hata}
          </p>
        ) : null}
        <Radio.Group
          className={karar.secenekler}
          aria-labelledby={`${kimlik}-soru`}
          aria-describedby={hata ? hataKimligi : undefined}
          aria-invalid={hata && secim === null ? true : undefined}
          value={secim}
          disabled={model.firsatBekliyor}
          onChange={(olay) => sec(olay.target.value as Secim)}
        >
          {/* Tutarı yazılmamış fırsatta korunacak tutar yoktur. */}
          {simdiki > 0 ? (
            <Radio value="firsat" className={karar.secenek}>
              {t('crm:teklif.oneri.kalsin', { tutar: yaz(simdiki) })}
            </Radio>
          ) : null}
          {ayni ? null : (
            <Radio value="oneri" className={karar.secenek}>
              {paket
                ? t('crm:teklif.oneri.paketYazilsin', { tutar: yaz(yeni) })
                : t('crm:teklif.oneri.teklifYazilsin', { tutar: yaz(yeni) })}
            </Radio>
          )}
          <Radio value="yaz" className={karar.secenek}>
            {t('crm:teklif.oneri.benYazacagim')}
          </Radio>
        </Radio.Group>
        {secim === 'yaz' ? (
          <SayiKutusu
            etiket={t('crm:teklif.oneri.yeniTutar')}
            yazili
            birim="tl"
            deger={yazilan}
            hataKimligi={hata ? hataKimligi : undefined}
            onDegis={(tutar) => {
              setYazilan(tutar);
              setHata(null);
            }}
          />
        ) : null}
      </div>
      <p className={stiller.ikincilCumle}>{t('crm:teklif.oneri.aciklama')}</p>
      <EylemSatiri>
        <AnaDugme loading={model.firsatBekliyor} onClick={kazan}>
          {t('crm:teklif.oneri.kazan')}
        </AnaDugme>
      </EylemSatiri>
      <IslemDurumu sonuc={null} hata={model.firsatHatasi} />
    </section>
  );
}
