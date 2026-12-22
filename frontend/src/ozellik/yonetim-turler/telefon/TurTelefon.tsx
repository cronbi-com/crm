import { ArrowLeftOutlined } from '@ant-design/icons';
import { Link, useNavigate, useParams } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { AnaDugme } from '@/katalog/AnaDugme';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { BosDurum } from '@/katalog/BosDurum';
import { DurumEtiketi } from '@/katalog/DurumEtiketi';
import { HataDurumu } from '@/katalog/HataDurumu';
import { SayfaBasligi } from '@/katalog/SayfaBasligi';
import { UyariKutusu } from '@/katalog/UyariKutusu';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { useTurMatrisi } from '../useTurMatrisi';
import { useTurSayfasi, type TurSayfasiGorunumu } from '../useTurSayfasi';
import { MatrisKarti } from './MatrisKarti';
import { AiBaslikSatiri } from '@/katalog/AiDugmesi';
import { UCLU_EYLEMLER, type AiBaglami } from '@/katalog/ai';
import { bolumAi, turAi, yalnizBaglam } from '../ai';
import stiller from './telefon.module.css';

/** Bir türün telefon görünümü: özet, geçerli kural, sürümler ve bilgi alanları. */
export default function TurTelefon({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  const parametreler: { tur?: string } = useParams({ strict: false });
  const navigate = useNavigate();
  const tur = parametreler.tur ?? '';
  const vm = useTurSayfasi({ tur, git: (adres) => void navigate({ to: adres }) });
  return (
    <div className={stiller.sayfa}>
      <SayfaBasligi
        baslik={t(`yonetim-turler:rotalar.${adresKimligi}.baslik`)}
        aciklama={t(`yonetim-turler:rotalar.${adresKimligi}.soru`)}
        ust={
          <Link to="/yonetim/turler" className={stiller.baglanti}>
            <ArrowLeftOutlined aria-hidden="true" />
            {t('yonetim-turler:tur.geri')}
          </Link>
        }
      />
      <Icerik vm={vm} tur={tur} />
    </div>
  );
}

/** Başlık ve sağında bölümün AI düğmesi. */
function AiBaslik({
  kimlik,
  baslik,
  ai,
  sinif,
}: {
  kimlik: string;
  baslik: string;
  ai: AiBaglami;
  sinif: string | undefined;
}) {
  return (
    <AiBaslikSatiri ai={ai} varsayilanEylemler={UCLU_EYLEMLER}>
      <h2 id={kimlik} className={sinif}>
        {baslik}
      </h2>
    </AiBaslikSatiri>
  );
}

function Icerik({ vm, tur }: { vm: TurSayfasiGorunumu; tur: string }) {
  const { t } = useTranslation();
  const matris = useTurMatrisi();
  const kart = matris.kartlar.find((k) => k.kod === tur);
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
          <Link to="/yonetim/turler" className={stiller.baglanti}>
            {t('yonetim-turler:tur.geri')}
          </Link>
        }
      />
    );
  }
  if (durum.tur === 'hata') return <HataDurumu tekrarDene={durum.tekrarDene} />;
  if (!ozet) return null;
  const ai = turAi(t, tur, ozet.ad);
  const bolum = (baslik: string) => ({ baslik, ai: bolumAi(t, ai, baslik) });

  return (
    <>
      <section className={stiller.kart} aria-labelledby="tur-ozeti">
        <AiBaslik kimlik="tur-ozeti" baslik={ozet.ad} ai={ai} sinif={stiller.kartBasligi} />
        <p className={stiller.metin}>{ozet.aciklama}</p>
        <div className={stiller.ickume}>
          <p className={stiller.metin}>{ozet.katkiCumlesi}</p>
          <p className={stiller.metin}>{ozet.odemeCumlesi}</p>
          <p className={stiller.metin}>{ozet.ortakCumlesi}</p>
        </div>
        <div className={stiller.ickume}>
          <p className={stiller.metin}>{ozet.vergiCumlesi}</p>
          {ozet.vergiAciklamasi ? (
            <p className={stiller.ikincilMetin}>{ozet.vergiAciklamasi}</p>
          ) : null}
        </div>
      </section>

      {vm.saltOkunur ? <BilgiKutusu>{t('yonetim-turler:tur.rolBilgisi')}</BilgiKutusu> : null}
      {vm.anaEylem ? (
        <div className={stiller.eylem}>
          {vm.anaEylem.tur === 'yeniTaslak' ? (
            <p className={stiller.ikincilMetin}>{t('yonetim-turler:tur.yeniTaslakAciklama')}</p>
          ) : null}
          <AnaDugme block loading={vm.islemde} onClick={() => void vm.anaEylemiYap()}>
            {vm.anaEylem.tur === 'taslagiAc'
              ? t('yonetim-turler:tur.taslagiAcin')
              : t('yonetim-turler:tur.yeniTaslakAcin')}
          </AnaDugme>
        </div>
      ) : null}
      {vm.islemHatasi ? <UyariKutusu>{vm.islemHatasi}</UyariKutusu> : null}

      <section className={stiller.bolum} aria-labelledby="tur-kurali">
        <AiBaslik
          kimlik="tur-kurali"
          {...bolum(t('yonetim-turler:telefon.gecerliKural'))}
          sinif={stiller.bolumBasligi}
        />
        {kart ? (
          <MatrisKarti kart={kart} baslikGizli />
        ) : matris.durum.tur === 'yukleniyor' ? (
          <YukleniyorDurumu />
        ) : (
          <p className={stiller.metin}>{t('yonetim-turler:telefon.kuralYok')}</p>
        )}
      </section>

      <section className={stiller.bolum} aria-labelledby="tur-surumleri">
        <h2 id="tur-surumleri" className={stiller.bolumBasligi}>
          {t('yonetim-turler:tur.surumlerBaslik')}
        </h2>
        <p className={stiller.ikincilMetin}>{t('yonetim-turler:tur.surumlerAciklama')}</p>
        <ul className={stiller.liste}>
          {vm.surumler.map((s) => (
            <li key={s.anahtar} className={stiller.kart}>
              <AiBaslikSatiri ai={s.ai} varsayilanEylemler={UCLU_EYLEMLER}>
                <div className={stiller.kartUst}>
                  <Link to={s.adres} className={`${stiller.baglanti} ${stiller.kartBasligi}`}>
                    {s.ad}
                  </Link>
                  <DurumEtiketi
                    durum={s.etiket.durum}
                    metin={s.etiket.metin}
                    ai={yalnizBaglam(s.ai)}
                  />
                </div>
              </AiBaslikSatiri>
              <p className={stiller.metin}>{s.yururluk}</p>
              <p className={stiller.ikincilMetin}>{s.aciklama}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className={stiller.kart} aria-labelledby="tur-gorunurluk">
        <AiBaslik
          kimlik="tur-gorunurluk"
          {...bolum(t('yonetim-turler:tur.gorunurlukBaslik'))}
          sinif={stiller.kartBasligi}
        />
        <p className={stiller.metin}>{ozet.gorunurlukCumlesi}</p>
      </section>

      <section className={stiller.kart} aria-labelledby="tur-alanlari">
        <AiBaslik
          kimlik="tur-alanlari"
          {...bolum(t('yonetim-turler:tur.alanlarBaslik'))}
          sinif={stiller.kartBasligi}
        />
        {ozet.alanlar.length === 0 ? (
          <p className={stiller.metin}>{t('yonetim-turler:tur.alanYok')}</p>
        ) : (
          <>
            <p className={stiller.ikincilMetin}>{t('yonetim-turler:tur.alanlarAciklama')}</p>
            <ol className={stiller.numaraliListe}>
              {ozet.alanlar.map((alan) => (
                <li key={alan.anahtar} className={stiller.satir}>
                  <span className={`${stiller.altBaslik} ${stiller.siraNo}`}>{alan.baslik}</span>
                  <span className={stiller.metin}>
                    {alan.turCumlesi}
                    {alan.zorunlu ? ` ${t('yonetim-turler:tur.alanZorunlu')}` : null}
                  </span>
                </li>
              ))}
            </ol>
          </>
        )}
      </section>
    </>
  );
}
