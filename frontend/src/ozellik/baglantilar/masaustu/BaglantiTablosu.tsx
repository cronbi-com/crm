import { ConfigProvider, Table, type TableColumnsType } from 'antd';
import type { HTMLAttributes } from 'react';
import { aiOznitelikleri } from '@/katalog/ai';
import { AiDugmesi } from '@/katalog/AiDugmesi';
import { useEffect, useId, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { AnaDugme } from '@/katalog/AnaDugme';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import type { BaglantiSatiri, BaglantilarGorunumu, KopyaHedefi } from '../useBaglantilar';
import { TABLO_TEMASI } from './tabloTemasi';
import stiller from './masaustu.module.css';

function Duyuru({ satir, hedef }: { satir: BaglantiSatiri; hedef: KopyaHedefi }) {
  const metin = satir.duyuruHedefi === hedef ? satir.duyuru : null;
  return (
    <p
      role="status"
      className={stiller.duyuru}
      data-hata={metin && satir.duyuruHata ? 'evet' : undefined}
    >
      {metin}
    </p>
  );
}

/** Bağlantı hücresi. "Daha fazla" sonrası odak ilk yeni bağlantının başlığına gelir. */
function BaglantiHucresi({ satir }: { satir: BaglantiSatiri }) {
  const baslikRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (satir.odakla) baslikRef.current?.focus();
  }, [satir.odakla]);
  return (
    <div className={stiller.baglantiHucresi} data-baglanti={satir.kod}>
      <h3 ref={baslikRef} tabIndex={-1} className={stiller.satirBasligi}>
        {satir.baslik}
      </h3>
      <p className={stiller.adres} translate="no">
        {satir.adres}
      </p>
      <p className={stiller.ikincil}>{satir.gecerlilik}</p>
    </div>
  );
}

/**
 * Masaüstü bağlantı tablosu. Tablo kendi bölgesinde yana kayar.
 * Bir satır açılınca sayıların cümleleri ve hazır paylaşım metni görünür.
 * Her satırın son hücresinde bağlantının AI düğmesi durur.
 */
export function BaglantiTablosu({ v }: { v: BaglantilarGorunumu }) {
  const { t } = useTranslation();
  const baslikKimligi = useId();
  const KopyalaDugmesi = v.tekBaglanti ? AnaDugme : IkincilDugme;

  const sutunlar: TableColumnsType<BaglantiSatiri> = [
    {
      key: 'baglanti',
      title: t('baglantilar:tablo.sutun.baglanti'),
      onCell: () => ({ style: { minWidth: '20rem' } }),
      render: (_: unknown, s) => <BaglantiHucresi satir={s} />,
    },
    {
      key: 'tiklama',
      title: t('baglantilar:tablo.sutun.tiklama'),
      align: 'right',
      onCell: () => ({ style: { minWidth: '6rem' }, className: stiller.sayiHucresi }),
      render: (_: unknown, s) => s.sayilar.tiklama ?? t('baglantilar:tablo.olculmuyor'),
    },
    {
      key: 'tanistirma',
      title: t('baglantilar:tablo.sutun.tanistirma'),
      align: 'right',
      onCell: () => ({ style: { minWidth: '7rem' }, className: stiller.sayiHucresi }),
      render: (_: unknown, s) => s.sayilar.tanistirma,
    },
    {
      key: 'satis',
      title: t('baglantilar:tablo.sutun.satis'),
      align: 'right',
      onCell: () => ({ style: { minWidth: '7rem' }, className: stiller.sayiHucresi }),
      render: (_: unknown, s) => s.sayilar.satis,
    },
    {
      key: 'olusturma',
      title: t('baglantilar:tablo.sutun.olusturma'),
      onCell: () => ({ style: { minWidth: '10rem' } }),
      render: (_: unknown, s) => s.sayilar.olusturma,
    },
    {
      key: 'islem',
      title: t('baglantilar:tablo.sutun.islem'),
      onCell: () => ({ style: { minWidth: '13rem' } }),
      render: (_: unknown, s) => (
        <div className={stiller.islemler}>
          <KopyalaDugmesi onClick={() => void v.kopyala(s.kod, 'adres')}>
            {v.etiketler.adresKopyala}
          </KopyalaDugmesi>
          {v.paylasilabilir ? (
            <IkincilDugme onClick={() => void v.paylas(s.kod)}>{v.etiketler.paylas}</IkincilDugme>
          ) : null}
          <Duyuru satir={s} hedef="adres" />
        </div>
      ),
    },
    {
      // Satırın sonundaki AI düğmesi. Sütun başlığı yalnız ekran okuyucu içindir.
      // Sütun tablo yana kaysa da sağ kenarda kalır. Böylece düğme her zaman görünür.
      key: 'ai',
      title: <span className={stiller.gorunmez}>{t('baglantilar:ai.sutun')}</span>,
      align: 'right',
      onHeaderCell: () => ({ className: stiller.aiHucresi }),
      onCell: () => ({ className: stiller.aiHucresi }),
      render: (_: unknown, s) => <AiDugmesi ai={s.ai} yer="satir" />,
    },
  ];

  return (
    <section className={stiller.bolum} aria-labelledby={baslikKimligi}>
      <div className={stiller.bolumUst}>
        <h2 id={baslikKimligi} className={stiller.baslik}>
          {t('baglantilar:tablo.baslik')}
        </h2>
        <p className={stiller.cumle}>{t('baglantilar:tablo.aciklama')}</p>
        {v.gorunenCumlesi ? <p className={stiller.ikincil}>{v.gorunenCumlesi}</p> : null}
      </div>
      <div
        className={stiller.tabloYuzeyi}
        role="region"
        aria-label={t('baglantilar:tablo.bolge')}
        tabIndex={0}
      >
        <ConfigProvider theme={TABLO_TEMASI}>
          <Table<BaglantiSatiri>
            className={stiller.tablo}
            columns={sutunlar}
            dataSource={v.satirlar}
            rowKey={(s) => s.kod}
            onRow={(s) =>
              aiOznitelikleri('baglanti-satiri', s.ai) as HTMLAttributes<HTMLTableRowElement>
            }
            pagination={false}
            tableLayout="auto"
            expandable={{
              expandedRowRender: (s) => (
                <div className={stiller.acilim}>
                  <div className={stiller.sayiCumleleri}>
                    <p>{s.tiklama}</p>
                    <p>{s.tanistirma}</p>
                    {s.satis ? <p>{s.satis}</p> : null}
                    <p>{s.olusturma}</p>
                  </div>
                  <div className={stiller.metinGrubu}>
                    <p className={stiller.etiket}>{v.etiketler.metin}</p>
                    <p className={stiller.paylasimMetni}>{s.paylasimMetni}</p>
                    <div>
                      <IkincilDugme onClick={() => void v.kopyala(s.kod, 'metin')}>
                        {v.etiketler.metinKopyala}
                      </IkincilDugme>
                    </div>
                    <Duyuru satir={s} hedef="metin" />
                  </div>
                </div>
              ),
            }}
          />
        </ConfigProvider>
      </div>
    </section>
  );
}
