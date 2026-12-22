import { useId, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { BosDurum } from '@/katalog/BosDurum';
import { DurumEtiketi } from '@/katalog/DurumEtiketi';
import { HataDurumu } from '@/katalog/HataDurumu';
import { SayfaBasligi } from '@/katalog/SayfaBasligi';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import stiller from '../ortak/crm.module.css';
import { KayitKarti } from '../ortak/parcalar';
import { Suzgec } from '../ortak/Suzgec';
import { useArama } from './useArama';

/**
 * "Arama" sayfası. Kullanıcı tek kutudan adayı, fırsatı, kişiyi, kurumu ve teklifi arar.
 * Arama adrese yazılır. Böylece geri tuşu önceki aramayı getirir.
 */
export default function AramaSayfasi({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  const model = useArama();
  const sonucKimligi = useId();

  let govde: ReactNode = null;
  if (model.yukleniyor) {
    govde = <YukleniyorDurumu metin={t('crm:durum.yukleniyor')} />;
  } else if (model.hata) {
    govde = (
      <HataDurumu
        baslik={t('crm:durum.hataBaslik')}
        aciklama={model.hataMesaji}
        tekrarDene={model.tekrarDene}
      />
    );
  } else if (model.bos) {
    govde = <BosDurum baslik={t('crm:arama.yok')} aciklama={t('crm:arama.yokAciklama')} />;
  } else if (model.sonuclar.length > 0) {
    govde = (
      <ul className={stiller.liste} aria-label={t('crm:arama.liste')}>
        {model.sonuclar.map((sonuc) => (
          <KayitKarti key={sonuc.adres} kod={sonuc.kod} adres={sonuc.adres} baslik={sonuc.ad}>
            <div className={stiller.etiketler}>
              <DurumEtiketi durum="taslak" metin={sonuc.turAdi} />
            </div>
            {sonuc.aciklama ? <p className={stiller.ikincilCumle}>{sonuc.aciklama}</p> : null}
          </KayitKarti>
        ))}
      </ul>
    );
  }

  return (
    <div className={stiller.sayfa}>
      <SayfaBasligi
        baslik={t(`crm:rotalar.${adresKimligi}.baslik`)}
        aciklama={t(`crm:rotalar.${adresKimligi}.soru`)}
      />
      <Suzgec
        baslik={t('crm:arama.suzgecBasligi')}
        araEtiketi={t('crm:arama.araEtiketi')}
        ara={model.ara}
        aramaYap={model.aramaYap}
        secili={Boolean(model.ara)}
        temizle={model.temizle}
        temizleEtiketi={t('crm:arama.temizle')}
      />
      {/*
        Sonuçlar kendi başlığının altında durur. Sayı cümlesi ve liste aynı bölümdedir.
        Arama yapılmadıysa başlık görünmez, yalnız ipucu cümlesi görünür.
      */}
      {model.aramaYapildi ? (
        <section className={stiller.bolum} aria-labelledby={sonucKimligi}>
          <h2 id={sonucKimligi} className={stiller.bolumBasligi}>
            {t('crm:arama.sonucBasligi')}
          </h2>
          <p role="status" className={stiller.cumle}>
            {model.durumCumlesi}
          </p>
          {govde}
        </section>
      ) : (
        <p role="status" className={stiller.ikincilCumle}>
          {model.durumCumlesi}
        </p>
      )}
    </div>
  );
}
