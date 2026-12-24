import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { HataDurumu } from '@/katalog/HataDurumu';
import { SayfaBasligi } from '@/katalog/SayfaBasligi';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import ortak from '../ortak/crm.module.css';
import { IkiSutun } from '../ortak/duzen';
import {
  AnahtarEkleCekmecesi,
  DegerCekmecesi,
  FrappeNotu,
  ModellerCekmecesi,
  SaglayiciEkleCekmecesi,
} from './Cekmeceler';
import { Gecisler } from './Gecisler';
import { GenelDurum } from './GenelDurum';
import { Kullanim } from './Kullanim';
import { ekranAi } from './parcalar';
import { Saglayicilar } from './Saglayicilar';
import { Sinirlar } from './Sinirlar';
import { useYapayZeka, type YapayZekaModeli } from './useYapayZeka';
import stiller from './YapayZeka.module.css';

/** Veri hazırken çizilen sayfa: cevap bölümü, sağlayıcılar, geçişler, sınırlar ve kullanım. */
function Hazir({ model, baslik, soru }: { model: YapayZekaModeli; baslik: string; soru: string }) {
  const { t } = useTranslation();
  /** Açık anahtar ekleme çekmecesi. `kod` çekmecenin hangi sağlayıcı seçili açıldığını söyler. */
  const [anahtarEkleme, setAnahtarEkleme] = useState<{ kod: string | null } | null>(null);
  const [degisenAnahtar, setDegisenAnahtar] = useState<{ kimlik: string; etiket: string } | null>(
    null,
  );
  const [modelKodu, setModelKodu] = useState<string | null>(null);
  const [saglayiciEkleme, setSaglayiciEkleme] = useState(false);

  // İşlem bitince odak kaybolmuş olabilir. Örneğin silinen anahtarın düğmesi ekrandan kalkar.
  // O zaman odak sonuç cümlesinin satırına verilir. Klavye ve ekran okuyucu yerini kaybetmez.
  const sonuc = model.sonuc;
  useEffect(() => {
    if (sonuc === null) return;
    const etkin = document.activeElement;
    if (etkin !== null && etkin !== document.body) return;
    Array.from(document.querySelectorAll<HTMLElement>('[data-islem-sonucu]'))
      .find((satir) => satir.getAttribute('data-islem-sonucu') === sonuc.hedef)
      ?.focus();
  }, [sonuc]);

  const saglayicilar = (
    <Saglayicilar
      model={model}
      anahtarEkle={(kod) => setAnahtarEkleme({ kod })}
      degeriDegistir={setDegisenAnahtar}
      modelleriDegistir={setModelKodu}
      saglayiciEkle={() => setSaglayiciEkleme(true)}
    />
  );

  return (
    <>
      {/*
       * Başlık ve cevap bölümü birbirine yakın durur. Soru cevap bölümünün başlığıdır.
       * Böylece 320 × 480 ekranda cevap cümlesi ve ana düğme sabit çubukların arasına sığar.
       */}
      <div className={stiller.ust}>
        <SayfaBasligi
          baslik={baslik}
          kapsam={false}
          ai={ekranAi('yapay-zeka-ayari', 'site', t('yapay-zeka:konu'), model.ornekVeri)}
        />
        <GenelDurum model={model} soru={soru} anahtarEkle={() => setAnahtarEkleme({ kod: null })} />
      </div>
      <FrappeNotu model={model} />
      {/*
       * Kullanıcının yolu: önce anahtarı bağlar, sonra kullanıldığını görür, isterse sınır koyar.
       * Bağlı sağlayıcı yokken kullanım ve sınır anlamsızdır. O zaman yalnız ilk adım görünür.
       */}
      {model.saglayicilar.length === 0 ? (
        saglayicilar
      ) : (
        <IkiSutun
          yan={
            <>
              <Sinirlar model={model} />
              <Gecisler model={model} />
            </>
          }
        >
          {saglayicilar}
          <Kullanim model={model} />
        </IkiSutun>
      )}

      <AnahtarEkleCekmecesi
        acik={anahtarEkleme !== null}
        saglayici={anahtarEkleme?.kod ?? null}
        kapat={() => setAnahtarEkleme(null)}
        model={model}
      />
      <DegerCekmecesi
        anahtar={degisenAnahtar}
        kapat={() => setDegisenAnahtar(null)}
        model={model}
      />
      <ModellerCekmecesi
        saglayici={model.saglayicilar.find((s) => s.kod === modelKodu) ?? null}
        kapat={() => setModelKodu(null)}
        model={model}
      />
      <SaglayiciEkleCekmecesi
        acik={saglayiciEkleme}
        kapat={() => setSaglayiciEkleme(false)}
        model={model}
      />
    </>
  );
}

/**
 * "Yapay zekâ" ayar sayfası. Ekranı yalnız sistem yöneticisi açar. Yetkiyi sunucu denetler.
 * Başka kullanıcı sayfanın yerine sunucunun yalın cümlesini görür. O durumda başka veri istenmez.
 *
 * Üstte genel durum, ana düğme ve ana şalter vardır. Solda sağlayıcılar ve kullanım, sağda günlük
 * sınırlar durur. Son geçişler yalnız geçiş varsa çizilir. Telefonda hepsi alt altadır.
 * Ayar bütün siteye aittir. Bu yüzden sayfada proje ve ay kapsamı çubuğu yoktur.
 */
export default function YapayZekaSayfasi({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  const model = useYapayZeka();
  const baslik = t(`crm:rotalar.${adresKimligi}.baslik`);
  const soru = t(`crm:rotalar.${adresKimligi}.soru`);
  if (model.durum === 'hazir') {
    return (
      <div className={ortak.sayfa} data-ekran="yapay-zeka">
        <Hazir model={model} baslik={baslik} soru={soru} />
      </div>
    );
  }
  return (
    <div className={ortak.sayfa} data-ekran="yapay-zeka">
      <SayfaBasligi baslik={baslik} aciklama={soru} kapsam={false} />
      {model.durum === 'yukleniyor' ? (
        <YukleniyorDurumu bicim="kayit" metin={t('yapay-zeka:durum.yukleniyor')} />
      ) : model.durum === 'yasak' ? (
        // Sunucunun cümlesi yazılır: "Bu ekranı yalnız sistem yöneticisi açabilir."
        <BilgiKutusu>{model.hataMesaji ?? t('yapay-zeka:durum.yetkiYok')}</BilgiKutusu>
      ) : (
        <HataDurumu
          baslik={t('yapay-zeka:durum.hataBaslik')}
          aciklama={model.hataMesaji}
          tekrarDene={model.tekrarDene}
        />
      )}
    </div>
  );
}
