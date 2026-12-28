import { Radio } from 'antd';
import { useLocation } from '@tanstack/react-router';
import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AnaDugme } from '@/katalog/AnaDugme';
import { EylemSatiri } from '@/katalog/EylemSatiri';
import stiller from '../ortak/crm.module.css';
import { IslemDurumu } from '../ortak/GorevListesi';
import { SayiKutusu } from '../ortak/liste/KuralDegeri';
import { bolunmezTutar, paraMetni } from '../ortak/model';
import { FIRSAT_SORUSU, soruyaOdaklan } from './firsatSorusu';
import karar from './TeklifKarari.module.css';
import type { TeklifModeli } from './useTeklif';

/** Fırsata yazılacak tutar: şimdiki tutar, teklifin önerdiği tutar ya da satışçının yazdığı tutar. */
type Secim = 'firsat' | 'oneri' | 'yaz';

/**
 * Kabul edilen teklifin fırsata etkisini sorar. Fırsat kendiliğinden değişmez.
 * Paketin fiyatı ile fırsatın tutarı ayrı süreler için olabilir. Kapsam serbest yazıdır, ekran süre tahmin etmez.
 * Bu yüzden iki tutar farklıysa seçim hazır gelmez. Seçimi satışçı yapar.
 */
export function FirsatOnerisi({ model }: { model: TeklifModeli }) {
  const sonuc = useRef<HTMLParagraphElement>(null);
  const { firsatSonucu } = model;
  useEffect(() => {
    // Basılan düğme soruyla birlikte kaybolur. Odak sonuç cümlesine geçer.
    if (firsatSonucu) sonuc.current?.focus();
  }, [firsatSonucu]);
  return (
    <>
      <Soru model={model} />
      {/* Satır işlemden önce de sayfadadır. Ekran okuyucu yalnız var olan satırın değişimini okur. */}
      <p
        ref={sonuc}
        tabIndex={-1}
        role="status"
        className={stiller.durumSatiri}
        data-parca="firsat-sonucu"
      >
        {firsatSonucu ?? ''}
      </p>
    </>
  );
}

function Soru({ model }: { model: TeklifModeli }) {
  const { t } = useTranslation();
  const kimlik = useId();
  // Fırsat sayfasından gelen kullanıcı doğrudan soruya iner.
  const sorudanGeldi = useLocation({ select: (konum) => konum.hash === FIRSAT_SORUSU });
  const secenekler = useRef<HTMLDivElement>(null);
  const [secilen, setSecilen] = useState<Secim | null>(null);
  const [yazilan, setYazilan] = useState<number | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const oneri = model.firsatOnerisi;
  const odaklan = oneri !== null && (model.simdiKabulEdildi || sorudanGeldi);
  useEffect(() => {
    if (odaklan) soruyaOdaklan();
  }, [odaklan]);
  if (!oneri) return null;

  const { teklif } = model;
  const paket = teklif?.kalemler.find(
    (k) => k.sira !== undefined && k.sira === teklif.secilen_paket,
  );
  const { firsat_tutari: simdiki, yeni_tutar: yeni } = oneri;
  const ayni = yeni === simdiki;
  // Sunucu 0 tutarı kabul etmez. Korunacak ya da yazılacak tutar yoksa o seçenek çizilmez.
  const simdikiVar = simdiki > 0;
  const oneriVar = yeni > 0 && !ayni;
  const hazir: Secim | null = simdikiVar && ayni ? 'firsat' : null;
  const secim: Secim | null = secilen ?? (simdikiVar || oneriVar ? hazir : 'yaz');
  const hataKimligi = `${kimlik}-hata`;
  const yaz = bolunmezTutar;
  // Tek toplamlı teklifte her kalemin kapsamı ayrı yazar.
  const kapsamlar = paket ? [] : (teklif?.kalemler ?? []).filter((k) => k.kapsam);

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
    <section className={stiller.yuzey} aria-labelledby={FIRSAT_SORUSU}>
      <h2 id={FIRSAT_SORUSU} tabIndex={-1} className={stiller.bolumBasligi}>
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
        {oneri.doviz ? (
          <p className={stiller.cumle}>
            {t('crm:teklif.oneri.doviz', {
              tutar: paraMetni(oneri.doviz.tutar, oneri.doviz.para_birimi),
              birim: paraMetni(1, oneri.doviz.para_birimi),
              kur: yaz(oneri.doviz.kur),
            })}
          </p>
        ) : null}
        {kapsamlar.map((k, sira) => (
          <p key={`${sira}-${k.urun_adi}`} className={stiller.cumle}>
            {t('crm:teklif.oneri.urunKapsami', { urun: k.urun_adi, kapsam: k.kapsam })}
          </p>
        ))}
        <p className={stiller.cumle}>{t('crm:teklif.oneri.simdiki', { tutar: yaz(simdiki) })}</p>
        <p className={stiller.cumle}>{t('crm:teklif.oneri.hakedis')}</p>
        {yeni > 0 ? (
          <p className={stiller.cumle}>
            {paket ? t('crm:teklif.oneri.surePaket') : t('crm:teklif.oneri.sureTeklif')}
            {ayni ? '' : ` ${t('crm:teklif.oneri.karsilastirin')}`}
          </p>
        ) : null}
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
          {simdikiVar ? (
            <Radio value="firsat" className={karar.secenek}>
              {t('crm:teklif.oneri.kalsin', { tutar: yaz(simdiki) })}
            </Radio>
          ) : null}
          {!oneriVar ? null : (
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
