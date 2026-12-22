import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { AnaDugme } from '@/katalog/AnaDugme';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { BosDurum } from '@/katalog/BosDurum';
import { HataDurumu } from '@/katalog/HataDurumu';
import { SayfaBasligi } from '@/katalog/SayfaBasligi';
import { TutarCumlesi } from '@/katalog/TutarCumlesi';
import { UyariKutusu } from '@/katalog/UyariKutusu';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { adresBul } from '@/uygulama/adresler';
import { Suzgecler } from './parcalar/Suzgecler';
import { TalepListesi } from './parcalar/TalepListesi';
import { TopluOnayPenceresi } from './parcalar/TopluOnayPenceresi';
import { aramayiGuncelle, useOdemeTalepleri, type SuzgecAlani } from './useOdemeTalepleri';
import stiller from './YonetimOdemeler.module.css';

const YETKI_YOK = adresBul('hata-403')?.yol ?? '/yetki-yok';
const EKRAN_YOLU = adresBul('yonetim-odemeler')?.yol ?? '/yonetim/odemeler';

/**
 * Bütün ortakların ödeme talepleri.
 * Süzgeçler adreste durur. Sahip bekleyen talepleri bir pencereden sonra topluca onaylar.
 */
export default function YonetimOdemelerSayfasi({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const arama = useSearch({ strict: false }) as Record<string, unknown>;
  const model = useOdemeTalepleri(arama);
  const { durum, ozet, topluOnay } = model;
  const sonucRef = useRef<HTMLParagraphElement>(null);
  const onayAlaniRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (durum === 'yetkiYok') void navigate({ to: YETKI_YOK, replace: true });
  }, [durum, navigate]);

  // Onaydan sonra ana düğme kaybolur. Odak sonuç cümlesine taşınır.
  useEffect(() => {
    if (topluOnay.sonucCumlesi) sonucRef.current?.focus();
  }, [topluOnay.sonucCumlesi]);

  function degistir(alan: SuzgecAlani, deger: string | undefined) {
    void navigate({ to: EKRAN_YOLU, search: aramayiGuncelle(model.suzgec, alan, deger) });
  }

  function temizle() {
    void navigate({ to: EKRAN_YOLU, search: {} });
  }

  const baslik = (
    <SayfaBasligi
      baslik={t(`yonetim-odemeler:rotalar.${adresKimligi}.baslik`)}
      aciklama={t(`yonetim-odemeler:rotalar.${adresKimligi}.soru`)}
    />
  );

  const suzgecler = (
    <Suzgecler
      suzgec={model.suzgec}
      secilenAy={model.secilenAy}
      aySecenekleri={model.aySecenekleri}
      durumSecenekleri={model.durumSecenekleri}
      belgeSecenekleri={model.belgeSecenekleri}
      suzgecVar={model.suzgecVar}
      degistir={degistir}
      temizle={temizle}
    />
  );

  if (durum === 'hata') {
    return (
      <div className={stiller.kok}>
        {baslik}
        <HataDurumu tekrarDene={model.tekrarDene} />
      </div>
    );
  }

  if (durum !== 'hazir' || !ozet) {
    return (
      <div className={stiller.kok}>
        {baslik}
        <YukleniyorDurumu />
      </div>
    );
  }

  return (
    <div className={stiller.kok}>
      {baslik}

      <div className={stiller.ozet}>
        {ozet.talepleriAcik ? (
          <>
            <p className={stiller.cumle}>{ozet.talepSayisiCumlesi}</p>
            <p className={stiller.cumle}>{ozet.bekleyenCumlesi}</p>
            {ozet.bekleyenToplamKalibi ? (
              <p className={stiller.cumle}>
                <TutarCumlesi deger={ozet.bekleyenToplam} kalip={ozet.bekleyenToplamKalibi} />
              </p>
            ) : null}
            {topluOnay.yapabilir ? (
              <div ref={onayAlaniRef}>
                <AnaDugme onClick={topluOnay.pencereyiAc}>
                  {t('yonetim-odemeler:onay.dugme')}
                </AnaDugme>
              </div>
            ) : null}
            {topluOnay.yalnizSahip ? (
              <p className={stiller.cumle}>{t('yonetim-odemeler:onay.yalnizSahip')}</p>
            ) : null}
          </>
        ) : (
          <BilgiKutusu>
            <p className={stiller.cumle}>{t('yonetim-odemeler:ozet.kapali', { ay: ozet.ayAdi })}</p>
            <Link to={ozet.kapanisAdresi} className={stiller.baglanti}>
              {t('yonetim-odemeler:ozet.kapanisBaglantisi')}
            </Link>
          </BilgiKutusu>
        )}
        <p
          ref={sonucRef}
          role="status"
          tabIndex={-1}
          className={topluOnay.sonucCumlesi ? stiller.sonuc : stiller.gizliSonuc}
        >
          {topluOnay.sonucCumlesi}
        </p>
        {topluOnay.hataMesaji ? <UyariKutusu>{topluOnay.hataMesaji}</UyariKutusu> : null}
      </div>

      {suzgecler}

      {ozet.talepleriAcik ? (
        model.satirlar.length > 0 ? (
          <div className={stiller.liste}>
            <TalepListesi baslik={model.listeBasligi} satirlar={model.satirlar} />
            {model.belirlenmeyenVar ? (
              <BilgiKutusu>{t('yonetim-odemeler:liste.belirlenmediBilgisi')}</BilgiKutusu>
            ) : null}
          </div>
        ) : (
          <BosDurum baslik={t('yonetim-odemeler:ozet.bos')} />
        )
      ) : null}

      <TopluOnayPenceresi
        acik={topluOnay.pencereAcik}
        gonderiliyor={topluOnay.gonderiliyor}
        sayiCumlesi={topluOnay.sayiCumlesi}
        toplamKalibi={topluOnay.toplamKalibi}
        bekleyenToplam={topluOnay.bekleyenToplam}
        onayla={topluOnay.onayla}
        vazgec={topluOnay.pencereyiKapat}
        kapaninca={() => onayAlaniRef.current?.querySelector('button')?.focus()}
      />
    </div>
  );
}
