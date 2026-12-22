import { useId, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { BosDurum } from '@/katalog/BosDurum';
import { CevapBolumu } from '@/katalog/CevapBolumu';
import { HataDurumu } from '@/katalog/HataDurumu';
import { SayfaBasligi } from '@/katalog/SayfaBasligi';
import { SekmeGrubu } from '@/katalog/SekmeGrubu';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import stiller from '../ortak/crm.module.css';
import { GorevListesi, IslemDurumu } from '../ortak/GorevListesi';
import { Bolum } from '../ortak/parcalar';
import { useGorevler } from './useGorevler';

/**
 * "Görevlerim" sayfası. Açık görevler geciken, bugünkü ve sonraki diye ayrılır.
 * Her görev bağlı olduğu kaydın bağlantısını taşır.
 */
export default function GorevlerSayfasi({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  const model = useGorevler();
  const secimKimligi = useId();

  let govde: ReactNode;
  if (model.yukleniyor) {
    govde = <YukleniyorDurumu metin={t('crm:durum.yukleniyor')} />;
  } else if (model.yetkiYok) {
    govde = <BilgiKutusu>{t('crm:durum.yetkiYok')}</BilgiKutusu>;
  } else if (model.hata) {
    govde = (
      <HataDurumu
        baslik={t('crm:durum.hataBaslik')}
        aciklama={model.hataMesaji}
        tekrarDene={model.tekrarDene}
      />
    );
  } else if (model.bos) {
    govde =
      model.secim === 'acik' ? (
        <BosDurum
          baslik={t('crm:gorevler.sayfaBos.acikBaslik')}
          aciklama={t('crm:gorevler.sayfaBos.acikAciklama')}
        />
      ) : (
        <BosDurum
          baslik={t('crm:gorevler.sayfaBos.tamamlandiBaslik')}
          aciklama={t('crm:gorevler.sayfaBos.tamamlandiAciklama')}
        />
      );
  } else {
    govde = model.gruplar.map((grup) => (
      <Bolum key={grup.kimlik} baslik={grup.baslik}>
        <GorevListesi
          gorevler={grup.gorevler}
          islem={model.islem}
          etiket={grup.baslik}
          kayitBaglantisi
        />
      </Bolum>
    ));
  }

  const secimGorunur = !model.yukleniyor && !model.yetkiYok && !model.hata;

  return (
    <div className={stiller.sayfa}>
      <SayfaBasligi
        baslik={t(`crm:rotalar.${adresKimligi}.baslik`)}
        aciklama={t(`crm:rotalar.${adresKimligi}.soru`)}
      />
      {model.ozet.length > 0 ? (
        <CevapBolumu baslik={model.ozetBasligi}>
          {model.ozet.map((cumle) => (
            <p key={cumle}>{cumle}</p>
          ))}
        </CevapBolumu>
      ) : null}
      {secimGorunur ? (
        <div className={stiller.arama}>
          <span id={secimKimligi} className={stiller.etiket}>
            {t('crm:gorevler.secim.etiket')}
          </span>
          <SekmeGrubu<string>
            aria-labelledby={secimKimligi}
            blok
            value={model.secim}
            onChange={(deger) => model.secimDegistir(deger)}
            options={[
              { value: 'acik', label: t('crm:gorevler.secim.acik') },
              { value: 'tamamlandi', label: t('crm:gorevler.secim.tamamlandi') },
            ]}
          />
          {/* Yazamayan kullanıcı görevi işaretleyemez. Nedenini tek cümleyle okur. */}
          <p className={stiller.ikincilCumle}>
            {model.islem.yazabilir ? t('crm:gorevler.aciklama') : t('crm:izin.saltOkurGorev')}
          </p>
        </div>
      ) : null}
      {govde}
      <IslemDurumu sonuc={model.islem.sonuc} hata={model.islem.hata} />
    </div>
  );
}
