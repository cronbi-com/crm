import { ArrowLeftOutlined } from '@ant-design/icons';
import { Descriptions } from 'antd';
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
import { useTurMatrisi, type TurKarti } from '../useTurMatrisi';
import { useTurSayfasi, type TurSayfasiGorunumu } from '../useTurSayfasi';
import { BlokIsareti, KademeTablosu } from './parcalar';
import { AiBaslikSatiri } from '@/katalog/AiDugmesi';
import { UCLU_EYLEMLER, type AiBaglami } from '@/katalog/ai';
import { bolumAi, turAi, yalnizBaglam } from '../ai';
import stiller from './masaustu.module.css';

/**
 * Bir türün masaüstü görünümü.
 * Solda türün bilgileri ve geçerli kuralı durur. Sağ sütunda ana eylem ve sürümler durur.
 */
export default function TurMasaustu({ adresKimligi }: { adresKimligi: string }) {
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

/** Başlık ve sağında alanın AI düğmesi. Bağlam verilmezse yalnız başlık çizilir. */
function AiBaslik({
  kimlik,
  baslik,
  ai,
  sinif,
  duzey = 2,
}: {
  kimlik?: string;
  baslik: string;
  ai: AiBaglami | undefined;
  sinif: string | undefined;
  duzey?: 2 | 3 | 4;
}) {
  const Baslik = duzey === 2 ? 'h2' : duzey === 3 ? 'h3' : 'h4';
  return (
    <AiBaslikSatiri ai={ai} varsayilanEylemler={UCLU_EYLEMLER}>
      <Baslik id={kimlik} className={sinif}>
        {baslik}
      </Baslik>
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

  return (
    <div className={stiller.anaVeYan}>
      <aside className={stiller.yanSutun} aria-label={t('yonetim-turler:tur.surumlerBaslik')}>
        {vm.saltOkunur ? <BilgiKutusu>{t('yonetim-turler:tur.rolBilgisi')}</BilgiKutusu> : null}
        {vm.anaEylem ? (
          <div className={stiller.kart}>
            {vm.anaEylem.tur === 'yeniTaslak' ? (
              <p className={stiller.ikincilMetin}>{t('yonetim-turler:tur.yeniTaslakAciklama')}</p>
            ) : null}
            <AnaDugme block loading={vm.islemde} onClick={() => void vm.anaEylemiYap()}>
              {vm.anaEylem.tur === 'taslagiAc'
                ? t('yonetim-turler:tur.taslagiAcin')
                : t('yonetim-turler:tur.yeniTaslakAcin')}
            </AnaDugme>
            {vm.islemHatasi ? <UyariKutusu yuzey="yok">{vm.islemHatasi}</UyariKutusu> : null}
          </div>
        ) : null}

        <section className={stiller.kart} aria-labelledby="tur-surumleri">
          {/* Her sürüm satırının kendi düğmesi vardır. Liste başlığı düğme almaz. */}
          <h2 id="tur-surumleri" className={stiller.kartBasligi}>
            {t('yonetim-turler:tur.surumlerBaslik')}
          </h2>
          <p className={stiller.ikincilMetin}>{t('yonetim-turler:tur.surumlerAciklama')}</p>
          <ul className={stiller.liste}>
            {vm.surumler.map((s) => (
              <li key={s.anahtar} className={stiller.satir}>
                <AiBaslikSatiri ai={s.ai} varsayilanEylemler={UCLU_EYLEMLER}>
                  <div className={stiller.kartUst}>
                    <Link to={s.adres} className={stiller.baglanti}>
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
      </aside>
      <div className={`${stiller.sayfa} ${stiller.anaSutun}`}>
        <section className={stiller.kart} aria-labelledby="tur-ozeti">
          <AiBaslik kimlik="tur-ozeti" baslik={ozet.ad} ai={ai} sinif={stiller.kartBasligi} />
          <p className={stiller.metin}>{ozet.aciklama}</p>
          <Descriptions
            className={stiller.ozellikler}
            column={1}
            size="small"
            items={[
              {
                key: 'katki',
                label: t('yonetim-turler:liste.sutun.katkilar'),
                children: ozet.katkiCumlesi,
              },
              {
                key: 'odeme',
                label: t('yonetim-turler:liste.sutun.odeme'),
                children: ozet.odemeCumlesi,
              },
              {
                key: 'ortak',
                label: t('yonetim-turler:liste.sutun.ortaklar'),
                children: ozet.ortakCumlesi,
              },
              {
                key: 'vergi',
                label: t('yonetim-turler:masaustu.vergi'),
                children: ozet.vergiAciklamasi
                  ? `${ozet.vergiCumlesi} ${ozet.vergiAciklamasi}`
                  : ozet.vergiCumlesi,
              },
              {
                key: 'gorunurluk',
                label: t('yonetim-turler:liste.sutun.gorunurluk'),
                children: ozet.gorunurlukCumlesi,
              },
            ]}
          />
        </section>

        <section className={stiller.bolum} aria-labelledby="tur-kurali">
          <AiBaslik
            kimlik="tur-kurali"
            baslik={t('yonetim-turler:telefon.gecerliKural')}
            ai={bolumAi(t, ai, t('yonetim-turler:telefon.gecerliKural'))}
            sinif={stiller.bolumBasligi}
          />
          {kart ? (
            <GecerliKural kart={kart} />
          ) : matris.durum.tur === 'yukleniyor' ? (
            <YukleniyorDurumu />
          ) : (
            <p className={stiller.metin}>{t('yonetim-turler:telefon.kuralYok')}</p>
          )}
        </section>

        <section className={stiller.kart} aria-labelledby="tur-alanlari">
          <AiBaslik
            kimlik="tur-alanlari"
            baslik={t('yonetim-turler:tur.alanlarBaslik')}
            ai={bolumAi(t, ai, t('yonetim-turler:tur.alanlarBaslik'))}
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
      </div>
    </div>
  );
}

/** Geçerli kuralın blokları iki sütunlu tabloda, kota seviyeleri yanında durur. */
function GecerliKural({ kart }: { kart: TurKarti }) {
  const { t } = useTranslation();
  return (
    <div className={stiller.kart}>
      <div className={stiller.kartUst}>
        <p className={stiller.metin}>{kart.blokCumlesi}</p>
        {kart.surumEtiketi && kart.surumAdresi ? (
          <div className={stiller.etiketler}>
            <DurumEtiketi
              durum={kart.surumEtiketi.durum}
              metin={kart.surumEtiketi.metin}
              ai={yalnizBaglam(turAi(t, kart.kod, kart.ad))}
            />
            <Link to={kart.surumAdresi} className={stiller.baglanti}>
              {t('yonetim-turler:matris.surumuGorun')}
            </Link>
          </div>
        ) : null}
      </div>
      <ul className={stiller.liste}>
        {kart.bloklar.map((b) => (
          <li key={b.tur} className={stiller.satir}>
            <div className={stiller.karsilastirmaHucresi}>
              <BlokIsareti ad={b.ad} uygulanir={b.uygulanir} />
              <div className={stiller.ickume}>
                <span className={stiller.altBaslik}>{b.ad}</span>
                <span className={stiller.ikincilMetin}>
                  {b.uygulanir && b.aciklama ? b.aciklama : b.gorev}
                </span>
              </div>
            </div>
          </li>
        ))}
      </ul>
      {kart.kademeler.length > 0 ? (
        <div className={stiller.kademeIzgarasi}>
          {kart.kademeler.map((tablo) => (
            <KademeTablosu key={tablo.katki} tablo={tablo} />
          ))}
        </div>
      ) : null}
    </div>
  );
}
