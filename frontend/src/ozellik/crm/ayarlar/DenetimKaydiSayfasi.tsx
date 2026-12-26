import { LeftOutlined, RightOutlined } from '@ant-design/icons';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { DurumEtiketi } from '@/katalog/DurumEtiketi';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { MarkaliSecim } from '@/katalog/MarkaliSecim';
import stiller from '../ortak/crm.module.css';
import { Bolum } from '../ortak/parcalar';
import { AyarSayfasi } from './AyarSayfasi';
import { GunSecimi } from './GunSecimi';
import { useDenetimKaydi, type DenetimKaydiModeli } from './useDenetimKaydi';

function Icerik({ model }: { model: DenetimKaydiModeli }) {
  const { t } = useTranslation();
  return (
    <>
      <section className={stiller.suzgecSatiri} aria-label={t('crm:denetim.suzgecBasligi')}>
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
        {model.suzgecVar ? (
          <IkincilDugme onClick={model.temizle}>{t('crm:denetim.temizle')}</IkincilDugme>
        ) : null}
      </section>

      <Bolum baslik={t('crm:denetim.listeBasligi')}>
        <p role="status" className={stiller.cumle}>
          {model.cumle}
        </p>
        {model.satirlar.length > 0 ? (
          <ol className={stiller.huniAdimlari} aria-label={t('crm:denetim.liste')}>
            {model.satirlar.map((satir) => (
              <li key={satir.kod} className={stiller.olaySatiri} data-kod={satir.kod}>
                <div className={stiller.etiketler}>
                  <DurumEtiketi durum="taslak" metin={satir.eylemAdi} />
                </div>
                <div className={stiller.cumleler}>
                  <p className={stiller.cumle}>{satir.cumle}</p>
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
 * Süzgeç ve sayfa adreste durur. Böylece geri tuşu önceki sayfayı getirir.
 */
export default function DenetimKaydiSayfasi({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  const model = useDenetimKaydi();
  return (
    <AyarSayfasi
      baslik={t(`crm:rotalar.${adresKimligi}.baslik`)}
      soru={t(`crm:rotalar.${adresKimligi}.soru`)}
      durum={model.durum}
      hataMesaji={model.hataMesaji}
      tekrarDene={model.tekrarDene}
    >
      <Icerik model={model} />
    </AyarSayfasi>
  );
}
