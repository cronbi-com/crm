import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AnaDugme } from '@/katalog/AnaDugme';
import { DurumEtiketi } from '@/katalog/DurumEtiketi';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import stiller from '../ortak/crm.module.css';
import { AyarSatiri, AyarSatirlari } from '../ortak/duzen';
import { Bolum } from '../ortak/parcalar';
import { FormCekmecesi } from '../ortak/FormCekmecesi';
import { IslemDurumu } from '../ortak/GorevListesi';
import { AyarSayfasi } from './AyarSayfasi';
import { useUrunler, type UrunlerModeli } from './useUrunler';

function Icerik({ model, duzenle }: { model: UrunlerModeli; duzenle: (kod: string) => void }) {
  const { t } = useTranslation();
  return (
    <Bolum baslik={t('crm:urun.listeBasligi')} gizliBaslik>
      <p className={stiller.cumle}>{model.cumle}</p>
      {/* Değiştiremeyen kullanıcı düğmelerin yerine tek cümle okur. İzni sunucu verir. */}
      {model.yalnizOkur ? <p className={stiller.cumle}>{t('crm:urun.yonetemez')}</p> : null}
      <IslemDurumu sonuc={model.sonuc} hata={model.hata} />
      {model.urunler.length > 0 ? (
        <AyarSatirlari etiket={t('crm:urun.liste')}>
          {model.urunler.map((urun) => (
            <AyarSatiri
              key={urun.kod}
              kod={urun.kod}
              ad={urun.ad}
              durum={<DurumEtiketi durum={urun.etiketDurumu} metin={urun.durumAdi} />}
              altBilgi={<p className={stiller.cumle}>{urun.cumle}</p>}
              eylemler={
                model.yonetebilir ? (
                  <>
                    <IkincilDugme onClick={() => duzenle(urun.kod)}>
                      {t('crm:urun.duzenle')}
                    </IkincilDugme>
                    <IkincilDugme
                      loading={model.bekleyen === urun.kod}
                      disabled={model.bekleyen !== null && model.bekleyen !== urun.kod}
                      onClick={() => model.durumDegistir(urun.kod)}
                    >
                      {urun.etkin ? t('crm:urun.kapat') : t('crm:urun.ac')}
                    </IkincilDugme>
                  </>
                ) : null
              }
            >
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
            </AyarSatiri>
          ))}
        </AyarSatirlari>
      ) : null}
    </Bolum>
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
  const [ekleAcik, setEkleAcik] = useState(false);
  const [duzenlenen, setDuzenlenen] = useState<string | null>(null);
  const secili = model.urunler.find((urun) => urun.kod === duzenlenen);
  return (
    <AyarSayfasi
      baslik={t(`crm:rotalar.${adresKimligi}.baslik`)}
      soru={t(`crm:rotalar.${adresKimligi}.soru`)}
      durum={model.durum}
      hataMesaji={model.hataMesaji}
      tekrarDene={model.tekrarDene}
      eylem={
        model.yonetebilir ? (
          <AnaDugme onClick={() => setEkleAcik(true)}>{t('crm:urun.ekle')}</AnaDugme>
        ) : null
      }
      altBilgi={t('crm:urun.aciklama')}
    >
      <Icerik model={model} duzenle={setDuzenlenen} />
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
    </AyarSayfasi>
  );
}
