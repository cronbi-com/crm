import { RightOutlined } from '@ant-design/icons';
import { Link } from '@tanstack/react-router';
import { Tag } from 'antd';
import { useId, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { BosDurum } from '@/katalog/BosDurum';
import { Grafik } from '@/katalog/Grafik';
import { HataDurumu } from '@/katalog/HataDurumu';
import { aiOznitelikleri, UCLU_EYLEMLER, type AiBaglami } from '@/katalog/ai';
import { AiBaslikSatiri } from '@/katalog/AiDugmesi';
import { TutarCumlesi } from '@/katalog/TutarCumlesi';
import type { VeriModeli } from '@/katalog/VeriGorunumu/model';
import { VeriTablosu } from '@/katalog/VeriTablosu';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { ay, tutar } from '@/uygulama/bicim';
import { KisiAvatari } from '../parcalar/KisiAvatari';
import type { AgOrtagiEkrani, AyCumlesi } from '../useAgOrtagiEkrani';
import stiller from './AgOrtagiPaneli.module.css';

/** Grafikte gösterilen en çok ay sayısı. Bütün aylar tablodadır. */
const GRAFIK_AY_SAYISI = 12;

/** Bakan kişiden seçili kişiye giden yol. Halkalar çizgiyle bağlıdır. */
function Yol({ ekran }: { ekran: AgOrtagiEkrani }) {
  const { t } = useTranslation();
  const baslikKimligi = useId();
  return (
    <nav className={stiller.yuzey} aria-labelledby={baslikKimligi}>
      <h3 id={baslikKimligi} className={stiller.bolumBasligi}>
        {t('ag:agMasaustu.yolBaslik')}
      </h3>
      <p className={stiller.ikincil}>{t('ag:agMasaustu.yolAciklama')}</p>
      <ol className={stiller.yol}>
        {ekran.zincir.map((halka) => (
          <li key={halka.kod} className={stiller.halka}>
            <KisiAvatari basHarfler={halka.basHarfler} adGizli={false} kendisi={halka.kendisi} />
            {halka.kendisi ? (
              <Link to="/ag" resetScroll={false} className={stiller.halkaBaglantisi}>
                {halka.ad}
              </Link>
            ) : (
              <Link
                to="/ag/$ortakKodu"
                params={{ ortakKodu: halka.kod }}
                resetScroll={false}
                className={stiller.halkaBaglantisi}
              >
                {halka.ad}
              </Link>
            )}
          </li>
        ))}
        <li className={stiller.halka} aria-current="page">
          <KisiAvatari basHarfler={ekran.basHarfler} adGizli={false} kendisi={ekran.kendisi} />
          <span className={stiller.halkaSimdi}>
            <span className={stiller.halkaAdi}>{ekran.ad}</span>
            <span className={stiller.ikincil}>{t('ag:agMasaustu.buSayfa')}</span>
          </span>
        </li>
      </ol>
    </nav>
  );
}

/**
 * Aylara göre hakediş. Grafik görsel yardımdır. Asıl bilgi tablodadır.
 * Bölüm kişinin kartının içindedir. Grafik ve tablo ayrı yüzey almaz. Kutu içinde kutu olmaz.
 */
function Aylar({ aylar, ai }: { aylar: AyCumlesi[]; ai: AiBaglami | undefined }) {
  const { t } = useTranslation();
  // Sunucu en yeni ayı önce verir. Grafik son 12 ayı gösterir, en eski ay solda durur.
  const sirali = useMemo(() => aylar.slice(0, GRAFIK_AY_SAYISI).reverse(), [aylar]);
  const secenek = useMemo(
    () => ({
      xAxis: { type: 'category', data: sirali.map((a) => ay(a.ay)) },
      yAxis: { type: 'value', axisLabel: { formatter: (d: number) => tutar(d) } },
      legend: { show: false },
      tooltip: { trigger: 'axis', valueFormatter: (d: number) => tutar(d) },
      series: [
        { type: 'bar', name: t('ag:agMasaustu.sutunHakedis'), data: sirali.map((a) => a.deger) },
      ],
    }),
    [sirali, t],
  );
  const model: VeriModeli<AyCumlesi> = {
    sutunlar: [
      { anahtar: 'ay', baslik: t('ag:agMasaustu.sutunAy'), deger: (a) => ay(a.ay), birincil: true },
      {
        anahtar: 'hakedis',
        baslik: t('ag:agMasaustu.sutunHakedis'),
        tur: 'tutar',
        deger: (a) => tutar(a.deger),
      },
    ],
    satirlar: aylar,
    satirAnahtari: (a) => a.ay,
  };
  return (
    <>
      <Grafik
        ozet={t('ag:agMasaustu.grafikOzet', { sayi: sirali.length })}
        secenek={secenek}
        yukseklik={320}
        yuzey="yok"
        ai={ai}
      />
      <p className={stiller.ikincil}>{t('ag:agMasaustu.tabloAciklama')}</p>
      {/* Tablo grafikle aynı veriyi gösterir. Bölümün AI düğmesi grafiğin düğmesidir. */}
      <VeriTablosu model={model} baslik={t('ag:ortak.aylarBaslik')} yuzey="yok" ai={ai} />
    </>
  );
}

/**
 * Masaüstünde seçili ağ ortağının paneli. Yalnız çizer.
 * Kişinin bölümünde AI düğmesi ad satırının sağında durur. Aylar bölümünde grafiğin düğmesi vardır.
 */
export function AgOrtagiPaneli({ ekran }: { ekran: AgOrtagiEkrani }) {
  const { t } = useTranslation();
  const aylarKimligi = useId();
  const musterilerKimligi = useId();

  if (ekran.yukleniyor) return <YukleniyorDurumu metin={t('ag:ortak.yukleniyor')} />;
  if (ekran.yetkiYok) return <BosDurum baslik={t('ag:ortak.yetkiYok')} />;
  if (ekran.bulunamadi) return <BosDurum baslik={t('ag:ortak.bulunamadi')} />;
  if (ekran.hata) {
    return <HataDurumu aciklama={t('ag:hata.aciklama')} tekrarDene={ekran.tekrarDene} />;
  }

  return (
    <div className={stiller.govde}>
      <section
        className={stiller.yuzey}
        aria-label={ekran.ad ?? undefined}
        {...aiOznitelikleri('ag-kisisi', ekran.ai)}
      >
        <AiBaslikSatiri ai={ekran.ai} varsayilanEylemler={UCLU_EYLEMLER}>
          <div className={stiller.kimlik}>
            <KisiAvatari
              basHarfler={ekran.basHarfler}
              adGizli={false}
              kendisi={ekran.kendisi}
              boyut="buyuk"
            />
            <div className={stiller.adlar}>
              <h2 className={stiller.ad}>{ekran.ad}</h2>
              <div className={stiller.etiketler}>
                {ekran.seviyeEtiketi ? (
                  <Tag className={stiller.etiket} data-kendisi={ekran.kendisi || undefined}>
                    {ekran.seviyeEtiketi}
                  </Tag>
                ) : null}
                {ekran.turAdi ? <Tag className={stiller.etiket}>{ekran.turAdi}</Tag> : null}
              </div>
            </div>
          </div>
        </AiBaslikSatiri>
        <div className={stiller.cumleler}>
          {ekran.ustMetni ? <p className={stiller.vurgulu}>{ekran.ustMetni}</p> : null}
          {ekran.turMetni ? <p>{ekran.turMetni}</p> : null}
          {ekran.seviyeMetni ? <p>{ekran.seviyeMetni}</p> : null}
        </div>
        {ekran.tutarlar.length > 0 ? (
          <ul className={stiller.tutarlar}>
            {ekran.tutarlar.map((cumle) => (
              <li key={cumle.kalip} className={stiller.tutar}>
                <TutarCumlesi kalip={cumle.kalip} deger={cumle.deger} ai={ekran.tutarAi} />
              </li>
            ))}
          </ul>
        ) : null}
        {ekran.tutarGizliMetni ? <p className={stiller.ikincil}>{ekran.tutarGizliMetni}</p> : null}
      </section>

      {ekran.zincir.length > 0 ? <Yol ekran={ekran} /> : null}

      <section className={stiller.yuzey} aria-labelledby={aylarKimligi}>
        <h3 id={aylarKimligi} className={stiller.bolumBasligi}>
          {t('ag:ortak.aylarBaslik')}
        </h3>
        {ekran.aylarMetni ? (
          <p className={stiller.ikincil}>{ekran.aylarMetni}</p>
        ) : (
          <Aylar aylar={ekran.aylar} ai={ekran.ozetAi} />
        )}
      </section>

      <section className={stiller.yuzey} aria-labelledby={musterilerKimligi}>
        <h3 id={musterilerKimligi} className={stiller.bolumBasligi}>
          {ekran.musterilerBasligi}
        </h3>
        {ekran.musteriMetni ? <p>{ekran.musteriMetni}</p> : null}
        {ekran.musteriler.length > 0 ? (
          <ul className={stiller.musteriler}>
            {ekran.musteriler.map((musteri) => (
              <li key={musteri} className={stiller.musteri}>
                <RightOutlined aria-hidden="true" className={stiller.musteriSimgesi} />
                {musteri}
              </li>
            ))}
          </ul>
        ) : null}
      </section>
    </div>
  );
}
