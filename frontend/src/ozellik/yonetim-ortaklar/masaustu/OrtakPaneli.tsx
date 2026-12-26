import { Link } from '@tanstack/react-router';
import {
  ConfigProvider,
  Descriptions,
  Statistic,
  Table,
  Tag,
  Timeline,
  type TableColumnsType,
} from 'antd';
import { Sekmeler } from '@/katalog/Sekmeler';
import { lazy, Suspense, useMemo, type HTMLAttributes } from 'react';
import { useTranslation } from 'react-i18next';
import { BosDurum } from '@/katalog/BosDurum';
import { DurumEtiketi, type EtiketDurumu } from '@/katalog/DurumEtiketi';
import { Grafik, type GrafikSecenegi } from '@/katalog/Grafik';
import { HataDurumu } from '@/katalog/HataDurumu';
import { EylemSatiri } from '@/katalog/EylemSatiri';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { TutarCumlesi } from '@/katalog/TutarCumlesi';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { SATIR_AI_EYLEMLERI } from '@/katalog/VeriGorunumu/model';
import { aiOznitelikleri, type AiBaglami, UCLU_EYLEMLER } from '@/katalog/ai';
import { AiBaslikSatiri, AiDugmesi } from '@/katalog/AiDugmesi';
import { bolumAi, musteriAi, ortakAi, yalnizBaglam } from '../ai';
import { ay, sayi, tarih, tarihGunu, tutar } from '@/uygulama/bicim';
import type { AyToplami, OrtakAyrintisi as Ayrinti, OrtakMusterisi } from '../sorgular';
import { sekmeOku } from '../useOrtakSekmeleri';
import { useOrtakSayfasi, type AlanDegeri, type OrtakSayfasiModeli } from '../useOrtakSayfasi';
import type { PanelAdresi } from './OrtaklarBolunmus';
import { aiSutunu, BasHarf, Bolum, OrtakDurumRozeti, TABLO_TEMASI } from './parcalar';
import stiller from './masaustu.module.css';

const OdemelerSekmesi = lazy(() => import('./OdemelerSekmesi'));
const KurallarSekmesi = lazy(() => import('./KurallarSekmesi'));

const TUTAR = '{{tutar}}';

const MUSTERI_ETIKETLERI: Record<OrtakMusterisi['durum'], EtiketDurumu> = {
  aktif: 'onayli',
  ayrildi: 'kapandi',
  iade: 'iptal',
};

function AlanDegeriMetni({ deger }: { deger: AlanDegeri }) {
  const { t } = useTranslation();
  switch (deger.tur) {
    case 'metin':
      return <>{deger.metin}</>;
    case 'evetHayir':
      return (
        <>
          {deger.deger ? t('yonetim-ortaklar:ayrinti.evet') : t('yonetim-ortaklar:ayrinti.hayir')}
        </>
      );
    case 'tarih':
      return <time dateTime={deger.deger}>{tarih(deger.deger)}</time>;
    case 'sayi':
      return <>{sayi(deger.deger)}</>;
  }
}

function BaslikKarti({ ayrinti }: { ayrinti: Ayrinti }) {
  const { t } = useTranslation();
  const { ortak } = ayrinti;
  const ai = ortakAi(t, ortak.kod, ortak.ad);
  return (
    <div className={stiller.yuzey}>
      <div className={stiller.baslikSatiri}>
        <BasHarf ad={ortak.ad} buyuk />
        <div className={stiller.baslikGovdesi}>
          <h2 className={stiller.baslik}>{ortak.ad}</h2>
          <p className={stiller.kod}>{ortak.kod}</p>
          <div className={stiller.etiketler}>
            <Tag variant="filled" className={stiller.turEtiketi}>
              {ortak.tur_adi}
            </Tag>
            <OrtakDurumRozeti durum={ortak.durum} />
          </div>
        </div>
        <AiDugmesi ai={ai} yer="baslik" />
      </div>
      <p className={stiller.cumle}>
        {t('yonetim-ortaklar:ayrinti.baslangicCumlesi', {
          ad: ortak.ad,
          tarih: tarihGunu(ortak.baslangic_tarihi),
        })}
      </p>
    </div>
  );
}

/**
 * Sayı sunucudan gelir. Statistic yalnız gösterir, hesap yapmaz.
 * Kartın AI düğmesi başlığın sağında durur. Sayı altta bütün genişliği alır.
 * Kayıt ortağın kendisidir.
 */
function SayiKarti({
  baslik,
  deger,
  cumle,
  ai,
}: {
  baslik: string;
  deger: string;
  cumle: string;
  ai: AiBaglami;
}) {
  const { t } = useTranslation();
  return (
    <li className={stiller.sayi}>
      <AiBaslikSatiri ai={bolumAi(t, ai, baslik)} varsayilanEylemler={UCLU_EYLEMLER}>
        <span className={stiller.sayiBasligi}>{baslik}</span>
      </AiBaslikSatiri>
      <Statistic value={deger} formatter={() => deger} />
      <p className={stiller.ikincilCumle}>{cumle}</p>
    </li>
  );
}

function Sayilar({ ayrinti }: { ayrinti: Ayrinti }) {
  const { t } = useTranslation();
  const musteriSayisi = ayrinti.musteriler.length;
  const aktifSayisi = ayrinti.musteriler.filter((m) => m.durum === 'aktif').length;
  const ai = ortakAi(t, ayrinti.ortak.kod, ayrinti.ortak.ad);
  return (
    <ul className={stiller.sayilar} aria-label={t('yonetim-ortaklar:telefon.sayilarBasligi')}>
      <SayiKarti
        baslik={t('yonetim-ortaklar:liste.sutun.toplam')}
        ai={ai}
        deger={tutar(ayrinti.toplam_hakedis)}
        cumle={t('yonetim-ortaklar:telefon.toplamAciklama', { ad: ayrinti.ortak.ad })}
      />
      <SayiKarti
        baslik={t('yonetim-ortaklar:liste.sutun.buAy')}
        ai={ai}
        deger={tutar(ayrinti.bu_ay_hakedis)}
        cumle={
          ayrinti.bu_ay_hakedis > 0
            ? t('yonetim-ortaklar:telefon.buAyAciklama')
            : t('yonetim-ortaklar:telefon.buAyYok')
        }
      />
      <SayiKarti
        baslik={t('yonetim-ortaklar:telefon.musteriSayisi')}
        ai={ai}
        deger={sayi(musteriSayisi)}
        cumle={t('yonetim-ortaklar:telefon.musteriAciklama', { sayi: musteriSayisi })}
      />
      <SayiKarti
        baslik={t('yonetim-ortaklar:telefon.aktifMusteri')}
        ai={ai}
        deger={sayi(aktifSayisi)}
        cumle={t('yonetim-ortaklar:telefon.aktifAciklama', { sayi: aktifSayisi })}
      />
    </ul>
  );
}

/**
 * Aylık hakediş çubukları. Değerler sunucudan gelir. Eski ay solda durur.
 * Bölümün AI düğmesi bölüm başlığındadır. Grafik kendi düğmesini çizmez.
 */
function AylarGrafigi({ aylar, ad, ai }: { aylar: AyToplami[]; ad: string; ai: AiBaglami }) {
  const { t } = useTranslation();
  const secenek = useMemo<GrafikSecenegi>(() => {
    const sirali = [...aylar].reverse();
    return {
      grid: { left: 8, right: 8, top: 16, bottom: 8, containLabel: true },
      tooltip: { trigger: 'axis', valueFormatter: (d: number) => tutar(d) },
      xAxis: { type: 'category', data: sirali.map((a) => ay(a.ay)) },
      yAxis: { type: 'value', axisLabel: { formatter: (d: number) => sayi(d) } },
      series: [
        {
          type: 'bar',
          name: t('yonetim-ortaklar:masaustu.grafikDizisi'),
          data: sirali.map((a) => a.hakedis),
        },
      ],
    };
  }, [aylar, t]);
  return (
    <Grafik
      ozet={t('yonetim-ortaklar:masaustu.grafikOzeti', { ad, sayi: aylar.length })}
      secenek={secenek}
      yukseklik={320}
      yuzey="yok"
      ai={ai}
      aiDugmesi={false}
    />
  );
}

function OzetSekmesi({
  model,
  ayrinti,
  aylariDegistir,
}: {
  model: OrtakSayfasiModeli;
  ayrinti: Ayrinti;
  aylariDegistir: () => void;
}) {
  const { t } = useTranslation();
  const { ortak } = ayrinti;
  const ortakBaglami = ortakAi(t, ortak.kod, ortak.ad);
  const bolum = (baslik: string) => ({ baslik, ai: bolumAi(t, ortakBaglami, baslik) });
  const bilgiler = [
    { key: 'tur', label: t('yonetim-ortaklar:ayrinti.tur'), children: ortak.tur_adi },
    {
      key: 'vergi',
      label: t('yonetim-ortaklar:ayrinti.vergiProfili'),
      children: model.vergiProfili,
    },
    { key: 'eposta', label: t('yonetim-ortaklar:ayrinti.eposta'), children: ortak.eposta },
    ...model.alanlar.map((alan) => ({
      key: alan.anahtar,
      label: alan.etiket,
      children: <AlanDegeriMetni deger={alan.deger} />,
    })),
  ];

  return (
    <div className={stiller.bolum}>
      <div className={stiller.ikiSutun}>
        <Bolum {...bolum(t('yonetim-ortaklar:ayrinti.performansBasligi'))} duzey={3}>
          {ayrinti.performans.length > 0 ? (
            <ul className={`${stiller.yuzey} ${stiller.cumleler}`}>
              {ayrinti.performans.map((cumle) => (
                <li key={cumle} className={stiller.cumle}>
                  {cumle}
                </li>
              ))}
            </ul>
          ) : (
            <p className={stiller.ikincilCumle}>{t('yonetim-ortaklar:ayrinti.performansBos')}</p>
          )}
        </Bolum>
        <Bolum {...bolum(t('yonetim-ortaklar:ayrinti.bilgiBasligi'))} duzey={3}>
          <div className={stiller.yuzey}>
            <Descriptions
              className={stiller.bilgiler}
              column={1}
              layout="vertical"
              colon={false}
              items={bilgiler}
            />
          </div>
        </Bolum>
      </div>

      <Bolum {...bolum(t('yonetim-ortaklar:ayrinti.aylarBasligi'))} duzey={3}>
        {model.toplamAySayisi === 0 ? (
          <p className={stiller.ikincilCumle}>{t('yonetim-ortaklar:ayrinti.aylarBos')}</p>
        ) : (
          <div className={stiller.yuzey}>
            {model.dahaFazlaAyVar ? (
              <p className={stiller.ikincilCumle}>
                {model.butunAylar
                  ? t('yonetim-ortaklar:ayrinti.butunAylarCumlesi', { sayi: model.toplamAySayisi })
                  : t('yonetim-ortaklar:ayrinti.sonAylarCumlesi', {
                      sayi: model.gorunenAylar.length,
                      toplam: model.toplamAySayisi,
                    })}
              </p>
            ) : null}
            {/* Grafik ve altındaki tutarlar yalnız bağlamdır. Düğme bölüm başlığındadır. */}
            <AylarGrafigi
              aylar={model.gorunenAylar}
              ad={ortak.ad}
              ai={bolumAi(t, ortakBaglami, t('yonetim-ortaklar:ayrinti.aylarBasligi'))}
            />
            <Timeline
              items={model.gorunenAylar.map((a) => ({
                key: a.ay,
                content: (
                  <TutarCumlesi
                    deger={a.hakedis}
                    vurgu={false}
                    kalip={t('yonetim-ortaklar:ayrinti.aySatiri', { ay: ay(a.ay), tutar: TUTAR })}
                    ai={yalnizBaglam(ortakBaglami)}
                  />
                ),
              }))}
            />
            {model.dahaFazlaAyVar ? (
              <EylemSatiri>
                <IkincilDugme onClick={aylariDegistir}>
                  {model.butunAylar
                    ? t('yonetim-ortaklar:ayrinti.sonAylariGorun')
                    : t('yonetim-ortaklar:ayrinti.butunAylariGorun')}
                </IkincilDugme>
              </EylemSatiri>
            ) : null}
          </div>
        )}
      </Bolum>
    </div>
  );
}

function MusterilerSekmesi({ musteriler }: { musteriler: OrtakMusterisi[] }) {
  const { t } = useTranslation();
  if (musteriler.length === 0) {
    return <BosDurum baslik={t('yonetim-ortaklar:ayrinti.musterilerBos')} />;
  }
  const durumMetinleri: Record<OrtakMusterisi['durum'], string> = {
    aktif: t('yonetim-ortaklar:ayrinti.musteriDurumu.aktif'),
    ayrildi: t('yonetim-ortaklar:ayrinti.musteriDurumu.ayrildi'),
    iade: t('yonetim-ortaklar:ayrinti.musteriDurumu.iade'),
  };
  const sutunlar: TableColumnsType<OrtakMusterisi> = [
    {
      key: 'ad',
      title: t('yonetim-ortaklar:masaustu.musteriSutun.ad'),
      render: (_: unknown, m) => (
        <Link to={`/musteriler/${m.kod}`} className={stiller.baglanti}>
          {m.ad}
        </Link>
      ),
    },
    {
      key: 'katki',
      title: t('yonetim-ortaklar:masaustu.musteriSutun.katki'),
      render: (_: unknown, m) => (
        <span className={stiller.etiketler}>
          <Tag variant="filled" className={stiller.turEtiketi}>
            {m.katki === 'tanistir'
              ? t('yonetim-ortaklar:ayrinti.katki.tanistir')
              : t('yonetim-ortaklar:ayrinti.katki.kapatir')}
          </Tag>
        </span>
      ),
    },
    {
      key: 'durum',
      title: t('yonetim-ortaklar:masaustu.musteriSutun.durum'),
      render: (_: unknown, m) => (
        <DurumEtiketi
          durum={MUSTERI_ETIKETLERI[m.durum]}
          metin={durumMetinleri[m.durum]}
          ai={yalnizBaglam(musteriAi(t, m.kod, m.ad))}
        />
      ),
    },
    {
      key: 'satis',
      title: t('yonetim-ortaklar:masaustu.musteriSutun.satis'),
      render: (_: unknown, m) =>
        m.satis_tarihi ? (
          <time dateTime={m.satis_tarihi} className={stiller.tutarHucresi}>
            {tarih(m.satis_tarihi)}
          </time>
        ) : (
          t('yonetim-ortaklar:masaustu.satisYok')
        ),
    },
    {
      key: 'hakedis',
      title: t('yonetim-ortaklar:masaustu.musteriSutun.hakedis'),
      align: 'right',
      render: (_: unknown, m) => (
        <span className={stiller.tutarHucresi}>{tutar(m.toplam_hakedis)}</span>
      ),
    },
    aiSutunu<OrtakMusterisi>(t('yonetim-ortaklar:masaustu.aiSutunu'), (m) =>
      musteriAi(t, m.kod, m.ad),
    ),
  ];
  return (
    <Bolum baslik={t('yonetim-ortaklar:ayrinti.musterilerBasligi')} duzey={3}>
      <p className={stiller.cumle}>
        {t('yonetim-ortaklar:ayrinti.musterilerSayi', { sayi: musteriler.length })}
      </p>
      <div
        className={stiller.tabloBolgesi}
        role="region"
        aria-label={t('liste:veri.tabloBolgesi', {
          baslik: t('yonetim-ortaklar:ayrinti.musterilerBasligi'),
        })}
        tabIndex={0}
      >
        <ConfigProvider theme={TABLO_TEMASI}>
          <Table<OrtakMusterisi>
            className={stiller.tablo}
            columns={sutunlar}
            dataSource={musteriler}
            rowKey={(m) => m.kod}
            pagination={false}
            tableLayout="auto"
            onRow={(m) =>
              aiOznitelikleri(
                'veri-tablosu-satiri',
                musteriAi(t, m.kod, m.ad),
                SATIR_AI_EYLEMLERI,
              ) as HTMLAttributes<HTMLTableRowElement>
            }
          />
        </ConfigProvider>
      </div>
    </Bolum>
  );
}

/**
 * Bölünmüş görünümün sağ paneli. Seçili ortağın kartlarını ve sekmelerini gösterir.
 * Ödemeler ve Kurallar sekmeleri ilk açılınca yüklenir.
 */
export default function OrtakPaneli({
  kod,
  adres,
  adresiDegistir,
}: {
  kod: string;
  adres: PanelAdresi;
  adresiDegistir: (yeni: PanelAdresi) => void;
}) {
  const { t } = useTranslation();
  const model = useOrtakSayfasi(kod, adres.butunAylar, (butun) =>
    adresiDegistir({ ...adres, butunAylar: butun }),
  );
  const { ayrinti } = model;

  if (model.durum === 'yukleniyor') return <YukleniyorDurumu />;
  if (model.durum === 'yasak') {
    return (
      <HataDurumu baslik={t('yonetim-ortaklar:hata.yasakBaslik')} aciklama={model.hataMesaji} />
    );
  }
  if (model.durum === 'bulunamadi') {
    return (
      <div className={stiller.yuzey}>
        <BosDurum
          yuzey="yok"
          baslik={t('yonetim-ortaklar:hata.bulunamadiBaslik')}
          aciklama={t('yonetim-ortaklar:hata.bulunamadiAciklama')}
        />
      </div>
    );
  }
  if (model.durum === 'hata' || !ayrinti) {
    return <HataDurumu aciklama={model.hataMesaji} tekrarDene={model.tekrarDene} />;
  }

  const { ortak } = ayrinti;
  const bekleme = <YukleniyorDurumu />;
  return (
    <section
      className={stiller.panel}
      aria-label={t('yonetim-ortaklar:masaustu.panelBasligi', { ad: ortak.ad })}
    >
      <BaslikKarti ayrinti={ayrinti} />
      <Sayilar ayrinti={ayrinti} />
      <Sekmeler
        className={stiller.sekmeler}
        activeKey={adres.sekme}
        onChange={(anahtar) => adresiDegistir({ ...adres, sekme: sekmeOku(anahtar) })}
        items={[
          {
            key: 'ozet',
            label: t('yonetim-ortaklar:telefon.sekme.ozet'),
            children: (
              <OzetSekmesi
                model={model}
                ayrinti={ayrinti}
                aylariDegistir={() => adresiDegistir({ ...adres, butunAylar: !adres.butunAylar })}
              />
            ),
          },
          {
            key: 'musteriler',
            label: t('yonetim-ortaklar:telefon.sekme.musteriler'),
            children: <MusterilerSekmesi musteriler={ayrinti.musteriler} />,
          },
          {
            key: 'odemeler',
            label: t('yonetim-ortaklar:telefon.sekme.odemeler'),
            children: (
              <Suspense fallback={bekleme}>
                <OdemelerSekmesi kod={ortak.kod} ad={ortak.ad} />
              </Suspense>
            ),
          },
          {
            key: 'kurallar',
            label: t('yonetim-ortaklar:telefon.sekme.kurallar'),
            children: (
              <Suspense fallback={bekleme}>
                <KurallarSekmesi tur={ortak.tur} />
              </Suspense>
            ),
          },
        ]}
      />
    </section>
  );
}
