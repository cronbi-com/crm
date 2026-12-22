import { ConfigProvider, Table, type TableColumnsType } from 'antd';
import type { HTMLAttributes } from 'react';
import { useTranslation } from 'react-i18next';
import { BosDurum } from '@/katalog/BosDurum';
import { DurumEtiketi, type EtiketDurumu } from '@/katalog/DurumEtiketi';
import { HataDurumu } from '@/katalog/HataDurumu';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { SATIR_AI_EYLEMLERI } from '@/katalog/VeriGorunumu/model';
import { aiOznitelikleri } from '@/katalog/ai';
import { talepAi, yalnizBaglam } from '../ai';
import { ay, tarih, tutar } from '@/uygulama/bicim';
import type { OdemeTalebi } from '../sorgular';
import { useOrtakOdemeSekmesi } from '../useOrtakSekmeleri';
import { aiSutunu, TABLO_TEMASI } from './parcalar';
import stiller from './masaustu.module.css';

const ETIKETLER: Record<OdemeTalebi['durum'], EtiketDurumu> = {
  bekliyor: 'bekliyor',
  onaylandi: 'onayli',
  odendi: 'odendi',
};

/**
 * Ödemeler sekmesi. Talepler tabloda durur. Tutarlar sunucudan gelir.
 * Sekme ilk açılınca yüklenir ve sorgusunu o zaman gönderir.
 */
export default function OdemelerSekmesi({ kod, ad }: { kod: string; ad: string }) {
  const { t } = useTranslation();
  const model = useOrtakOdemeSekmesi(kod);

  if (model.durum === 'yukleniyor') return <YukleniyorDurumu />;
  if (model.durum === 'yasak') {
    return (
      <HataDurumu baslik={t('yonetim-ortaklar:hata.yasakBaslik')} aciklama={model.hataMesaji} />
    );
  }
  if (model.durum === 'hata') {
    return <HataDurumu aciklama={model.hataMesaji} tekrarDene={model.tekrarDene} />;
  }
  if (model.sayi === 0) {
    return <BosDurum baslik={t('yonetim-ortaklar:telefon.odeme.bos', { ad })} />;
  }

  const durumMetni: Record<OdemeTalebi['durum'], string> = {
    bekliyor: t('yonetim-ortaklar:telefon.odeme.durum.bekliyor'),
    onaylandi: t('yonetim-ortaklar:telefon.odeme.durum.onaylandi'),
    odendi: t('yonetim-ortaklar:telefon.odeme.durum.odendi'),
  };
  const bicimMetni: Record<OdemeTalebi['odeme_bicimi'], string> = {
    nakit: t('yonetim-ortaklar:telefon.odeme.bicim.nakit'),
    ucretsiz_kullanim: t('yonetim-ortaklar:telefon.odeme.bicim.ucretsiz_kullanim'),
    bordro: t('yonetim-ortaklar:telefon.odeme.bicim.bordro'),
  };
  const belgeMetni: Record<OdemeTalebi['belge_durumu'], string> = {
    bekleniyor: t('yonetim-ortaklar:telefon.odeme.belge.bekleniyor'),
    geldi: t('yonetim-ortaklar:telefon.odeme.belge.geldi'),
    gerekmiyor: t('yonetim-ortaklar:telefon.odeme.belge.gerekmiyor'),
  };
  const sutunlar: TableColumnsType<OdemeTalebi> = [
    {
      key: 'ay',
      title: t('yonetim-ortaklar:masaustu.odemeSutun.ay'),
      render: (_: unknown, s) => <span className={stiller.tutarHucresi}>{ay(s.ay)}</span>,
    },
    {
      key: 'durum',
      title: t('yonetim-ortaklar:masaustu.odemeSutun.durum'),
      render: (_: unknown, s) => (
        <DurumEtiketi
          durum={ETIKETLER[s.durum]}
          metin={durumMetni[s.durum]}
          ai={yalnizBaglam(talepAi(t, s.no))}
        />
      ),
    },
    {
      key: 'tutar',
      title: t('yonetim-ortaklar:masaustu.odemeSutun.tutar'),
      align: 'right',
      render: (_: unknown, s) => <span className={stiller.tutarHucresi}>{tutar(s.tutar)}</span>,
    },
    {
      key: 'odenecek',
      title: t('yonetim-ortaklar:masaustu.odemeSutun.odenecek'),
      align: 'right',
      render: (_: unknown, s) =>
        s.dokum?.odenecek !== null && s.dokum?.odenecek !== undefined ? (
          <span className={stiller.tutarHucresi}>{tutar(s.dokum.odenecek)}</span>
        ) : (
          t('yonetim-ortaklar:masaustu.odenecekYok')
        ),
    },
    {
      key: 'tarih',
      title: t('yonetim-ortaklar:masaustu.odemeSutun.tarih'),
      render: (_: unknown, s) => (
        <time dateTime={s.odeme_tarihi} className={stiller.tutarHucresi}>
          {tarih(s.odeme_tarihi)}
        </time>
      ),
    },
    {
      key: 'ayrinti',
      title: t('yonetim-ortaklar:masaustu.odemeSutun.ayrinti'),
      onCell: () => ({ className: stiller.genisHucre }),
      render: (_: unknown, s) => (
        <div className={stiller.cumleler}>
          <span className={stiller.ikincilCumle}>{bicimMetni[s.odeme_bicimi]}</span>
          <span className={stiller.ikincilCumle}>{belgeMetni[s.belge_durumu]}</span>
        </div>
      ),
    },
    aiSutunu<OdemeTalebi>(t('yonetim-ortaklar:masaustu.aiSutunu'), (s) => talepAi(t, s.no)),
  ];

  return (
    <section className={stiller.bolum} aria-label={t('yonetim-ortaklar:telefon.sekme.odemeler')}>
      <div className={stiller.cumleler}>
        <p className={stiller.cumle}>
          {t('yonetim-ortaklar:telefon.odeme.sayi', { sayi: model.sayi })}
        </p>
        <p className={stiller.ikincilCumle}>
          {model.bekleyenSayisi > 0
            ? t('yonetim-ortaklar:telefon.odeme.bekleyen', { sayi: model.bekleyenSayisi })
            : t('yonetim-ortaklar:telefon.odeme.bekleyenYok')}
        </p>
        <p className={stiller.ikincilCumle}>{t('yonetim-ortaklar:masaustu.odenecekAciklama')}</p>
      </div>
      <div
        className={stiller.tabloBolgesi}
        role="region"
        aria-label={t('liste:veri.tabloBolgesi', {
          baslik: t('yonetim-ortaklar:telefon.sekme.odemeler'),
        })}
        tabIndex={0}
      >
        <ConfigProvider theme={TABLO_TEMASI}>
          <Table<OdemeTalebi>
            className={stiller.tablo}
            columns={sutunlar}
            dataSource={model.talepler}
            rowKey={(s) => s.no}
            pagination={false}
            tableLayout="auto"
            onRow={(s) =>
              aiOznitelikleri(
                'veri-tablosu-satiri',
                talepAi(t, s.no),
                SATIR_AI_EYLEMLERI,
              ) as HTMLAttributes<HTMLTableRowElement>
            }
          />
        </ConfigProvider>
      </div>
    </section>
  );
}
