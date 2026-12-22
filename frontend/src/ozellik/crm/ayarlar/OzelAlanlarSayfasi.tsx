import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { AnaDugme } from '@/katalog/AnaDugme';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { DurumEtiketi } from '@/katalog/DurumEtiketi';
import { HataDurumu } from '@/katalog/HataDurumu';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { SayfaBasligi } from '@/katalog/SayfaBasligi';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import stiller from '../ortak/crm.module.css';
import { FormCekmecesi } from '../ortak/FormCekmecesi';
import { IslemDurumu } from '../ortak/GorevListesi';
import { Bolum } from '../ortak/parcalar';
import { useOzelAlanlar, type OzelAlanlarModeli } from './useOzelAlanlar';

function Icerik({ model }: { model: OzelAlanlarModeli }) {
  const { t } = useTranslation();
  const [ekleAcik, setEkleAcik] = useState(false);
  const [duzenlenen, setDuzenlenen] = useState<string | null>(null);
  const secili = model.alanlar.find((alan) => alan.anahtar === duzenlenen);

  return (
    <>
      <BilgiKutusu>{t('crm:ozelAlan.aciklama')}</BilgiKutusu>

      <div className={stiller.cumleler}>
        <p className={stiller.cumle}>{model.cumle}</p>
        <div className={stiller.eylemler}>
          <AnaDugme onClick={() => setEkleAcik(true)}>{t('crm:ozelAlan.ekle')}</AnaDugme>
        </div>
        <IslemDurumu sonuc={model.sonuc} hata={model.hata} />
      </div>

      {/* Alanları kayıt türüne göre sunucu gruplar. Her grup kendi başlığının altındadır. */}
      {model.gruplar.map((grup) => (
        <Bolum key={grup.hedef} baslik={grup.baslik}>
          <p className={stiller.cumle}>{grup.cumle}</p>
          {grup.alanlar.length > 0 ? (
            <ul className={stiller.huniAdimlari} aria-label={grup.listeAdi}>
              {grup.alanlar.map((alan) => (
                <li key={alan.anahtar} className={stiller.huniAdimi} data-kod={alan.anahtar}>
                  <h3 className={stiller.kartAdi}>{alan.etiket}</h3>
                  <div className={stiller.etiketler}>
                    <DurumEtiketi durum={alan.etiketDurumu} metin={alan.durumAdi} />
                  </div>
                  <p className={stiller.cumle}>{alan.cumle}</p>
                  {alan.seceneklerCumlesi ? (
                    <p className={stiller.ikincilCumle}>{alan.seceneklerCumlesi}</p>
                  ) : null}
                  <div className={stiller.eylemler}>
                    <IkincilDugme onClick={() => setDuzenlenen(alan.anahtar)}>
                      {t('crm:ozelAlan.duzenle')}
                    </IkincilDugme>
                    <IkincilDugme
                      loading={model.bekleyen === alan.anahtar}
                      disabled={model.bekleyen !== null && model.bekleyen !== alan.anahtar}
                      onClick={() => model.durumDegistir(alan.anahtar)}
                    >
                      {alan.etkin ? t('crm:ozelAlan.kapat') : t('crm:ozelAlan.ac')}
                    </IkincilDugme>
                  </div>
                </li>
              ))}
            </ul>
          ) : null}
        </Bolum>
      ))}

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
        acik={secili !== undefined}
        kapat={() => setDuzenlenen(null)}
        baslik={t('crm:ozelAlan.duzenleBasligi')}
        aciklama={t('crm:ozelAlan.duzenleAciklama')}
        form="ozel-alan-duzenle"
        baslangic={secili?.baslangic}
        gonderEtiketi={t('crm:ozelAlan.duzenleKaydet')}
        gonder={(alanlar) => model.duzenle(secili?.anahtar ?? '', alanlar)}
      />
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

  let govde: ReactNode;
  if (model.durum === 'yukleniyor') {
    govde = <YukleniyorDurumu metin={t('crm:durum.yukleniyor')} />;
  } else if (model.durum === 'yasak') {
    govde = <BilgiKutusu>{t('crm:durum.yetkiYok')}</BilgiKutusu>;
  } else if (model.durum === 'hazir') {
    govde = <Icerik model={model} />;
  } else {
    govde = (
      <HataDurumu
        baslik={t('crm:durum.hataBaslik')}
        aciklama={model.hataMesaji}
        tekrarDene={model.tekrarDene}
      />
    );
  }

  return (
    <div className={stiller.sayfa}>
      <SayfaBasligi
        baslik={t(`crm:rotalar.${adresKimligi}.baslik`)}
        aciklama={t(`crm:rotalar.${adresKimligi}.soru`)}
      />
      {govde}
    </div>
  );
}
