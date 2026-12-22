import { Avatar, ConfigProvider, Skeleton, Table, type TableColumnsType } from 'antd';
import { useId, type HTMLAttributes } from 'react';
import { useTranslation } from 'react-i18next';
import { aiOznitelikleri } from '@/katalog/ai';
import { AiDugmesi } from '@/katalog/AiDugmesi';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { Grafik } from '@/katalog/Grafik';
import { HataDurumu } from '@/katalog/HataDurumu';
import type { HuniGorunumu, HuniSatiri } from '../useHuni';
import { TABLO_TEMASI } from './tabloTemasi';
import stiller from './masaustu.module.css';

type RenkliSatir = HuniSatiri & { renk: string | undefined };

/**
 * Masaüstü huni paneli: solda huni grafiği, sağda adım tablosu.
 * Grafik görsel yardımdır. Asıl bilgi tablodaki cümlelerdedir.
 * Her adım satırının son hücresinde o adımın AI düğmesi durur.
 */
export function HuniPaneli({ h }: { h: HuniGorunumu }) {
  const { t } = useTranslation();
  const baslikKimligi = useId();
  if (h.gizli || h.bos) return null;

  let renkSirasi = 0;
  const satirlar: RenkliSatir[] = h.satirlar.map((s) => ({
    ...s,
    renk: s.olculdu ? String(renkSirasi++) : undefined,
  }));

  const sutunlar: TableColumnsType<RenkliSatir> = [
    {
      key: 'adim',
      title: t('baglantilar:huni.tablo.adim'),
      onCell: () => ({ style: { minWidth: '10rem' } }),
      render: (_: unknown, s) => (
        <div className={stiller.adimHucresi}>
          <Avatar className={stiller.sira} size={44} aria-hidden="true">
            {s.sira}
          </Avatar>
          <span className={stiller.adimAdi}>
            {s.renk !== undefined ? (
              <span className={stiller.isaret} data-renk={s.renk} aria-hidden="true" />
            ) : null}
            {s.ad}
          </span>
        </div>
      ),
    },
    {
      key: 'durum',
      title: t('baglantilar:huni.tablo.durum'),
      // Cümle sütunları 12rem altına inmez. Böylece AI sütunuyla tablo geniş ekranda kaymadan sığar.
      onCell: () => ({ style: { minWidth: '12rem' } }),
      render: (_: unknown, s) => s.cumle,
    },
    {
      key: 'kayip',
      title: t('baglantilar:huni.tablo.kayip'),
      onCell: () => ({ style: { minWidth: '12rem' } }),
      render: (_: unknown, s) => (
        <span className={stiller.ikincil}>{s.kayip ?? t('baglantilar:huni.tablo.ilkAdim')}</span>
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

  let govde: React.ReactNode;
  if (h.hata) {
    govde = <HataDurumu tekrarDene={h.tekrarDene} />;
  } else if (h.yukleniyor) {
    govde = (
      <div aria-busy="true">
        <p className={stiller.ikincil}>{t('baglantilar:huni.yukleniyor')}</p>
        <Skeleton active title={false} paragraph={{ rows: 6 }} />
      </div>
    );
  } else {
    const tablo = (
      <div
        className={stiller.tabloBolgesi}
        role="region"
        aria-label={t('baglantilar:huni.tablo.bolge')}
        tabIndex={0}
      >
        <ConfigProvider theme={TABLO_TEMASI}>
          <Table<RenkliSatir>
            className={stiller.tablo}
            columns={sutunlar}
            dataSource={satirlar}
            rowKey={(s) => s.adim}
            onRow={(s) =>
              aiOznitelikleri('huni-adimi', s.ai) as HTMLAttributes<HTMLTableRowElement>
            }
            pagination={false}
            tableLayout="auto"
          />
        </ConfigProvider>
      </div>
    );
    govde = (
      <div className={stiller.huniDuzeni}>
        <div className={stiller.grafikAlani}>
          {h.grafikCizilir ? (
            <Grafik ozet={h.ozet} secenek={h.secenek} yukseklik={360} ai={h.grafikAi} />
          ) : (
            <BilgiKutusu>{h.ozet}</BilgiKutusu>
          )}
        </div>
        {tablo}
      </div>
    );
  }

  return (
    <section className={stiller.huniBolumu} aria-labelledby={baslikKimligi}>
      <div className={stiller.bolumUst}>
        <h2 id={baslikKimligi} className={stiller.baslik}>
          {h.baslik}
        </h2>
        <p className={stiller.cumle}>{h.aciklama}</p>
        {h.baglantiCumlesi ? <p className={stiller.ikincil}>{h.baglantiCumlesi}</p> : null}
      </div>
      {govde}
    </section>
  );
}
