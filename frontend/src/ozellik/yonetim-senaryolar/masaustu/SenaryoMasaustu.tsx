import { ArrowDownOutlined, ArrowUpOutlined, MinusOutlined } from '@ant-design/icons';
import { Statistic, Tag } from 'antd';
import { Sekmeler } from '@/katalog/Sekmeler';
import { Link, useNavigate, useParams, useSearch } from '@tanstack/react-router';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { AnaDugme } from '@/katalog/AnaDugme';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { CevapBolumu } from '@/katalog/CevapBolumu';
import { Grafik, type GrafikSecenegi } from '@/katalog/Grafik';
import { HataDurumu } from '@/katalog/HataDurumu';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { SayfaBasligi } from '@/katalog/SayfaBasligi';
import { TutarCumlesi } from '@/katalog/TutarCumlesi';
import type { VeriModeli } from '@/katalog/VeriGorunumu/model';
import { VeriTablosu } from '@/katalog/VeriTablosu';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { ay, tutar } from '@/uygulama/bicim';
import type { SenaryoAyi, SenaryoSatiri } from '../sorgular';
import {
  useSenaryoSayfasi,
  type FarkYonu,
  type SenaryoGorunumu,
  type TurSatiri,
} from '../useSenaryoSayfasi';
import { UCLU_EYLEMLER, type AiBaglami } from '@/katalog/ai';
import { AiBaslikSatiri } from '@/katalog/AiDugmesi';
import { bolumAi, senaryoAi, yalnizBaglam } from '../ai';
import stiller from './masaustu.module.css';

type Hazir = Extract<SenaryoGorunumu, { durum: 'hazir' }>;

/** Alt sekme. Adreste `?ayrinti=` ile durur. */
type Ayrinti = 'aylar' | 'ortaklar';

/**
 * Bir senaryonun masaüstü görünümü.
 * Şimdiki kural ve taslak iki sütunda yan yana durur. Fark grafiği altta geniş çizilir.
 */
export default function SenaryoMasaustu({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  const parametreler: { no?: unknown } = useParams({ strict: false });
  const arama: { aylar?: unknown; ayrinti?: unknown } = useSearch({ strict: false });
  const no = typeof parametreler.no === 'string' ? parametreler.no.trim() : '';
  const g = useSenaryoSayfasi({ no, tumAylar: arama.aylar === 'hepsi' });
  const ayrinti: Ayrinti = arama.ayrinti === 'ortaklar' ? 'ortaklar' : 'aylar';

  return (
    <div className={stiller.sayfa}>
      <SayfaBasligi
        ust={
          <Link to="/yonetim/senaryolar" className={stiller.baglanti}>
            {t('yonetim-senaryolar:sonuc.listeyeDonun')}
          </Link>
        }
        baslik={t(`yonetim-senaryolar:rotalar.${adresKimligi}.baslik`)}
        aciklama={t(`yonetim-senaryolar:rotalar.${adresKimligi}.soru`)}
      />
      {g.durum === 'yukleniyor' ? <YukleniyorDurumu /> : null}
      {g.durum === 'yasak' ? (
        <HataDurumu baslik={t('yonetim-senaryolar:hata.yasakBaslik')} aciklama={g.mesaj} />
      ) : null}
      {g.durum === 'bulunamadi' ? (
        <HataDurumu
          baslik={t('yonetim-senaryolar:hata.bulunamadiBaslik')}
          aciklama={t('yonetim-senaryolar:hata.bulunamadiAciklama')}
        />
      ) : null}
      {g.durum === 'hata' ? <HataDurumu tekrarDene={g.tekrarDene} /> : null}
      {g.durum === 'hazir' ? <Sonuc g={g} ayrinti={ayrinti} /> : null}
    </div>
  );
}

/**
 * Bölüm ya da kart başlığı. Başlık satırının sağında bölümün AI düğmesi durur.
 * Kayıt senaryonun kendisidir. Konu bölümün adını da söyler.
 */
function AiBaslik({
  kimlik,
  baslik,
  ai,
  sinif,
}: {
  kimlik: string;
  baslik: string;
  ai: AiBaglami;
  sinif: string | undefined;
}) {
  const { t } = useTranslation();
  return (
    <AiBaslikSatiri ai={bolumAi(t, ai, baslik)} varsayilanEylemler={UCLU_EYLEMLER}>
      <h2 id={kimlik} className={sinif}>
        {baslik}
      </h2>
    </AiBaslikSatiri>
  );
}

function Sonuc({ g, ayrinti }: { g: Hazir; ayrinti: Ayrinti }) {
  const { t } = useTranslation();
  const s = g.senaryo;
  return (
    <>
      <section className={stiller.kart} aria-labelledby="senaryo-basligi">
        <AiBaslikSatiri ai={senaryoAi(t, s.no, s.baslik)} varsayilanEylemler={UCLU_EYLEMLER}>
          <h2 id="senaryo-basligi" className={stiller.kartBasligi}>
            {s.baslik}
          </h2>
        </AiBaslikSatiri>
        <p className={stiller.metin}>
          {t('yonetim-senaryolar:sonuc.donem', {
            baslangic: g.donem.baslangic,
            bitis: g.donem.bitis,
          })}
        </p>
        <p className={stiller.ikincilMetin}>{s.aciklama}</p>
      </section>
      {g.sonucHazir ? <Bulgular g={g} ayrinti={ayrinti} /> : <Bekleyen durum={s.durum} />}
    </>
  );
}

function Bekleyen({ durum }: { durum: Hazir['senaryo']['durum'] }) {
  const { t } = useTranslation();
  const metin =
    durum === 'sirada'
      ? t('yonetim-senaryolar:sonuc.siradaMetni')
      : durum === 'calisiyor'
        ? t('yonetim-senaryolar:sonuc.calisiyorMetni')
        : t('yonetim-senaryolar:sonuc.hataMetni');
  return <BilgiKutusu>{metin}</BilgiKutusu>;
}

function Bulgular({ g, ayrinti }: { g: Hazir; ayrinti: Ayrinti }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const s = g.senaryo;
  const taslak = g.taslakAdresi;
  const ai = senaryoAi(t, s.no, s.baslik);

  return (
    <>
      <div className={stiller.ikiSutun}>
        <CevapBolumu
          baslik={t('yonetim-senaryolar:sonuc.cevapBasligi')}
          ai={bolumAi(t, ai, t('yonetim-senaryolar:sonuc.cevapBasligi'))}
        >
          <p>{s.ozet_cumlesi}</p>
          <p>
            {g.toplamYonu === 'ayni' ? (
              t('yonetim-senaryolar:sonuc.farkAyni')
            ) : (
              <TutarCumlesi
                deger={Math.abs(s.toplam.fark)}
                kalip={
                  g.toplamYonu === 'az'
                    ? t('yonetim-senaryolar:sonuc.farkAz')
                    : t('yonetim-senaryolar:sonuc.farkFazla')
                }
              />
            )}
          </p>
        </CevapBolumu>
        <section className={stiller.kart} aria-labelledby="senaryo-sayilar">
          <AiBaslik
            kimlik="senaryo-sayilar"
            baslik={t('yonetim-senaryolar:masaustu.sayilarBasligi')}
            ai={ai}
            sinif={stiller.kartBasligi}
          />
          <div className={stiller.sayilar}>
            <Statistic
              className={stiller.sayi}
              title={t('yonetim-senaryolar:telefon.gorunum.simdiki')}
              value={tutar(s.toplam.eski_tutar)}
            />
            <Statistic
              className={stiller.sayi}
              title={t('yonetim-senaryolar:telefon.gorunum.taslak')}
              value={tutar(s.toplam.yeni_tutar)}
            />
            <Statistic
              className={stiller.sayi}
              title={t('yonetim-senaryolar:telefon.gorunum.fark')}
              value={tutar(s.toplam.fark)}
              prefix={<YonIkonu yon={g.toplamYonu} />}
            />
          </div>
          <p className={stiller.ikincilMetin}>{t('yonetim-senaryolar:masaustu.sayilarAciklama')}</p>
          {taslak ? (
            <div className={stiller.eylem}>
              <p className={stiller.ikincilMetin}>
                {t('yonetim-senaryolar:sonuc.taslakAciklamasi')}
              </p>
              <AnaDugme
                onClick={() =>
                  void navigate({
                    to: '/yonetim/turler/$tur/kurallar/$surum',
                    params: { tur: taslak.tur, surum: taslak.surum },
                  })
                }
              >
                {t('yonetim-senaryolar:sonuc.taslagaDonun')}
              </AnaDugme>
            </div>
          ) : null}
        </section>
      </div>

      {s.notlar.length > 0 ? (
        <section className={stiller.bolum} aria-label={t('yonetim-senaryolar:notlar.baslik')}>
          {s.notlar.map((not) => (
            <BilgiKutusu key={not}>{not}</BilgiKutusu>
          ))}
        </section>
      ) : null}

      <YanYana g={g} />

      <div className={stiller.genisVeYan}>
        <FarkGrafigi satirlar={g.turSatirlari} ai={ai} />
        <Degisiklikler g={g} />
      </div>

      <AyrintiSekmeleri g={g} ayrinti={ayrinti} />
    </>
  );
}

function YonIkonu({ yon }: { yon: FarkYonu }) {
  if (yon === 'fazla') return <ArrowUpOutlined aria-hidden />;
  if (yon === 'az') return <ArrowDownOutlined aria-hidden />;
  return <MinusOutlined aria-hidden />;
}

/** Farkın yönünü ok ve sözle söyleyen etiket. Renk tek başına anlam taşımaz. */
function YonEtiketi({ yon }: { yon: FarkYonu }) {
  const { t } = useTranslation();
  const soz =
    yon === 'fazla'
      ? t('yonetim-senaryolar:telefon.yon.fazla')
      : yon === 'az'
        ? t('yonetim-senaryolar:telefon.yon.az')
        : t('yonetim-senaryolar:telefon.yon.ayni');
  return (
    <Tag className={stiller.etiket} data-yon={yon} variant="filled" icon={<YonIkonu yon={yon} />}>
      {soz}
    </Tag>
  );
}

function farkCumlesi(t: (k: string) => string, satir: TurSatiri) {
  if (satir.yon === 'ayni') return t('yonetim-senaryolar:telefon.tur.ayni');
  return (
    <TutarCumlesi
      deger={Math.abs(satir.fark)}
      kalip={
        satir.yon === 'fazla'
          ? t('yonetim-senaryolar:telefon.tur.fazla')
          : t('yonetim-senaryolar:telefon.tur.az')
      }
    />
  );
}

/**
 * Şimdiki kural ve taslak iki gerçek sütundur.
 * Aynı türün satırı iki sütunda aynı yüksekliktedir. Göz satırı yana doğru izler.
 */
function YanYana({ g }: { g: Hazir }) {
  const { t } = useTranslation();
  const s = g.senaryo;
  const kayit = senaryoAi(t, s.no, s.baslik);
  // Hücrelerin kendi kaydı yoktur. Bölümün AI düğmesi senaryoyu açar.
  const ai = yalnizBaglam(kayit);
  return (
    <section className={stiller.bolum} aria-labelledby="senaryo-yan-yana">
      <div className={stiller.bolumUst}>
        <AiBaslik
          kimlik="senaryo-yan-yana"
          baslik={t('yonetim-senaryolar:masaustu.yanYanaBasligi')}
          ai={kayit}
          sinif={stiller.bolumBasligi}
        />
        <p className={stiller.ikincilMetin}>{t('yonetim-senaryolar:masaustu.yanYanaAciklama')}</p>
      </div>
      <div className={stiller.karsilastirma}>
        <div className={stiller.sutunBasi}>
          <h3 className={stiller.kartBasligi}>{t('yonetim-senaryolar:telefon.gorunum.simdiki')}</h3>
          <p className={stiller.metin}>{s.eski_kural}</p>
        </div>
        <div className={stiller.sutunBasi} data-taraf="taslak">
          <h3 className={stiller.kartBasligi}>{t('yonetim-senaryolar:kurallar.taslak')}</h3>
          <p className={stiller.metin}>{s.yeni_kural}</p>
        </div>

        {g.turSatirlari.map((satir) => (
          <TurCifti key={satir.anahtar} satir={satir} ai={ai} />
        ))}

        <div className={stiller.hucre} data-son>
          <h4 className={stiller.altBaslik}>{t('yonetim-senaryolar:telefon.sirketBasligi')}</h4>
          <p className={stiller.tutar}>{tutar(s.sirket_toplami.eski_tutar)}</p>
          <p className={stiller.ikincilMetin}>
            <TutarCumlesi
              deger={s.sirket_toplami.eski_tutar}
              kalip={t('yonetim-senaryolar:sonuc.eskiToplam')}
              ai={ai}
            />
          </p>
        </div>
        <div className={stiller.hucre} data-taraf="taslak" data-son>
          <div className={stiller.kartUst}>
            <h4 className={stiller.altBaslik}>{t('yonetim-senaryolar:telefon.sirketBasligi')}</h4>
            <YonEtiketi yon={g.sirketYonu} />
          </div>
          <p className={stiller.tutar}>{tutar(s.sirket_toplami.yeni_tutar)}</p>
          <p className={stiller.ikincilMetin}>
            {g.sirketYonu === 'ayni'
              ? t('yonetim-senaryolar:turler.sirketDegismez', {
                  eski: tutar(s.sirket_toplami.eski_tutar),
                })
              : t('yonetim-senaryolar:turler.sirketDegisir', {
                  eski: tutar(s.sirket_toplami.eski_tutar),
                  yeni: tutar(s.sirket_toplami.yeni_tutar),
                })}
          </p>
        </div>
      </div>
    </section>
  );
}

function TurCifti({ satir, ai }: { satir: TurSatiri; ai: AiBaglami }) {
  const { t } = useTranslation();
  return (
    <>
      <div className={stiller.hucre}>
        <h4 className={stiller.altBaslik}>{satir.etiket}</h4>
        <p className={stiller.tutar}>{tutar(satir.eski)}</p>
        <p className={stiller.ikincilMetin}>
          <TutarCumlesi
            deger={satir.eski}
            kalip={t('yonetim-senaryolar:telefon.tur.simdiki')}
            ai={ai}
          />
        </p>
      </div>
      <div className={stiller.hucre} data-taraf="taslak">
        <div className={stiller.kartUst}>
          <h4 className={stiller.altBaslik}>{satir.etiket}</h4>
          <YonEtiketi yon={satir.yon} />
        </div>
        <p className={stiller.tutar}>{tutar(satir.yeni)}</p>
        <p className={stiller.ikincilMetin}>{farkCumlesi(t, satir)}</p>
      </div>
    </>
  );
}

function FarkGrafigi({ satirlar, ai }: { satirlar: TurSatiri[]; ai: AiBaglami }) {
  const { t } = useTranslation();
  const secenek = useMemo<GrafikSecenegi>(
    () => ({
      grid: { left: 16, right: 32, top: 16, bottom: 16, containLabel: true },
      legend: { show: false },
      xAxis: {
        type: 'value',
        splitNumber: 4,
        axisLabel: {
          fontSize: 14,
          hideOverlap: true,
          formatter: (deger: number) => tutar(deger),
        },
      },
      yAxis: {
        type: 'category',
        inverse: true,
        data: satirlar.map((s) => s.etiket),
        axisLabel: { width: 180, overflow: 'break', fontSize: 14, lineHeight: 18 },
      },
      tooltip: {
        trigger: 'axis',
        valueFormatter: (deger: unknown) => (typeof deger === 'number' ? tutar(deger) : ''),
      },
      series: [
        {
          type: 'bar',
          name: t('yonetim-senaryolar:telefon.grafik.seri'),
          data: satirlar.map((s) => s.fark),
          barMaxWidth: 28,
        },
      ],
    }),
    [satirlar, t],
  );
  const yukseklik = Math.min(400, Math.max(320, satirlar.length * 64));
  // Kartın AI düğmesi başlık satırındadır. Grafik kendi düğmesini çizmez.
  return (
    <section className={stiller.kart} aria-labelledby="senaryo-grafik">
      <AiBaslik
        kimlik="senaryo-grafik"
        baslik={t('yonetim-senaryolar:telefon.grafik.baslik')}
        ai={ai}
        sinif={stiller.kartBasligi}
      />
      <Grafik
        ozet={t('yonetim-senaryolar:telefon.grafik.ozet')}
        secenek={secenek}
        yukseklik={yukseklik}
        yuzey="yok"
        ai={bolumAi(t, ai, t('yonetim-senaryolar:telefon.grafik.baslik'))}
        aiDugmesi={false}
      />
    </section>
  );
}

function Degisiklikler({ g }: { g: Hazir }) {
  const { t } = useTranslation();
  return (
    <section className={stiller.kart} aria-labelledby="senaryo-degisiklikler">
      <AiBaslik
        kimlik="senaryo-degisiklikler"
        baslik={t('yonetim-senaryolar:degisiklikler.baslik')}
        ai={senaryoAi(t, g.senaryo.no, g.senaryo.baslik)}
        sinif={stiller.kartBasligi}
      />
      {g.degisiklikler.length === 0 ? (
        <p className={stiller.metin}>{t('yonetim-senaryolar:degisiklikler.bos')}</p>
      ) : (
        <ol className={stiller.numaraliListe}>
          {g.degisiklikler.map((d) => (
            <li key={d.anahtar} className={stiller.satir}>
              <div className={stiller.kartUst}>
                <span className={`${stiller.altBaslik} ${stiller.siraNo}`}>{d.etiket}</span>
                <YonEtiketi yon={d.yon} />
              </div>
              <p className={stiller.metin}>
                {d.yon === 'fazla'
                  ? t('yonetim-senaryolar:degisiklikler.fazla', {
                      etiket: d.etiket,
                      tutar: tutar(d.miktar),
                    })
                  : t('yonetim-senaryolar:degisiklikler.az', {
                      etiket: d.etiket,
                      tutar: tutar(d.miktar),
                    })}
              </p>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function AyrintiSekmeleri({ g, ayrinti }: { g: Hazir; ayrinti: Ayrinti }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const s = g.senaryo;

  const ayModeli = useMemo<VeriModeli<SenaryoAyi>>(
    () => ({
      satirlar: g.aylar,
      satirAnahtari: (a) => a.ay,
      sutunlar: [
        { anahtar: 'ay', baslik: t('yonetim-senaryolar:aylar.sutunAy'), deger: (a) => ay(a.ay) },
        {
          anahtar: 'eski',
          baslik: t('yonetim-senaryolar:aylar.sutunEski'),
          tur: 'tutar',
          deger: (a) => tutar(a.eski_tutar),
        },
        {
          anahtar: 'taslak',
          baslik: t('yonetim-senaryolar:aylar.sutunTaslak'),
          tur: 'tutar',
          deger: (a) => tutar(a.yeni_tutar),
        },
        {
          anahtar: 'fark',
          baslik: t('yonetim-senaryolar:aylar.sutunFark'),
          tur: 'tutar',
          deger: (a) => tutar(a.fark),
        },
      ],
    }),
    [g.aylar, t],
  );

  const ortakModeli = useMemo<VeriModeli<SenaryoSatiri>>(
    () => ({
      satirlar: s.satirlar,
      satirAnahtari: (o) => o.kod ?? o.etiket,
      sutunlar: [
        {
          anahtar: 'ortak',
          baslik: t('yonetim-senaryolar:ortaklar.sutunOrtak'),
          enAzGenislik: 14,
          deger: (o) => o.etiket,
        },
        {
          anahtar: 'eski',
          baslik: t('yonetim-senaryolar:ortaklar.sutunEski'),
          tur: 'tutar',
          deger: (o) => tutar(o.eski_tutar),
        },
        {
          anahtar: 'taslak',
          baslik: t('yonetim-senaryolar:ortaklar.sutunTaslak'),
          tur: 'tutar',
          deger: (o) => tutar(o.yeni_tutar),
        },
        {
          anahtar: 'fark',
          baslik: t('yonetim-senaryolar:ortaklar.sutunFark'),
          tur: 'tutar',
          deger: (o) => tutar(o.fark),
        },
      ],
    }),
    [s.satirlar, t],
  );

  const aylar = (
    <div className={stiller.bolum}>
      <p className={stiller.ikincilMetin}>
        {g.tumAylarGorunur
          ? t('yonetim-senaryolar:aylar.hepsi')
          : t('yonetim-senaryolar:aylar.sonOnIki')}
      </p>
      <VeriTablosu
        model={ayModeli}
        baslik={t('yonetim-senaryolar:aylar.baslik')}
        yuzey="yok"
        ai={senaryoAi(t, s.no, s.baslik)}
      />
      {g.ayDugmesiGorunur ? (
        <div>
          <IkincilDugme
            onClick={() =>
              void navigate({
                to: '.',
                search: (onceki: Record<string, unknown>) => ({ ...onceki, aylar: 'hepsi' }),
              })
            }
          >
            {t('yonetim-senaryolar:aylar.butunAylariGorun')}
          </IkincilDugme>
        </div>
      ) : null}
    </div>
  );

  const ortaklar = (
    <VeriTablosu
      model={ortakModeli}
      baslik={t('yonetim-senaryolar:ortaklar.baslik')}
      yuzey="yok"
      ai={senaryoAi(t, s.no, s.baslik)}
    />
  );

  return (
    <section className={stiller.bolum} aria-labelledby="senaryo-ayrinti">
      <AiBaslik
        kimlik="senaryo-ayrinti"
        baslik={t('yonetim-senaryolar:telefon.ayrintiBasligi')}
        ai={senaryoAi(t, s.no, s.baslik)}
        sinif={stiller.bolumBasligi}
      />
      <Sekmeler
        className={stiller.sekmeler}
        activeKey={ayrinti}
        onChange={(anahtar) =>
          void navigate({
            to: '.',
            replace: true,
            search: (onceki: Record<string, unknown>) => ({
              ...onceki,
              ayrinti: anahtar === 'ortaklar' ? 'ortaklar' : 'aylar',
            }),
          })
        }
        items={[
          { key: 'aylar', label: t('yonetim-senaryolar:aylar.baslik'), children: aylar },
          { key: 'ortaklar', label: t('yonetim-senaryolar:ortaklar.baslik'), children: ortaklar },
        ]}
      />
    </section>
  );
}
