import { useTranslation } from 'react-i18next';
import { CevapBolumu } from '@/katalog/CevapBolumu';
import { SayfaBasligi } from '@/katalog/SayfaBasligi';
import { KisiListesi } from './parcalar/KisiListesi';
import { SoruListesi } from './parcalar/SoruListesi';
import { useYardim } from './useYardim';
import { yardimAi } from './ai';
import stiller from './YardimSayfasi.module.css';

/** Yardım ekranı. Kime sorulacağını, sık soruları ve iletişim yollarını gösterir. */
export default function YardimSayfasi({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  const model = useYardim();
  return (
    <div className={stiller.sayfa}>
      <SayfaBasligi
        baslik={t(`yardim:rotalar.${adresKimligi}.baslik`)}
        aciklama={t(`yardim:rotalar.${adresKimligi}.soru`)}
      />
      <CevapBolumu yogun ai={yardimAi(t, t('yardim:ai.ozet'))}>
        <p>{model.cevap.ana}</p>
        <p>{model.cevap.ek}</p>
      </CevapBolumu>
      <KisiListesi
        baslik={model.kisilerBasligi}
        durum={model.kisiDurumu}
        hataMesaji={model.kisiHatasi}
        yenidenIste={model.kisileriYenidenIste}
        kisiler={model.kisiler}
      />
      <SoruListesi baslik={model.sorularBasligi} sorular={model.sorular} />
    </div>
  );
}
