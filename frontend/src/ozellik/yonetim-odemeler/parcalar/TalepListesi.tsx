import { useTranslation } from 'react-i18next';
import { DurumEtiketi } from '@/katalog/DurumEtiketi';
import { VeriGorunumu, type VeriModeli } from '@/katalog/VeriGorunumu';
import type { TalepSatiri } from '../useOdemeTalepleri';
import stiller from './TalepListesi.module.css';

export interface TalepListesiOzellikleri {
  baslik: string;
  satirlar: TalepSatiri[];
}

/** Telefonda satır listesi, geniş ekranda tablo. Vergi ayrıntısı ayrı sütunlardadır. */
export function TalepListesi({ baslik, satirlar }: TalepListesiOzellikleri) {
  const { t } = useTranslation();
  const model: VeriModeli<TalepSatiri> = {
    satirAnahtari: (s) => s.no,
    satirlar,
    sutunlar: [
      {
        anahtar: 'ortak',
        baslik: t('yonetim-odemeler:liste.ortak'),
        birincil: true,
        tur: 'metin',
        enAzGenislik: 14,
        deger: (s) => (
          <span className={stiller.ortak}>
            <span>{s.ortakAdi}</span>
            <span className={stiller.ikincil}>{s.talepNo}</span>
          </span>
        ),
      },
      {
        anahtar: 'kdvHaric',
        baslik: t('yonetim-odemeler:liste.kdvHaric'),
        tur: 'tutar',
        deger: (s) => s.kdvHaric,
      },
      {
        anahtar: 'kdv',
        baslik: t('yonetim-odemeler:liste.kdv'),
        tur: 'tutar',
        enAzGenislik: 11,
        deger: (s) => s.kdv,
      },
      {
        anahtar: 'stopaj',
        baslik: t('yonetim-odemeler:liste.stopaj'),
        tur: 'tutar',
        enAzGenislik: 11,
        deger: (s) => s.stopaj,
      },
      {
        anahtar: 'odenecek',
        baslik: t('yonetim-odemeler:liste.odenecek'),
        tur: 'tutar',
        deger: (s) => <strong>{s.odenecek}</strong>,
      },
      {
        anahtar: 'belge',
        baslik: t('yonetim-odemeler:liste.belge'),
        tur: 'metin',
        enAzGenislik: 12,
        deger: (s) => s.belge,
      },
      {
        anahtar: 'belgeDurumu',
        baslik: t('yonetim-odemeler:liste.belgeDurumu'),
        tur: 'durum',
        enAzGenislik: 12,
        deger: (s) => <DurumEtiketi durum={s.belgeDurumu.durum} metin={s.belgeDurumu.metin} />,
      },
      {
        anahtar: 'durum',
        baslik: t('yonetim-odemeler:liste.durum'),
        tur: 'durum',
        enAzGenislik: 10,
        deger: (s) => <DurumEtiketi durum={s.durum.durum} metin={s.durum.metin} />,
      },
      {
        anahtar: 'odemeGunu',
        baslik: t('yonetim-odemeler:liste.odemeGunu'),
        tur: 'tarih',
        deger: (s) => s.odemeGunu,
      },
    ],
  };
  return <VeriGorunumu model={model} baslik={baslik} />;
}
