import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AnaDugme } from '@/katalog/AnaDugme';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { DurumEtiketi } from '@/katalog/DurumEtiketi';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import stiller from '../ortak/crm.module.css';
import { FormCekmecesi } from '../ortak/FormCekmecesi';
import { IslemDurumu } from '../ortak/GorevListesi';
import { Bolum } from '../ortak/parcalar';
import { AyarSayfasi } from './AyarSayfasi';
import { useUrunler, type UrunlerModeli } from './useUrunler';

function Icerik({ model }: { model: UrunlerModeli }) {
  const { t } = useTranslation();
  const [ekleAcik, setEkleAcik] = useState(false);
  const [duzenlenen, setDuzenlenen] = useState<string | null>(null);
  const secili = model.urunler.find((urun) => urun.kod === duzenlenen);

  return (
    <>
      <BilgiKutusu>{t('crm:urun.aciklama')}</BilgiKutusu>

      <Bolum baslik={t('crm:urun.listeBasligi')}>
        <p className={stiller.cumle}>{model.cumle}</p>
        {/* Değiştiremeyen kullanıcı düğmelerin yerine tek cümle okur. İzni sunucu verir. */}
        {model.yonetebilir ? (
          <div className={stiller.eylemler}>
            <AnaDugme onClick={() => setEkleAcik(true)}>{t('crm:urun.ekle')}</AnaDugme>
          </div>
        ) : null}
        {model.yalnizOkur ? <p className={stiller.cumle}>{t('crm:urun.yonetemez')}</p> : null}
        {model.urunler.length > 0 ? (
          <ul className={stiller.huniAdimlari} aria-label={t('crm:urun.liste')}>
            {model.urunler.map((urun) => (
              <li key={urun.kod} className={stiller.huniAdimi} data-kod={urun.kod}>
                <h3 className={stiller.kartAdi}>{urun.ad}</h3>
                <div className={stiller.etiketler}>
                  <DurumEtiketi durum={urun.etiketDurumu} metin={urun.durumAdi} />
                </div>
                <p className={stiller.cumle}>{urun.cumle}</p>
                {urun.ozellikler.length > 0 ? (
                  <>
                    <p className={stiller.ikincilCumle}>{t('crm:urun.ozelliklerBasligi')}</p>
                    <ul
                      className={stiller.ozellikListesi}
                      aria-label={t('crm:teklif.ozellikler', { urun: urun.ad })}
                    >
                      {urun.ozellikler.map((ozellik) => (
                        <li key={ozellik}>{ozellik}</li>
                      ))}
                    </ul>
                  </>
                ) : (
                  <p className={stiller.ikincilCumle}>{t('crm:urun.ozellikYok')}</p>
                )}
                {model.yonetebilir ? (
                  <div className={stiller.eylemler}>
                    <IkincilDugme onClick={() => setDuzenlenen(urun.kod)}>
                      {t('crm:urun.duzenle')}
                    </IkincilDugme>
                    <IkincilDugme
                      loading={model.bekleyen === urun.kod}
                      disabled={model.bekleyen !== null && model.bekleyen !== urun.kod}
                      onClick={() => model.durumDegistir(urun.kod)}
                    >
                      {urun.etkin ? t('crm:urun.kapat') : t('crm:urun.ac')}
                    </IkincilDugme>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}
        <IslemDurumu sonuc={model.sonuc} hata={model.hata} />
      </Bolum>

      <FormCekmecesi
        acik={ekleAcik}
        kapat={() => setEkleAcik(false)}
        baslik={t('crm:urun.ekleBasligi')}
        aciklama={t('crm:urun.ekleAciklama')}
        form="urun"
        gonderEtiketi={t('crm:urun.ekleKaydet')}
        gonder={model.ekle}
      />
      <FormCekmecesi
        acik={secili !== undefined}
        kapat={() => setDuzenlenen(null)}
        baslik={t('crm:urun.duzenleBasligi')}
        aciklama={t('crm:urun.duzenleAciklama')}
        form="urun"
        baslangic={secili?.baslangic}
        gonderEtiketi={t('crm:urun.duzenleKaydet')}
        gonder={(alanlar) => model.duzenle(secili?.kod ?? '', alanlar)}
      />
    </>
  );
}

/**
 * "Ürünler" sayfası. Kataloğu oturumu açık her kullanıcı okur.
 * İşletme sahibi ve operasyon ekibi ürün ekler, ürünü düzenler, kapatır ve açar.
 * Teklif formu açık ürünleri kendiliğinden gösterir. Ürünün özellikleri teklife taşınır.
 */
export default function UrunlerSayfasi({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  const model = useUrunler();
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
