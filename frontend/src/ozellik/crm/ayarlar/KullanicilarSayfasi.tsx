import type { TFunction } from 'i18next';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AnaDugme } from '@/katalog/AnaDugme';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { DurumEtiketi } from '@/katalog/DurumEtiketi';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { MarkaliSecim } from '@/katalog/MarkaliSecim';
import stiller from '../ortak/crm.module.css';
import { FormCekmecesi } from '../ortak/FormCekmecesi';
import { IslemDurumu } from '../ortak/GorevListesi';
import { Bolum } from '../ortak/parcalar';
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
  const [davetAcik, setDavetAcik] = useState(false);
  return (
    <>
      <BilgiKutusu>{t('crm:kullanici.aciklama')}</BilgiKutusu>
      <Bolum baslik={t('crm:kullanici.davetBasligi')}>
        {/* Planın sınırını sunucu söyler. Sınır dolduysa düğme çizilmez, cümle nedenini yazar. */}
        <p className={stiller.cumle}>{model.sinirCumlesi}</p>
        {model.davetEdilebilir ? (
          <div className={stiller.eylemler}>
            <AnaDugme onClick={() => setDavetAcik(true)}>{t('crm:kullanici.davetEt')}</AnaDugme>
          </div>
        ) : null}
      </Bolum>
      <FormCekmecesi
        acik={davetAcik}
        kapat={() => setDavetAcik(false)}
        baslik={t('crm:kullanici.davetFormBasligi')}
        aciklama={t('crm:kullanici.davetAciklama')}
        form="kullanici-davet"
        gonderEtiketi={t('crm:kullanici.davetGonder')}
        gonder={model.davetEt}
      />
      <Bolum baslik={t('crm:kullanici.listeBasligi')}>
        <p className={stiller.cumle}>{model.cumle}</p>
        <IslemDurumu sonuc={model.sonuc} hata={model.hata} />
        <ul className={stiller.huniAdimlari} aria-label={t('crm:kullanici.liste')}>
          {model.kullanicilar.map((kullanici) => (
            <li key={kullanici.kod} className={stiller.huniAdimi} data-kod={kullanici.kod}>
              <h3 className={stiller.kartAdi}>{kullanici.ad}</h3>
              <div className={stiller.etiketler}>
                <DurumEtiketi durum={kullanici.etiketDurumu} metin={kullanici.durumAdi} />
              </div>
              <p className={stiller.ikincilCumle}>{kullanici.eposta}</p>
              {kullanici.siz ? <p className={stiller.cumle}>{t('crm:kullanici.siz')}</p> : null}
              {kullanici.davetBekliyor ? (
                <>
                  <p className={stiller.cumle}>{t('crm:kullanici.davetBekliyor')}</p>
                  {/* Daveti ve şifre adımını sunucu yürütür. Ön yüz şifre istemez ve saklamaz. */}
                  <p className={stiller.ikincilCumle}>{t('crm:kullanici.davetEpostasi')}</p>
                </>
              ) : null}
              {/* Seçim kutusu istek sürerken kapatılmaz. Açık liste kapalı kutuda takılı kalır.
                  İkinci isteği görünüm modeli zaten göndermez. */}
              <MarkaliSecim
                etiket={kullanici.rolEtiketi}
                value={kullanici.rol}
                onChange={(deger) => model.rolDegistir(kullanici.kod, deger)}
                options={kullanici.rolSecenekleri}
              />
              <div className={stiller.eylemler}>
                <IkincilDugme
                  loading={model.bekleyen === kullanici.kod}
                  disabled={model.bekleyen !== null && model.bekleyen !== kullanici.kod}
                  onClick={() => model.durumDegistir(kullanici.kod)}
                >
                  {kullaniciDugmesi(t, kullanici)}
                </IkincilDugme>
              </div>
            </li>
          ))}
        </ul>
      </Bolum>
    </>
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
