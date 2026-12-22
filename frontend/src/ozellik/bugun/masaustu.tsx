import { useNavigate } from '@tanstack/react-router';
import type { ReactNode } from 'react';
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
import { SeviyeBolumu } from './masaustu/SeviyeBolumu';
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
import {
  useBugun,
  type BugunGorunumu,
  type Cumle,
  type Eylem,
  type OrtakGorunumu,
  type YonetimGorunumu,
} from './useBugun';
import stiller from './masaustu/masaustu.module.css';

/** Koyu cevap bölümü ve altında tek ana düğme. */
function Cevap({
  baslik,
  cevap,
  anaEylem,
  ai,
}: {
  baslik: string;
  cevap: Cumle[];
  anaEylem: Eylem | null;
  ai: AiBaglami;
}) {
  const navigate = useNavigate();
  if (cevap.length === 0 && !anaEylem) return null;
  return (
    <div className={stiller.cevap}>
      {cevap.length > 0 ? (
        <div data-bolum="cevap">
          <CevapBolumu ai={ai} baslik={baslik}>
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

/** Kartlar iki sütunlu ızgarada durur. Okuma sırası değişmez. */
function Kartlar({ children }: { children: ReactNode }) {
  return <div className={stiller.kartlar}>{children}</div>;
}

/**
 * Pano solda, son olaylar sağ sütunda durur.
 * Son olayları görme izni yoksa pano bütün genişliği alır.
 */
function Duzen({ olaylar, children }: { olaylar: boolean; children: ReactNode }) {
  const { t } = useTranslation();
  return (
    <div className={stiller.duzen} data-yan-sutun={olaylar ? 'var' : 'yok'}>
      <div className={stiller.anaSutun}>{children}</div>
      {olaylar ? (
        <Yetkili anahtar="bugun.olaylar.liste">
          <aside className={stiller.yanSutun} aria-label={t('bugun:masaustu.yanSutun')}>
            <SonOlaylar />
          </aside>
        </Yetkili>
      ) : null}
    </div>
  );
}

function OrtakIcerigi({ gorunum }: { gorunum: OrtakGorunumu }) {
  return (
    <Duzen olaylar={gorunum.olaylar}>
      <Cevap
        baslik={gorunum.cevapBasligi}
        cevap={gorunum.cevap}
        anaEylem={gorunum.anaEylem}
        ai={gorunum.anaKayit}
      />
      <SonrakiAdimlar ay={gorunum.ay} anaKayit={gorunum.anaKayit} />
      {gorunum.rakamlar ? <RakamListesi bolum={gorunum.rakamlar} ai={gorunum.anaKayit} /> : null}
      <Kartlar>
        {gorunum.ikinci ? <SeviyeBolumu bolum={gorunum.ikinci} ai={gorunum.anaKayit} /> : null}
        {gorunum.yapilacaklar ? <YapilacakListesi bolum={gorunum.yapilacaklar} /> : null}
        {gorunum.ag ? <AgKarti bolum={gorunum.ag} /> : null}
      </Kartlar>
      {gorunum.hareketler ? <HareketListesi bolum={gorunum.hareketler} /> : null}
    </Duzen>
  );
}

function YonetimIcerigi({ gorunum }: { gorunum: YonetimGorunumu }) {
  const halka = gorunum.odemeDagilimi;
  return (
    <Duzen olaylar={gorunum.olaylar}>
      <div className={stiller.ust} data-halka={halka ? 'var' : 'yok'}>
        <Cevap
          baslik={gorunum.cevapBasligi}
          cevap={gorunum.cevap}
          anaEylem={gorunum.anaEylem}
          ai={gorunum.anaKayit}
        />
        {halka ? <OdemeHalkasi bolum={halka} yukseklik={280} ai={gorunum.anaKayit} /> : null}
      </div>
      <SonrakiAdimlar ay={gorunum.ay} anaKayit={gorunum.anaKayit} />
      {gorunum.rakamlar ? <RakamListesi bolum={gorunum.rakamlar} ai={gorunum.anaKayit} /> : null}
      <Kartlar>
        {gorunum.kararlar ? <KararKarti bolum={gorunum.kararlar} /> : null}
        {gorunum.kapanis ? <KapanisKarti bolum={gorunum.kapanis} ai={gorunum.anaKayit} /> : null}
        {gorunum.odemeGunleri ? <OdemeGunleriKarti bolum={gorunum.odemeGunleri} /> : null}
        {gorunum.yapilacaklar ? <YapilacakListesi bolum={gorunum.yapilacaklar} /> : null}
        {gorunum.ag ? <AgKarti bolum={gorunum.ag} /> : null}
        {gorunum.baglantilar ? <BaglantiKarti bolum={gorunum.baglantilar} /> : null}
      </Kartlar>
    </Duzen>
  );
}

function Icerik({ gorunum }: { gorunum: BugunGorunumu }) {
  switch (gorunum.tur) {
    case 'ortak':
      return <OrtakIcerigi gorunum={gorunum} />;
    case 'yonetim':
      return <YonetimIcerigi gorunum={gorunum} />;
    case 'bordroYok':
      return (
        <Duzen olaylar={gorunum.olaylar}>
          <BosDurum baslik={gorunum.baslik} aciklama={gorunum.aciklama} />
          <SonrakiAdimlar ay={gorunum.ay} anaKayit={gorunum.anaKayit} />
          {gorunum.ag ? <AgKarti bolum={gorunum.ag} /> : null}
        </Duzen>
      );
  }
}

/**
 * "Bugün" ekranının masaüstü görünümü. Yalnız masaüstü kabuğunda yüklenir.
 * Her rol aynı ekranı açar. Rol yalnız izin verilen bölüm, blok ve alanları görür.
 * Solda pano ızgarası, sağda son olaylar zaman çizelgesi durur.
 */
export default function BugunMasaustu({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  const durum = useBugun();
  const { baslik, soru } = useAdresBasligi(adresKimligi);
  return (
    <div className={stiller.kok}>
      <SayfaBasligi baslik={baslik} aciklama={soru} />
      {durum.durum === 'yukleniyor' ? <YukleniyorDurumu metin={t('bugun:yukleniyor')} /> : null}
      {durum.durum === 'hata' ? <HataDurumu tekrarDene={durum.tekrarDene} /> : null}
      {durum.durum === 'hazir' ? <Icerik gorunum={durum.gorunum} /> : null}
    </div>
  );
}
