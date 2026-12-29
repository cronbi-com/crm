import { LeftOutlined, RightOutlined } from '@ant-design/icons';
import { Link } from '@tanstack/react-router';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { DurumEtiketi } from '@/katalog/DurumEtiketi';
import { HataDurumu } from '@/katalog/HataDurumu';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { MarkaliSecim } from '@/katalog/MarkaliSecim';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import stiller from '../ortak/crm.module.css';
import { Bolum } from '../ortak/parcalar';
import { AyarSayfasi } from './AyarSayfasi';
import { DegisenBilgiler } from './DegisenBilgiler';
import { GunSecimi } from './GunSecimi';
import { useDenetimKaydi, type DenetimKaydiModeli } from './useDenetimKaydi';

function Icerik({ model }: { model: DenetimKaydiModeli }) {
  const { t } = useTranslation();
  const suzgec = useRef<HTMLElement>(null);
  const temizle = () => {
    model.temizle();
    // Düğme temizleyince kaybolur. Odak süzgeç bölümünde kalır.
    suzgec.current?.focus();
  };
  return (
    <>
      <section
        ref={suzgec}
        tabIndex={-1}
        className={stiller.suzgecSatiri}
        aria-label={t('crm:denetim.suzgecBasligi')}
      >
        {model.seceneklerVar ? (
          <>
            {/* Liste sanal değildir. Böylece bütün seçenekler klavyeyle ve ekran okuyucuyla okunur. */}
            <MarkaliSecim
              etiket={t('crm:denetim.eylemEtiketi')}
              kisaEtiket={t('crm:denetim.eylemKisa')}
              value={model.secili.eylem}
              onChange={(deger) => model.eylemSec(deger)}
              options={model.eylemSecenekleri}
              virtual={false}
            />
            <MarkaliSecim
              etiket={t('crm:denetim.kullaniciEtiketi')}
              kisaEtiket={t('crm:denetim.kullaniciKisa')}
              value={model.secili.kullanici}
              onChange={(deger) => model.kullaniciSec(deger)}
              options={model.kullaniciSecenekleri}
              virtual={false}
            />
            <GunSecimi
              etiket={t('crm:denetim.ilkGun')}
              gun={model.secili.ilkGun}
              onSec={model.ilkGunSec}
            />
            <GunSecimi
              etiket={t('crm:denetim.sonGun')}
              gun={model.secili.sonGun}
              onSec={model.sonGunSec}
            />
          </>
        ) : null}
        {model.suzgecVar ? (
          <IkincilDugme onClick={temizle}>{t('crm:denetim.temizle')}</IkincilDugme>
        ) : null}
      </section>

      <Bolum baslik={t('crm:denetim.listeBasligi')}>
        <p role="status" className={stiller.cumle}>
          {model.guncelleniyor ? t('crm:denetim.guncelleniyor') : model.cumle}
        </p>
        {model.durum === 'yukleniyor' ? (
          <YukleniyorDurumu bicim="satirlar" metin={t('crm:denetim.yukleniyor')} />
        ) : null}
        {model.durum === 'hata' || model.durum === 'bulunamadi' ? (
          <HataDurumu
            baslik={t('crm:durum.hataBaslik')}
            aciklama={model.hataMesaji}
            tekrarDene={model.tekrarDene}
          />
        ) : null}
        {model.satirlar.length > 0 ? (
          <ol
            className={stiller.huniAdimlari}
            aria-label={t('crm:denetim.liste')}
            aria-busy={model.guncelleniyor}
          >
            {model.satirlar.map((satir) => (
              <li key={satir.kod} className={stiller.olaySatiri} data-kod={satir.kod}>
                <div className={stiller.etiketler}>
                  <DurumEtiketi durum={satir.eylemDurumu} metin={satir.eylemAdi} />
                </div>
                <div className={stiller.cumleler}>
                  <p id={`${satir.kod}-cumle`} className={stiller.cumle}>
                    {satir.cumle}
                  </p>
                  {satir.kayitCumlesi ? (
                    <p className={stiller.ikincilCumle}>{satir.kayitCumlesi}</p>
                  ) : null}
                  {satir.kayitBaglantisi ? (
                    <Link to={satir.kayitBaglantisi.adres} className={stiller.kayitBaglantisi}>
                      {satir.kayitBaglantisi.metin}
                    </Link>
                  ) : null}
                </div>
                <p className={stiller.ikincilCumle}>{satir.zamanCumlesi}</p>
                <DegisenBilgiler
                  degisiklikler={satir.degisiklikler}
                  aciklayan={`${satir.kod}-cumle`}
                />
              </li>
            ))}
          </ol>
        ) : null}
        {model.oncekiSayfa || model.sonrakiSayfa ? (
          <nav className={stiller.eylemler} aria-label={t('crm:denetim.sayfalar')}>
            {model.oncekiSayfa ? (
              <Link to={model.adres} search={model.oncekiSayfa} className={stiller.kayitBaglantisi}>
                <LeftOutlined aria-hidden="true" />
                {t('crm:denetim.onceki')}
              </Link>
            ) : null}
            {model.sonrakiSayfa ? (
              <Link
                to={model.adres}
                search={model.sonrakiSayfa}
                className={stiller.kayitBaglantisi}
              >
                {t('crm:denetim.sonraki')}
                <RightOutlined aria-hidden="true" />
              </Link>
            ) : null}
          </nav>
        ) : null}
      </Bolum>

      <BilgiKutusu>{t('crm:denetim.aciklama')}</BilgiKutusu>
    </>
  );
}

/**
 * "Denetim kaydı" sayfası. Yalnız işletme sahibi görür.
 * Sunucu her yazma işlemini kaydeder: kim, ne zaman, ne yaptı ve hangi kayıtta.
 * Değişen her bilginin eski ve yeni değeri satırın altında yazar.
 * Süzgeç ve sayfa adreste durur. Böylece geri tuşu önceki sayfayı getirir.
 */
export default function DenetimKaydiSayfasi({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  const model = useDenetimKaydi();
  // Bir kez liste ya da hata görülünce süzgeç bölümü yerinde kalır. Bekleme ve hata listenin yerinde yazar.
  const [acildi, acildiAyarla] = useState(false);
  if (!acildi && model.durum !== 'yukleniyor') acildiAyarla(true);
  return (
    <AyarSayfasi
      baslik={t(`crm:rotalar.${adresKimligi}.baslik`)}
      soru={t(`crm:rotalar.${adresKimligi}.soru`)}
      durum={model.durum === 'yasak' || !acildi ? model.durum : 'hazir'}
      hataMesaji={model.hataMesaji}
      tekrarDene={model.tekrarDene}
    >
      <Icerik model={model} />
    </AyarSayfasi>
  );
}
