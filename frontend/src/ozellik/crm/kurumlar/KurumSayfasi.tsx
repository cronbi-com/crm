import { Link, useParams } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CRM_KIPI } from '@/baglanti/kip';
import { useSonBakilan } from '../arama/useSonBakilan';
import { FirsatKartiGorunumu } from '../firsatlar/FirsatPanosu';
import { KisiKartiGorunumu } from '../kisiler/KisiListesi';
import stiller from '../ortak/crm.module.css';
import { IkiSutun } from '../ortak/duzen';
import { DestekTalepleri } from '../ortak/DestekTalepleri';
import { Dosyalar } from '../ortak/Dosyalar';
import { KayitKisileri } from '../ortak/kisiler/KayitKisileri';
import { KayitBasi } from '../ortak/KayitBasi';
import { KayitIslemleri } from '../ortak/KayitIslemleri';
import { Gecmis, KayitSayfasi } from '../ortak/KayitSayfasi';
import { NotGunlugu } from '../ortak/NotGunlugu';
import { FormCekmecesi } from '../ortak/FormCekmecesi';
import { Bilgiler, Bolum, KayitKarti } from '../ortak/parcalar';
import { KayitYonetimi } from '../ortak/silme/KayitYonetimi';
import { useDuzenleme } from '../ortak/silme/useDuzenleme';
import { useAcilisKaydi } from '../ortak/useAcilisKaydi';
import { useIzinler } from '../ortak/useIzinler';
import { KurumunMusterileri } from './KurumunMusterileri';
import { KurumOzeti } from './KurumListesi';
import { useKurum, type KurumModeli } from './useKurumlar';
import type { KurumKarti } from './useKurumlar';

export function KurumIcerigi({ model, kart }: { model: KurumModeli; kart: KurumKarti }) {
  const { t } = useTranslation();
  const [ustAcik, setUstAcik] = useState(false);
  const duzenleme = useDuzenleme();
  const izin = useIzinler();
  const { surum } = kart.kayit;
  const acilis = useAcilisKaydi(duzenleme.acik && izin.yazabilir, {
    degerler: model.duzenlemeDegerleri,
    surum,
  });
  const ustAcilis = useAcilisKaydi(ustAcik, {
    degerler: model.ustKurum ? { ust_kurum_kodu: model.ustKurum.kod } : {},
    surum,
  });
  const [ustSonucu, setUstSonucu] = useState<string | null>(null);
  return (
    <>
      <IkiSutun
        yan={
          <>
            <Bolum baslik={t('crm:kurum.bilgilerBasligi')}>
              <Bilgiler
                bilgiler={[
                  { etiket: t('crm:alan.sektor'), deger: model.kurum?.sektor ?? t('crm:alan.yok') },
                  { etiket: t('crm:alan.sehir'), deger: model.kurum?.sehir ?? t('crm:alan.yok') },
                  // Frappe CRM bu iki bilgiyi tutmaz.
                  ...(CRM_KIPI
                    ? []
                    : [
                        {
                          etiket: t('crm:alan.ilce'),
                          deger: model.kurum?.ilce ?? t('crm:alan.yok'),
                        },
                        {
                          etiket: t('crm:alan.isMerkezi'),
                          deger: model.kurum?.is_merkezi ?? t('crm:alan.yok'),
                        },
                      ]),
                  // Şirketin kendi alanları. Etiketi ve değeri sunucu verir. Yeni alan için kod değişmez.
                  ...model.ozelAlanlar,
                ]}
              />
            </Bolum>

            <KurumunMusterileri kod={kart.kod} />

            <DestekTalepleri
              talepler={model.destekTalepleri}
              kayitTuru="kurum"
              kayitKodu={kart.kod}
            />

            <Dosyalar kayitTuru="kurum" kayitKodu={kart.kod} />
          </>
        }
      >
        <KayitBasi
          ad={kart.ad}
          yonetim={
            <KayitYonetimi
              duzenle={izin.yazabilir ? { etiket: t('crm:kurum.duzenle'), ac: duzenleme.ac } : null}
              sil={{ tur: 'kurumlar', kod: kart.kod, ad: kart.ad, surum: kart.kayit.surum }}
            />
          }
        >
          <KurumOzeti kart={kart} />
          {CRM_KIPI ? null : <p className={stiller.cumle}>{model.ustKurumCumlesi}</p>}
          {model.ustKurum ? (
            <Link to={`/crm/kurumlar/${model.ustKurum.kod}`} className={stiller.kayitBaglantisi}>
              {t('crm:kurum.ustKurumuAcin', { ad: model.ustKurum.ad })}
            </Link>
          ) : null}
        </KayitBasi>

        {/* Not, görüşme sürerken yazılır. Bu yüzden kaydın hemen altındadır. */}
        <Bolum baslik={t('crm:notlar.baslik')}>
          <NotGunlugu notlar={model.notlar} islem={model.notIslemi} />
        </Bolum>

        <KayitIslemleri
          kayitTuru="kurum"
          kayitKodu={kart.kod}
          ekIslemler={[
            // Frappe CRM üst kurum tutmaz.
            ...(CRM_KIPI
              ? []
              : [{ kimlik: 'ust', etiket: t('crm:kurum.ustSec'), ac: () => setUstAcik(true) }]),
          ]}
          ekSonuc={ustSonucu}
        />
        <FormCekmecesi
          acik={duzenleme.acik && izin.yazabilir}
          kapat={duzenleme.kapat}
          baslik={t('crm:kurum.duzenleBasligi')}
          aciklama={
            izin.sorumluAtayabilir ? t('crm:kurum.duzenleTemsilci') : t('crm:kurum.duzenleAciklama')
          }
          form="kurum-duzenle"
          acilis={acilis}
          gonderEtiketi={t('crm:kurum.duzenleKaydet')}
          gonder={async (alanlar) => {
            await model.duzenle(alanlar, acilis.surum);
            setUstSonucu(t('crm:kurum.duzenlendi'));
          }}
        />
        <FormCekmecesi
          acik={ustAcik}
          kapat={() => setUstAcik(false)}
          baslik={t('crm:kurum.ustSecBasligi')}
          aciklama={t('crm:kurum.ustSecAciklama')}
          form="kurum-ust"
          acilis={ustAcilis}
          gonderEtiketi={t('crm:kurum.ustKaydet')}
          gonder={async (alanlar) => {
            await model.ustKurumSec(alanlar, ustAcilis.surum);
            setUstSonucu(t('crm:kurum.ustKaydedildi'));
          }}
        />

        {model.altKurumlar.length > 0 ? (
          <Bolum baslik={t('crm:kurum.altKurumlarBasligi')}>
            <ul className={stiller.liste} aria-label={t('crm:kurum.altKurumlarBasligi')}>
              {model.altKurumlar.map((alt) => (
                <KayitKarti
                  key={alt.kod}
                  kod={alt.kod}
                  adres={`/crm/kurumlar/${alt.kod}`}
                  baslik={alt.ad}
                >
                  <p className={stiller.ikincilCumle}>{alt.kod}</p>
                </KayitKarti>
              ))}
            </ul>
          </Bolum>
        ) : null}

        <Bolum baslik={t('crm:kurum.firsatlarBasligi')}>
          {model.firsatlar.length === 0 ? (
            <p className={stiller.ikincilCumle}>{t('crm:kurum.firsatYok')}</p>
          ) : (
            <ul className={stiller.liste} aria-label={t('crm:kurum.firsatlarBasligi')}>
              {model.firsatlar.map((firsat) => (
                <FirsatKartiGorunumu key={firsat.kod} kart={firsat} asama />
              ))}
            </ul>
          )}
        </Bolum>

        {CRM_KIPI ? (
          <Bolum baslik={t('crm:kurum.kisilerBasligi')}>
            {model.kisiler.length === 0 ? (
              <p className={stiller.ikincilCumle}>{t('crm:kurum.kisiYok')}</p>
            ) : (
              <ul className={stiller.liste} aria-label={t('crm:kurum.kisilerBasligi')}>
                {model.kisiler.map((kisi) => (
                  <KisiKartiGorunumu key={kisi.kod} kart={kisi} />
                ))}
              </ul>
            )}
          </Bolum>
        ) : (
          <KayitKisileri
            tur="kurum"
            kod={kart.kod}
            ad={kart.ad}
            kisiler={model.kisiler.map(({ kayit, firsatCumlesi }) => ({
              kod: kayit.kod,
              ad: kayit.ad,
              unvan: kayit.unvan,
              telefon: kayit.telefon,
              eposta: kayit.eposta,
              arama_telefonu: kayit.arama_telefonu,
              ana: false,
              ek: <span className={stiller.ikincilCumle}>{firsatCumlesi}</span>,
            }))}
            kartlar={model.kurum?.kartvizitler}
          />
        )}
      </IkiSutun>
      <Gecmis hareketler={model.hareketler} kayitGoster />
    </>
  );
}

/** Bir kurumun sayfası: sayıları, fırsatları, kişileri ve notları. */
function KurumGovdesi({ kod, adresKimligi }: { kod: string; adresKimligi: string }) {
  const { t } = useTranslation();
  const model = useKurum(kod);
  return (
    <KayitSayfasi
      baslik={t(`crm:rotalar.${adresKimligi}.baslik`)}
      soru={t(`crm:rotalar.${adresKimligi}.soru`)}
      geri={{ adres: '/crm/kurumlar', metin: t('crm:geri.kurumlar') }}
      durum={model.durum}
      hataMesaji={model.hataMesaji}
      tekrarDene={model.tekrarDene}
    >
      {model.kart ? <KurumIcerigi model={model} kart={model.kart} /> : null}
    </KayitSayfasi>
  );
}

/** Gövde kayıt koduyla anahtarlanır. Böylece bir kurumun taslağı başka kuruma taşınmaz. */
export default function KurumSayfasi({ adresKimligi }: { adresKimligi: string }) {
  const parametreler: Record<string, string | undefined> = useParams({ strict: false });
  const kod = parametreler.kurumKodu ?? '';
  useSonBakilan('kurum', kod);
  return <KurumGovdesi key={kod} kod={kod} adresKimligi={adresKimligi} />;
}
