import { Link } from '@tanstack/react-router';
import { Card, Collapse, Statistic, Tag } from 'antd';
import { Sekmeler } from '@/katalog/Sekmeler';
import { useId, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { BosDurum } from '@/katalog/BosDurum';
import { CevapBolumu } from '@/katalog/CevapBolumu';
import { Grafik, type GrafikSecenegi } from '@/katalog/Grafik';
import { HataDurumu } from '@/katalog/HataDurumu';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { MarkaliSecim } from '@/katalog/MarkaliSecim';
import { SayfaBasligi } from '@/katalog/SayfaBasligi';
import { TutarCumlesi } from '@/katalog/TutarCumlesi';
import { AiBaslikSatiri, AiDugmesi } from '@/katalog/AiDugmesi';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { yazi } from '@/tasarim/tokenlar';
import { ay, sayi, tutar } from '@/uygulama/bicim';
import type { KarlilikSatiri, OrtakKarliligi } from '../sorgular';
import {
  ILK_ORTAK_SAYISI,
  useKarlilikSayfasi,
  type AylikCizgiNoktasi,
  type KarlilikGorunumu,
  type KarlilikSayfasiModeli,
} from '../useKarlilikSayfasi';
import { UCLU_EYLEMLER, type AiBaglami } from '@/katalog/ai';
import {
  karlilikAi,
  karlilikAyiAi,
  karlilikGrafigiAi,
  ortakKarlilikAi,
  yalnizBaglam,
} from '../parcalar/ai';
import stiller from './KarlilikTelefon.module.css';

const BUTUN_TURLER = 'butun-turler';
/** TutarCumlesi tutarın yerini bu yer tutucuyla bulur. */
const TUTAR_YERI = '{{tutar}}';
/** Eksen yazısı kısa olur. Örneğin "3,8 Mn". Değer sunucunun tutarıdır. */
const KISA_SAYI = new Intl.NumberFormat('tr-TR', { notation: 'compact', maximumFractionDigits: 1 });

/** Kart görünümü. Beyaz yüzey, büyük köşe, yumuşak gölge. Kenar çizgisi yoktur. */
const KART_STILI: { root: CSSProperties; body: CSSProperties } = {
  root: {
    background: 'var(--sp-renk-yuzey)',
    borderRadius: 'var(--sp-yaricap-buyuk)',
    boxShadow: 'var(--sp-golge-yuzey)',
    minInlineSize: 0,
  },
  body: {
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--sp-bosluk-b3)',
    padding: 'var(--sp-bosluk-b5) var(--sp-bosluk-b4)',
  },
};

const RAKAM_STILI: { title: CSSProperties; content: CSSProperties } = {
  title: {
    marginBlockEnd: 'var(--sp-bosluk-b1)',
    fontSize: 'var(--sp-yazi-govde)',
    lineHeight: 'var(--sp-satir-govde)',
    color: 'var(--sp-renk-metin-ikincil)',
  },
  content: {
    fontSize: 'var(--sp-yazi-baslik2)',
    fontWeight: 'var(--sp-agirlik-kalin)',
    lineHeight: 'var(--sp-satir-baslik)',
    color: 'var(--sp-renk-baslik)',
    fontVariantNumeric: 'tabular-nums',
    overflowWrap: 'break-word',
  },
};

const EKSI_RAKAM_STILI = {
  ...RAKAM_STILI,
  content: { ...RAKAM_STILI.content, color: 'var(--sp-durum-hata-metin)' },
};

type Rakamli = {
  musteri_sayisi: number;
  ciro: number;
  ortak_maliyeti: number;
  sirkete_kalan: number;
};

function Bolum({ baslik, children }: { baslik: string; children: ReactNode }) {
  const kimlik = useId();
  return (
    <section className={stiller.bolum} aria-labelledby={kimlik}>
      <h2 id={kimlik} className={stiller.bolumBasligi}>
        {baslik}
      </h2>
      {children}
    </section>
  );
}

/** Dönemin toplamı. Koyu bölümün AI düğmesi toplam kârlılığın eylemlerini açar. */
function Cevap({ gorunum }: { gorunum: KarlilikGorunumu }) {
  const { t } = useTranslation();
  const { ozet } = gorunum;
  const donem = t('yonetim-karlilik:cevap.donem', {
    baslangic: ay(ozet.donemBaslangic),
    bitis: ay(ozet.donemBitis),
  });
  return (
    <CevapBolumu baslik={t('yonetim-karlilik:cevap.baslik')} ai={karlilikAi(t, 'toplam', null)}>
      <p>
        <TutarCumlesi
          deger={ozet.ciro}
          kalip={t('yonetim-karlilik:cevap.ciro', {
            proje: ozet.projeAdi,
            donem,
            tutar: TUTAR_YERI,
          })}
        />
      </p>
      <p>
        <TutarCumlesi
          deger={ozet.ortakMaliyeti}
          kalip={t('yonetim-karlilik:cevap.maliyet', { tutar: TUTAR_YERI })}
        />
      </p>
      <p>
        <TutarCumlesi
          deger={ozet.sirketeKalan}
          kalip={t('yonetim-karlilik:cevap.kalan', { tutar: TUTAR_YERI })}
        />
      </p>
    </CevapBolumu>
  );
}

/** Tasarım tokenını CSS değişkeninden okur. Böylece çizgi rengi tek kaynaktan gelir. */
function tokenOku(ad: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(ad).trim();
}

/** İki çizgili grafiğin ECharts seçeneği. Renkler tokenlardan gelir. */
function cizgiSecenegi(
  noktalar: AylikCizgiNoktasi[],
  ciroAdi: string,
  maliyetAdi: string,
): GrafikSecenegi {
  const eksenYazisi = { fontSize: yazi.boyut.taban };
  // Sarı vurgu rengi beyaz yüzeyde zayıf kalır. İkinci çizgi bilgi rengini alır.
  const ikinciRenk = tokenOku('--sp-durum-bilgi-ikon');
  return {
    legend: { show: true, top: 0, left: 0, itemGap: 16 },
    grid: { left: 4, right: 8, top: 72, bottom: 4, containLabel: true },
    tooltip: {
      trigger: 'axis',
      valueFormatter: (v: unknown) => (typeof v === 'number' ? tutar(v) : ''),
    },
    xAxis: {
      type: 'category',
      boundaryGap: false,
      data: noktalar.map((n) => ay(n.ay).slice(0, 3)),
      axisTick: { show: false },
      axisLabel: { ...eksenYazisi, hideOverlap: true },
    },
    yAxis: {
      type: 'value',
      axisLabel: { ...eksenYazisi, formatter: (v: number) => KISA_SAYI.format(v) },
    },
    series: [
      {
        type: 'line',
        name: ciroAdi,
        data: noktalar.map((n) => n.ciro),
        symbol: 'circle',
        symbolSize: 8,
        lineStyle: { width: 3 },
      },
      {
        type: 'line',
        name: maliyetAdi,
        data: noktalar.map((n) => n.ortakMaliyeti),
        symbol: 'rect',
        symbolSize: 8,
        itemStyle: { color: ikinciRenk },
        lineStyle: { width: 3, type: 'dashed', color: ikinciRenk },
      },
    ],
  };
}

function AylikGrafik({ noktalar }: { noktalar: AylikCizgiNoktasi[] }) {
  const { t } = useTranslation();
  const ciroAdi = t('yonetim-karlilik:telefon.grafik.ciroAdi');
  const maliyetAdi = t('yonetim-karlilik:telefon.grafik.maliyetAdi');
  const secenek = useMemo(
    () => cizgiSecenegi(noktalar, ciroAdi, maliyetAdi),
    [noktalar, ciroAdi, maliyetAdi],
  );
  const ozet = t('yonetim-karlilik:telefon.grafik.ozet', { sayi: sayi(noktalar.length) });
  // Grafiğin metin hali. Yeni ay önce yazılır.
  const yeniOnce = [...noktalar].reverse();
  return (
    <Bolum baslik={t('yonetim-karlilik:telefon.grafik.baslik')}>
      <Grafik ozet={ozet} secenek={secenek} yukseklik={280} ai={karlilikGrafigiAi(t)}>
        <Collapse
          ghost
          items={[
            {
              key: 'aylar',
              label: t('yonetim-karlilik:telefon.grafik.rakamlariGorun'),
              children: (
                <ul className={stiller.ayListesi}>
                  {yeniOnce.map((n) => (
                    <li key={n.ay} className={stiller.ayOgesi}>
                      <div className={stiller.ayGovdesi}>
                        <span className={stiller.ayAdi}>{ay(n.ay)}</span>
                        <TutarCumlesi
                          ai={yalnizBaglam(karlilikAyiAi(t, n.ay))}
                          deger={n.ciro}
                          kalip={t('yonetim-karlilik:telefon.grafik.ayCiro', {
                            tutar: TUTAR_YERI,
                          })}
                        />
                        <TutarCumlesi
                          ai={yalnizBaglam(karlilikAyiAi(t, n.ay))}
                          vurgu={false}
                          deger={n.ortakMaliyeti}
                          kalip={t('yonetim-karlilik:telefon.grafik.ayMaliyet', {
                            tutar: TUTAR_YERI,
                          })}
                        />
                      </div>
                      <AiDugmesi ai={karlilikAyiAi(t, n.ay)} yer="satir" />
                    </li>
                  ))}
                </ul>
              ),
            },
          ]}
        />
      </Grafik>
    </Bolum>
  );
}

interface RakamSozleri {
  /** "Bu tür 115 müşteri getirdi." */
  musteri: string;
  /** `{{tutar}}` yerli kalıp. */
  ciro: string;
  /** `{{tutar}}` yerli kalıp. */
  maliyet: string;
}

/**
 * Kartın rakamları. Büyük rakam katkı payıdır.
 * Müşteri sayısı, ciro ve ortaklara ödenen tutar düz cümlelerle altında durur.
 */
function Rakamlar({ s, sozler, ai }: { s: Rakamli; sozler: RakamSozleri; ai: AiBaglami }) {
  const { t } = useTranslation();
  const eksi = s.sirkete_kalan < 0;
  return (
    <>
      <Statistic
        title={t('yonetim-karlilik:telefon.kart.katkiPayi')}
        value={tutar(s.sirkete_kalan)}
        formatter={() => tutar(s.sirkete_kalan)}
        styles={eksi ? EKSI_RAKAM_STILI : RAKAM_STILI}
      />
      <div className={stiller.metinler}>
        {eksi ? <p>{t('yonetim-karlilik:telefon.kart.eksi')}</p> : null}
        <p>{sozler.musteri}</p>
        <p>
          <TutarCumlesi deger={s.ciro} kalip={sozler.ciro} ai={ai} />
        </p>
        <p>
          <TutarCumlesi deger={s.ortak_maliyeti} kalip={sozler.maliyet} ai={ai} />
        </p>
      </div>
    </>
  );
}

/** Bir türün kartı. AI düğmesi başlık satırının sağında durur. */
function TurKarti({ s }: { s: KarlilikSatiri }) {
  const { t } = useTranslation();
  const ai = karlilikAi(t, s.tur, s.tur_adi);
  return (
    <Card variant="borderless" styles={KART_STILI}>
      <AiBaslikSatiri ai={ai} varsayilanEylemler={UCLU_EYLEMLER}>
        <h3 className={stiller.kartBasligi}>{s.tur_adi}</h3>
      </AiBaslikSatiri>
      <Rakamlar
        s={s}
        ai={yalnizBaglam(ai)}
        sozler={{
          musteri: t('yonetim-karlilik:telefon.kart.turMusteri', {
            sayi: sayi(s.musteri_sayisi),
          }),
          ciro: t('yonetim-karlilik:telefon.kart.ciro', { tutar: TUTAR_YERI }),
          maliyet: t('yonetim-karlilik:telefon.kart.turMaliyet', { tutar: TUTAR_YERI }),
        }}
      />
    </Card>
  );
}

/** Bir ortağın kartı. AI düğmesi başlık satırının sağında durur. */
function OrtakKarti({ o }: { o: OrtakKarliligi }) {
  const { t } = useTranslation();
  const ai = ortakKarlilikAi(t, o);
  return (
    <Card variant="borderless" styles={KART_STILI}>
      <AiBaslikSatiri ai={ai} varsayilanEylemler={UCLU_EYLEMLER}>
        <div className={stiller.kartUst}>
          <h3 className={stiller.kartBasligi}>
            <Link
              to="/yonetim/ortaklar/$ortakKodu"
              params={{ ortakKodu: o.ortak_kodu }}
              className={stiller.ortakBaglantisi}
            >
              {o.ad}
            </Link>
          </h3>
          <Tag className={stiller.etiket} variant="filled">
            {o.tur_adi}
          </Tag>
        </div>
      </AiBaslikSatiri>
      <Rakamlar
        s={o}
        ai={yalnizBaglam(ai)}
        sozler={{
          musteri: t('yonetim-karlilik:telefon.kart.ortakMusteri', {
            sayi: sayi(o.musteri_sayisi),
          }),
          ciro: t('yonetim-karlilik:telefon.kart.ciro', { tutar: TUTAR_YERI }),
          maliyet: t('yonetim-karlilik:telefon.kart.ortakMaliyet', { tutar: TUTAR_YERI }),
        }}
      />
    </Card>
  );
}

function Turler({ gorunum }: { gorunum: KarlilikGorunumu }) {
  const { t } = useTranslation();
  if (gorunum.turSatirlari.length === 0) {
    return <BosDurum baslik={t('yonetim-karlilik:turler.bos')} />;
  }
  return (
    <div className={stiller.sekme}>
      {gorunum.enCokKalanTur ? (
        <p className={stiller.cikarim}>
          {t('yonetim-karlilik:turler.cikarim', { tur: gorunum.enCokKalanTur.tur_adi })}
        </p>
      ) : null}
      <ul className={stiller.kartlar} role="list">
        {gorunum.turSatirlari.map((s) => (
          <li key={s.tur}>
            <TurKarti s={s} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function Ortaklar({ vm, gorunum }: { vm: KarlilikSayfasiModeli; gorunum: KarlilikGorunumu }) {
  const { t } = useTranslation();
  const secenekler = [
    { value: BUTUN_TURLER, label: t('yonetim-karlilik:ortaklar.butunTurler') },
    ...vm.turSecenekleri.map((s) => ({ value: s.tur, label: s.tur_adi })),
  ];
  const sayiCumlesi = gorunum.dahaFazlaOrtakVar
    ? t('yonetim-karlilik:ortaklar.ilkOn', {
        sayi: sayi(gorunum.ortakSayisi),
        gorunen: sayi(gorunum.ortakSatirlari.length),
      })
    : t('yonetim-karlilik:ortaklar.hepsi', { sayi: sayi(gorunum.ortakSayisi) });
  return (
    <div className={stiller.sekme}>
      <MarkaliSecim
        etiket={t('yonetim-karlilik:ortaklar.secimEtiketi')}
        options={secenekler}
        value={vm.seciliTur ?? BUTUN_TURLER}
        onChange={(deger) => vm.turSec(deger === BUTUN_TURLER ? null : deger)}
      />
      {gorunum.ortakSayisi === 0 ? (
        <BosDurum
          baslik={t('yonetim-karlilik:ortaklar.bos')}
          aciklama={t('yonetim-karlilik:ortaklar.bosAciklama')}
        />
      ) : (
        <>
          <p className={stiller.metin} aria-live="polite">
            {sayiCumlesi}
          </p>
          <ul className={stiller.kartlar} role="list">
            {gorunum.ortakSatirlari.map((o) => (
              <li key={o.ortak_kodu}>
                <OrtakKarti o={o} />
              </li>
            ))}
          </ul>
          {gorunum.dahaFazlaOrtakVar ? (
            <IkincilDugme block onClick={vm.hepsiniGoster}>
              {t('yonetim-karlilik:ortaklar.hepsiniGorun')}
            </IkincilDugme>
          ) : vm.hepsiGorunuyor && gorunum.ortakSayisi > ILK_ORTAK_SAYISI ? (
            <IkincilDugme block onClick={vm.ilkOnuGoster}>
              {t('yonetim-karlilik:ortaklar.ilkOnuGorun')}
            </IkincilDugme>
          ) : null}
        </>
      )}
    </div>
  );
}

type Sekme = 'turler' | 'ortaklar';

/** Türler ve ortaklar iki sekmede durur. Süzgeç adreste varsa ortaklar sekmesi açılır. */
function Dagilim({ vm, gorunum }: { vm: KarlilikSayfasiModeli; gorunum: KarlilikGorunumu }) {
  const { t } = useTranslation();
  const [sekme, setSekme] = useState<Sekme>(
    vm.seciliTur !== null || vm.hepsiGorunuyor ? 'ortaklar' : 'turler',
  );
  return (
    <Bolum baslik={t('yonetim-karlilik:telefon.dagilim.baslik')}>
      <p className={stiller.metin}>{t('yonetim-karlilik:telefon.dagilim.aciklama')}</p>
      <Sekmeler
        activeKey={sekme}
        onChange={(anahtar) => setSekme(anahtar === 'ortaklar' ? 'ortaklar' : 'turler')}
        items={[
          {
            key: 'turler',
            label: t('yonetim-karlilik:turler.baslik'),
            children: <Turler gorunum={gorunum} />,
          },
          {
            key: 'ortaklar',
            label: t('yonetim-karlilik:ortaklar.baslik'),
            children: <Ortaklar vm={vm} gorunum={gorunum} />,
          },
        ]}
      />
    </Bolum>
  );
}

function Formul() {
  const { t } = useTranslation();
  return (
    <Collapse
      className={stiller.formul}
      items={[
        {
          key: 'formul',
          label: t('yonetim-karlilik:formul.baslik'),
          children: (
            <div className={stiller.metinler}>
              <p>{t('yonetim-karlilik:formul.tanim')}</p>
              <p>{t('yonetim-karlilik:formul.cumle')}</p>
              <p>{t('yonetim-karlilik:formul.kapsamGiris')}</p>
              <ul className={stiller.kapsam}>
                <li>{t('yonetim-karlilik:formul.hakedis')}</li>
                <li>{t('yonetim-karlilik:formul.maas')}</li>
                <li>{t('yonetim-karlilik:formul.ucretsiz')}</li>
              </ul>
            </div>
          ),
        },
      ]}
    />
  );
}

function Icerik({ vm }: { vm: KarlilikSayfasiModeli }) {
  const { t } = useTranslation();
  switch (vm.durum) {
    case 'yukleniyor':
      return <YukleniyorDurumu />;
    case 'yasak':
      return (
        <HataDurumu
          baslik={t('yonetim-karlilik:hata.yasakBaslik')}
          aciklama={vm.hataMesaji ?? undefined}
        />
      );
    case 'bulunamadi':
      return (
        <BosDurum
          baslik={t('yonetim-karlilik:hata.bulunamadiBaslik')}
          aciklama={vm.hataMesaji ?? undefined}
        />
      );
    case 'hata':
      return <HataDurumu baslik={t('yonetim-karlilik:hata.baslik')} tekrarDene={vm.tekrarDene} />;
    case 'hazir':
      if (!vm.gorunum) return null;
      return (
        <>
          <div className={stiller.ilkEkran}>
            <Cevap gorunum={vm.gorunum} />
            <Formul />
          </div>
          {vm.gorunum.aylikCizgi.length > 0 ? (
            <AylikGrafik noktalar={vm.gorunum.aylikCizgi} />
          ) : null}
          <Dagilim vm={vm} gorunum={vm.gorunum} />
        </>
      );
  }
}

/**
 * Karlılık ekranının telefon görünümü.
 * Önce koyu cevap bölümü gelir. Sonra aylık çizgi grafiği gelir.
 * En sonda türler ve ortaklar kart olarak sıralanır. Bütün tutarlar sunucudan gelir.
 */
export function KarlilikTelefon({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  const vm = useKarlilikSayfasi();
  return (
    <div className={stiller.sayfa}>
      <SayfaBasligi
        baslik={t(`yonetim-karlilik:rotalar.${adresKimligi}.baslik`)}
        aciklama={t(`yonetim-karlilik:rotalar.${adresKimligi}.soru`)}
      />
      <Icerik vm={vm} />
    </div>
  );
}
