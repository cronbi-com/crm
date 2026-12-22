import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { CevapBolumu } from '@/katalog/CevapBolumu';
import { HataDurumu } from '@/katalog/HataDurumu';
import { SayfaBasligi } from '@/katalog/SayfaBasligi';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { KisiBilgileri } from './parcalar/KisiBilgileri';
import { rolAdi } from './parcalar/metinler';
import { OrtakFormu } from './parcalar/OrtakFormu';
import { VergiOzeti } from './parcalar/VergiOzeti';
import stiller from './profil.module.css';
import { useProfil } from './useProfil';
import { profilAi } from './ai';

/** Profil ekranı. Ortak türünün bilgilerini şemadan çizilen formda gösterir. */
export default function ProfilSayfasi({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  const model = useProfil();
  // Koyu cevap bölümünün AI düğmesini katalog çizer. Kayıt kişinin profilidir.
  const cevapAi = profilAi(t('profil:ai.ozet'));

  let icerik: ReactNode;
  if (model.hata) {
    icerik = (
      <HataDurumu
        baslik={t('profil:hata.baslik')}
        aciklama={t('profil:hata.aciklama')}
        tekrarDene={model.yenidenDene}
      />
    );
  } else if (model.yukleniyor || !model.kullanici) {
    icerik = <YukleniyorDurumu metin={t('profil:yukleniyor')} />;
  } else if (model.kip === 'ortak' && model.ortak && model.sema && model.vergi) {
    icerik = (
      <>
        <CevapBolumu ai={cevapAi}>
          <p>{t('profil:cevap.giris', { ad: model.kullanici.ad })}</p>
          <p>{t('profil:cevap.tur', { tur: model.ortak.turAdi })}</p>
        </CevapBolumu>
        <KisiBilgileri
          kullanici={model.kullanici}
          roller={model.roller}
          ortakKodu={model.ortak.ortakKodu}
        />
        <OrtakFormu
          sema={model.sema}
          baslangic={model.baslangic}
          kaydet={model.kaydet}
          kaydediliyor={model.kaydediliyor}
          kaydedildi={model.kaydedildi}
          kayitHatasi={model.kayitHatasi}
        />
        <VergiOzeti vergi={model.vergi} />
      </>
    );
  } else {
    const roller = model.roller.map((r) => rolAdi(r, t)).join(', ');
    icerik = (
      <>
        <CevapBolumu ai={cevapAi}>
          <p>{t('profil:cevap.giris', { ad: model.kullanici.ad })}</p>
          <p>{t('profil:cevap.rol', { rol: roller })}</p>
        </CevapBolumu>
        <BilgiKutusu>{t('profil:yonetim.not')}</BilgiKutusu>
        <KisiBilgileri kullanici={model.kullanici} roller={model.roller} ortakKodu={null} />
      </>
    );
  }

  return (
    <div className={stiller.sayfa}>
      <SayfaBasligi
        baslik={t(`profil:rotalar.${adresKimligi}.baslik`)}
        aciklama={t(`profil:rotalar.${adresKimligi}.soru`)}
      />
      {icerik}
    </div>
  );
}
