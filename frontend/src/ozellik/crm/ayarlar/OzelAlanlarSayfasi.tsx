import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AnaDugme } from '@/katalog/AnaDugme';
import { DurumEtiketi } from '@/katalog/DurumEtiketi';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import stiller from '../ortak/crm.module.css';
import { AyarSatiri, AyarSatirlari } from '../ortak/duzen';
import { FormCekmecesi } from '../ortak/FormCekmecesi';
import { IslemDurumu } from '../ortak/GorevListesi';
import { Bolum } from '../ortak/parcalar';
import { silmeIste } from '../ortak/silme/depo';
import { useSilmeYetkisi } from '../ortak/silme/useSilmeYetkisi';
import { useAcilisKaydi } from '../ortak/useAcilisKaydi';
import { AyarSayfasi } from './AyarSayfasi';
import { useOzelAlanlar, type OzelAlanlarModeli } from './useOzelAlanlar';

function Icerik({
  model,
  duzenle,
}: {
  model: OzelAlanlarModeli;
  duzenle: (anahtar: string) => void;
}) {
  const { t } = useTranslation();
  const silebilir = useSilmeYetkisi('ozel-alanlar');
  return (
    <>
      <p className={stiller.cumle}>{model.cumle}</p>
      {silebilir && model.alanlar.some((alan) => alan.etkin) ? (
        <p className={stiller.ikincilCumle}>{t('crm:ozelAlan.acikSilinmez')}</p>
      ) : null}
      <IslemDurumu sonuc={model.sonuc} hata={model.hata} />
      {/* Alanları kayıt türüne göre sunucu gruplar. Her grup kendi başlığının altındadır. */}
      {model.gruplar.map((grup) => (
        <Bolum key={grup.hedef} baslik={grup.baslik}>
          <p className={stiller.ikincilCumle}>{grup.cumle}</p>
          {grup.alanlar.length > 0 ? (
            <AyarSatirlari etiket={grup.listeAdi}>
              {grup.alanlar.map((alan) => (
                <AyarSatiri
                  key={alan.anahtar}
                  kod={alan.anahtar}
                  ad={alan.etiket}
                  durum={<DurumEtiketi durum={alan.etiketDurumu} metin={alan.durumAdi} />}
                  eylemler={
                    <>
                      <IkincilDugme onClick={() => duzenle(alan.anahtar)}>
                        {t('crm:ozelAlan.duzenle')}
                      </IkincilDugme>
                      <IkincilDugme
                        loading={model.bekleyen === alan.anahtar}
                        disabled={model.bekleyen !== null && model.bekleyen !== alan.anahtar}
                        onClick={() => model.durumDegistir(alan.anahtar)}
                      >
                        {alan.etkin ? t('crm:ozelAlan.kapat') : t('crm:ozelAlan.ac')}
                      </IkincilDugme>
                      {/* Açık alan silinmez. Sahip önce alanı kapatır, o zaman düğme gelir. */}
                      {silebilir && !alan.etkin && alan.silmeEngeli === null ? (
                        <IkincilDugme
                          data-ton="tehlike"
                          aria-label={t('crm:silme.silinAdi', { ad: alan.etiket })}
                          onClick={() =>
                            silmeIste({
                              tur: 'ozel-alanlar',
                              kod: alan.anahtar,
                              ad: alan.etiket,
                              surum: null,
                            })
                          }
                        >
                          {t('crm:silme.sil')}
                        </IkincilDugme>
                      ) : null}
                    </>
                  }
                >
                  <p className={stiller.cumle}>{alan.cumle}</p>
                  {/* Kapalı alan doluysa silinmez. Kullanıcı nedeni düğmeye basmadan okur. */}
                  {silebilir && !alan.etkin && alan.silmeEngeli ? (
                    <p className={stiller.ikincilCumle}>{alan.silmeEngeli}</p>
                  ) : null}
                  {alan.seceneklerCumlesi ? (
                    <p className={stiller.ikincilCumle}>{alan.seceneklerCumlesi}</p>
                  ) : null}
                </AyarSatiri>
              ))}
            </AyarSatirlari>
          ) : null}
        </Bolum>
      ))}
    </>
  );
}

/**
 * "Özel alanlar" sayfası. Yalnız işletme sahibi görür.
 * Sahip aday, fırsat, kurum ya da kişi formuna alan ekler, alanı düzenler, kapatır ve açar.
 * İlgili form, kayıt sayfası ve dışa aktarma açık alanları kendiliğinden gösterir.
 */
export default function OzelAlanlarSayfasi({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  const model = useOzelAlanlar();
  const [ekleAcik, setEkleAcik] = useState(false);
  const [duzenlenen, setDuzenlenen] = useState<string | null>(null);
  const secili = model.alanlar.find((alan) => alan.anahtar === duzenlenen);
  const acilis = useAcilisKaydi(
    duzenlenen !== null,
    secili ? { degerler: secili.baslangic, surum: secili.surum } : null,
  );
  return (
    <AyarSayfasi
      baslik={t(`crm:rotalar.${adresKimligi}.baslik`)}
      soru={t(`crm:rotalar.${adresKimligi}.soru`)}
      durum={model.durum}
      hataMesaji={model.hataMesaji}
      tekrarDene={model.tekrarDene}
      eylem={<AnaDugme onClick={() => setEkleAcik(true)}>{t('crm:ozelAlan.ekle')}</AnaDugme>}
      altBilgi={t('crm:ozelAlan.aciklama')}
    >
      <Icerik model={model} duzenle={setDuzenlenen} />
      <FormCekmecesi
        acik={ekleAcik}
        kapat={() => setEkleAcik(false)}
        baslik={t('crm:ozelAlan.ekleBasligi')}
        aciklama={t('crm:ozelAlan.ekleAciklama')}
        form="ozel-alan"
        gonderEtiketi={t('crm:ozelAlan.ekleKaydet')}
        gonder={model.ekle}
      />
      <FormCekmecesi
        acik={duzenlenen !== null}
        kapat={() => setDuzenlenen(null)}
        baslik={t('crm:ozelAlan.duzenleBasligi')}
        aciklama={t('crm:ozelAlan.duzenleAciklama')}
        form="ozel-alan-duzenle"
        acilis={acilis}
        gonderEtiketi={t('crm:ozelAlan.duzenleKaydet')}
        gonder={(alanlar) => model.duzenle(duzenlenen ?? '', alanlar, acilis.surum)}
      />
    </AyarSayfasi>
  );
}
