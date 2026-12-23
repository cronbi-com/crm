import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { DurumEtiketi } from '@/katalog/DurumEtiketi';
import { TarihMetni } from '@/katalog/TarihMetni';
import { VeriGorunumu } from '@/katalog/VeriGorunumu';
import type { VeriModeli } from '@/katalog/VeriGorunumu/model';
import { tutar } from '@/uygulama/bicim';
import { Sayfali } from '../../ortak/Sayfali';
import { SAYFA_BOYUTU } from '../../ortak/useSayfalama';
import type { FirsatKarti } from '../useFirsatPanosu';

function Tablo({ kartlar }: { kartlar: readonly FirsatKarti[] }) {
  const { t } = useTranslation();
  const model = useMemo<VeriModeli<FirsatKarti>>(
    () => ({
      sutunlar: [
        {
          anahtar: 'ad',
          baslik: t('crm:gorunum.tablo.firsat'),
          deger: (s) => s.ad,
          tur: 'metin',
          birincil: true,
        },
        { anahtar: 'kurum', baslik: t('crm:gorunum.tablo.kurum'), deger: (s) => s.kurumAdi },
        {
          anahtar: 'asama',
          baslik: t('crm:gorunum.tablo.asama'),
          deger: (s) => <DurumEtiketi durum={s.asamaEtiketi} metin={s.asamaAdi} />,
          tur: 'durum',
        },
        {
          anahtar: 'tutar',
          baslik: t('crm:gorunum.tablo.tutar'),
          deger: (s) => tutar(s.tutar),
          tur: 'tutar',
        },
        {
          anahtar: 'kapanis',
          baslik: t('crm:gorunum.tablo.kapanis'),
          deger: (s) => (s.kapanis ? <TarihMetni deger={s.kapanis} /> : t('crm:gorunum.tablo.yok')),
          tur: 'tarih',
        },
        {
          anahtar: 'is',
          baslik: t('crm:gorunum.tablo.is'),
          deger: (s) => s.is ?? t('crm:gorunum.tablo.isYok'),
          tur: 'aciklama',
        },
      ],
      satirlar: [...kartlar],
      satirAnahtari: (s) => s.kod,
      satirBaglantisi: (s) => s.adres,
    }),
    [kartlar, t],
  );
  return <VeriGorunumu model={model} baslik={t('crm:gorunum.tablo.baslik')} aiDugmesi={false} />;
}

/**
 * Tablo görünümü. Katalogdaki veri görünümü geniş ekranda tablo, telefonda satır listesi çizer.
 * Tablo kendi kutusunda yatay kayar. Sayfa taşmaz. Satırlar sayfa sayfa açılır.
 */
export default function TabloGorunumu({ kartlar }: { kartlar: readonly FirsatKarti[] }) {
  return (
    <Sayfali satirlar={kartlar} boyut={SAYFA_BOYUTU.tablo} tur="firsat">
      {(gorunen) => <Tablo kartlar={gorunen} />}
    </Sayfali>
  );
}
