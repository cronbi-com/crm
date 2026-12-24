import type { TFunction } from 'i18next';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AnaDugme } from '@/katalog/AnaDugme';
import { DurumEtiketi } from '@/katalog/DurumEtiketi';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { MarkaliSecim } from '@/katalog/MarkaliSecim';
import stiller from '../ortak/crm.module.css';
import { AyarSatiri, AyarSatirlari } from '../ortak/duzen';
import { Bolum } from '../ortak/parcalar';
import { FormCekmecesi } from '../ortak/FormCekmecesi';
import { IslemDurumu } from '../ortak/GorevListesi';
import { AyarSayfasi } from './AyarSayfasi';
import { useKullanicilar, type KullanicilarModeli } from './useKullanicilar';

/** Hesap düğmesinin metni. Her anahtar açık yazılır. Çeviri denetimi böyle ister. */
function kullaniciDugmesi(
  t: TFunction,
  kullanici: KullanicilarModeli['kullanicilar'][number],
): string {
  if (kullanici.davetBekliyor) return t('crm:kullanici.davetiIptalEt');
  return kullanici.etkin ? t('crm:kullanici.kapat') : t('crm:kullanici.ac');
}

function Icerik({ model }: { model: KullanicilarModeli }) {
  const { t } = useTranslation();
  return (
    <Bolum baslik={t('crm:kullanici.listeBasligi')} gizliBaslik>
      {/* Planın sınırını sunucu söyler. Sınır dolduysa davet düğmesi çizilmez, cümle nedenini yazar. */}
      <p className={stiller.cumle}>
        {model.cumle} {model.sinirCumlesi}
      </p>
      <IslemDurumu sonuc={model.sonuc} hata={model.hata} />
      <AyarSatirlari etiket={t('crm:kullanici.liste')}>
        {model.kullanicilar.map((kullanici) => (
          <AyarSatiri
            key={kullanici.kod}
            kod={kullanici.kod}
            ad={kullanici.ad}
            durum={<DurumEtiketi durum={kullanici.etiketDurumu} metin={kullanici.durumAdi} />}
            altBilgi={
              <>
                <p className={stiller.ikincilCumle}>{kullanici.eposta}</p>
                {kullanici.siz ? <p className={stiller.cumle}>{t('crm:kullanici.siz')}</p> : null}
                {kullanici.davetBekliyor ? (
                  <>
                    <p className={stiller.cumle}>{t('crm:kullanici.davetBekliyor')}</p>
                    {/* Daveti ve şifre adımını sunucu yürütür. Ön yüz şifre istemez ve saklamaz. */}
                    <p className={stiller.ikincilCumle}>{t('crm:kullanici.davetEpostasi')}</p>
                  </>
                ) : null}
              </>
            }
            eylemler={
              <IkincilDugme
                loading={model.bekleyen === kullanici.kod}
                disabled={model.bekleyen !== null && model.bekleyen !== kullanici.kod}
                onClick={() => model.durumDegistir(kullanici.kod)}
              >
                {kullaniciDugmesi(t, kullanici)}
              </IkincilDugme>
            }
          >
            {/* Seçim kutusu istek sürerken kapatılmaz. Açık liste kapalı kutuda takılı kalır.
                İkinci isteği görünüm modeli zaten göndermez. */}
            <MarkaliSecim
              etiket={kullanici.rolEtiketi}
              value={kullanici.rol}
              onChange={(deger) => model.rolDegistir(kullanici.kod, deger)}
              options={kullanici.rolSecenekleri}
            />
          </AyarSatiri>
        ))}
      </AyarSatirlari>
    </Bolum>
  );
}

/**
 * "Kullanıcılar" sayfası. Yalnız işletme sahibi görür.
 * Sahip kullanıcının rolünü değiştirir, hesabını kapatır ve açar. Son sahibi sunucu korur.
 * Sahip yeni kullanıcıyı ad, e-posta ve rolle davet eder. Formu sunucunun şeması çizer.
 */
export default function KullanicilarSayfasi({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  const model = useKullanicilar();
  const [davetAcik, setDavetAcik] = useState(false);
  return (
    <AyarSayfasi
      baslik={t(`crm:rotalar.${adresKimligi}.baslik`)}
      soru={t(`crm:rotalar.${adresKimligi}.soru`)}
      durum={model.durum}
      hataMesaji={model.hataMesaji}
      tekrarDene={model.tekrarDene}
      eylem={
        model.davetEdilebilir ? (
          <AnaDugme onClick={() => setDavetAcik(true)}>{t('crm:kullanici.davetEt')}</AnaDugme>
        ) : null
      }
      altBilgi={t('crm:kullanici.aciklama')}
    >
      <Icerik model={model} />
      <FormCekmecesi
        acik={davetAcik}
        kapat={() => setDavetAcik(false)}
        baslik={t('crm:kullanici.davetFormBasligi')}
        aciklama={t('crm:kullanici.davetAciklama')}
        form="kullanici-davet"
        gonderEtiketi={t('crm:kullanici.davetGonder')}
        gonder={model.davetEt}
      />
    </AyarSayfasi>
  );
}
