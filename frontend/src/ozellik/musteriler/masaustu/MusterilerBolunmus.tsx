import { Link, useNavigate, useParams, useSearch } from '@tanstack/react-router';
import { ConfigProvider, Input, Table, Tag, type TableColumnsType } from 'antd';
import { SekmeGrubu } from '@/katalog/SekmeGrubu';
import { lazy, Suspense, useId, useState, type FormEvent, type HTMLAttributes } from 'react';
import { useTranslation } from 'react-i18next';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { BosDurum } from '@/katalog/BosDurum';
import { CevapBolumu } from '@/katalog/CevapBolumu';
import { DurumEtiketi } from '@/katalog/DurumEtiketi';
import { HataDurumu } from '@/katalog/HataDurumu';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { SayfaBasligi } from '@/katalog/SayfaBasligi';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { SATIR_AI_EYLEMLERI } from '@/katalog/VeriGorunumu/model';
import { aiOznitelikleri } from '@/katalog/ai';
import { Gecis } from '@/katalog/Gecis';
import { ozetAi, yalnizBaglam } from '../ai';
import { tutar } from '@/uygulama/bicim';
import { MusterilerAkilliSuzgec } from '../parcalar/MusterilerAkilliSuzgec';
import type { SecimDegeri } from '../useMusteriler';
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

function Suzgec({ model }: { model: MusteriListesiModeli }) {
  const { t } = useTranslation();
  const baslikKimligi = useId();
  const araKimligi = useId();
  const durumKimligi = useId();
  const [ara, setAra] = useState(model.suzgec.ara ?? '');

  function gonder(olay: FormEvent<HTMLFormElement>) {
    olay.preventDefault();
    model.aramaYap(ara);
  }

  return (
    <section className={stiller.yuzey} aria-labelledby={baslikKimligi}>
      <h2 id={baslikKimligi} className={stiller.altBaslik}>
        {t('musteriler:telefon.suzgecBasligi')}
      </h2>
      <div className={stiller.suzgec}>
        <form
          className={`${stiller.suzgecAlani} ${stiller.aramaAlani}`}
          role="search"
          aria-labelledby={baslikKimligi}
          onSubmit={gonder}
        >
          <label htmlFor={araKimligi} className={stiller.etiket}>
            {t('musteriler:telefon.araEtiketi')}
          </label>
          <div className={stiller.aramaSatiri}>
            <Input
              id={araKimligi}
              type="search"
              className={stiller.aramaKutusu}
              value={ara}
              placeholder={t('musteriler:telefon.araIpucu')}
              autoComplete="off"
              onChange={(olay) => setAra(olay.target.value)}
            />
            <IkincilDugme htmlType="submit">{t('musteriler:telefon.araDugmesi')}</IkincilDugme>
          </div>
        </form>
        <div className={stiller.suzgecAlani}>
          <span id={durumKimligi} className={stiller.etiket}>
            {t('musteriler:secim.etiket')}
          </span>
          <SekmeGrubu<string>
            aria-labelledby={durumKimligi}
            className={stiller.secenekler}
            value={model.secimDegeri}
            onChange={(deger) => model.durumSec(deger as SecimDegeri)}
            options={[
              { value: 'hepsi', label: t('musteriler:secim.hepsi') },
              { value: 'aktif', label: t('musteriler:secim.aktif') },
              { value: 'ayrildi', label: t('musteriler:secim.ayrildi') },
              { value: 'iade', label: t('musteriler:telefon.iadeKisa') },
            ]}
          />
        </div>
      </div>
      {model.suzgec.durum || model.suzgec.ara ? (
        <div className={stiller.eylemler}>
          <IkincilDugme onClick={model.temizle}>{t('musteriler:telefon.temizle')}</IkincilDugme>
        </div>
      ) : null}
    </section>
  );
}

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
  const model = useMusteriListesi(adres.hedef, adres.korunan);

  return (
    <div className={stiller.sayfa}>
      <SayfaBasligi
        baslik={t('musteriler:rotalar.musteriler.baslik')}
        aciklama={t('musteriler:rotalar.musteriler.soru')}
      />
      {model.ozet.length > 0 ? (
        <CevapBolumu baslik={model.ozetBasligi} ai={ozetAi(model.ozetBasligi, model.personel)}>
          {model.ozet.map((cumle) => (
            <p key={cumle}>{cumle}</p>
          ))}
        </CevapBolumu>
      ) : null}
      {model.yetkiYok ? (
        <BilgiKutusu>{t('musteriler:durum.yetkiYok')}</BilgiKutusu>
      ) : (
        <>
          {model.hata ? null : <MusterilerAkilliSuzgec model={model} />}
          {model.hata ? null : <Suzgec key={model.suzgec.ara ?? ''} model={model} />}
          <div className={stiller.bolunmus}>
            <div className={stiller.sol}>
              <Liste model={model} adres={adres} />
            </div>
            <div className={stiller.panel}>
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
        </>
      )}
      {model.kartlar.length > 0 ? (
        <BilgiKutusu baslik={t('musteriler:bilgi.baslik')}>
          <p className={stiller.cumle}>{t('musteriler:bilgi.kapatan')}</p>
          <p className={stiller.cumle}>{t('musteriler:bilgi.tanistirma')}</p>
        </BilgiKutusu>
      ) : null}
    </div>
  );
}
