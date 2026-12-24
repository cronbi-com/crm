import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { Gecis } from '@/katalog/Gecis';
import { Avatar, ConfigProvider, List, Statistic, Table } from 'antd';
import type { TableColumnsType, ThemeConfig } from 'antd';
import { useEffect, useRef, useState, type HTMLAttributes } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { AnaDugme } from '@/katalog/AnaDugme';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { BosDurum } from '@/katalog/BosDurum';
import { DurumEtiketi } from '@/katalog/DurumEtiketi';
import { HataDurumu } from '@/katalog/HataDurumu';
import { SayfaBasligi } from '@/katalog/SayfaBasligi';
import { TutarCumlesi } from '@/katalog/TutarCumlesi';
import { UyariKutusu } from '@/katalog/UyariKutusu';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { SATIR_AI_EYLEMLERI } from '@/katalog/VeriGorunumu/model';
import { aiOznitelikleri, UCLU_EYLEMLER } from '@/katalog/ai';
import { AiBaslikSatiri, AiDugmesi } from '@/katalog/AiDugmesi';
import { tarihGunu, tutar } from '@/uygulama/bicim';
import { bolumAi, ozetAi, yalnizBaglam } from '../ai';
import type { TalepIslemi } from '../model';
import { basHarfler } from '../parcalar/metinler';
import { OdemelerAkilliSuzgec } from '../parcalar/OdemelerAkilliSuzgec';
import { Suzgecler } from '../parcalar/Suzgecler';
import {
  aramayiGuncelle,
  useOdemeTalepleri,
  type SuzgecAlani,
  type TalepSatiri,
} from '../useOdemeTalepleri';
import { useTalepIslemi } from '../useTalepIslemi';
import { OnayPenceresi } from './OnayPenceresi';
import { TalepAyrintisi } from './TalepAyrintisi';
import stiller from './OdemelerMasaustu.module.css';

const EKRAN_YOLU = '/yonetim/odemeler';
const YETKI_YOK = '/yetki-yok';
const TUTAR_YERI = { tutar: '{{tutar}}' };

/** Tablonun antd tokenları. Değerler merkezi CSS değişkenlerinden gelir. */
const TABLO_TEMASI: ThemeConfig = {
  components: {
    Table: {
      headerBg: 'var(--sp-renk-yuzey-ikincil)',
      headerColor: 'var(--sp-renk-baslik)',
      headerSplitColor: 'transparent',
      headerBorderRadius: 0,
      rowHoverBg: 'var(--sp-renk-zemin)',
      rowSelectedBg: 'var(--sp-renk-yuzey-ikincil)',
      rowSelectedHoverBg: 'var(--sp-renk-yuzey-ikincil)',
      borderColor: 'var(--sp-renk-ayirici)',
    },
  },
};

/**
 * Masaüstünde ödeme talepleri.
 * Üstte yapışan süzgeç çubuğu ve özet sayılar durur.
 * Solda seçilebilir talep tablosu, sağda seçili talebin ayrıntısı vardır.
 * Seçili talep adreste `talep` olarak durur. Süzgeçler telefonla aynı adres değerlerini kullanır.
 * Para işi her zaman iki adımdır. Önce iş seçilir, sonra onay penceresinde onaylanır.
 */
export function OdemelerMasaustu({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const arama = useSearch({ strict: false }) as Record<string, unknown>;
  const model = useOdemeTalepleri(arama);
  const tekil = useTalepIslemi();
  const { durum, ozet, topluOnay } = model;
  const [seciliNolar, setSeciliNolar] = useState<string[]>([]);
  const [sonuc, setSonuc] = useState<string | null>(null);
  const sonucRef = useRef<HTMLParagraphElement>(null);
  const acanRef = useRef<HTMLElement | null>(null);
  const topluDugmeRef = useRef<HTMLDivElement>(null);
  const sonucaOdaklan = useRef(false);

  useEffect(() => {
    if (durum === 'yetkiYok') void navigate({ to: YETKI_YOK, replace: true });
  }, [durum, navigate]);

  // Kapanma hareketi sürerken son iş gösterilir. Böylece pencerenin içi birden boşalmaz.
  const [gosterilenIslem, setGosterilenIslem] = useState(tekil.acik);
  if (tekil.acik !== null && tekil.acik !== gosterilenIslem) setGosterilenIslem(tekil.acik);

  const baslik = (
    <SayfaBasligi
      baslik={t(`yonetim-odemeler:rotalar.${adresKimligi}.baslik`)}
      aciklama={t(`yonetim-odemeler:rotalar.${adresKimligi}.soru`)}
      kapsamAyi={model.secilenAy}
    />
  );

  if (durum === 'hata') {
    return (
      <div className={stiller.kok}>
        {baslik}
        <HataDurumu tekrarDene={model.tekrarDene} />
      </div>
    );
  }
  if (durum !== 'hazir' || !ozet) {
    return (
      <div className={stiller.kok}>
        {baslik}
        <YukleniyorDurumu />
      </div>
    );
  }

  const seciliTalepNo = typeof arama.talep === 'string' ? arama.talep : undefined;
  const satirlar = model.satirlar;
  const secili = satirlar.find((s) => s.no === seciliTalepNo) ?? satirlar[0] ?? null;
  // Yalnız onay bekleyen talepler topluca onaylanır. Sunucu da yalnız bunları kabul eder.
  const secilebilirMi = (s: TalepSatiri) => s.durumKodu === 'bekliyor';
  const topluSecilenler = satirlar.filter((s) => seciliNolar.includes(s.no) && secilebilirMi(s));
  const topluVar = topluOnay.yapabilir && ozet.talepleriAcik;

  function adresiYaz(yeni: Record<string, string | undefined>) {
    const search = Object.fromEntries(
      Object.entries({ ...model.suzgec, ...yeni }).filter(([, d]) => d !== undefined),
    ) as Record<string, string>;
    void navigate({ to: EKRAN_YOLU, search, replace: true });
  }

  function suzgecDegisti(alan: SuzgecAlani, deger: string | undefined) {
    setSeciliNolar([]);
    void navigate({ to: EKRAN_YOLU, search: aramayiGuncelle(model.suzgec, alan, deger) });
  }

  function isleSec(talep: TalepSatiri, islem: TalepIslemi, acan: HTMLElement) {
    acanRef.current = acan;
    tekil.ac(talep, islem);
  }

  async function tekiliOnayla() {
    const acik = tekil.acik;
    if (!acik) return;
    const basarili = await tekil.onayla();
    if (!basarili) return;
    setSeciliNolar((onceki) => onceki.filter((no) => no !== acik.talep.no));
    setSonuc(
      acik.islem === 'onayla'
        ? t('yonetim-odemeler:telefon.sonuc.onaylandi', { ad: acik.talep.ortakAdi })
        : t('yonetim-odemeler:telefon.sonuc.bekletildi', { ad: acik.talep.ortakAdi }),
    );
    sonucaOdaklan.current = true;
  }

  function topluyuOnayla() {
    setSonuc(null);
    sonucaOdaklan.current = true;
    topluOnay.seciliOnayla(
      topluSecilenler.map((s) => s.no),
      () => setSeciliNolar([]),
    );
  }

  function pencereKapandi(yedek: () => HTMLElement | null | undefined) {
    const odaklan = sonucaOdaklan.current;
    sonucaOdaklan.current = false;
    // Başarılı işten sonra düğme kaybolabilir. Odak sonuç cümlesine gider.
    if (odaklan && sonucRef.current) {
      sonucRef.current.focus();
      return;
    }
    yedek()?.focus();
  }

  const sutunlar: TableColumnsType<TalepSatiri> = [
    {
      key: 'ortak',
      title: t('yonetim-odemeler:liste.ortak'),
      onCell: () => ({ className: stiller.ortakHucresi }),
      render: (_: unknown, s: TalepSatiri) => (
        <button
          type="button"
          className={stiller.ortakDugmesi}
          aria-current={s.no === secili?.no ? 'true' : undefined}
          onClick={() => adresiYaz({ talep: s.no })}
        >
          <Avatar size={36} className={stiller.avatar} aria-hidden>
            {basHarfler(s.ortakAdi)}
          </Avatar>
          <span className={stiller.ortakMetni}>
            <span className={stiller.ortakAdi}>{s.ortakAdi}</span>
            <span className={stiller.ikincil}>{s.talepNo}</span>
          </span>
        </button>
      ),
    },
    {
      key: 'odenecek',
      title: t('yonetim-odemeler:liste.odenecek'),
      align: 'right',
      onCell: () => ({ className: stiller.tutarHucresi }),
      render: (_: unknown, s: TalepSatiri) => s.odenecek,
    },
    {
      key: 'gun',
      title: t('yonetim-odemeler:liste.odemeGunu'),
      onCell: () => ({ className: stiller.gunHucresi }),
      render: (_: unknown, s: TalepSatiri) => <time dateTime={s.odemeTarihi}>{s.odemeGunu}</time>,
    },
    {
      key: 'durum',
      title: t('yonetim-odemeler:liste.durum'),
      onCell: () => ({ className: stiller.etiketHucresi }),
      render: (_: unknown, s: TalepSatiri) => (
        <DurumEtiketi durum={s.durum.durum} metin={s.durum.metin} ai={yalnizBaglam(s.ai)} />
      ),
    },
    {
      key: 'belge',
      title: t('yonetim-odemeler:liste.belgeDurumu'),
      onCell: () => ({ className: stiller.etiketHucresi }),
      render: (_: unknown, s: TalepSatiri) => (
        <DurumEtiketi
          durum={s.belgeDurumu.durum}
          metin={s.belgeDurumu.metin}
          ai={yalnizBaglam(s.ai)}
        />
      ),
    },
    {
      // Satırın AI düğmesi son hücrededir. Tablo yana kayınca hücre sağda sabit kalır.
      key: 'ai',
      title: <span className={stiller.gizli}>{t('yonetim-odemeler:masaustu.aiSutunu')}</span>,
      align: 'right',
      fixed: 'right',
      onHeaderCell: () => ({ className: stiller.aiHucresi }),
      onCell: () => ({ className: stiller.aiHucresi }),
      render: (_: unknown, s: TalepSatiri) => <AiDugmesi ai={s.ai} yer="satir" />,
    },
  ];

  const acikIslem = gosterilenIslem;
  const ozetBaglami = ozetAi(t, ozet.ay, ozet.ayAdi);
  const gorunenSonuc = sonuc ?? topluOnay.sonucCumlesi;

  return (
    <div className={stiller.kok}>
      {baslik}

      <div className={stiller.cubuk}>
        <Suzgecler
          suzgec={model.suzgec}
          secilenAy={model.secilenAy}
          aySecenekleri={model.aySecenekleri}
          durumSecenekleri={model.durumSecenekleri}
          belgeSecenekleri={model.belgeSecenekleri}
          suzgecVar={model.suzgecVar}
          degistir={suzgecDegisti}
          temizle={() => {
            setSeciliNolar([]);
            void navigate({ to: EKRAN_YOLU, search: {} });
          }}
        />
      </div>

      {ozet.talepleriAcik ? (
        <section className={stiller.ozet} aria-label={t('yonetim-odemeler:masaustu.ozetEtiketi')}>
          {/* Üç kutu da ayın taleplerini anlatır. Her kutunun düğmesi kendi sayısını sorar. */}
          <div className={stiller.sayi}>
            <AiBaslikSatiri
              ai={bolumAi(t, ozetBaglami, t('yonetim-odemeler:masaustu.talepSayisi'))}
              varsayilanEylemler={UCLU_EYLEMLER}
            >
              <Statistic
                title={t('yonetim-odemeler:masaustu.talepSayisi')}
                value={ozet.talepSayisi}
                classNames={{ title: stiller.sayiBasligi, content: stiller.sayiDegeri }}
              />
            </AiBaslikSatiri>
            <p className={stiller.metin}>{ozet.talepSayisiCumlesi}</p>
          </div>
          <div className={stiller.sayi}>
            <AiBaslikSatiri
              ai={bolumAi(t, ozetBaglami, t('yonetim-odemeler:telefon.ozetBasligi'))}
              varsayilanEylemler={UCLU_EYLEMLER}
            >
              <Statistic
                title={t('yonetim-odemeler:telefon.ozetBasligi')}
                value={ozet.bekleyenSayisi}
                classNames={{ title: stiller.sayiBasligi, content: stiller.sayiDegeri }}
              />
            </AiBaslikSatiri>
            <p className={stiller.metin}>{ozet.bekleyenCumlesi}</p>
          </div>
          <div className={stiller.sayi}>
            <AiBaslikSatiri
              ai={bolumAi(t, ozetBaglami, t('yonetim-odemeler:masaustu.bekleyenToplam'))}
              varsayilanEylemler={UCLU_EYLEMLER}
            >
              <Statistic
                title={t('yonetim-odemeler:masaustu.bekleyenToplam')}
                value={ozet.bekleyenToplam}
                formatter={(deger) => tutar(Number(deger))}
                classNames={{ title: stiller.sayiBasligi, content: stiller.sayiDegeri }}
              />
            </AiBaslikSatiri>
            {ozet.bekleyenToplamKalibi ? (
              <p className={stiller.metin}>
                <TutarCumlesi deger={ozet.bekleyenToplam} kalip={ozet.bekleyenToplamKalibi} />
              </p>
            ) : (
              <p className={stiller.metin}>{ozet.bekleyenCumlesi}</p>
            )}
          </div>
        </section>
      ) : (
        <BilgiKutusu>
          <p className={stiller.metin}>{t('yonetim-odemeler:ozet.kapali', { ay: ozet.ayAdi })}</p>
          <Link to={ozet.kapanisAdresi} className={stiller.baglanti}>
            {t('yonetim-odemeler:ozet.kapanisBaglantisi')}
          </Link>
        </BilgiKutusu>
      )}

      {/* Ay açılmadıysa süzülecek talep yoktur. Cümleyle süzme o zaman çizilmez. */}
      {ozet.talepleriAcik ? (
        <OdemelerAkilliSuzgec
          suzgec={model.suzgec}
          uygula={(yeni) => {
            setSeciliNolar([]);
            void navigate({ to: EKRAN_YOLU, search: yeni });
          }}
        />
      ) : null}

      <div role="status" className={stiller.sonuc}>
        {gorunenSonuc ? (
          <p ref={sonucRef} tabIndex={-1} className={stiller.sonucCumlesi}>
            {gorunenSonuc}
          </p>
        ) : null}
      </div>
      {topluOnay.hataMesaji ? <UyariKutusu>{topluOnay.hataMesaji}</UyariKutusu> : null}

      {ozet.talepleriAcik && satirlar.length === 0 ? (
        <BosDurum baslik={t('yonetim-odemeler:ozet.bos')} />
      ) : null}

      {satirlar.length > 0 && secili ? (
        <div className={stiller.bolme}>
          <section className={stiller.tabloAlani} aria-labelledby="odeme-tablo-basligi">
            <div className={stiller.tabloUstu}>
              <h2 id="odeme-tablo-basligi" className={stiller.bolumBasligi}>
                {model.listeBasligi}
              </h2>
              {topluVar ? (
                <div className={stiller.toplu} ref={topluDugmeRef}>
                  <p className={stiller.metin}>
                    {topluSecilenler.length > 0
                      ? t('yonetim-odemeler:masaustu.secili.sayi', {
                          count: topluSecilenler.length,
                        })
                      : t('yonetim-odemeler:masaustu.secili.yok')}
                  </p>
                  <AnaDugme disabled={topluSecilenler.length === 0} onClick={topluOnay.pencereyiAc}>
                    {t('yonetim-odemeler:masaustu.secili.dugme')}
                  </AnaDugme>
                </div>
              ) : null}
              {topluOnay.yalnizSahip ? (
                <p className={stiller.metin}>{t('yonetim-odemeler:onay.yalnizSahip')}</p>
              ) : null}
            </div>
            <div
              className={stiller.tabloBolgesi}
              role="region"
              aria-label={t('liste:veri.tabloBolgesi', { baslik: model.listeBasligi })}
              tabIndex={0}
            >
              <ConfigProvider theme={TABLO_TEMASI}>
                <Table<TalepSatiri>
                  className={stiller.tablo}
                  columns={sutunlar}
                  dataSource={satirlar}
                  rowKey="no"
                  pagination={false}
                  tableLayout="auto"
                  scroll={{ x: 'max-content' }}
                  rowClassName={(s) => (s.no === secili.no ? stiller.seciliSatir : '')}
                  onRow={(s) =>
                    aiOznitelikleri(
                      'veri-tablosu-satiri',
                      s.ai,
                      SATIR_AI_EYLEMLERI,
                    ) as HTMLAttributes<HTMLTableRowElement>
                  }
                  rowSelection={
                    topluVar
                      ? {
                          selectedRowKeys: topluSecilenler.map((s) => s.no),
                          onChange: (anahtarlar) => setSeciliNolar(anahtarlar.map(String)),
                          getCheckboxProps: (s) => ({
                            disabled: !secilebilirMi(s),
                            'aria-label': t('yonetim-odemeler:masaustu.secili.kutu', {
                              ad: s.ortakAdi,
                            }),
                          }),
                        }
                      : undefined
                  }
                />
              </ConfigProvider>
            </div>
            {model.belirlenmeyenVar ? (
              <BilgiKutusu>{t('yonetim-odemeler:liste.belirlenmediBilgisi')}</BilgiKutusu>
            ) : null}
          </section>
          <Gecis anahtar={secili ? String(secili.no) : 'bos'}>
            <TalepAyrintisi talep={secili} topluVar={topluVar} isleSec={isleSec} />
          </Gecis>
        </div>
      ) : null}

      <OnayPenceresi
        acik={tekil.acik !== null}
        baslik={
          acikIslem?.islem === 'beklet'
            ? t('yonetim-odemeler:telefon.cekmece.bekletBasligi')
            : t('yonetim-odemeler:telefon.cekmece.onayBasligi')
        }
        onayMetni={
          acikIslem?.islem === 'beklet'
            ? t('yonetim-odemeler:telefon.cekmece.beklet')
            : t('yonetim-odemeler:telefon.cekmece.onayla')
        }
        gonderiliyor={tekil.gonderiliyor}
        hata={tekil.hata}
        onayla={() => void tekiliOnayla()}
        vazgec={tekil.kapat}
        kapandi={() =>
          pencereKapandi(() => (acanRef.current?.isConnected ? acanRef.current : null))
        }
      >
        {acikIslem ? (
          <>
            <p className={stiller.pencereAdi}>{acikIslem.talep.ortakAdi}</p>
            <p className={stiller.tutar}>
              <TutarCumlesi
                deger={acikIslem.talep.odenecekTutar}
                kalip={t('yonetim-odemeler:telefon.kart.odenecek', TUTAR_YERI)}
                ai={yalnizBaglam(acikIslem.talep.ai)}
              />
            </p>
            <p className={stiller.metin}>{acikIslem.talep.vergiCumlesi}</p>
            <p className={stiller.metin}>
              {acikIslem.islem === 'onayla' ? (
                <Trans
                  i18nKey="yonetim-odemeler:telefon.cekmece.onayNotu"
                  values={{ tarih: tarihGunu(acikIslem.talep.odemeTarihi) }}
                  components={{ tarih: <time dateTime={acikIslem.talep.odemeTarihi} /> }}
                />
              ) : (
                t('yonetim-odemeler:telefon.cekmece.bekletNotu')
              )}
            </p>
          </>
        ) : null}
      </OnayPenceresi>

      <OnayPenceresi
        acik={topluOnay.pencereAcik}
        baslik={t('yonetim-odemeler:masaustu.secili.baslik')}
        onayMetni={t('yonetim-odemeler:onay.onayla')}
        gonderiliyor={topluOnay.gonderiliyor}
        hata={null}
        onayla={topluyuOnayla}
        vazgec={topluOnay.pencereyiKapat}
        kapandi={() => pencereKapandi(() => topluDugmeRef.current?.querySelector('button'))}
      >
        <p className={stiller.metin}>
          {t('yonetim-odemeler:onay.sayi', { sayi: topluSecilenler.length })}
        </p>
        <p className={stiller.metin}>{t('yonetim-odemeler:masaustu.secili.listeNotu')}</p>
        <List
          className={stiller.seciliListe}
          dataSource={topluSecilenler}
          rowKey="no"
          renderItem={(s) => (
            <List.Item className={stiller.seciliOge}>
              <span className={stiller.ortakAdi}>{s.ortakAdi}</span>
              <span className={stiller.seciliTutar}>
                <TutarCumlesi
                  deger={s.odenecekTutar}
                  kalip={t('yonetim-odemeler:telefon.kart.odenecek', TUTAR_YERI)}
                  ai={yalnizBaglam(s.ai)}
                />
              </span>
            </List.Item>
          )}
        />
        <p className={stiller.metin}>{t('yonetim-odemeler:onay.geriAlinamaz')}</p>
      </OnayPenceresi>
    </div>
  );
}
