import { ArrowDownOutlined, ArrowUpOutlined, MinusOutlined } from '@ant-design/icons';
import { Collapse, Tag } from 'antd';
import { SekmeGrubu } from '@/katalog/SekmeGrubu';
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
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { ay, tutar } from '@/uygulama/bicim';
import type { SenaryoSatiri } from '../sorgular';
import {
  useSenaryoSayfasi,
  type FarkYonu,
  type SenaryoGorunumu,
  type TurSatiri,
} from '../useSenaryoSayfasi';
import { SATIR_AI_EYLEMLERI } from '@/katalog/VeriGorunumu/model';
import { aiOznitelikleri, UCLU_EYLEMLER, type AiBaglami } from '@/katalog/ai';
import { AiBaslikSatiri } from '@/katalog/AiDugmesi';
import { bolumAi, senaryoAi, yalnizBaglam } from '../ai';
import stiller from './telefon.module.css';

type Hazir = Extract<SenaryoGorunumu, { durum: 'hazir' }>;

/** Türler bölümünün üç görünümü. Adreste `?gorunum=` ile durur. */
export type KarsilastirmaGorunumu = 'simdiki' | 'taslak' | 'fark';

const GORUNUMLER: readonly KarsilastirmaGorunumu[] = ['simdiki', 'taslak', 'fark'];

function gorunumOku(deger: unknown): KarsilastirmaGorunumu {
  return GORUNUMLER.find((g) => g === deger) ?? 'fark';
}

/** Bir senaryonun telefon görünümü. Şimdiki kuralı taslakla karşılaştırır. */
export default function SenaryoTelefon({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  const parametreler: { no?: unknown } = useParams({ strict: false });
  const arama: { aylar?: unknown; gorunum?: unknown } = useSearch({ strict: false });
  const no = typeof parametreler.no === 'string' ? parametreler.no.trim() : '';
  const g = useSenaryoSayfasi({ no, tumAylar: arama.aylar === 'hepsi' });

  return (
    <div className={stiller.sayfa}>
      <SayfaBasligi
        ust={
          <Link to="/yonetim/senaryolar" className={stiller.geriBaglantisi}>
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
      {g.durum === 'hazir' ? <Sonuc g={g} gorunum={gorunumOku(arama.gorunum)} /> : null}
    </div>
  );
}

/** Bölüm başlığı. Başlık satırının sağında bölümün AI düğmesi durur. */
function BolumBasligi({ kimlik, baslik, ai }: { kimlik: string; baslik: string; ai: AiBaglami }) {
  const { t } = useTranslation();
  return (
    <AiBaslikSatiri ai={bolumAi(t, ai, baslik)} varsayilanEylemler={UCLU_EYLEMLER}>
      <h2 id={kimlik} className={stiller.bolumBasligi}>
        {baslik}
      </h2>
    </AiBaslikSatiri>
  );
}

function Sonuc({ g, gorunum }: { g: Hazir; gorunum: KarsilastirmaGorunumu }) {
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

      {g.sonucHazir ? <Bulgular g={g} gorunum={gorunum} /> : <Bekleyen durum={s.durum} />}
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

function Bulgular({ g, gorunum }: { g: Hazir; gorunum: KarsilastirmaGorunumu }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const s = g.senaryo;
  const taslak = g.taslakAdresi;
  const ai = senaryoAi(t, s.no, s.baslik);

  return (
    <>
      <CevapBolumu
        baslik={t('yonetim-senaryolar:sonuc.cevapBasligi')}
        ai={bolumAi(t, ai, t('yonetim-senaryolar:sonuc.cevapBasligi'))}
      >
        <p>{s.ozet_cumlesi}</p>
        <p>
          <TutarCumlesi
            deger={s.toplam.eski_tutar}
            kalip={t('yonetim-senaryolar:sonuc.eskiToplam')}
          />
        </p>
        <p>
          <TutarCumlesi
            deger={s.toplam.yeni_tutar}
            kalip={t('yonetim-senaryolar:sonuc.taslakToplam')}
          />
        </p>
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

      {taslak ? (
        <div className={stiller.eylem}>
          <p className={stiller.ikincilMetin}>{t('yonetim-senaryolar:sonuc.taslakAciklamasi')}</p>
          <AnaDugme
            block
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

      {s.notlar.length > 0 ? (
        <section className={stiller.bolum} aria-label={t('yonetim-senaryolar:notlar.baslik')}>
          {s.notlar.map((not) => (
            <BilgiKutusu key={not}>{not}</BilgiKutusu>
          ))}
        </section>
      ) : null}

      <TurlerBolumu g={g} gorunum={gorunum} />
      <FarkGrafigi satirlar={g.turSatirlari} ai={ai} />
      <KurallarBolumu eski={s.eski_kural} taslak={s.yeni_kural} ai={ai} />
      <DegisikliklerBolumu g={g} />
      <AyrintiBolumu g={g} />
    </>
  );
}

/** Farkın yönünü ok ve sözle söyleyen etiket. Renk tek başına anlam taşımaz. */
function YonEtiketi({ yon }: { yon: FarkYonu }) {
  const { t } = useTranslation();
  const ikon =
    yon === 'fazla' ? (
      <ArrowUpOutlined />
    ) : yon === 'az' ? (
      <ArrowDownOutlined />
    ) : (
      <MinusOutlined />
    );
  const soz =
    yon === 'fazla'
      ? t('yonetim-senaryolar:telefon.yon.fazla')
      : yon === 'az'
        ? t('yonetim-senaryolar:telefon.yon.az')
        : t('yonetim-senaryolar:telefon.yon.ayni');
  return (
    <Tag className={stiller.etiket} data-yon={yon} variant="filled" icon={ikon}>
      {soz}
    </Tag>
  );
}

function TurlerBolumu({ g, gorunum }: { g: Hazir; gorunum: KarsilastirmaGorunumu }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const s = g.senaryo;
  const secenekler = [
    { value: 'simdiki', label: t('yonetim-senaryolar:telefon.gorunum.simdiki') },
    { value: 'taslak', label: t('yonetim-senaryolar:telefon.gorunum.taslak') },
    { value: 'fark', label: t('yonetim-senaryolar:telefon.gorunum.fark') },
  ];

  const ai = senaryoAi(t, s.no, s.baslik);
  return (
    <section className={stiller.bolum} aria-labelledby="senaryo-turler">
      <BolumBasligi
        kimlik="senaryo-turler"
        baslik={t('yonetim-senaryolar:turler.baslik')}
        ai={ai}
      />
      <SekmeGrubu
        className={stiller.secici}
        blok
        value={gorunum}
        options={secenekler}
        aria-label={t('yonetim-senaryolar:telefon.gorunum.etiket')}
        onChange={(deger) =>
          void navigate({
            to: '.',
            replace: true,
            search: (onceki: Record<string, unknown>) => ({
              ...onceki,
              gorunum: gorunumOku(deger),
            }),
          })
        }
      />
      <p className={stiller.ikincilMetin}>
        {gorunum === 'simdiki'
          ? t('yonetim-senaryolar:telefon.gorunumAciklamasi.simdiki')
          : gorunum === 'taslak'
            ? t('yonetim-senaryolar:telefon.gorunumAciklamasi.taslak')
            : t('yonetim-senaryolar:telefon.gorunumAciklamasi.fark')}
      </p>
      <ul className={stiller.liste}>
        {g.turSatirlari.map((satir) => (
          <TurKarti key={satir.anahtar} satir={satir} gorunum={gorunum} ai={yalnizBaglam(ai)} />
        ))}
      </ul>
      <div className={stiller.kart}>
        <h3 className={stiller.kartBasligi}>{t('yonetim-senaryolar:telefon.sirketBasligi')}</h3>
        <p className={stiller.metin}>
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
    </section>
  );
}

/** Bir türün satırı. Kendi kaydı yoktur. Bölümün AI düğmesi senaryoyu açar. */
function TurKarti({
  satir,
  gorunum,
  ai,
}: {
  satir: TurSatiri;
  gorunum: KarsilastirmaGorunumu;
  ai: AiBaglami;
}) {
  const { t } = useTranslation();
  let cumle: React.ReactNode;
  if (gorunum === 'simdiki') {
    cumle = <TutarCumlesi deger={satir.eski} kalip={t('yonetim-senaryolar:telefon.tur.simdiki')} />;
  } else if (gorunum === 'taslak') {
    cumle = <TutarCumlesi deger={satir.yeni} kalip={t('yonetim-senaryolar:telefon.tur.taslak')} />;
  } else if (satir.yon === 'ayni') {
    cumle = t('yonetim-senaryolar:telefon.tur.ayni');
  } else {
    cumle = (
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
  return (
    <li
      className={stiller.kart}
      {...aiOznitelikleri('satir-listesi-satiri', ai, SATIR_AI_EYLEMLERI)}
    >
      <div className={stiller.kartUst}>
        <h3 className={stiller.kartBasligi}>{satir.etiket}</h3>
        <YonEtiketi yon={satir.yon} />
      </div>
      <p className={stiller.metin}>{cumle}</p>
    </li>
  );
}

function FarkGrafigi({ satirlar, ai }: { satirlar: TurSatiri[]; ai: AiBaglami }) {
  const { t } = useTranslation();
  const secenek = useMemo<GrafikSecenegi>(
    () => ({
      grid: { left: 8, right: 16, top: 8, bottom: 8, containLabel: true },
      xAxis: {
        type: 'value',
        // Tutarlar kartlarda cümleyle yazılır. Dar ekranda eksen yazıları üst üste biner.
        axisLabel: { show: false },
      },
      yAxis: {
        type: 'category',
        inverse: true,
        data: satirlar.map((s) => s.etiket),
        axisLabel: { width: 112, overflow: 'break', fontSize: 14, lineHeight: 18 },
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
          barMaxWidth: 20,
        },
      ],
    }),
    [satirlar, t],
  );
  const yukseklik = Math.max(160, satirlar.length * 48);
  // Bölümün AI düğmesi başlık satırındadır. Grafik kendi düğmesini çizmez.
  return (
    <section className={stiller.bolum} aria-labelledby="senaryo-grafik">
      <BolumBasligi
        kimlik="senaryo-grafik"
        baslik={t('yonetim-senaryolar:telefon.grafik.baslik')}
        ai={ai}
      />
      <Grafik
        ozet={t('yonetim-senaryolar:telefon.grafik.ozet')}
        secenek={secenek}
        yukseklik={yukseklik}
        ai={bolumAi(t, ai, t('yonetim-senaryolar:telefon.grafik.baslik'))}
        aiDugmesi={false}
      />
    </section>
  );
}

function KurallarBolumu({ eski, taslak, ai }: { eski: string; taslak: string; ai: AiBaglami }) {
  const { t } = useTranslation();
  return (
    <section className={stiller.bolum} aria-labelledby="senaryo-kurallar">
      <BolumBasligi
        kimlik="senaryo-kurallar"
        baslik={t('yonetim-senaryolar:kurallar.baslik')}
        ai={ai}
      />
      <div className={stiller.kart}>
        <h3 className={stiller.kartBasligi}>{t('yonetim-senaryolar:telefon.gorunum.simdiki')}</h3>
        <p className={stiller.metin}>{eski}</p>
      </div>
      <div className={stiller.kart}>
        <h3 className={stiller.kartBasligi}>{t('yonetim-senaryolar:kurallar.taslak')}</h3>
        <p className={stiller.metin}>{taslak}</p>
      </div>
    </section>
  );
}

function DegisikliklerBolumu({ g }: { g: Hazir }) {
  const { t } = useTranslation();
  return (
    <section className={stiller.bolum} aria-labelledby="senaryo-degisiklikler">
      <BolumBasligi
        kimlik="senaryo-degisiklikler"
        baslik={t('yonetim-senaryolar:degisiklikler.baslik')}
        ai={senaryoAi(t, g.senaryo.no, g.senaryo.baslik)}
      />
      {g.degisiklikler.length === 0 ? (
        <p className={stiller.metin}>{t('yonetim-senaryolar:degisiklikler.bos')}</p>
      ) : (
        <ol className={stiller.numaraliListe}>
          {g.degisiklikler.map((d) => (
            <li key={d.anahtar} className={stiller.kart}>
              <div className={stiller.kartUst}>
                <span className={`${stiller.kartBasligi} ${stiller.siraNo}`}>{d.etiket}</span>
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

/** Ay ve ortak ayrıntısı. Telefonda kapalı açılır bölümlerdir. */
function AyrintiBolumu({ g }: { g: Hazir }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const s = g.senaryo;
  const ai = senaryoAi(t, s.no, s.baslik);
  // Satırların kendi kaydı yoktur. Bölümün AI düğmesi senaryoyu açar.
  const satirAi = yalnizBaglam(ai);
  const ciftler = (eski: number, yeni: number, fark: number) => (
    <dl className={stiller.ciftler}>
      <div className={stiller.cift}>
        <dt>{t('yonetim-senaryolar:aylar.sutunEski')}</dt>
        <dd>{tutar(eski)}</dd>
      </div>
      <div className={stiller.cift}>
        <dt>{t('yonetim-senaryolar:aylar.sutunTaslak')}</dt>
        <dd>{tutar(yeni)}</dd>
      </div>
      <div className={stiller.cift}>
        <dt>{t('yonetim-senaryolar:aylar.sutunFark')}</dt>
        <dd>{tutar(fark)}</dd>
      </div>
    </dl>
  );

  const aylar = (
    <div className={stiller.bolum}>
      <p className={stiller.ikincilMetin}>
        {g.tumAylarGorunur
          ? t('yonetim-senaryolar:telefon.aylarHepsi')
          : t('yonetim-senaryolar:telefon.aylarSonOnIki')}
      </p>
      <ul className={stiller.liste}>
        {g.aylar.map((a) => (
          <li
            key={a.ay}
            className={stiller.satir}
            {...aiOznitelikleri('satir-listesi-satiri', satirAi, SATIR_AI_EYLEMLERI)}
          >
            <span className={stiller.metin}>{ay(a.ay)}</span>
            {ciftler(a.eski_tutar, a.yeni_tutar, a.fark)}
          </li>
        ))}
      </ul>
      {g.ayDugmesiGorunur ? (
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
      ) : null}
    </div>
  );

  const ortaklar = (
    <ul className={stiller.liste}>
      {s.satirlar.map((o: SenaryoSatiri) => (
        <li
          key={o.kod ?? o.etiket}
          className={stiller.satir}
          {...aiOznitelikleri('satir-listesi-satiri', satirAi, SATIR_AI_EYLEMLERI)}
        >
          <span className={stiller.metin}>{o.etiket}</span>
          {ciftler(o.eski_tutar, o.yeni_tutar, o.fark)}
        </li>
      ))}
    </ul>
  );

  return (
    <section className={stiller.bolum} aria-labelledby="senaryo-ayrinti">
      <BolumBasligi
        kimlik="senaryo-ayrinti"
        baslik={t('yonetim-senaryolar:telefon.ayrintiBasligi')}
        ai={ai}
      />
      <Collapse
        className={stiller.acilir}
        bordered={false}
        items={[
          { key: 'aylar', label: t('yonetim-senaryolar:aylar.baslik'), children: aylar },
          { key: 'ortaklar', label: t('yonetim-senaryolar:ortaklar.baslik'), children: ortaklar },
        ]}
      />
    </section>
  );
}
