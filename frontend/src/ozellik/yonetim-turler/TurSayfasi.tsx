import { ArrowLeftOutlined } from '@ant-design/icons';
import { Link, useNavigate, useParams } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { AnaDugme } from '@/katalog/AnaDugme';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { BosDurum } from '@/katalog/BosDurum';
import { HataDurumu } from '@/katalog/HataDurumu';
import { SayfaBasligi } from '@/katalog/SayfaBasligi';
import { UyariKutusu } from '@/katalog/UyariKutusu';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import baglanti from './parcalar/surumListesi/baglanti.module.css';
import { SurumListesi } from './parcalar/surumListesi';
import { useTurSayfasi, type TurSayfasiGorunumu } from './useTurSayfasi';
import stiller from './TurSayfasi.module.css';

function Icerik({ vm }: { vm: TurSayfasiGorunumu }) {
  const { t } = useTranslation();
  const { durum, ozet } = vm;

  if (durum.tur === 'yukleniyor') return <YukleniyorDurumu />;
  if (durum.tur === 'yasak') {
    return <HataDurumu baslik={t('yonetim-turler:tur.yasakBaslik')} aciklama={durum.mesaj} />;
  }
  if (durum.tur === 'bulunamadi') {
    return (
      <BosDurum
        baslik={t('yonetim-turler:tur.bulunamadiBaslik')}
        aciklama={t('yonetim-turler:tur.bulunamadiAciklama')}
        eylem={
          <Link to="/yonetim/turler" className={baglanti.baglanti}>
            {t('yonetim-turler:tur.geri')}
          </Link>
        }
      />
    );
  }
  if (durum.tur === 'hata') return <HataDurumu tekrarDene={durum.tekrarDene} />;
  if (!ozet) return null;

  const surumlerBasligi = t('yonetim-turler:tur.surumlerBaslik');
  return (
    <>
      <section className={stiller.bolum} aria-labelledby="tur-ozeti">
        <h2 id="tur-ozeti" className={stiller.baslik2}>
          {ozet.ad}
        </h2>
        <p className={stiller.paragraf}>{ozet.aciklama}</p>
        <p className={stiller.paragraf}>{ozet.katkiCumlesi}</p>
        <p className={stiller.paragraf}>{ozet.odemeCumlesi}</p>
        <p className={stiller.paragraf}>{ozet.vergiCumlesi}</p>
        {ozet.vergiAciklamasi ? <p className={stiller.ikincil}>{ozet.vergiAciklamasi}</p> : null}
        <p className={stiller.paragraf}>{ozet.ortakCumlesi}</p>
      </section>

      <section className={stiller.bolum} aria-labelledby="tur-surumleri">
        <h2 id="tur-surumleri" className={stiller.baslik2}>
          {surumlerBasligi}
        </h2>
        {vm.saltOkunur ? <BilgiKutusu>{t('yonetim-turler:tur.rolBilgisi')}</BilgiKutusu> : null}
        {vm.anaEylem ? (
          <div className={stiller.eylem}>
            {vm.anaEylem.tur === 'yeniTaslak' ? (
              <p className={stiller.ikincil}>{t('yonetim-turler:tur.yeniTaslakAciklama')}</p>
            ) : null}
            <AnaDugme loading={vm.islemde} onClick={() => void vm.anaEylemiYap()}>
              {vm.anaEylem.tur === 'taslagiAc'
                ? t('yonetim-turler:tur.taslagiAcin')
                : t('yonetim-turler:tur.yeniTaslakAcin')}
            </AnaDugme>
          </div>
        ) : null}
        {vm.islemHatasi ? <UyariKutusu>{vm.islemHatasi}</UyariKutusu> : null}
        <p className={stiller.ikincil}>{t('yonetim-turler:tur.surumlerAciklama')}</p>
        <SurumListesi surumler={vm.surumler} baslik={surumlerBasligi} />
      </section>

      <section className={stiller.bolum} aria-labelledby="tur-gorunurluk">
        <h3 id="tur-gorunurluk" className={stiller.baslik3}>
          {t('yonetim-turler:tur.gorunurlukBaslik')}
        </h3>
        <p className={stiller.paragraf}>{ozet.gorunurlukCumlesi}</p>
      </section>

      <section className={stiller.bolum} aria-labelledby="tur-alanlari">
        <h3 id="tur-alanlari" className={stiller.baslik3}>
          {t('yonetim-turler:tur.alanlarBaslik')}
        </h3>
        {ozet.alanlar.length === 0 ? (
          <p className={stiller.paragraf}>{t('yonetim-turler:tur.alanYok')}</p>
        ) : (
          <>
            <p className={stiller.ikincil}>{t('yonetim-turler:tur.alanlarAciklama')}</p>
            <ol className={stiller.alanlar}>
              {ozet.alanlar.map((alan) => (
                <li key={alan.anahtar} className={stiller.alan}>
                  <span className={stiller.alanAdi}>{alan.baslik}</span>
                  {alan.turCumlesi}
                  {alan.zorunlu ? ` ${t('yonetim-turler:tur.alanZorunlu')}` : null}
                </li>
              ))}
            </ol>
          </>
        )}
      </section>
    </>
  );
}

/** `/yonetim/turler/:tur`: türün özeti ve kural sürümleri. */
export default function TurSayfasi({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  const parametreler: { tur?: string } = useParams({ strict: false });
  const navigate = useNavigate();
  const vm = useTurSayfasi({
    tur: parametreler.tur ?? '',
    git: (adres) => void navigate({ to: adres }),
  });
  return (
    <div className={stiller.sayfa}>
      <SayfaBasligi
        baslik={t(`yonetim-turler:rotalar.${adresKimligi}.baslik`)}
        aciklama={t(`yonetim-turler:rotalar.${adresKimligi}.soru`)}
        ust={
          <Link to="/yonetim/turler" className={baglanti.baglanti}>
            <ArrowLeftOutlined aria-hidden="true" />
            {t('yonetim-turler:tur.geri')}
          </Link>
        }
      />
      <Icerik vm={vm} />
    </div>
  );
}
