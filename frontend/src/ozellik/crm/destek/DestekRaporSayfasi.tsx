import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { CevapBolumu } from '@/katalog/CevapBolumu';
import { VeriGorunumu } from '@/katalog/VeriGorunumu';
import type { VeriModeli } from '@/katalog/VeriGorunumu/model';
import { sayi } from '@/uygulama/bicim';
import { AyarSayfasi } from '../ayarlar/AyarSayfasi';
import stiller from '../ortak/crm.module.css';
import { IkiSutun } from '../ortak/duzen';
import { Bolum } from '../ortak/parcalar';
import {
  useDestekRaporu,
  type DestekRaporuModeli,
  type DestekSorumluSatiri,
} from './useDestekRaporu';

function Icerik({ model }: { model: DestekRaporuModeli }) {
  const { t } = useTranslation();
  const tablo = useMemo<VeriModeli<DestekSorumluSatiri>>(
    () => ({
      sutunlar: [
        {
          anahtar: 'ad',
          baslik: t('crm:destek.rapor.tablo.sorumlu'),
          deger: (s) => s.ad,
          tur: 'metin',
          birincil: true,
        },
        { anahtar: 'acik', baslik: t('crm:destek.rapor.tablo.acik'), deger: (s) => sayi(s.acik) },
        {
          anahtar: 'cozulen',
          baslik: t('crm:destek.rapor.tablo.cozulen'),
          deger: (s) => sayi(s.cozulen),
        },
        {
          anahtar: 'gecen',
          baslik: t('crm:destek.rapor.tablo.gecen'),
          deger: (s) => sayi(s.gecen),
        },
      ],
      satirlar: [...model.sorumlular],
      satirAnahtari: (s) => s.anahtar,
      satirBaglantisi: (s) => s.adres,
    }),
    [model.sorumlular, t],
  );
  return (
    <>
      <CevapBolumu baslik={t('crm:destek.rapor.ozetBasligi')} yogun>
        {model.cumleler.map((cumle) => (
          <p key={cumle}>{cumle}</p>
        ))}
      </CevapBolumu>
      <IkiSutun
        yan={
          <Bolum baslik={t('crm:destek.rapor.kategoriBasligi')}>
            <div className={stiller.cumleler}>
              {model.kategoriler.map((cumle) => (
                <p key={cumle} className={stiller.cumle}>
                  {cumle}
                </p>
              ))}
            </div>
          </Bolum>
        }
      >
        <Bolum baslik={t('crm:destek.rapor.sorumluBasligi')}>
          {model.sorumlular.length === 0 ? (
            <p className={stiller.ikincilCumle}>{t('crm:destek.rapor.sorumluBos')}</p>
          ) : (
            <VeriGorunumu
              model={tablo}
              baslik={t('crm:destek.rapor.tablo.baslik')}
              aiDugmesi={false}
            />
          )}
        </Bolum>
      </IkiSutun>
      <BilgiKutusu>{t('crm:destek.rapor.bilgi')}</BilgiKutusu>
    </>
  );
}

/** "Destek raporu" sayfası. Sayıları, süreleri ve oranı sunucu hesaplar. */
export default function DestekRaporSayfasi({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  const model = useDestekRaporu();
  return (
    <AyarSayfasi
      baslik={t(`crm:rotalar.${adresKimligi}.baslik`)}
      soru={t(`crm:rotalar.${adresKimligi}.soru`)}
      durum={model.durum}
      hataMesaji={model.hataMesaji}
      tekrarDene={model.tekrarDene}
    >
      <Icerik model={model} />
    </AyarSayfasi>
  );
}
