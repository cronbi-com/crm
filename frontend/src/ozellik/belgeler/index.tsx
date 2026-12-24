import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { CevapBolumu } from '@/katalog/CevapBolumu';
import { HataDurumu } from '@/katalog/HataDurumu';
import { SayfaBasligi } from '@/katalog/SayfaBasligi';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { DurumListesi } from './parcalar/DurumListesi';
import { FaturaBilgisi } from './parcalar/FaturaBilgisi';
import { YuklemeAlani } from './parcalar/YuklemeAlani';
import { YuklemeSonucu } from './parcalar/YuklemeSonucu';
import stiller from './belgeler.module.css';
import { useBelgeler, useBelgeYukleme } from './useBelgeler';

/** Belgelerim: ortak hangi faturayı keseceğini görür ve faturayı yükler. */
export default function BelgelerSayfasi({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  const vm = useBelgeler();
  const yukleme = useBelgeYukleme(vm.siradaki?.no ?? null);

  return (
    <div className={stiller.sayfa}>
      <SayfaBasligi
        baslik={t(`belgeler:rotalar.${adresKimligi}.baslik`)}
        aciklama={t(`belgeler:rotalar.${adresKimligi}.soru`)}
        ozet={
          vm.durum === 'yukleniyor' || vm.durum === 'hata' ? undefined : (
            <CevapBolumu ai={vm.siradaki?.tutarAi} yogun>
              <p>{vm.cevap.ana}</p>
              {vm.cevap.ek.map((cumle) => (
                <p key={cumle}>{cumle}</p>
              ))}
            </CevapBolumu>
          )
        }
      />
      {vm.durum === 'yukleniyor' ? (
        <YukleniyorDurumu metin={t('belgeler:liste.yukleniyor')} />
      ) : vm.durum === 'hata' ? (
        <HataDurumu tekrarDene={vm.tekrarDene} />
      ) : (
        <>
          {vm.siradaki ? (
            <>
              <FaturaBilgisi belge={vm.siradaki} />
              <YuklemeAlani
                dosyaAdi={yukleme.dosyaAdi}
                hata={yukleme.hata}
                yukleniyor={yukleme.yukleniyor}
                dosyaSec={yukleme.dosyaSec}
                yukle={yukleme.yukle}
              />
            </>
          ) : null}

          {vm.kip === 'ortak' ? <YuklemeSonucu basarili={yukleme.basarili} /> : null}

          <DurumListesi
            satirlar={vm.durumSatirlari}
            ortakSutunu={vm.ortakSutunu}
            sayiCumlesi={vm.sayiCumlesi}
            dahaFazlaVar={vm.dahaFazlaVar}
            dahaFazlaGoster={vm.dahaFazlaGoster}
          />

          {vm.kip === 'yonetim' ? (
            <div className={stiller.yonetim}>
              <BilgiKutusu>{t('belgeler:yonetim.bilgi')}</BilgiKutusu>
              <Link to="/yonetim/vergi" className={stiller.baglanti}>
                {t('belgeler:yonetim.vergiBaglantisi')}
              </Link>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
