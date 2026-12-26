import { Link, useNavigate, useParams, useSearch } from '@tanstack/react-router';
import { ConfigProvider, Table, Tag, type TableColumnsType } from 'antd';
import { lazy, Suspense, useRef, type HTMLAttributes } from 'react';
import { useTranslation } from 'react-i18next';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { BosDurum } from '@/katalog/BosDurum';
import { DurumEtiketi } from '@/katalog/DurumEtiketi';
import { HataDurumu } from '@/katalog/HataDurumu';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { aracaOdaklan, ListeDuzeni } from '@/katalog/ListeDuzeni';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { SATIR_AI_EYLEMLERI } from '@/katalog/VeriGorunumu/model';
import { aiOznitelikleri } from '@/katalog/ai';
import { Gecis } from '@/katalog/Gecis';
import { yalnizBaglam } from '../ai';
import { tutar } from '@/uygulama/bicim';
import { KurumFarki } from '../parcalar/MusterininKurumu';
import { useMusteriUstAlani } from '../parcalar/useMusteriUstAlani';
import {
  musteriSuzgeciOku,
  useMusteriListesi,
  type MusteriKarti,
  type MusteriListesiModeli,
} from '../useMusteriListesi';
import { aiSutunu, BasHarf, DURUM_ETIKETLERI, TABLO_TEMASI } from './parcalar';
import stiller from './masaustu.module.css';

const MusteriPaneli = lazy(() => import('./MusteriPaneli'));

const LISTE_ADRESI = '/musteriler';

export type PanelSekmesi = 'ozet' | 'odemeler';

export interface PanelAdresi {
  sekme: PanelSekmesi;
  butunOdemeler: boolean;
}

function panelSorgusu(panel: PanelAdresi): Record<string, string> {
  return {
    ...(panel.sekme === 'ozet' ? {} : { sekme: panel.sekme }),
    ...(panel.butunOdemeler ? { odemeler: 'hepsi' } : {}),
  };
}

/**
 * Bölünmüş görünümün adres durumu.
 * Süzgeç, seçili müşteri, sekme ve ödeme seçimi adreste durur.
 * Telefonla aynı adlar kullanılır. Paylaşılan adres iki yerleşimde de aynı durumu açar.
 */
function useBolunmusAdres() {
  const arama: Record<string, unknown> = useSearch({ strict: false });
  const parametreler: Record<string, string | undefined> = useParams({ strict: false });
  const gezin = useNavigate();
  const seciliKod = parametreler.musteriKodu;
  const panel: PanelAdresi = {
    sekme: arama.sekme === 'odemeler' ? 'odemeler' : 'ozet',
    butunOdemeler: arama.odemeler === 'hepsi',
  };
  const suzgec = musteriSuzgeciOku(arama);
  const hedef = seciliKod ? `${LISTE_ADRESI}/${seciliKod}` : LISTE_ADRESI;

  return {
    seciliKod,
    hedef,
    korunan: seciliKod ? panelSorgusu(panel) : {},
    panel,
    panelDegistir: (yeni: PanelAdresi) =>
      void gezin({ to: hedef, search: { ...suzgec, ...panelSorgusu(yeni) }, replace: true }),
    secimiKaldir: () => void gezin({ to: LISTE_ADRESI, search: { ...suzgec } }),
    musteriSec: (kod: string) =>
      void gezin({
        to: `${LISTE_ADRESI}/${kod}`,
        search: { ...suzgec, ...panelSorgusu({ sekme: panel.sekme, butunOdemeler: false }) },
      }),
    musteriAdresi: (kod: string) => ({
      to: `${LISTE_ADRESI}/${kod}`,
      search: { ...suzgec, ...panelSorgusu({ sekme: panel.sekme, butunOdemeler: false }) },
    }),
  };
}

type BolunmusAdres = ReturnType<typeof useBolunmusAdres>;

function MusteriTablosu({ model, adres }: { model: MusteriListesiModeli; adres: BolunmusAdres }) {
  const { t } = useTranslation();
  const secili = (k: MusteriKarti) => k.kod === adres.seciliKod;
  const hucre = (k: MusteriKarti) => ({ className: secili(k) ? stiller.seciliHucre : '' });

  const sutunlar: TableColumnsType<MusteriKarti> = [
    {
      key: 'ad',
      title: t('musteriler:masaustu.sutun.ad'),
      onCell: hucre,
      render: (_: unknown, k) => (
        <div className={stiller.adHucresi}>
          <BasHarf ad={k.ad} />
          <div className={stiller.adGovdesi}>
            <Link
              {...adres.musteriAdresi(k.kod)}
              className={stiller.adBaglantisi}
              aria-current={secili(k) ? 'page' : undefined}
              onClick={(olay) => olay.stopPropagation()}
            >
              {k.ad}
            </Link>
            <div className={stiller.etiketler}>
              <DurumEtiketi
                durum={DURUM_ETIKETLERI[k.durum]}
                metin={k.durumMetni}
                ai={yalnizBaglam(k.ai)}
              />
              <Tag variant="filled" className={stiller.turEtiketi}>
                {k.paket}
              </Tag>
            </div>
          </div>
        </div>
      ),
    },
    {
      key: 'kazanc',
      title: model.personel
        ? t('musteriler:telefon.hakedisProje')
        : t('musteriler:telefon.hakedisOrtak'),
      align: 'right',
      // Uzun başlık kelime arasından sarılır. Böylece tutar AI sütununun altında kalmaz.
      onHeaderCell: () => ({ className: stiller.sarilanBaslik }),
      onCell: hucre,
      render: (_: unknown, k) => <span className={stiller.tutarHucresi}>{tutar(k.kazanc)}</span>,
    },
    aiSutunu<MusteriKarti>(t('musteriler:masaustu.aiSutunu'), (k) => k.ai, hucre),
  ];

  return (
    <div
      className={stiller.tabloBolgesi}
      role="region"
      aria-label={t('liste:veri.tabloBolgesi', { baslik: t('musteriler:liste.baslik') })}
      tabIndex={0}
    >
      <ConfigProvider theme={TABLO_TEMASI}>
        <Table<MusteriKarti>
          className={stiller.tablo}
          columns={sutunlar}
          dataSource={model.kartlar}
          rowKey={(k) => k.kod}
          pagination={false}
          tableLayout="auto"
          rowClassName={() => stiller.tiklanir ?? ''}
          onRow={(k) => ({
            onClick: () => adres.musteriSec(k.kod),
            ...(aiOznitelikleri(
              'veri-tablosu-satiri',
              k.ai,
              SATIR_AI_EYLEMLERI,
            ) as HTMLAttributes<HTMLTableRowElement>),
          })}
        />
      </ConfigProvider>
    </div>
  );
}

function Liste({ model, adres }: { model: MusteriListesiModeli; adres: BolunmusAdres }) {
  const { t } = useTranslation();
  if (model.yukleniyor) return <YukleniyorDurumu metin={t('musteriler:durum.yukleniyor')} />;
  if (model.hata) {
    return <HataDurumu baslik={t('musteriler:durum.hataBaslik')} tekrarDene={model.tekrarDene} />;
  }
  if (model.bos) {
    const { bos } = model;
    return (
      <BosDurum
        baslik={bos.baslik}
        aciklama={bos.aciklama}
        eylem={
          bos.hepsiniGoster ? (
            <IkincilDugme onClick={() => model.durumSec('hepsi')}>{bos.hepsiniGoster}</IkincilDugme>
          ) : undefined
        }
      />
    );
  }
  if (model.aramadaYok) {
    return (
      <BosDurum
        baslik={t('musteriler:telefon.aramadaYok')}
        aciklama={t('musteriler:telefon.aramadaYokAciklama')}
        eylem={
          <IkincilDugme onClick={model.temizle}>{t('musteriler:telefon.temizle')}</IkincilDugme>
        }
      />
    );
  }
  return (
    <section className={stiller.bolum} aria-label={t('musteriler:liste.baslik')}>
      {model.aramaSonucu ? (
        <p className={stiller.cumle} aria-live="polite">
          {model.aramaSonucu}
        </p>
      ) : null}
      <MusteriTablosu model={model} adres={adres} />
      {model.dahaFazlaVar ? (
        <div className={stiller.sayfaSatiri}>
          <p className={stiller.ikincilCumle}>{model.sayfaMetni}</p>
          <IkincilDugme onClick={model.dahaFazlaGoster}>
            {t('musteriler:liste.dahaFazla')}
          </IkincilDugme>
        </div>
      ) : null}
    </section>
  );
}

/**
 * Masaüstünde müşteriler ekranı. Solda süzülebilir tablo, sağda seçili müşterinin ayrıntısı durur.
 * `/musteriler` adresinde sağ panel seçim bekler.
 * `/musteriler/$musteriKodu` adresinde o müşteri seçili açılır.
 */
export default function MusterilerBolunmus() {
  const { t } = useTranslation();
  const adres = useBolunmusAdres();
  const listeRef = useRef<HTMLDivElement>(null);
  const model = useMusteriListesi(adres.hedef, adres.korunan);
  const ustAlan = useMusteriUstAlani(model);

  return (
    <ListeDuzeni
      baslik={t('musteriler:rotalar.musteriler.baslik')}
      soru={t('musteriler:rotalar.musteriler.soru')}
      {...ustAlan}
      altBilgi={
        <>
          {model.kartlar.length > 0 ? (
            <BilgiKutusu baslik={t('musteriler:bilgi.baslik')}>
              <p className={stiller.cumle}>{t('musteriler:bilgi.kapatan')}</p>
              <p className={stiller.cumle}>{t('musteriler:bilgi.tanistirma')}</p>
            </BilgiKutusu>
          ) : null}
          {model.yetkiYok || model.hata ? null : <KurumFarki />}
        </>
      }
    >
      {model.yetkiYok ? (
        <BilgiKutusu>{t('musteriler:durum.yetkiYok')}</BilgiKutusu>
      ) : (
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
                {t('musteriler:masaustu.secimiKaldir')}
              </IkincilDugme>
            ) : null}
            <Gecis anahtar={adres.seciliKod ?? 'bos'}>
              {adres.seciliKod ? (
                <Suspense fallback={<YukleniyorDurumu />}>
                  <MusteriPaneli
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
                    baslik={t('musteriler:masaustu.secimYok')}
                    aciklama={t('musteriler:masaustu.secimYokAciklama')}
                  />
                </div>
              )}
            </Gecis>
          </div>
        </div>
      )}
    </ListeDuzeni>
  );
}
