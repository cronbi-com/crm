import { Link, useNavigate, useParams, useSearch } from '@tanstack/react-router';
import { ConfigProvider, Table, Tag, type TableColumnsType } from 'antd';
import { lazy, Suspense, useRef, type HTMLAttributes } from 'react';
import { useTranslation } from 'react-i18next';
import { BosDurum } from '@/katalog/BosDurum';
import { HataDurumu } from '@/katalog/HataDurumu';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { aracaOdaklan, ListeDuzeni } from '@/katalog/ListeDuzeni';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { Gecis } from '@/katalog/Gecis';
import { SATIR_AI_EYLEMLERI } from '@/katalog/VeriGorunumu/model';
import { aiOznitelikleri } from '@/katalog/ai';
import { ortakAi } from '../ai';
import { tutar } from '@/uygulama/bicim';
import type { OrtakListeSatiri } from '../sorgular';
import { sekmeOku, type SekmeAdi } from '../useOrtakSekmeleri';
import { useOrtaklarUstAlani } from '../parcalar/useOrtaklarUstAlani';
import {
  suzgeciOku,
  useOrtaklarSayfasi,
  type OrtaklarSayfasiModeli,
  type OrtaklarSuzgeci,
} from '../useOrtaklarSayfasi';
import { aiSutunu, BasHarf, OrtakDurumRozeti, TABLO_TEMASI } from './parcalar';
import stiller from './masaustu.module.css';

const OrtakPaneli = lazy(() => import('./OrtakPaneli'));

const LISTE_ADRESI = '/yonetim/ortaklar';

export interface PanelAdresi {
  sekme: SekmeAdi;
  butunAylar: boolean;
}

/**
 * Bölünmüş görünümün adres durumu.
 * Süzgeç, seçili ortak, sekme ve ay seçimi adreste durur. Telefonla aynı adlar kullanılır.
 * Böylece paylaşılan adres iki yerleşimde de aynı durumu açar.
 */
function useBolunmusAdres() {
  const arama: Record<string, unknown> = useSearch({ strict: false });
  const parametreler: Record<string, string | undefined> = useParams({ strict: false });
  const gezin = useNavigate();
  const seciliKod = parametreler.ortakKodu;
  const suzgec = suzgeciOku(arama);
  const panel: PanelAdresi = { sekme: sekmeOku(arama.sekme), butunAylar: arama.aylar === 'hepsi' };

  /** `adimEkle` doğruysa geçmişe yeni adım eklenir. Düz cümleli süzgeç bunu kullanır. */
  function yaz(
    kod: string | undefined,
    yeniSuzgec: OrtaklarSuzgeci,
    yeniPanel: PanelAdresi,
    adimEkle = false,
  ) {
    return gezin({
      to: kod ? `${LISTE_ADRESI}/${kod}` : LISTE_ADRESI,
      search: {
        ...yeniSuzgec,
        ...(yeniPanel.sekme === 'ozet' ? {} : { sekme: yeniPanel.sekme }),
        ...(yeniPanel.butunAylar ? { aylar: 'hepsi' } : {}),
      },
      replace: !adimEkle && kod === seciliKod,
    });
  }

  return {
    seciliKod,
    suzgec,
    panel,
    suzgeciDegistir: (yeni: OrtaklarSuzgeci) => void yaz(seciliKod, yeni, panel),
    akilliSuzgeciUygula: (yeni: OrtaklarSuzgeci) => void yaz(seciliKod, yeni, panel, true),
    panelDegistir: (yeni: PanelAdresi) => void yaz(seciliKod, suzgec, yeni),
    secimiKaldir: () => void yaz(undefined, suzgec, { sekme: 'ozet', butunAylar: false }),
    ortakSec: (kod: string) => void yaz(kod, suzgec, { sekme: panel.sekme, butunAylar: false }),
    ortakAdresi: (kod: string) => ({
      to: `${LISTE_ADRESI}/${kod}`,
      search: {
        ...suzgec,
        ...(panel.sekme === 'ozet' ? {} : { sekme: panel.sekme }),
      },
    }),
  };
}

type BolunmusAdres = ReturnType<typeof useBolunmusAdres>;

function OrtakTablosu({ model, adres }: { model: OrtaklarSayfasiModeli; adres: BolunmusAdres }) {
  const { t } = useTranslation();
  const secili = (s: OrtakListeSatiri) => s.kod === adres.seciliKod;
  const hucre = (s: OrtakListeSatiri) => ({ className: secili(s) ? stiller.seciliHucre : '' });

  const sutunlar: TableColumnsType<OrtakListeSatiri> = [
    {
      key: 'ad',
      title: t('yonetim-ortaklar:liste.sutun.ad'),
      onCell: hucre,
      render: (_: unknown, s) => (
        <div className={stiller.adHucresi}>
          <BasHarf ad={s.ad} />
          <div className={stiller.adGovdesi}>
            <Link
              {...adres.ortakAdresi(s.kod)}
              className={stiller.adBaglantisi}
              aria-current={secili(s) ? 'page' : undefined}
              onClick={(olay) => olay.stopPropagation()}
            >
              {s.ad}
            </Link>
            <div className={stiller.etiketler}>
              <Tag variant="filled" className={stiller.turEtiketi}>
                {s.tur_adi}
              </Tag>
              <OrtakDurumRozeti durum={s.durum} />
            </div>
          </div>
        </div>
      ),
    },
    {
      key: 'buAy',
      title: t('yonetim-ortaklar:liste.sutun.buAy'),
      align: 'right',
      onCell: hucre,
      render: (_: unknown, s) => (
        <span className={stiller.tutarHucresi}>{tutar(s.bu_ay_hakedis)}</span>
      ),
    },
    {
      key: 'toplam',
      title: t('yonetim-ortaklar:liste.sutun.toplam'),
      align: 'right',
      onCell: hucre,
      render: (_: unknown, s) => (
        <span className={stiller.tutarHucresi}>{tutar(s.toplam_hakedis)}</span>
      ),
    },
    aiSutunu<OrtakListeSatiri>(
      t('yonetim-ortaklar:masaustu.aiSutunu'),
      (s) => ortakAi(t, s.kod, s.ad),
      hucre,
    ),
  ];

  return (
    <div
      className={stiller.tabloBolgesi}
      role="region"
      aria-label={t('liste:veri.tabloBolgesi', {
        baslik: t('yonetim-ortaklar:liste.tabloBasligi'),
      })}
      tabIndex={0}
    >
      <ConfigProvider theme={TABLO_TEMASI}>
        <Table<OrtakListeSatiri>
          className={stiller.tablo}
          columns={sutunlar}
          dataSource={model.satirlar}
          rowKey={(s) => s.kod}
          pagination={false}
          tableLayout="auto"
          rowClassName={() => stiller.tiklanir ?? ''}
          onRow={(s) => ({
            onClick: () => adres.ortakSec(s.kod),
            ...(aiOznitelikleri(
              'veri-tablosu-satiri',
              ortakAi(t, s.kod, s.ad),
              SATIR_AI_EYLEMLERI,
            ) as HTMLAttributes<HTMLTableRowElement>),
          })}
        />
      </ConfigProvider>
    </div>
  );
}

function Liste({ model, adres }: { model: OrtaklarSayfasiModeli; adres: BolunmusAdres }) {
  const { t } = useTranslation();
  if (model.durum === 'yukleniyor') return <YukleniyorDurumu />;
  if (model.durum === 'hata') {
    return <HataDurumu aciklama={model.hataMesaji} tekrarDene={model.tekrarDene} />;
  }
  if (model.sayi === 0) {
    return (
      <>
        <BosDurum
          baslik={t('yonetim-ortaklar:liste.bosBaslik')}
          aciklama={model.suzgecVar ? t('yonetim-ortaklar:liste.bosAciklama') : undefined}
          eylem={
            model.suzgecVar ? (
              <IkincilDugme onClick={model.suzgecleriTemizle}>
                {t('yonetim-ortaklar:liste.temizle')}
              </IkincilDugme>
            ) : undefined
          }
        />
      </>
    );
  }
  return (
    <section className={stiller.bolum} aria-label={t('yonetim-ortaklar:liste.tabloBasligi')}>
      <OrtakTablosu model={model} adres={adres} />
    </section>
  );
}

/**
 * Masaüstünde ortaklar ekranı. Solda süzülebilir tablo, sağda seçili ortağın ayrıntısı durur.
 * `/yonetim/ortaklar` adresinde sağ panel seçim bekler.
 * `/yonetim/ortaklar/$ortakKodu` adresinde o ortak seçili açılır.
 */
export default function OrtaklarBolunmus() {
  const { t } = useTranslation();
  const adres = useBolunmusAdres();
  const listeRef = useRef<HTMLDivElement>(null);
  const model = useOrtaklarSayfasi(adres.suzgec, adres.suzgeciDegistir);
  const ustAlan = useOrtaklarUstAlani(model, adres.akilliSuzgeciUygula);

  return (
    <ListeDuzeni
      baslik={t('yonetim-ortaklar:rotalar.yonetim-ortaklar.baslik')}
      soru={t('yonetim-ortaklar:rotalar.yonetim-ortaklar.soru')}
      {...ustAlan}
    >
      {model.durum === 'yasak' ? (
        <HataDurumu baslik={t('yonetim-ortaklar:hata.yasakBaslik')} aciklama={model.hataMesaji} />
      ) : (
        <>
          <div className={stiller.bolunmus}>
            <div className={stiller.sol} ref={listeRef}>
              <Liste model={model} adres={adres} />
            </div>
            <div className={stiller.panel}>
              {adres.seciliKod ? (
                <IkincilDugme
                  className={stiller.secimiKaldir}
                  onClick={() => {
                    // Düğme birazdan kaybolur. Odak listede aynı kaydın adına döner.
                    // Kayıt süzgeç yüzünden listede yoksa odak arama kutusuna gider.
                    const kayit = listeRef.current?.querySelector<HTMLElement>('a[aria-current]');
                    if (kayit) kayit.focus();
                    else aracaOdaklan(true);
                    adres.secimiKaldir();
                  }}
                >
                  {t('yonetim-ortaklar:masaustu.secimiKaldir')}
                </IkincilDugme>
              ) : null}
              <Gecis anahtar={adres.seciliKod ?? 'bos'}>
                {adres.seciliKod ? (
                  <Suspense fallback={<YukleniyorDurumu />}>
                    <OrtakPaneli
                      key={adres.seciliKod}
                      kod={adres.seciliKod}
                      adres={adres.panel}
                      adresiDegistir={adres.panelDegistir}
                    />
                  </Suspense>
                ) : (
                  <div className={stiller.yuzey}>
                    <BosDurum
                      yuzey="yok"
                      baslik={t('yonetim-ortaklar:masaustu.secimYok')}
                      aciklama={t('yonetim-ortaklar:masaustu.secimYokAciklama')}
                    />
                  </div>
                )}
              </Gecis>
            </div>
          </div>
        </>
      )}
    </ListeDuzeni>
  );
}
