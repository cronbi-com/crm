import { Link, useParams } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSonBakilan } from '../arama/useSonBakilan';
import { FirsatKartiGorunumu } from '../firsatlar/FirsatPanosu';
import stiller from '../ortak/crm.module.css';
import { IkiSutun } from '../ortak/duzen';
import { DestekTalepleri } from '../ortak/DestekTalepleri';
import { Dosyalar } from '../ortak/Dosyalar';
import { KayitKartDugmesi } from '../ortak/kartvizit/KartDugmesi';
import { KayitBasi } from '../ortak/KayitBasi';
import { KayitIslemleri } from '../ortak/KayitIslemleri';
import { FormCekmecesi } from '../ortak/FormCekmecesi';
import { Gecmis, KayitSayfasi } from '../ortak/KayitSayfasi';
import { NotGunlugu } from '../ortak/NotGunlugu';
import { AddressBookIcon } from '@/tasarim/simge';
import { KayitYonetimi } from '../ortak/silme/KayitYonetimi';
import { useDuzenleme } from '../ortak/silme/useDuzenleme';
import { useAcilisKaydi } from '../ortak/useAcilisKaydi';
import { useIzinler } from '../ortak/useIzinler';
import { IslemDurumu } from '../ortak/GorevListesi';
import { Bilgiler, Bolum, useIletisim } from '../ortak/parcalar';
import type { Kisi } from '../sorgular';
import { useKisiKarti } from '../ayarlar/useKisiKarti';
import { useKisi, type KisiModeli } from './useKisiler';

export function KisiIcerigi({ model, kisi }: { model: KisiModeli; kisi: Kisi }) {
  const { t } = useTranslation();
  const kart = useKisiKarti(kisi.kod);
  const duzenleme = useDuzenleme();
  const izin = useIzinler();
  const acilis = useAcilisKaydi(duzenleme.acik && izin.yazabilir, {
    degerler: model.duzenlemeDegerleri,
    surum: kisi.surum,
  });
  const [duzenlemeSonucu, setDuzenlemeSonucu] = useState<string | null>(null);
  const iletisim = useIletisim({
    telefon: model.telefon,
    eposta: model.eposta,
    araMetni: t('crm:kisi.ara'),
    epostaMetni: t('crm:kisi.eposta'),
  });
  return (
    <>
      <IkiSutun
        yan={
          <>
            <Bolum baslik={t('crm:kisi.bilgilerBasligi')}>
              <Bilgiler
                bilgiler={[
                  {
                    etiket: t('crm:alan.kurum'),
                    deger:
                      kisi.kurum_kodu && kisi.kurum_adi ? (
                        <Link
                          to={`/crm/kurumlar/${kisi.kurum_kodu}`}
                          className={stiller.kayitBaglantisi}
                        >
                          {kisi.kurum_adi}
                        </Link>
                      ) : (
                        t('crm:alan.yok')
                      ),
                  },
                  { etiket: t('crm:alan.unvan'), deger: kisi.unvan ?? t('crm:alan.yok') },
                  ...(kisi.etiket
                    ? [{ etiket: t('crm:alan.kaynakEtiketi'), deger: kisi.etiket }]
                    : []),
                  { etiket: t('crm:alan.telefon'), deger: kisi.telefon ?? t('crm:alan.yok') },
                  { etiket: t('crm:alan.eposta'), deger: kisi.eposta ?? t('crm:alan.yok') },
                  // Şirketin kendi alanları. Etiketi ve değeri sunucu verir. Yeni alan için kod değişmez.
                  ...model.ozelAlanlar,
                ]}
              />
            </Bolum>

            <DestekTalepleri
              talepler={model.destekTalepleri}
              kayitTuru="kisi"
              kayitKodu={kisi.kod}
            />

            <Dosyalar kayitTuru="kisi" kayitKodu={kisi.kod} />
          </>
        }
      >
        <KayitBasi
          ad={kisi.ad}
          yonetim={
            <KayitYonetimi
              duzenle={izin.yazabilir ? { etiket: t('crm:kisi.duzenle'), ac: duzenleme.ac } : null}
              sil={{ tur: 'kisiler', kod: kisi.kod, ad: kisi.ad, surum: kisi.surum }}
            />
          }
          ana={iletisim.ana}
          eylemler={[
            ...iletisim.eylemler,
            // Kart dosyası telefonun ve bilgisayarın rehberinde açılır. Hesap bağlamak gerekmez.
            {
              kimlik: 'rehber',
              etiket: t('crm:kisi.telefonaKaydet'),
              kisaEtiket: t('crm:kayit.kaydedin'),
              simge: <AddressBookIcon aria-hidden size="1.25em" />,
              tiklandi: () => void kart.indir(),
              bekliyor: kart.bekliyor,
            },
          ]}
        >
          <p className={stiller.cumle}>{model.gorevCumlesi}</p>
          <KayitKartDugmesi
            kayit={{ tur: 'kisi', kod: kisi.kod }}
            ad={kisi.ad}
            kartlar={kisi.kartvizitler}
          />
          {model.telefon === null ? (
            <p className={stiller.ikincilCumle}>{t('crm:kisi.telefonYok')}</p>
          ) : null}
          <IslemDurumu sonuc={kart.sonuc ?? duzenlemeSonucu} hata={kart.hata} />
        </KayitBasi>

        {/* Not, görüşme sürerken yazılır. Bu yüzden kaydın hemen altındadır. */}
        <Bolum baslik={t('crm:notlar.baslik')}>
          <NotGunlugu notlar={model.notlar} islem={model.notIslemi} />
        </Bolum>

        <KayitIslemleri kayitTuru="kisi" kayitKodu={kisi.kod} />
        <FormCekmecesi
          acik={duzenleme.acik && izin.yazabilir}
          kapat={duzenleme.kapat}
          baslik={t('crm:kisi.duzenleBasligi')}
          aciklama={
            izin.sorumluAtayabilir ? t('crm:kisi.duzenleTemsilci') : t('crm:kisi.duzenleAciklama')
          }
          form="kisi-duzenle"
          acilis={acilis}
          gonderEtiketi={t('crm:kisi.duzenleKaydet')}
          gonder={async (alanlar) => {
            await model.duzenle(alanlar, acilis.surum);
            setDuzenlemeSonucu(t('crm:kisi.duzenlendi'));
          }}
        />

        <Bolum baslik={t('crm:kisi.firsatlarBasligi')}>
          {model.firsatlar.length === 0 ? (
            <p className={stiller.ikincilCumle}>{t('crm:kisi.firsatYok')}</p>
          ) : (
            <ul className={stiller.liste} aria-label={t('crm:kisi.firsatlarBasligi')}>
              {model.firsatlar.map((kart) => (
                <FirsatKartiGorunumu key={kart.kod} kart={kart} asama />
              ))}
            </ul>
          )}
        </Bolum>
      </IkiSutun>
      <Gecmis hareketler={model.hareketler} kayitGoster />
    </>
  );
}

/** Bir kişinin sayfası: arama düğmesi, fırsatları, notları ve bilgileri. */
function KisiGovdesi({ kod, adresKimligi }: { kod: string; adresKimligi: string }) {
  const { t } = useTranslation();
  const model = useKisi(kod);
  return (
    <KayitSayfasi
      baslik={t(`crm:rotalar.${adresKimligi}.baslik`)}
      soru={t(`crm:rotalar.${adresKimligi}.soru`)}
      geri={{ adres: '/crm/kisiler', metin: t('crm:geri.kisiler') }}
      durum={model.durum}
      hataMesaji={model.hataMesaji}
      tekrarDene={model.tekrarDene}
    >
      {model.kisi ? <KisiIcerigi model={model} kisi={model.kisi} /> : null}
    </KayitSayfasi>
  );
}

/** Gövde kayıt koduyla anahtarlanır. Böylece bir kişinin taslağı başka kişiye taşınmaz. */
export default function KisiSayfasi({ adresKimligi }: { adresKimligi: string }) {
  const parametreler: Record<string, string | undefined> = useParams({ strict: false });
  const kod = parametreler.kisiKodu ?? '';
  useSonBakilan('kisi', kod);
  return <KisiGovdesi key={kod} kod={kod} adresKimligi={adresKimligi} />;
}
