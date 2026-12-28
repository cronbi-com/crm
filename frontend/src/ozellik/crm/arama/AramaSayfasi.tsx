import type { InputRef } from 'antd';
import { useCallback, useEffect, useId, useRef, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ASISTAN_ACIK } from '@/baglanti/kip';
import { BosDurum } from '@/katalog/BosDurum';
import { DurumEtiketi } from '@/katalog/DurumEtiketi';
import { HataDurumu } from '@/katalog/HataDurumu';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { useKisayol } from '@/uygulama/hooks/useKisayol';
import stiller from '../ortak/crm.module.css';
import { ListeDuzeni } from '@/katalog/ListeDuzeni';
import { SekmeGrubu } from '@/katalog/SekmeGrubu';
import { Bolum, KayitKarti } from '../ortak/parcalar';
import { Sayfali } from '../ortak/Sayfali';
import { useArama, type AramaSatiri } from './useArama';

/** Sunucu 30'ar kayıt verir. Ekran da 30'ar kayıt açar. */
const SONUC_BOYUTU = 30;

function KayitListesi({ kayitlar, etiket }: { kayitlar: readonly AramaSatiri[]; etiket: string }) {
  return (
    <ul className={stiller.liste} aria-label={etiket}>
      {kayitlar.map((kayit) => (
        <KayitKarti key={kayit.adres} kod={kayit.kod} adres={kayit.adres} baslik={kayit.ad}>
          <div className={stiller.etiketler}>
            <DurumEtiketi durum="taslak" metin={kayit.turAdi} />
          </div>
          {kayit.aciklama ? <p className={stiller.ikincilCumle}>{kayit.aciklama}</p> : null}
        </KayitKarti>
      ))}
    </ul>
  );
}

/**
 * "Arama" sayfası. Kullanıcı tek kutudan adayı, fırsatı, kişiyi, kurumu ve teklifi arar.
 * Arama ve seçilen tür adrese yazılır. Böylece geri tuşu önceki aramayı getirir.
 * Arama yokken kullanıcının son açtığı kayıtlar görünür.
 */
export default function AramaSayfasi({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  const model = useArama();
  const sonucKimligi = useId();
  const kutu = useRef<InputRef>(null);
  const odaklan = useCallback(() => kutu.current?.focus({ cursor: 'all' }), []);
  // Asistanın olmadığı kurulumda Ctrl+K bu kutuya gelir.
  useKisayol(odaklan, !ASISTAN_ACIK);
  // Kullanıcı bu sayfayı yazmak için açar. Hazır aramayla gelince sonuçlar okunur, odak verilmez.
  const bosAcildi = useRef(!model.ara);
  useEffect(() => {
    if (bosAcildi.current) odaklan();
  }, [odaklan]);

  let govde: ReactNode = null;
  if (model.yukleniyor) {
    govde = <YukleniyorDurumu bicim="liste" metin={t('crm:durum.yukleniyor')} />;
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
      <Sayfali satirlar={model.sonuclar} boyut={SONUC_BOYUTU} tur="kayit" uzak={model.uzak}>
        {(gorunen) => <KayitListesi kayitlar={gorunen} etiket={t('crm:arama.liste')} />}
      </Sayfali>
    );
  }

  return (
    <ListeDuzeni
      baslik={t(`crm:rotalar.${adresKimligi}.baslik`)}
      soru={t(`crm:rotalar.${adresKimligi}.soru`)}
      aramaKutusu={kutu}
      suzgec={{
        baslik: t('crm:arama.suzgecBasligi'),
        araEtiketi: t('crm:arama.araEtiketi'),
        ara: model.ara,
        aramaYap: model.aramaYap,
        secili: Boolean(model.ara),
        temizle: model.temizle,
        temizleEtiketi: t('crm:arama.temizle'),
      }}
    >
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
          {model.sekmeler.length > 0 ? (
            <SekmeGrubu<string>
              aria-label={t('crm:arama.sekme.etiket')}
              value={model.tur}
              onChange={model.turSec}
              options={model.sekmeler}
            />
          ) : null}
          {govde}
        </section>
      ) : (
        <>
          <p role="status" className={stiller.ikincilCumle}>
            {model.durumCumlesi}
          </p>
          {model.sonBakilanlar.length > 0 ? (
            <Bolum baslik={t('crm:arama.sonBakilanlar')}>
              <KayitListesi kayitlar={model.sonBakilanlar} etiket={t('crm:arama.sonBakilanlar')} />
            </Bolum>
          ) : null}
        </>
      )}
    </ListeDuzeni>
  );
}
