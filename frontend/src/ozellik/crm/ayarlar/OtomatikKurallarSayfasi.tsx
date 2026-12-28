import { Switch } from 'antd';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { AnaDugme } from '@/katalog/AnaDugme';
import { EylemSatiri } from '@/katalog/EylemSatiri';
import { MarkaliSecim } from '@/katalog/MarkaliSecim';
import { UyariKutusu } from '@/katalog/UyariKutusu';
import ortak from '../ortak/crm.module.css';
import { IslemDurumu } from '../ortak/GorevListesi';
import { AyarSayfasi } from './AyarSayfasi';
import stiller from './OtomatikKurallar.module.css';
import { useOtomatikKurallar } from './useOtomatikKurallar';

/**
 * "Otomatik kurallar" sayfası. İşletme sahibi ve operasyon ekibi görür.
 * Her kural tam bir cümledir. Yanında açma düğmesi ve gerekiyorsa gün seçimi durur.
 */
export default function OtomatikKurallarSayfasi({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  const model = useOtomatikKurallar();
  const kok = useId();
  return (
    <AyarSayfasi
      baslik={t(`crm:rotalar.${adresKimligi}.baslik`)}
      soru={t(`crm:rotalar.${adresKimligi}.soru`)}
      durum={model.durum}
      hataMesaji={model.hataMesaji}
      tekrarDene={model.tekrarDene}
      altBilgi={t('crm:kural.altBilgi')}
    >
      <div className={ortak.kayit}>
        <div className={ortak.cumleler}>
          <p className={ortak.cumle}>{t('crm:kural.aciklama')}</p>
          <p className={ortak.cumle}>{t('crm:kural.haftaSonu')}</p>
        </div>
        {model.sonCalismaSorunlu ? (
          <UyariKutusu baslik={t('crm:kural.sonCalisma')}>{model.sonCalisma}</UyariKutusu>
        ) : (
          <p className={ortak.ikincilCumle}>{model.sonCalisma}</p>
        )}
        <ul className={stiller.liste} aria-label={t('crm:kural.liste')}>
          {model.kurallar.map((k) => {
            const kimlik = `${kok}-${k.kod}`;
            return (
              <li key={k.kod}>
                <div className={stiller.satir} role="group" aria-labelledby={`${kimlik}-cumle`}>
                  <div className={ortak.cumleler}>
                    <span id={`${kimlik}-cumle`} className={stiller.cumle}>
                      {k.cumle}
                    </span>
                    {k.aciklama ? <span className={ortak.ikincilCumle}>{k.aciklama}</span> : null}
                  </div>
                  <div className={stiller.ayarlar}>
                    <div className={stiller.anahtar}>
                      <Switch
                        id={kimlik}
                        checked={k.acik}
                        className={stiller.dugme}
                        onChange={(acik) => model.acKapat(k.kod, acik)}
                      />
                      <label htmlFor={kimlik} className={stiller.etiket}>
                        {t('crm:kural.calissin')}
                      </label>
                    </div>
                    {k.gun === null ? null : (
                      <MarkaliSecim
                        etiket={t('crm:kural.gun')}
                        options={model.gunSecenekleri}
                        value={k.gun}
                        disabled={!k.acik}
                        onChange={(gun) => model.gunSec(k.kod, gun)}
                      />
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
        <EylemSatiri>
          <AnaDugme disabled={!model.degisti} loading={model.bekliyor} onClick={model.kaydet}>
            {t('crm:kural.kaydet')}
          </AnaDugme>
        </EylemSatiri>
        <IslemDurumu sonuc={model.sonuc} hata={model.hata} />
      </div>
    </AyarSayfasi>
  );
}
