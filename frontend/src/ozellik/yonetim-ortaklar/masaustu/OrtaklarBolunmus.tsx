import { Link, useNavigate, useParams, useSearch } from '@tanstack/react-router';
import { ConfigProvider, Input, Table, Tag, type TableColumnsType } from 'antd';
import { SekmeGrubu } from '@/katalog/SekmeGrubu';
import { lazy, Suspense, useId, useState, type FormEvent, type HTMLAttributes } from 'react';
import { useTranslation } from 'react-i18next';
import { BosDurum } from '@/katalog/BosDurum';
import { HataDurumu } from '@/katalog/HataDurumu';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { MarkaliSecim } from '@/katalog/MarkaliSecim';
import { SayfaBasligi } from '@/katalog/SayfaBasligi';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { Gecis } from '@/katalog/Gecis';
import { SATIR_AI_EYLEMLERI } from '@/katalog/VeriGorunumu/model';
import { aiOznitelikleri } from '@/katalog/ai';
import { ortakAi } from '../ai';
import { tutar } from '@/uygulama/bicim';
import type { OrtakListeSatiri } from '../sorgular';
import { sekmeOku, type SekmeAdi } from '../useOrtakSekmeleri';
import { OrtaklarAkilliSuzgec } from '../parcalar/OrtaklarAkilliSuzgec';
import {
  HEPSI,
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

function Suzgec({ model }: { model: OrtaklarSayfasiModeli }) {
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
        {t('yonetim-ortaklar:liste.suzgecBasligi')}
      </h2>
      <div className={stiller.suzgec}>
        <form
          className={`${stiller.suzgecAlani} ${stiller.aramaAlani}`}
          role="search"
          aria-labelledby={baslikKimligi}
          onSubmit={gonder}
        >
          <label htmlFor={araKimligi} className={stiller.etiket}>
            {t('yonetim-ortaklar:liste.araEtiketi')}
          </label>
          <div className={stiller.aramaSatiri}>
            <Input
              id={araKimligi}
              type="search"
              className={stiller.aramaKutusu}
              value={ara}
              placeholder={t('yonetim-ortaklar:liste.araIpucu')}
              autoComplete="off"
              onChange={(olay) => setAra(olay.target.value)}
            />
            <IkincilDugme htmlType="submit">{t('yonetim-ortaklar:liste.araDugmesi')}</IkincilDugme>
          </div>
        </form>
        <div className={stiller.suzgecAlani}>
          <span id={durumKimligi} className={stiller.etiket}>
            {t('yonetim-ortaklar:liste.durumEtiketi')}
          </span>
          <SekmeGrubu<string>
            aria-labelledby={durumKimligi}
            className={stiller.secenekler}
            value={model.suzgec.durum ?? HEPSI}
            onChange={model.durumSec}
            options={[
              { value: HEPSI, label: t('yonetim-ortaklar:telefon.hepsi') },
              { value: 'etkin', label: t('yonetim-ortaklar:durum.etkin') },
              { value: 'pasif', label: t('yonetim-ortaklar:durum.pasif') },
            ]}
          />
        </div>
        <div className={stiller.suzgecAlani}>
          <MarkaliSecim
            etiket={t('yonetim-ortaklar:liste.turEtiketi')}
            value={model.suzgec.tur ?? HEPSI}
            onChange={model.turSec}
            options={[
              { value: HEPSI, label: t('yonetim-ortaklar:liste.butunTurler') },
              ...model.turSecenekleri.map((s) => ({ value: s.deger, label: s.ad })),
            ]}
          />
        </div>
      </div>
      {model.suzgecVar ? (
        <div className={stiller.eylemler}>
          <IkincilDugme onClick={model.suzgecleriTemizle}>
            {t('yonetim-ortaklar:liste.temizle')}
          </IkincilDugme>
        </div>
      ) : null}
    </section>
  );
}

function SuzgecCumleleri({ model }: { model: OrtaklarSayfasiModeli }) {
  const { t } = useTranslation();
  const { suzgec } = model;
  return (
    <div className={stiller.cumleler} aria-live="polite">
      <p className={stiller.cumle}>{t('yonetim-ortaklar:liste.sayi', { sayi: model.sayi })}</p>
      {model.seciliTurAdi ? (
        <p className={stiller.ikincilCumle}>
          {t('yonetim-ortaklar:liste.turCumlesi', { tur: model.seciliTurAdi })}
        </p>
      ) : null}
      {suzgec.durum === 'etkin' ? (
        <p className={stiller.ikincilCumle}>{t('yonetim-ortaklar:liste.etkinCumlesi')}</p>
      ) : null}
      {suzgec.durum === 'pasif' ? (
        <p className={stiller.ikincilCumle}>{t('yonetim-ortaklar:liste.pasifCumlesi')}</p>
      ) : null}
      {suzgec.ara ? (
        <p className={stiller.ikincilCumle}>
          {t('yonetim-ortaklar:liste.araCumlesi', { ara: suzgec.ara })}
        </p>
      ) : null}
    </div>
  );
}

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
        <SuzgecCumleleri model={model} />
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
      <SuzgecCumleleri model={model} />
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
  const model = useOrtaklarSayfasi(adres.suzgec, adres.suzgeciDegistir);

  return (
    <div className={stiller.sayfa}>
      <SayfaBasligi
        baslik={t('yonetim-ortaklar:rotalar.yonetim-ortaklar.baslik')}
        aciklama={t('yonetim-ortaklar:rotalar.yonetim-ortaklar.soru')}
      />
      {model.durum === 'yasak' ? (
        <HataDurumu baslik={t('yonetim-ortaklar:hata.yasakBaslik')} aciklama={model.hataMesaji} />
      ) : (
        <>
          <OrtaklarAkilliSuzgec suzgec={adres.suzgec} uygula={adres.akilliSuzgeciUygula} />
          <Suzgec key={adres.suzgec.ara ?? ''} model={model} />
          <div className={stiller.bolunmus}>
            <div className={stiller.sol}>
              <Liste model={model} adres={adres} />
            </div>
            <div className={stiller.panel}>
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
    </div>
  );
}
