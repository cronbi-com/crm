import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { CRM_KIPI } from '@/baglanti/kip';
import { EylemSatiri } from '@/katalog/EylemSatiri';
import { HataDurumu } from '@/katalog/HataDurumu';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { UyariKutusu } from '@/katalog/UyariKutusu';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import type { KayitTuru } from '../sorgular';
import stiller from './crm.module.css';
import { IslemDurumu } from './GorevListesi';
import { Bolum } from './parcalar';
import { useDosyalar, type DosyalarModeli } from './useDosyalar';

function DosyaListesi({ model }: { model: DosyalarModeli }) {
  const { t } = useTranslation();
  if (model.dosyalar.length === 0) {
    return <p className={stiller.ikincilCumle}>{t('crm:dosyalar.bos')}</p>;
  }
  return (
    <ul className={stiller.huniAdimlari} aria-label={t('crm:dosyalar.baslik')}>
      {model.dosyalar.map((dosya) => (
        <li key={dosya.kod} className={stiller.huniAdimi} data-kod={dosya.kod}>
          <h3 className={stiller.kartAdi}>{dosya.ad}</h3>
          <p className={stiller.cumle}>{dosya.boyutCumlesi}</p>
          <p className={stiller.ikincilCumle}>{dosya.ekleyenCumlesi}</p>
          <EylemSatiri>
            <IkincilDugme loading={dosya.indiriliyor} onClick={() => void model.indir(dosya.kod)}>
              {t('crm:dosyalar.indir')}
            </IkincilDugme>
            {dosya.silinebilir ? (
              <IkincilDugme disabled={model.siliniyor} onClick={() => model.silmeyiSor(dosya.kod)}>
                {t('crm:dosyalar.sil')}
              </IkincilDugme>
            ) : null}
          </EylemSatiri>
          {model.silinecek?.kod === dosya.kod ? (
            <UyariKutusu
              baslik={t('crm:dosyalar.onayBaslik')}
              yuzey="yok"
              eylem={
                <EylemSatiri>
                  <IkincilDugme loading={model.siliniyor} onClick={() => void model.sil()}>
                    {t('crm:dosyalar.onayla')}
                  </IkincilDugme>
                  <IkincilDugme disabled={model.siliniyor} onClick={model.vazgec}>
                    {t('crm:dosyalar.vazgec')}
                  </IkincilDugme>
                </EylemSatiri>
              }
            >
              <p className={stiller.cumle}>{t('crm:dosyalar.onayAciklama', { ad: dosya.ad })}</p>
            </UyariKutusu>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

interface DosyalarOzellikleri {
  kayitTuru: KayitTuru;
  kayitKodu: string;
}

/**
 * Kaydın "Dosyalar" bölümü. Aday, fırsat, kişi, kurum ve destek talebi sayfası aynı bölümü kullanır.
 * Yazamayan kullanıcı dosyaları görür ve indirir. Ekleme düğmesi çizilmez.
 * Dosya girdisi ekranda görünmez. İkincil düğme girdiyi açar. Böylece sayfada tek ana düğme kalır.
 * Silme iki adımdır. Kullanıcı önce ne olacağını okur, sonra onaylar.
 * Frappe CRM kipinde dosya bağlantısı yoktur. Bölüm çizilmez.
 */
export function Dosyalar(ozellikler: DosyalarOzellikleri) {
  return CRM_KIPI ? null : <DosyaBolumu {...ozellikler} />;
}

function DosyaBolumu({ kayitTuru, kayitKodu }: DosyalarOzellikleri) {
  const { t } = useTranslation();
  const model = useDosyalar(kayitTuru, kayitKodu);
  const girdi = useRef<HTMLInputElement>(null);

  return (
    <Bolum baslik={t('crm:dosyalar.baslik')}>
      {model.durum === 'yukleniyor' ? <YukleniyorDurumu metin={t('crm:durum.yukleniyor')} /> : null}
      {model.durum === 'hata' ? (
        <HataDurumu
          baslik={t('crm:dosyalar.yuklenemedi')}
          aciklama={model.hataMesaji}
          tekrarDene={model.tekrarDene}
          yuzey="yok"
        />
      ) : null}
      {model.durum === 'hazir' ? (
        <>
          <DosyaListesi model={model} />
          {model.eklenebilir ? (
            <>
              <p className={stiller.ikincilCumle}>{model.kural}</p>
              {/* Dosya girdisi görünmez. Ekran okuyucu girdinin etiketini okur. */}
              <input
                ref={girdi}
                type="file"
                accept={model.kabul}
                aria-label={t('crm:dosyalar.girdiEtiketi')}
                tabIndex={-1}
                className={stiller.gorselGizli}
                onChange={(olay) => {
                  void model.ekle(olay.target.files?.[0] ?? null);
                  olay.target.value = '';
                }}
              />
              <EylemSatiri>
                <IkincilDugme loading={model.ekleniyor} onClick={() => girdi.current?.click()}>
                  {t('crm:dosyalar.ekle')}
                </IkincilDugme>
              </EylemSatiri>
            </>
          ) : null}
          <IslemDurumu sonuc={model.sonuc} hata={model.hata} />
        </>
      ) : null}
    </Bolum>
  );
}
