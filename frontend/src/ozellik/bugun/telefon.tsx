import { useNavigate } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import type { AiBaglami } from '@/katalog/ai';
import { AnaDugme } from '@/katalog/AnaDugme';
import { BosDurum } from '@/katalog/BosDurum';
import { CevapBolumu } from '@/katalog/CevapBolumu';
import { HataDurumu } from '@/katalog/HataDurumu';
import { SayfaBasligi } from '@/katalog/SayfaBasligi';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { useAdresBasligi } from '@/uygulama/hooks/useAdresBasligi';
import { Yetkili } from '@/uygulama/hooks/useYetkiler';
import {
  AgKarti,
  BaglantiKarti,
  KapanisKarti,
  KararKarti,
  OdemeGunleriKarti,
} from './parcalar/BilgiKartlari';
import { yalnizBaglam } from './ai';
import { Cumleler } from './parcalar/Cumleler';
import { HareketListesi } from './parcalar/HareketListesi';
import { OdemeHalkasi } from './parcalar/OdemeHalkasi';
import { RakamListesi } from './parcalar/RakamListesi';
import { SonrakiAdimlar } from './parcalar/SonrakiAdimlar';
import { SonOlaylar } from './parcalar/SonOlaylar';
import { YapilacakListesi } from './parcalar/YapilacakListesi';
import { SeviyeBolumu } from './telefon/SeviyeBolumu';
import {
  useBugun,
  type BugunGorunumu,
  type Cumle,
  type Eylem,
  type OrtakGorunumu,
  type YonetimGorunumu,
} from './useBugun';
import stiller from './telefon/telefon.module.css';

/**
 * İlk ekran: başlık, koyu cevap bölümü ve tek ana düğme.
 * Ana düğme ilk ekran bloğunun içinde görünen alanın altına yapışır.
 */
function IlkEkran({
  baslik,
  soru,
  cevapBasligi,
  cevap,
  anaEylem,
  ai,
}: {
  baslik: string;
  soru: string;
  cevapBasligi: string;
  cevap: Cumle[];
  anaEylem: Eylem | null;
  ai: AiBaglami;
}) {
  const navigate = useNavigate();
  return (
    <div className={stiller.ilkEkran}>
      <SayfaBasligi baslik={baslik} aciklama={soru} />
      {cevap.length > 0 ? (
        <div data-bolum="cevap">
          <CevapBolumu ai={ai} baslik={cevapBasligi}>
            <Cumleler cumleler={cevap} ai={yalnizBaglam(ai)} />
          </CevapBolumu>
        </div>
      ) : null}
      {anaEylem ? (
        <div className={stiller.eylem}>
          <AnaDugme onClick={() => void navigate({ to: anaEylem.adres })}>
            {anaEylem.metin}
          </AnaDugme>
        </div>
      ) : null}
    </div>
  );
}

/** Son olaylar yalnız izin varsa görünür. İzin yoksa istek de gitmez. */
function Olaylar() {
  return (
    <Yetkili anahtar="bugun.olaylar.liste">
      <SonOlaylar />
    </Yetkili>
  );
}

/** Ortağın bölümleri masaüstüyle aynı sıradadır. Son olaylar en sonda durur. */
function OrtakIcerigi({ gorunum }: { gorunum: OrtakGorunumu }) {
  return (
    <>
      {gorunum.rakamlar ? <RakamListesi bolum={gorunum.rakamlar} ai={gorunum.anaKayit} /> : null}
      {gorunum.ikinci ? <SeviyeBolumu bolum={gorunum.ikinci} ai={gorunum.anaKayit} /> : null}
      {gorunum.yapilacaklar ? <YapilacakListesi bolum={gorunum.yapilacaklar} /> : null}
      {gorunum.ag ? <AgKarti bolum={gorunum.ag} /> : null}
      {gorunum.hareketler ? <HareketListesi bolum={gorunum.hareketler} /> : null}
      <Olaylar />
    </>
  );
}

/** Yönetim ekibinin bölümleri. Rol yalnız izin verilen blokları görür. */
function YonetimIcerigi({ gorunum }: { gorunum: YonetimGorunumu }) {
  return (
    <>
      {gorunum.rakamlar ? <RakamListesi bolum={gorunum.rakamlar} ai={gorunum.anaKayit} /> : null}
      {gorunum.odemeDagilimi ? (
        <OdemeHalkasi bolum={gorunum.odemeDagilimi} yukseklik={220} ai={gorunum.anaKayit} />
      ) : null}
      {gorunum.odemeGunleri ? <OdemeGunleriKarti bolum={gorunum.odemeGunleri} /> : null}
      {gorunum.yapilacaklar ? <YapilacakListesi bolum={gorunum.yapilacaklar} /> : null}
      {gorunum.kararlar ? <KararKarti bolum={gorunum.kararlar} /> : null}
      {gorunum.kapanis ? <KapanisKarti bolum={gorunum.kapanis} ai={gorunum.anaKayit} /> : null}
      {gorunum.ag ? <AgKarti bolum={gorunum.ag} /> : null}
      <Olaylar />
      {gorunum.baglantilar ? <BaglantiKarti bolum={gorunum.baglantilar} /> : null}
    </>
  );
}

function Icerik({
  gorunum,
  baslik,
  soru,
}: {
  gorunum: BugunGorunumu;
  baslik: string;
  soru: string;
}) {
  if (gorunum.tur === 'bordroYok') {
    return (
      <>
        <SayfaBasligi baslik={baslik} aciklama={soru} />
        <BosDurum baslik={gorunum.baslik} aciklama={gorunum.aciklama} />
        <SonrakiAdimlar ay={gorunum.ay} anaKayit={gorunum.anaKayit} />
        {gorunum.ag ? <AgKarti bolum={gorunum.ag} /> : null}
        <Olaylar />
      </>
    );
  }
  return (
    <>
      <IlkEkran
        baslik={baslik}
        soru={soru}
        cevapBasligi={gorunum.cevapBasligi}
        cevap={gorunum.cevap}
        anaEylem={gorunum.anaEylem}
        ai={gorunum.anaKayit}
      />
      <SonrakiAdimlar ay={gorunum.ay} anaKayit={gorunum.anaKayit} />
      {gorunum.tur === 'ortak' ? (
        <OrtakIcerigi gorunum={gorunum} />
      ) : (
        <YonetimIcerigi gorunum={gorunum} />
      )}
    </>
  );
}

/**
 * "Bugün" ekranının telefon görünümü. Yalnız telefon kabuğunda yüklenir.
 * Her rol aynı ekranı açar. Rol yalnız izin verilen bölüm, blok ve alanları görür.
 * İzinler ve veri gelene kadar iskelet bir kez görünür.
 */
export default function BugunTelefon({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  const durum = useBugun();
  const { baslik, soru } = useAdresBasligi(adresKimligi);
  return (
    <div className={stiller.kok}>
      {durum.durum === 'hazir' ? (
        <Icerik gorunum={durum.gorunum} baslik={baslik} soru={soru} />
      ) : (
        <SayfaBasligi baslik={baslik} aciklama={soru} />
      )}
      {durum.durum === 'yukleniyor' ? <YukleniyorDurumu metin={t('bugun:yukleniyor')} /> : null}
      {durum.durum === 'hata' ? <HataDurumu tekrarDene={durum.tekrarDene} /> : null}
    </div>
  );
}
