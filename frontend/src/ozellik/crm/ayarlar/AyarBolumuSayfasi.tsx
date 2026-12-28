import { useTranslation } from 'react-i18next';
import { HataDurumu } from '@/katalog/HataDurumu';
import { SemaForm } from '@/katalog/semaForm';
import stiller from '../ortak/crm.module.css';
import { IslemDurumu } from '../ortak/GorevListesi';
import type { AyarBolumu } from '../sorgular';
import { AyarSayfasi } from './AyarSayfasi';
import { useAyarBolumu } from './useAyarBolumu';

export interface AyarBolumuSayfasiOzellikleri {
  bolum: AyarBolumu;
  baslik: string;
  soru: string;
  /** Bu ayarın nerede göründüğünü söyleyen cümle. */
  aciklama: string;
}

/** Tek bölümlük ayar ekranı. Form sunucunun şemasından çizilir. Yalnız işletme sahibi görür. */
export function AyarBolumuSayfasi({ bolum, baslik, soru, aciklama }: AyarBolumuSayfasiOzellikleri) {
  const { t } = useTranslation();
  const model = useAyarBolumu(bolum);
  return (
    <AyarSayfasi
      baslik={baslik}
      soru={soru}
      durum={model.durum}
      {...(model.hataMesaji ? { hataMesaji: model.hataMesaji } : {})}
      tekrarDene={model.tekrarDene}
    >
      <div className={stiller.kayit}>
        <p className={stiller.cumle}>{aciklama}</p>
        {model.sema ? (
          <section className={stiller.yuzey} aria-label={baslik}>
            <SemaForm
              key={model.formSurumu}
              sema={model.sema}
              baslangic={model.baslangic}
              onGonder={(alanlar) => void model.kaydet(alanlar)}
              gonderEtiketi={t('crm:ayarBolumu.kaydet')}
              formKimligi={`crm-ayar-${bolum}`}
            />
          </section>
        ) : (
          <HataDurumu baslik={t('crm:islem.semaHatasi')} tekrarDene={model.tekrarDene} />
        )}
        <IslemDurumu sonuc={model.sonuc} hata={model.hata} />
      </div>
    </AyarSayfasi>
  );
}
