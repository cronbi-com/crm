import { useMemo, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { CevapBolumu } from '@/katalog/CevapBolumu';
import { Grafik, type GrafikSecenegi } from '@/katalog/Grafik';
import { HataDurumu } from '@/katalog/HataDurumu';
import { SayfaBasligi } from '@/katalog/SayfaBasligi';
import { TutarCumlesi } from '@/katalog/TutarCumlesi';
import { VeriGorunumu } from '@/katalog/VeriGorunumu';
import type { VeriModeli } from '@/katalog/VeriGorunumu/model';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { yazi } from '@/tasarim/tokenlar';
import { sayi, tutar } from '@/uygulama/bicim';
import { TUTAR } from '../firsatlar/FirsatPanosu';
import stiller from '../ortak/crm.module.css';
import { Bolum } from '../ortak/parcalar';
import { RaporSuzgecAlani } from './RaporSuzgecAlani';
import { TemsilciIsleri } from './TemsilciIsleri';
import { useRaporSuzgeci } from './useRaporSuzgeci';
import { useRapor, type RaporModeli, type SorumluSatiri } from './useRapor';

/** Eksen yazısı için kısa sayı: 150 B, 1,2 Mn. Tam değer yandaki cümlelerde yazar. */
const KISA_SAYI = new Intl.NumberFormat('tr-TR', { notation: 'compact', maximumFractionDigits: 1 });

function Tahmin({ model }: { model: RaporModeli }) {
  const { t } = useTranslation();
  /** Çubuğun boyu ayın beklenen değeridir. Değerler yandaki cümlelerde de yazar. */
  const secenek: GrafikSecenegi = useMemo(
    () => ({
      tooltip: { show: false },
      legend: { show: false },
      grid: { left: 8, right: 8, top: 16, bottom: 8, containLabel: true },
      xAxis: {
        type: 'category',
        data: model.tahmin.map((ay) => ay.ad),
        axisTick: { show: false },
        axisLabel: { hideOverlap: true, fontSize: yazi.boyut.taban },
      },
      yAxis: {
        type: 'value',
        axisLabel: {
          fontSize: yazi.boyut.taban,
          formatter: (deger: number) => KISA_SAYI.format(deger),
        },
      },
      series: [{ type: 'bar', data: model.tahmin.map((ay) => ay.beklenen) }],
    }),
    [model.tahmin],
  );
  return (
    <Bolum baslik={t('crm:rapor.tahmin.baslik')}>
      <p className={stiller.ikincilCumle}>{t('crm:rapor.tahmin.aciklama')}</p>
      {model.tahmin.length === 0 ? (
        <p className={stiller.cumle}>{t('crm:rapor.tahmin.bos')}</p>
      ) : (
        <div className={stiller.huni}>
          <Grafik
            ozet={t('crm:rapor.tahmin.grafikOzeti')}
            secenek={secenek}
            yukseklik={220}
            aiDugmesi={false}
          />
          <ol className={stiller.huniAdimlari} aria-label={t('crm:rapor.tahmin.liste')}>
            {model.tahmin.map((ay) => (
              <li key={ay.kod} className={stiller.huniAdimi} data-ay={ay.kod}>
                <h3 className={stiller.kartAdi}>{ay.ad}</h3>
                <p className={stiller.cumle}>{ay.sayiCumlesi}</p>
                <p className={stiller.ikincilCumle}>
                  <TutarCumlesi
                    deger={ay.toplam}
                    kalip={t('crm:rapor.tahmin.toplam', { tutar: TUTAR })}
                    vurgu={false}
                  />
                </p>
                <p className={stiller.cumle}>
                  <TutarCumlesi
                    deger={ay.beklenen}
                    kalip={
                      ay.belirsiz
                        ? t('crm:rapor.tahmin.belirsizBeklenen', { tutar: TUTAR })
                        : t('crm:rapor.tahmin.beklenen', { tutar: TUTAR })
                    }
                  />
                </p>
              </li>
            ))}
          </ol>
        </div>
      )}
      <BilgiKutusu>{t('crm:rapor.beklenenAciklama')}</BilgiKutusu>
    </Bolum>
  );
}

function Performans({ satirlar }: { satirlar: readonly SorumluSatiri[] }) {
  const { t } = useTranslation();
  const model = useMemo<VeriModeli<SorumluSatiri>>(
    () => ({
      sutunlar: [
        {
          anahtar: 'ad',
          baslik: t('crm:rapor.performans.sorumlu'),
          deger: (s) => s.ad,
          birincil: true,
        },
        {
          anahtar: 'acik',
          baslik: t('crm:rapor.performans.acik'),
          deger: (s) => sayi(s.acikSayisi),
          tur: 'tutar',
        },
        {
          anahtar: 'acikTutar',
          baslik: t('crm:rapor.performans.acikTutar'),
          deger: (s) => tutar(s.acikTutar),
          tur: 'tutar',
        },
        {
          anahtar: 'kazanilan',
          baslik: t('crm:rapor.performans.kazanilan'),
          deger: (s) => sayi(s.kazanilanSayisi),
          tur: 'tutar',
        },
        {
          anahtar: 'kazanilanTutar',
          baslik: t('crm:rapor.performans.kazanilanTutar'),
          deger: (s) => tutar(s.kazanilanTutar),
          tur: 'tutar',
        },
        {
          anahtar: 'kaybedilen',
          baslik: t('crm:rapor.performans.kaybedilen'),
          deger: (s) => sayi(s.kaybedilenSayisi),
          tur: 'tutar',
        },
        {
          anahtar: 'oran',
          baslik: t('crm:rapor.performans.oran'),
          deger: (s) => s.kazanmaOrani,
          tur: 'tutar',
        },
      ],
      satirlar: [...satirlar],
      satirAnahtari: (s) => s.kod,
    }),
    [satirlar, t],
  );
  return (
    <Bolum baslik={t('crm:rapor.performans.baslik')}>
      <VeriGorunumu model={model} baslik={t('crm:rapor.performans.baslik')} aiDugmesi={false} />
    </Bolum>
  );
}

/**
 * "Satış raporu" sayfası: hat değeri, satış tahmini, sorumlu performansı ve kayıp nedenleri.
 * Bütün sayılar sunucudan gelir. Her sayının yanında yalın bir cümle vardır.
 */
export default function RaporSayfasi({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  const suzgec = useRaporSuzgeci();
  const model = useRapor(suzgec.suzgec);

  let govde: ReactNode;
  if (model.yukleniyor) {
    govde = <YukleniyorDurumu metin={t('crm:durum.yukleniyor')} />;
  } else if (model.yetkiYok) {
    govde = <BilgiKutusu>{t('crm:durum.yetkiYok')}</BilgiKutusu>;
  } else if (model.hata) {
    govde = (
      <HataDurumu
        baslik={t('crm:durum.hataBaslik')}
        aciklama={model.hataMesaji}
        tekrarDene={model.tekrarDene}
      />
    );
  } else {
    govde = (
      <>
        <CevapBolumu baslik={model.ozetBasligi}>
          <p>{model.ozet.acikCumlesi}</p>
          {model.ozet.acikTutar !== null ? (
            <p>
              <TutarCumlesi
                deger={model.ozet.acikTutar}
                kalip={t('crm:rapor.ozet.acikTutar', { tutar: TUTAR })}
              />
            </p>
          ) : null}
          {model.ozet.beklenenTutar !== null ? (
            <p>
              <TutarCumlesi
                deger={model.ozet.beklenenTutar}
                kalip={t('crm:rapor.ozet.beklenen', { tutar: TUTAR })}
              />
            </p>
          ) : null}
          <p>{model.ozet.kazanmaCumlesi}</p>
        </CevapBolumu>
        <Tahmin model={model} />
        <TemsilciIsleri suzgec={suzgec} />
        <Performans satirlar={model.sorumlular} />
        <Bolum baslik={t('crm:rapor.konu.baslik')}>
          {model.konular.length === 0 ? (
            <p className={stiller.cumle}>{t('crm:rapor.konu.bos')}</p>
          ) : (
            <ul className={stiller.huniAdimlari} aria-label={t('crm:rapor.konu.liste')}>
              {model.konular.map((konu) => (
                <li key={konu.kod} className={stiller.huniAdimi} data-konu={konu.kod}>
                  <h3 className={stiller.kartAdi}>{konu.ad}</h3>
                  <p className={stiller.cumle}>{konu.sayiCumlesi}</p>
                  <p className={stiller.ikincilCumle}>{konu.randevuCumlesi}</p>
                </li>
              ))}
            </ul>
          )}
        </Bolum>
        <Bolum baslik={t('crm:rapor.kayip.baslik')}>
          {model.kayipNedenleri.length === 0 ? (
            <p className={stiller.cumle}>{t('crm:rapor.kayip.bos')}</p>
          ) : (
            <ul className={stiller.huniAdimlari} aria-label={t('crm:rapor.kayip.liste')}>
              {model.kayipNedenleri.map((neden) => (
                <li key={neden.kod} className={stiller.huniAdimi} data-neden={neden.kod}>
                  <h3 className={stiller.kartAdi}>{neden.ad}</h3>
                  <p className={stiller.cumle}>{neden.sayiCumlesi}</p>
                  <p className={stiller.ikincilCumle}>
                    <TutarCumlesi
                      deger={neden.tutar}
                      kalip={t('crm:rapor.kayip.tutar', { tutar: TUTAR })}
                      vurgu={false}
                    />
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Bolum>
      </>
    );
  }

  return (
    <div className={stiller.sayfa}>
      <SayfaBasligi
        baslik={t(`crm:rotalar.${adresKimligi}.baslik`)}
        aciklama={t(`crm:rotalar.${adresKimligi}.soru`)}
      />
      {model.yetkiYok ? null : <RaporSuzgecAlani model={suzgec} aralik={model.aralik} />}
      {govde}
    </div>
  );
}
