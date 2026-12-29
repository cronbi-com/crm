import { Link, useNavigate, useParams } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { adresEtkinMi, CRM_KIPI } from '@/baglanti/kip';
import { DurumEtiketi } from '@/katalog/DurumEtiketi';
import { TarihMetni } from '@/katalog/TarihMetni';
import { TutarCumlesi } from '@/katalog/TutarCumlesi';
import { UyariKutusu } from '@/katalog/UyariKutusu';
import { tarih, tutar, yuzde } from '@/uygulama/bicim';
import { useSonBakilan } from '../arama/useSonBakilan';
import stiller from '../ortak/crm.module.css';
import { IkiSutun } from '../ortak/duzen';
import { DestekTalepleri } from '../ortak/DestekTalepleri';
import { Dosyalar } from '../ortak/Dosyalar';
import { FormCekmecesi } from '../ortak/FormCekmecesi';
import { GorevListesi, IslemDurumu } from '../ortak/GorevListesi';
import { KayitKisileri } from '../ortak/kisiler/KayitKisileri';
import { KayitBasi } from '../ortak/KayitBasi';
import { KayitIslemleri } from '../ortak/KayitIslemleri';
import { KayitGecisi } from '../ortak/KayitGecisi';
import { Gecmis, KayitSayfasi, Oneriler } from '../ortak/KayitSayfasi';
import { NotGunlugu } from '../ortak/NotGunlugu';
import { Bilgiler, Bolum, IsBilgisi } from '../ortak/parcalar';
import { KayitYonetimi } from '../ortak/silme/KayitYonetimi';
import { useAcilisKaydi } from '../ortak/useAcilisKaydi';
import { useDuzenleme } from '../ortak/silme/useDuzenleme';
import { SorumluSecimi } from '../ortak/SorumluSecimi';
import type { Firsat } from '../sorgular';
import { FirsatinTeklifi } from '../teklifler/FirsatinTeklifi';
import { Teklifler } from '../teklifler/Teklifler';
import { FirsatKarari, useFirsatEylemleri } from './FirsatKarari';
import { TUTAR } from './FirsatPanosu';
import { useFirsat, type FirsatModeli } from './useFirsat';
import { useFirsatGecisi } from './useFirsatGecisi';

/**
 * Fırsatın temel soruları ve cevapları. Her açık fırsat bu soruları cevaplamalıdır.
 * Cevabı olmayan soruda "Henüz yazılmadı" yazar. Eksikleri sunucu ayrıca listeler.
 */
function Ozet({
  model,
  firsat,
  temsilciGoster,
}: {
  model: FirsatModeli;
  firsat: Firsat;
  /** Temsilci kendi bölümünde seçiliyorsa burada ikinci kez yazmaz. */
  temsilciGoster: boolean;
}) {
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
          ...(temsilciGoster
            ? [{ etiket: t('crm:firsat.soru.sorumlu'), deger: firsat.sahip_adi }]
            : []),
          { etiket: t('crm:firsat.soru.asama'), deger: firsat.asama_adi },
          { etiket: t('crm:firsat.soru.tutar'), deger: tutar(firsat.tutar) },
          { etiket: t('crm:firsat.soru.olasilik'), deger: yuzde(firsat.olasilik) },
          {
            etiket: t('crm:firsat.soru.sonGorusme'),
            deger: firsat.son_gorusme ?? t('crm:firsat.cevap.gorusmeYok'),
          },
          {
            etiket: t('crm:firsat.soru.siradaki'),
            deger: model.kabulTeklifi
              ? t('crm:firsat.kabul.is')
              : (firsat.siradaki_is ?? t('crm:firsat.cevap.isYok')),
          },
          // Tutar sorusunun günü yoktur. Görevin günü o işin günü gibi görünmez.
          ...(model.kabulTeklifi
            ? []
            : [
                {
                  etiket: t('crm:firsat.soru.zaman'),
                  deger: firsat.siradaki_is_tarihi ? (
                    <TarihMetni deger={firsat.siradaki_is_tarihi} />
                  ) : (
                    t('crm:firsat.cevap.gunYok')
                  ),
                },
              ]),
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
  const [kayipAcik, setKayipAcik] = useState(false);
  const duzenleme = useDuzenleme();
  // İlk değerleri sunucu hazırlar. Şirketin fırsat için tanımladığı alanlar da içindedir.
  const acilis = useAcilisKaydi(duzenleme.acik && model.izin.yazabilir, {
    degerler: firsat.form_degerleri,
    surum: firsat.surum,
  });
  // Bu aşamanın işi tekliftir. Teklif bu yüzden üst karttadır.
  const temsilciSecilir = model.izin.sorumluAtayabilir && model.sorumlular.length > 0;
  const teklifAsamasi = firsat.asama === 'teklif' && adresEtkinMi('crm-teklif');
  const eylem = useFirsatEylemleri({
    model,
    firsat,
    kayipSor: () => setKayipAcik(true),
    teklifHazirla: teklifAsamasi
      ? () => void gezin({ to: `/crm/firsatlar/${firsat.kod}/teklif` })
      : null,
  });
  return (
    <>
      <IkiSutun
        yan={
          <>
            <Ozet model={model} firsat={firsat} temsilciGoster={!temsilciSecilir} />

            {temsilciSecilir ? (
              <SorumluSecimi
                sahipKodu={firsat.sahip_kodu}
                sahipAdi={firsat.sahip_adi}
                sorumlular={model.sorumlular}
                bekliyor={model.asamaBekliyor}
                degistir={model.sorumluDegistir}
              >
                {CRM_KIPI ? null : (
                  <p className={stiller.ikincilCumle}>{t('crm:firsat.sorumluYardimi')}</p>
                )}
                <IslemDurumu sonuc={model.sorumluSonucu} hata={model.sorumluHatasi} />
              </SorumluSecimi>
            ) : null}

            <Oneriler oneriler={model.oneriler} />

            {adresEtkinMi('crm-teklif') ? (
              <Teklifler
                firsatKodu={firsat.kod}
                acik={firsat.acik}
                sonTeklifUstte={teklifAsamasi}
              />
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
        <KayitBasi
          ad={firsat.ad}
          durum={<DurumEtiketi durum={model.asamaEtiketi} metin={firsat.asama_adi} />}
          yonetim={
            <KayitYonetimi
              duzenle={
                model.izin.yazabilir ? { etiket: t('crm:firsat.duzenle'), ac: duzenleme.ac } : null
              }
              silinmez={firsat.asama === 'kazanildi'}
              sil={{ tur: 'firsatlar', kod: firsat.kod, ad: firsat.ad, surum: firsat.surum }}
            />
          }
          ana={eylem.ana}
          eylemler={eylem.eylemler}
        >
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
          <FirsatKarari model={model} firsat={firsat} kayipSor={() => setKayipAcik(true)} />
          {teklifAsamasi ? <FirsatinTeklifi firsatKodu={firsat.kod} /> : null}
          {model.kabulTeklifi ? (
            <p className={stiller.cumle}>
              {t('crm:firsat.kabul.cumle', { kod: model.kabulTeklifi })}
            </p>
          ) : firsat.acik ? (
            <IsBilgisi
              is={firsat.siradaki_is}
              zaman={firsat.siradaki_is_zamani}
              gun={firsat.siradaki_is_tarihi}
            />
          ) : null}
        </KayitBasi>

        {CRM_KIPI ? null : (
          <KayitKisileri
            tur="firsat"
            kod={firsat.kod}
            ad={firsat.ad}
            kisiler={model.kisiler}
            kartlar={firsat.kartvizitler}
            kapali={!firsat.acik}
          />
        )}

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

        <KayitIslemleri
          kayitTuru="firsat"
          kayitKodu={firsat.kod}
          kapali={!firsat.acik}
          ekIslemler={[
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
          acik={duzenleme.acik && model.izin.yazabilir}
          kapat={duzenleme.kapat}
          baslik={t('crm:islem.duzenleBasligi')}
          aciklama={
            model.izin.sorumluAtayabilir
              ? t('crm:firsat.duzenleAciklama')
              : t('crm:firsat.duzenleAciklamaOrtak')
          }
          form="firsat-duzenle"
          acilis={acilis}
          gonderEtiketi={t('crm:islem.duzenleKaydet')}
          gonder={(alanlar) => model.duzenle(alanlar, acilis.surum)}
        />
        <FormCekmecesi
          acik={kayipAcik}
          kapat={() => setKayipAcik(false)}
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
  const gecis = useFirsatGecisi(kod, model.firsat !== null);
  return (
    <KayitSayfasi
      baslik={t(`crm:rotalar.${adresKimligi}.baslik`)}
      soru={t(`crm:rotalar.${adresKimligi}.soru`)}
      geri={{ adres: gecis.listeAdresi, metin: t('crm:geri.firsatlar') }}
      gezinti={<KayitGecisi gecis={gecis} />}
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
  useSonBakilan('firsat', kod);
  return <FirsatGovdesi key={kod} kod={kod} adresKimligi={adresKimligi} />;
}
