import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AnaDugme } from '@/katalog/AnaDugme';
import { EylemSatiri } from '@/katalog/EylemSatiri';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { UyariKutusu } from '@/katalog/UyariKutusu';
import { AyarSayfasi } from '../ayarlar/AyarSayfasi';
import stiller from '../ortak/crm.module.css';
import { AyarSatiri, AyarSatirlari } from '../ortak/duzen';
import { Bolum } from '../ortak/parcalar';
import { FormCekmecesi } from '../ortak/FormCekmecesi';
import { IslemDurumu } from '../ortak/GorevListesi';
import { useAcilisKaydi } from '../ortak/useAcilisKaydi';
import { useHazirYanitlar, type HazirYanitlarModeli } from './useHazirYanitlar';

function Icerik({
  model,
  duzenle,
}: {
  model: HazirYanitlarModeli;
  duzenle: (kod: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <Bolum baslik={t('crm:destek.hazir.listeBasligi')} gizliBaslik>
      <IslemDurumu sonuc={model.sonuc} hata={model.hata} />
      {model.yanitlar.length === 0 ? (
        <p className={stiller.ikincilCumle}>{t('crm:destek.hazir.bos')}</p>
      ) : (
        <AyarSatirlari etiket={t('crm:destek.hazir.liste')}>
          {model.yanitlar.map((yanit) => (
            <AyarSatiri
              key={yanit.kod}
              kod={yanit.kod}
              ad={yanit.baslik}
              altBilgi={<p className={stiller.ikincilCumle}>{yanit.konuCumlesi}</p>}
              eylemler={
                <>
                  <IkincilDugme onClick={() => duzenle(yanit.kod)}>
                    {t('crm:destek.hazir.duzenle')}
                  </IkincilDugme>
                  <IkincilDugme
                    disabled={model.siliniyor}
                    onClick={() => model.silmeyiSor(yanit.kod)}
                  >
                    {t('crm:destek.hazir.sil')}
                  </IkincilDugme>
                </>
              }
              alt={
                model.silinecek?.kod === yanit.kod ? (
                  <UyariKutusu
                    baslik={t('crm:destek.hazir.onayBaslik')}
                    yuzey="yok"
                    eylem={
                      <EylemSatiri>
                        <IkincilDugme loading={model.siliniyor} onClick={() => void model.sil()}>
                          {t('crm:destek.hazir.onayla')}
                        </IkincilDugme>
                        <IkincilDugme disabled={model.siliniyor} onClick={model.vazgec}>
                          {t('crm:destek.hazir.vazgec')}
                        </IkincilDugme>
                      </EylemSatiri>
                    }
                  >
                    <p className={stiller.cumle}>
                      {t('crm:destek.hazir.onayAciklama', { ad: yanit.baslik })}
                    </p>
                  </UyariKutusu>
                ) : null
              }
            >
              <p className={stiller.onizlemeMetni}>{yanit.icerik}</p>
            </AyarSatiri>
          ))}
        </AyarSatirlari>
      )}
    </Bolum>
  );
}

/**
 * "Hazır yanıtlar" sayfası. İşletme sahibi ve operasyon yönetir.
 * Hazır yanıt, sık yazılan yanıtın taslağıdır. Yer tutucuları sunucu talebe göre doldurur.
 */
export default function HazirYanitlarSayfasi({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  const model = useHazirYanitlar();
  // `null` yeni yanıt demektir. `undefined` çekmecenin kapalı olduğunu söyler.
  const [acik, setAcik] = useState<string | null | undefined>(undefined);
  const secili = model.yanitlar.find((yanit) => yanit.kod === acik);
  const duzenlenen = typeof acik === 'string';
  const acilis = useAcilisKaydi(
    duzenlenen,
    secili ? { degerler: secili.baslangic, surum: secili.surum } : null,
  );
  // Kapanan pencerenin başlığı ve değerleri kapanış hareketi bitene kadar değişmez.
  const [sonDuzenlenen, setSonDuzenlenen] = useState(false);
  if (acik !== undefined && sonDuzenlenen !== duzenlenen) setSonDuzenlenen(duzenlenen);
  return (
    <AyarSayfasi
      baslik={t(`crm:rotalar.${adresKimligi}.baslik`)}
      soru={t(`crm:rotalar.${adresKimligi}.soru`)}
      durum={model.durum}
      hataMesaji={model.hataMesaji}
      tekrarDene={model.tekrarDene}
      eylem={<AnaDugme onClick={() => setAcik(null)}>{t('crm:destek.hazir.ekle')}</AnaDugme>}
      altBilgi={t('crm:destek.hazir.aciklama')}
    >
      <Icerik model={model} duzenle={setAcik} />
      <FormCekmecesi
        acik={acik !== undefined}
        kapat={() => setAcik(undefined)}
        baslik={
          sonDuzenlenen ? t('crm:destek.hazir.duzenleBasligi') : t('crm:destek.hazir.ekleBasligi')
        }
        form="hazir-yanit"
        acilis={sonDuzenlenen ? acilis : undefined}
        gonderEtiketi={t('crm:destek.hazir.kaydet')}
        gonder={(alanlar) => model.kaydet(acik ?? null, alanlar, acilis.surum)}
      />
    </AyarSayfasi>
  );
}
