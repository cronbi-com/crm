import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { DurumEtiketi } from '@/katalog/DurumEtiketi';
import { EylemSatiri } from '@/katalog/EylemSatiri';
import { HataDurumu } from '@/katalog/HataDurumu';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { jsonSemaMi, SemaForm } from '@/katalog/semaForm';
import { SayfaBasligi } from '@/katalog/SayfaBasligi';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { TeknikBilgi } from '../ayarlar/TeknikBilgi';
import stiller from '../ortak/crm.module.css';
import { IslemDurumu } from '../ortak/GorevListesi';
import { IkiSutun } from '../ortak/duzen';
import { Bolum } from '../ortak/parcalar';
import { useFormSemasiSorgusu } from '../sorgular';
import { useEpostaAyarlari, type EpostaAyarModeli } from './useEpostaAyarlari';

/*
 * Formun başlıkları. Alanları sunucunun şeması verir. Listede olmayan yeni alan kaybolmaz:
 * form onu "Diğer ayarlar" başlığının altında çizer.
 */
const GONDERIM_ALANLARI = [
  'gonderim_yolu',
  'eposta_hesabi',
  'gonderen_adi',
  'gonderen_adresi',
  'gonderen_kisi',
  'yanit_adresi',
];
const BAGLANTI_ALANLARI = ['api_tabani', 'alan_adi', 'api_anahtari', 'webhook_anahtari'];
const POSTA_KUTUSU_ALANLARI = ['posta_sunuculari'];
const FIRMA_ALANLARI = [
  'imza_unvani',
  'imza_telefonu',
  'firma_adi',
  'firma_adresi',
  'firma_telefonu',
  'firma_sitesi',
];

function AyarFormu({ model }: { model: EpostaAyarModeli }) {
  const { t } = useTranslation();
  const sorgu = useFormSemasiSorgusu('eposta-gonderimi');
  const sema = jsonSemaMi(sorgu.data) ? sorgu.data : null;
  if (sorgu.isPending) return <YukleniyorDurumu metin={t('crm:durum.yukleniyor')} />;
  if (!sema) {
    return (
      <HataDurumu baslik={t('crm:islem.semaHatasi')} tekrarDene={() => void sorgu.refetch()} />
    );
  }
  return (
    <section className={stiller.yuzey} aria-label={t('crm:eposta.ayar.formBasligi')}>
      {/* Kayıt başarılı olunca form yeniden kurulur. Böylece yazılan gizli anahtar ekranda kalmaz.
          Kayıt başarısızsa form yerinde kalır, yazılanlar kaybolmaz. */}
      <SemaForm
        key={model.formSurumu}
        sema={sema}
        gruplar={[
          { baslik: t('crm:eposta.ayar.grup.gonderim'), alanlar: GONDERIM_ALANLARI },
          { baslik: t('crm:eposta.ayar.grup.baglanti'), alanlar: BAGLANTI_ALANLARI },
          { baslik: t('crm:eposta.ayar.grup.firma'), alanlar: FIRMA_ALANLARI },
          { baslik: t('crm:eposta.ayar.grup.postaKutusu'), alanlar: POSTA_KUTUSU_ALANLARI },
        ]}
        digerBasligi={t('crm:eposta.ayar.grup.diger')}
        baslangic={model.baslangic}
        onGonder={(alanlar) => void model.kaydet(alanlar)}
        gonderEtiketi={t('crm:eposta.ayar.kaydet')}
        formKimligi="crm-eposta-ayarlari"
      />
    </section>
  );
}

function Icerik({ model }: { model: EpostaAyarModeli }) {
  const { t } = useTranslation();
  return (
    <>
      {/* Sayfanın sorusunun cevabı en üsttedir. */}
      <p className={stiller.cumle}>{model.durumCumlesi}</p>
      <IkiSutun
        yan={
          <>
            <Bolum baslik={t('crm:eposta.ayar.durumBasligi')}>
              <div className={stiller.cumleler}>
                {model.anahtarCumleleri.map((cumle) => (
                  <p key={cumle} className={stiller.ikincilCumle}>
                    {cumle}
                  </p>
                ))}
              </div>
            </Bolum>

            <Bolum baslik={t('crm:eposta.ayar.sinaBasligi')}>
              <p className={stiller.ikincilCumle}>{t('crm:eposta.ayar.sinaAciklama')}</p>
              <EylemSatiri>
                <IkincilDugme loading={model.sinaniyor} onClick={model.sina}>
                  {t('crm:eposta.ayar.sina')}
                </IkincilDugme>
              </EylemSatiri>
              <IslemDurumu sonuc={model.sinama?.cumle ?? null} hata={model.sinamaHatasi} />
              {model.sinama ? (
                <ol className={stiller.huniAdimlari} aria-label={t('crm:eposta.ayar.adimlar')}>
                  {model.sinama.adimlar.map((adim) => (
                    <li key={adim.kod} className={stiller.huniAdimi} data-adim={adim.kod}>
                      <h3 className={stiller.kartAdi}>{adim.ad}</h3>
                      <div className={stiller.etiketler}>
                        <DurumEtiketi durum={adim.etiket} metin={adim.durumAdi} />
                      </div>
                      <p className={stiller.cumle}>{adim.cumle}</p>
                    </li>
                  ))}
                </ol>
              ) : null}
            </Bolum>

            <TeknikBilgi>
              <p className={stiller.ikincilCumle}>{t('crm:eposta.ayar.ucAciklama')}</p>
              <ul className={stiller.huniAdimlari} aria-label={t('crm:eposta.ayar.uclar')}>
                {model.ucNoktalari.map((uc) => (
                  <li key={uc.ad} className={stiller.huniAdimi}>
                    <h3 className={stiller.kartAdi}>{uc.ad}</h3>
                    <p className={stiller.ucAdresi}>
                      {uc.yontem} {uc.adres}
                    </p>
                    <p className={stiller.ikincilCumle}>{uc.aciklama}</p>
                  </li>
                ))}
              </ul>
            </TeknikBilgi>
          </>
        }
      >
        <Bolum baslik={t('crm:eposta.ayar.formBasligi')}>
          <AyarFormu model={model} />
          <IslemDurumu sonuc={model.sonuc} hata={model.hata} />
        </Bolum>
        {/* Bu iki ayar önce bu sayfadaydı. Eski bağlantıyla gelen kullanıcı yeni yerlerini buradan bulur. */}
        <nav className={stiller.cumleler} aria-label={t('crm:eposta.ayar.tasinanlar')}>
          <p className={stiller.ikincilCumle}>{t('crm:eposta.ayar.tasindi')}</p>
          <EylemSatiri>
            <Link to="/crm/ayarlar/teklif-kosullari" className={stiller.kayitBaglantisi}>
              {t('crm:rotalar.crm-teklif-kosullari.baslik')}
            </Link>
            <Link to="/crm/ayarlar/yardim-kisileri" className={stiller.kayitBaglantisi}>
              {t('crm:rotalar.crm-yardim-kisileri.baslik')}
            </Link>
          </EylemSatiri>
        </nav>
      </IkiSutun>
    </>
  );
}

/**
 * "E-posta ayarları" sayfası. Yalnız işletme sahibi görür.
 * Form sunucunun şemasından çizilir. Gizli anahtar yazılırken görünmez ve sunucudan geri gelmez.
 */
export default function EpostaAyarSayfasi({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  const model = useEpostaAyarlari();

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
