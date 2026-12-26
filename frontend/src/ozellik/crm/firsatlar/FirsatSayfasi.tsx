import { Link, useNavigate, useParams } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { adresEtkinMi } from '@/baglanti/kip';
import { AnaDugme } from '@/katalog/AnaDugme';
import { DurumEtiketi } from '@/katalog/DurumEtiketi';
import { MarkaliSecim } from '@/katalog/MarkaliSecim';
import { NumaraliAdimlar } from '@/katalog/NumaraliAdimlar';
import { TarihMetni } from '@/katalog/TarihMetni';
import { TutarCumlesi } from '@/katalog/TutarCumlesi';
import { UyariKutusu } from '@/katalog/UyariKutusu';
import { tarih, tutar, yuzde } from '@/uygulama/bicim';
import { SabitAnaEylem } from '../ortak/altCubuk/AltEylemCubugu';
import stiller from '../ortak/crm.module.css';
import { IkiSutun } from '../ortak/duzen';
import { DestekTalepleri } from '../ortak/DestekTalepleri';
import { Dosyalar } from '../ortak/Dosyalar';
import { FormCekmecesi } from '../ortak/FormCekmecesi';
import { GorevListesi, IslemDurumu } from '../ortak/GorevListesi';
import { KayitIslemleri } from '../ortak/KayitIslemleri';
import { Gecmis, KayitSayfasi, Oneriler } from '../ortak/KayitSayfasi';
import { NotGunlugu } from '../ortak/NotGunlugu';
import { Bilgiler, Bolum, IsBilgisi } from '../ortak/parcalar';
import type { AsamaKodu, Firsat } from '../sorgular';
import { Teklifler } from '../teklifler/Teklifler';
import { TUTAR } from './FirsatPanosu';
import { useFirsat, type FirsatModeli } from './useFirsat';

/**
 * Fırsatın temel soruları ve cevapları. Her açık fırsat bu soruları cevaplamalıdır.
 * Cevabı olmayan soruda "Henüz yazılmadı" yazar. Eksikleri sunucu ayrıca listeler.
 */
function Ozet({ model, firsat }: { model: FirsatModeli; firsat: Firsat }) {
  const { t } = useTranslation();
  const bilinmiyor = t('crm:firsat.cevap.bilinmiyor');
  let sonuc = t('crm:firsat.cevap.suruyor');
  if (model.kapali === 'kazanildi') sonuc = t('crm:firsat.cevap.kazanildi');
  if (model.kapali === 'kaybedildi') sonuc = t('crm:firsat.cevap.kaybedildi');
  return (
    <Bolum baslik={t('crm:firsat.ozetBasligi')}>
      <Bilgiler
        bilgiler={[
          {
            etiket: t('crm:firsat.soru.musteri'),
            deger: firsat.kurum_kodu ? (
              <Link to={`/crm/kurumlar/${firsat.kurum_kodu}`} className={stiller.kayitBaglantisi}>
                {firsat.kurum_adi}
              </Link>
            ) : (
              bilinmiyor
            ),
          },
          {
            etiket: t('crm:firsat.soru.kisi'),
            deger:
              firsat.kisi_kodu && firsat.kisi_adi ? (
                <Link to={`/crm/kisiler/${firsat.kisi_kodu}`} className={stiller.kayitBaglantisi}>
                  {firsat.kisi_adi}
                </Link>
              ) : (
                bilinmiyor
              ),
          },
          { etiket: t('crm:firsat.soru.ihtiyac'), deger: firsat.ihtiyac ?? bilinmiyor },
          { etiket: t('crm:firsat.soru.sorumlu'), deger: firsat.sahip_adi },
          { etiket: t('crm:firsat.soru.asama'), deger: firsat.asama_adi },
          { etiket: t('crm:firsat.soru.tutar'), deger: tutar(firsat.tutar) },
          { etiket: t('crm:firsat.soru.olasilik'), deger: yuzde(firsat.olasilik) },
          {
            etiket: t('crm:firsat.soru.sonGorusme'),
            deger: firsat.son_gorusme ?? t('crm:firsat.cevap.gorusmeYok'),
          },
          {
            etiket: t('crm:firsat.soru.siradaki'),
            deger: firsat.siradaki_is ?? t('crm:firsat.cevap.isYok'),
          },
          {
            etiket: t('crm:firsat.soru.zaman'),
            deger: firsat.siradaki_is_tarihi ? (
              <TarihMetni deger={firsat.siradaki_is_tarihi} />
            ) : (
              t('crm:firsat.cevap.gunYok')
            ),
          },
          { etiket: t('crm:firsat.soru.sonuc'), deger: sonuc },
          ...(firsat.kayip_nedeni_adi
            ? [{ etiket: t('crm:firsat.soru.kayipNedeni'), deger: firsat.kayip_nedeni_adi }]
            : []),
          // Şirketin kendi alanları. Etiketi ve değeri sunucu verir. Yeni alan için kod değişmez.
          ...firsat.ozel_alanlar.map((alan) => ({ etiket: alan.etiket, deger: alan.deger })),
        ]}
      />
    </Bolum>
  );
}

/** Bir fırsatın içeriği. Kayıt sayfası ve "Liste ve ayrıntı" görünümü aynı içeriği çizer. */
export function FirsatIcerigi({ model, firsat }: { model: FirsatModeli; firsat: Firsat }) {
  const { t } = useTranslation();
  const gezin = useNavigate();
  const { sonrakiAsama } = model;
  const [acik, setAcik] = useState<'duzenle' | 'kayip' | null>(null);
  return (
    <>
      <IkiSutun
        yan={
          <>
            <Ozet model={model} firsat={firsat} />

            <Oneriler oneriler={model.oneriler} />

            {adresEtkinMi('crm-teklif') ? (
              <Teklifler firsatKodu={firsat.kod} acik={firsat.acik} />
            ) : null}

            <DestekTalepleri
              talepler={model.destekTalepleri}
              kayitTuru="firsat"
              kayitKodu={firsat.kod}
            />

            <Dosyalar kayitTuru="firsat" kayitKodu={firsat.kod} />
          </>
        }
      >
        <section className={stiller.yuzey} aria-label={firsat.ad}>
          <h2 className={stiller.kayitAdi}>{firsat.ad}</h2>
          <div className={stiller.etiketler}>
            <DurumEtiketi durum={model.asamaEtiketi} metin={firsat.asama_adi} />
          </div>
          <div className={stiller.cumleler}>
            <p className={stiller.cumle}>
              <TutarCumlesi
                deger={firsat.tutar}
                kalip={t('crm:firsatlar.kart.tutar', { tutar: TUTAR })}
              />
            </p>
            {firsat.acik ? (
              <p className={stiller.ikincilCumle}>
                <TutarCumlesi
                  deger={firsat.beklenen_tutar}
                  kalip={t('crm:firsat.beklenen', { tutar: TUTAR })}
                  vurgu={false}
                />
              </p>
            ) : null}
            {firsat.ihtiyac ? (
              <p className={stiller.cumle}>
                {t('crm:firsat.ihtiyac', { ihtiyac: firsat.ihtiyac })}
              </p>
            ) : null}
            <p className={stiller.ikincilCumle}>
              {firsat.beklenen_kapanis
                ? t('crm:firsat.kapanis', { tarih: tarih(firsat.beklenen_kapanis) })
                : t('crm:firsat.kapanisYok')}
            </p>
            {model.kapali === 'kazanildi' ? (
              <p className={stiller.cumle}>{t('crm:firsat.kazanildi')}</p>
            ) : null}
            {model.kapali === 'kaybedildi' ? (
              <p className={stiller.cumle}>{t('crm:firsat.kaybedildi')}</p>
            ) : null}
          </div>
          {firsat.acik ? (
            <IsBilgisi
              is={firsat.siradaki_is}
              zaman={firsat.siradaki_is_zamani}
              gun={firsat.siradaki_is_tarihi}
            />
          ) : null}
        </section>

        {model.eksikler.length > 0 ? (
          <UyariKutusu baslik={t('crm:firsat.eksik.baslik')}>
            <ul className={stiller.eksikler}>
              {model.eksikler.map((cumle) => (
                <li key={cumle} className={stiller.cumle}>
                  {cumle}
                </li>
              ))}
            </ul>
          </UyariKutusu>
        ) : null}

        {/* Not, görüşme sürerken yazılır. Bu yüzden kaydın hemen altındadır. */}
        <Bolum baslik={t('crm:notlar.baslik')}>
          <NotGunlugu notlar={model.notlar} islem={model.notIslemi} />
        </Bolum>

        <Bolum baslik={t('crm:firsat.asamaBasligi')}>
          <NumaraliAdimlar adimlar={model.adimlar} />
          {/* Yazamayan kullanıcı aşamaları okur. Aşama düğmesi ve seçim kutusu çizilmez. */}
          {model.izin.yazabilir ? (
            <div className={stiller.asamaSatiri}>
              {sonrakiAsama ? (
                <SabitAnaEylem>
                  <AnaDugme
                    loading={model.asamaBekliyor}
                    onClick={() => model.asamaDegistir(sonrakiAsama.kod as AsamaKodu)}
                  >
                    {t('crm:firsat.sonraki', { asama: sonrakiAsama.ad })}
                  </AnaDugme>
                </SabitAnaEylem>
              ) : null}
              <div className={stiller.asamaSecimi}>
                <MarkaliSecim
                  etiket={t('crm:firsat.asamaEtiketi')}
                  value={firsat.asama}
                  disabled={model.asamaBekliyor}
                  onChange={(deger) => {
                    const secilen = model.asamaSecenekleri.find((s) => s.value === deger);
                    if (!secilen) return;
                    // Kaybedilen fırsatın nedeni sorulur. Neden seçilmeden aşama değişmez.
                    if (secilen.value === 'kaybedildi') setAcik('kayip');
                    else model.asamaDegistir(secilen.value);
                  }}
                  options={model.asamaSecenekleri}
                />
              </div>
            </div>
          ) : null}
          <IslemDurumu sonuc={model.asamaSonucu} hata={model.asamaHatasi} />
        </Bolum>

        <KayitIslemleri
          kayitTuru="firsat"
          kayitKodu={firsat.kod}
          kapali={!firsat.acik}
          ekIslemler={[
            { kimlik: 'duzenle', etiket: t('crm:islem.duzenle'), ac: () => setAcik('duzenle') },
            ...(adresEtkinMi('crm-eposta-firsat')
              ? [
                  {
                    kimlik: 'eposta',
                    etiket: t('crm:eposta.hazirla'),
                    ac: () => void gezin({ to: `/crm/firsatlar/${firsat.kod}/eposta` }),
                  },
                ]
              : []),
          ]}
        />
        <FormCekmecesi
          acik={acik === 'duzenle'}
          kapat={() => setAcik(null)}
          baslik={t('crm:islem.duzenleBasligi')}
          form="firsat-duzenle"
          // İlk değerleri sunucu hazırlar. Şirketin fırsat için tanımladığı alanlar da içindedir.
          baslangic={firsat.form_degerleri}
          gonderEtiketi={t('crm:islem.duzenleKaydet')}
          gonder={model.duzenle}
        />
        <FormCekmecesi
          acik={acik === 'kayip'}
          kapat={() => setAcik(null)}
          baslik={t('crm:islem.kayipBasligi')}
          aciklama={t('crm:firsat.kayipAciklama')}
          form="kayip"
          gonderEtiketi={t('crm:islem.kayipKaydet')}
          gonder={model.kaybet}
        />

        <Bolum baslik={t('crm:gorevler.baslik')}>
          {model.gorevler.length === 0 ? (
            <p className={stiller.ikincilCumle}>{t('crm:gorevler.bos')}</p>
          ) : (
            <>
              {model.gorevIslemi.yazabilir ? (
                <p className={stiller.ikincilCumle}>{t('crm:gorevler.aciklama')}</p>
              ) : null}
              <GorevListesi
                gorevler={model.gorevler}
                islem={model.gorevIslemi}
                etiket={t('crm:gorevler.baslik')}
              />
            </>
          )}
          <IslemDurumu sonuc={model.gorevIslemi.sonuc} hata={model.gorevIslemi.hata} />
        </Bolum>
      </IkiSutun>
      <Gecmis hareketler={model.hareketler} />
    </>
  );
}

/** Kayda özel durum bu bileşende durur. Kod değişince bileşen yeniden kurulur. */
function FirsatGovdesi({ kod, adresKimligi }: { kod: string; adresKimligi: string }) {
  const { t } = useTranslation();
  const model = useFirsat(kod);
  return (
    <KayitSayfasi
      baslik={t(`crm:rotalar.${adresKimligi}.baslik`)}
      soru={t(`crm:rotalar.${adresKimligi}.soru`)}
      geri={{ adres: '/crm/firsatlar', metin: t('crm:geri.firsatlar') }}
      durum={model.durum}
      hataMesaji={model.hataMesaji}
      tekrarDene={model.tekrarDene}
    >
      {model.firsat ? <FirsatIcerigi model={model} firsat={model.firsat} /> : null}
    </KayitSayfasi>
  );
}

/**
 * Bir fırsatın sayfası. Önce tutar ve aşama, sonra işlemler, temel sorular, görevler ve notlar gelir.
 * Gövde kayıt koduyla anahtarlanır. Böylece bir fırsatın taslağı başka fırsata taşınmaz.
 */
export default function FirsatSayfasi({ adresKimligi }: { adresKimligi: string }) {
  const parametreler: Record<string, string | undefined> = useParams({ strict: false });
  const kod = parametreler.firsatKodu ?? '';
  return <FirsatGovdesi key={kod} kod={kod} adresKimligi={adresKimligi} />;
}
