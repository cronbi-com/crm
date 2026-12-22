import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AnaDugme } from '@/katalog/AnaDugme';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { UyariKutusu } from '@/katalog/UyariKutusu';
import { AyarSayfasi } from '../ayarlar/AyarSayfasi';
import stiller from '../ortak/crm.module.css';
import { FormCekmecesi } from '../ortak/FormCekmecesi';
import { IslemDurumu } from '../ortak/GorevListesi';
import { Bolum } from '../ortak/parcalar';
import { useHazirYanitlar, type HazirYanitlarModeli } from './useHazirYanitlar';

function Icerik({ model }: { model: HazirYanitlarModeli }) {
  const { t } = useTranslation();
  // `null` yeni yanıt demektir. `undefined` çekmecenin kapalı olduğunu söyler.
  const [acik, setAcik] = useState<string | null | undefined>(undefined);
  const secili = model.yanitlar.find((yanit) => yanit.kod === acik);
  return (
    <>
      <BilgiKutusu>{t('crm:destek.hazir.aciklama')}</BilgiKutusu>
      <Bolum baslik={t('crm:destek.hazir.listeBasligi')}>
        <div className={stiller.eylemler}>
          <AnaDugme onClick={() => setAcik(null)}>{t('crm:destek.hazir.ekle')}</AnaDugme>
        </div>
        <IslemDurumu sonuc={model.sonuc} hata={model.hata} />
        {model.yanitlar.length === 0 ? (
          <p className={stiller.ikincilCumle}>{t('crm:destek.hazir.bos')}</p>
        ) : (
          <ul className={stiller.huniAdimlari} aria-label={t('crm:destek.hazir.liste')}>
            {model.yanitlar.map((yanit) => (
              <li key={yanit.kod} className={stiller.huniAdimi} data-kod={yanit.kod}>
                <h3 className={stiller.kartAdi}>{yanit.baslik}</h3>
                <p className={stiller.ikincilCumle}>{yanit.konuCumlesi}</p>
                <p className={stiller.onizlemeMetni}>{yanit.icerik}</p>
                <div className={stiller.eylemler}>
                  <IkincilDugme onClick={() => setAcik(yanit.kod)}>
                    {t('crm:destek.hazir.duzenle')}
                  </IkincilDugme>
                  <IkincilDugme
                    disabled={model.siliniyor}
                    onClick={() => model.silmeyiSor(yanit.kod)}
                  >
                    {t('crm:destek.hazir.sil')}
                  </IkincilDugme>
                </div>
                {model.silinecek?.kod === yanit.kod ? (
                  <UyariKutusu
                    baslik={t('crm:destek.hazir.onayBaslik')}
                    yuzey="yok"
                    eylem={
                      <div className={stiller.eylemler}>
                        <IkincilDugme loading={model.siliniyor} onClick={() => void model.sil()}>
                          {t('crm:destek.hazir.onayla')}
                        </IkincilDugme>
                        <IkincilDugme disabled={model.siliniyor} onClick={model.vazgec}>
                          {t('crm:destek.hazir.vazgec')}
                        </IkincilDugme>
                      </div>
                    }
                  >
                    <p className={stiller.cumle}>
                      {t('crm:destek.hazir.onayAciklama', { ad: yanit.baslik })}
                    </p>
                  </UyariKutusu>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </Bolum>
      <FormCekmecesi
        acik={acik !== undefined}
        kapat={() => setAcik(undefined)}
        baslik={secili ? t('crm:destek.hazir.duzenleBasligi') : t('crm:destek.hazir.ekleBasligi')}
        form="hazir-yanit"
        baslangic={secili?.baslangic}
        gonderEtiketi={t('crm:destek.hazir.kaydet')}
        gonder={(alanlar) => model.kaydet(secili?.kod ?? null, alanlar)}
      />
    </>
  );
}

/**
 * "Hazır yanıtlar" sayfası. İşletme sahibi ve operasyon yönetir.
 * Hazır yanıt, sık yazılan yanıtın taslağıdır. Yer tutucuları sunucu talebe göre doldurur.
 */
export default function HazirYanitlarSayfasi({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  const model = useHazirYanitlar();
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
