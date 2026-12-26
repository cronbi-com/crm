import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { DurumEtiketi } from '@/katalog/DurumEtiketi';
import { EylemSatiri } from '@/katalog/EylemSatiri';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { UyariKutusu } from '@/katalog/UyariKutusu';
import { AddressBookIcon, CalendarBlankIcon, EnvelopeIcon } from '@/tasarim/simge';
import stiller from '../ortak/crm.module.css';
import { IslemDurumu } from '../ortak/GorevListesi';
import { Bolum } from '../ortak/parcalar';
import { useIzinler } from '../ortak/useIzinler';
import type { BaglantiTuru } from '../sorgular';
import { AyarSayfasi } from './AyarSayfasi';
import baglantiStilleri from './Baglantilar.module.css';
import { RehberPenceresi } from './RehberPenceresi';
import { SirketEpostasiBolumu } from './SirketEpostasiBolumu';
import { TelefonBolumu } from './TelefonBolumu';
import { TelefonTakvimiBolumu } from './TelefonTakvimiBolumu';
import { useBaglantilar, type BaglantiKarti, type BaglantilarModeli } from './useBaglantilar';

const SIMGELER = { posta: EnvelopeIcon, takvim: CalendarBlankIcon, kisi: AddressBookIcon };

interface DonusAdresiOzellikleri {
  adres: string;
  kopyala: (adres: string) => Promise<void>;
}

/** Sağlayıcıya kaydedilecek dönüş adresi. Uzun adres yalnız ayraçlarından alt satıra geçer. */
function DonusAdresi({ adres, kopyala }: DonusAdresiOzellikleri) {
  const { t } = useTranslation();
  return (
    <details className={baglantiStilleri.donus}>
      <summary>{t('crm:baglanti.kurulum.donusAdresi')}</summary>
      <code className={baglantiStilleri.adres}>{adres}</code>
      <IkincilDugme onClick={() => void kopyala(adres)}>
        {t('crm:baglanti.kurulum.kopyala')}
      </IkincilDugme>
    </details>
  );
}

interface SatirOzellikleri {
  kart: BaglantiKarti;
  model: BaglantilarModeli;
  /** Kullanıcı CRM'e kişi ekleyebiliyorsa rehber penceresini açar. */
  kisiSec: ((tur: BaglantiTuru) => void) | null;
}

/** Satırın düğmeleri. Kısa metin görünür, ekran okuyucu hesabın adını da okur. */
function Eylemler({ kart, model, kisiSec }: SatirOzellikleri) {
  const { t } = useTranslation();
  if (kart.eylem === null) return null;
  const mesgul = model.bekleyen !== null;
  const buKart = model.bekleyen?.tur === kart.tur ? model.bekleyen.is : null;
  if (kart.eylem !== 'kaldir') {
    const yeniden = kart.eylem === 'yeniden-bagla';
    return (
      <IkincilDugme
        loading={buKart === 'bagla'}
        disabled={mesgul && buKart !== 'bagla'}
        aria-label={t(yeniden ? 'crm:baglanti.yenidenBagla' : 'crm:baglanti.bagla', {
          ad: kart.ad,
        })}
        onClick={() => model.bagla(kart.tur)}
      >
        {yeniden ? t('crm:baglanti.dugme.yenidenBagla') : t('crm:baglanti.dugme.bagla')}
      </IkincilDugme>
    );
  }
  return (
    <EylemSatiri>
      {kart.is === 'kisi' && kisiSec ? (
        <IkincilDugme
          aria-label={t('crm:baglanti.rehber.kisiSec', { ad: kart.ad })}
          onClick={() => kisiSec(kart.tur)}
        >
          {t('crm:baglanti.dugme.kisiSec')}
        </IkincilDugme>
      ) : null}
      <IkincilDugme
        loading={buKart === 'esitle' || kart.esitleniyor}
        disabled={mesgul && buKart !== 'esitle'}
        aria-label={t('crm:baglanti.esitle', { ad: kart.ad })}
        onClick={() => model.esitle(kart.tur)}
      >
        {t('crm:baglanti.dugme.esitle')}
      </IkincilDugme>
      <IkincilDugme
        disabled={mesgul}
        aria-label={t('crm:baglanti.kaldir', { ad: kart.ad })}
        onClick={() => model.kaldirmayiSor(kart.tur)}
      >
        {t('crm:baglanti.dugme.kaldir')}
      </IkincilDugme>
    </EylemSatiri>
  );
}

function KaldirmaSorusu({ kart, model }: { kart: BaglantiKarti; model: BaglantilarModeli }) {
  const { t } = useTranslation();
  return (
    <div className={baglantiStilleri.genis}>
      <UyariKutusu
        baslik={t('crm:baglanti.kaldirOnayBaslik')}
        yuzey="yok"
        eylem={
          <EylemSatiri>
            <IkincilDugme loading={model.bekleyen?.is === 'kaldir'} onClick={model.kaldir}>
              {t('crm:baglanti.kaldirOnayla')}
            </IkincilDugme>
            <IkincilDugme disabled={model.bekleyen !== null} onClick={model.vazgec}>
              {t('crm:baglanti.vazgec')}
            </IkincilDugme>
          </EylemSatiri>
        }
      >
        <p className={stiller.cumle}>{kart.kaldirmaCumlesi}</p>
      </UyariKutusu>
    </div>
  );
}

function Satir(ozellikler: SatirOzellikleri) {
  const { kart, model } = ozellikler;
  const Simge = SIMGELER[kart.is];
  const satir = useRef<HTMLLIElement>(null);
  const soruVar = model.kaldirilacak === kart.tur;
  const soruVardi = useRef(false);
  // Onay sorusu kapanınca odaktaki düğme silinir. Odak aynı satırın son düğmesine döner.
  // Durum değişince o düğme de yenilenir. Bu yüzden kural durum değişiminde de çalışır.
  useEffect(() => {
    if (soruVar) soruVardi.current = true;
    // Safari tıklanan düğmeye odak vermez, odak satırı saran alanda kalır.
    else if (soruVardi.current && document.activeElement?.contains(satir.current))
      [...(satir.current?.querySelectorAll('button') ?? [])].at(-1)?.focus();
  }, [soruVar, kart.durum]);
  return (
    <li ref={satir} className={baglantiStilleri.satir} data-tur={kart.tur} data-durum={kart.durum}>
      <span className={baglantiStilleri.simge}>
        <Simge aria-hidden size="1.25em" />
      </span>
      <div className={baglantiStilleri.govde}>
        <div className={baglantiStilleri.bilgi}>
          <div className={baglantiStilleri.baslik}>
            <h3 className={stiller.kartAdi}>{kart.ad}</h3>
            <DurumEtiketi durum={kart.etiketDurumu} metin={kart.durumAdi} />
          </div>
          {kart.cumle ? <p className={stiller.cumle}>{kart.cumle}</p> : null}
          {kart.adres ? <p className={stiller.cumle}>{kart.adres}</p> : null}
          {kart.esitlemeCumlesi ? (
            <p className={stiller.ikincilCumle}>{kart.esitlemeCumlesi}</p>
          ) : null}
        </div>
        <Eylemler {...ozellikler} />
      </div>
      {soruVar ? <KaldirmaSorusu kart={kart} model={model} /> : null}
    </li>
  );
}

function Icerik({ model }: { model: BaglantilarModeli }) {
  const { t } = useTranslation();
  const { yazabilir } = useIzinler();
  const [rehber, setRehber] = useState<{ tur: BaglantiTuru; acik: boolean } | null>(null);
  return (
    <>
      {model.ornekVeri ? <BilgiKutusu>{t('crm:baglanti.ornekVeri')}</BilgiKutusu> : null}
      {model.donusSorunu ? (
        <UyariKutusu baslik={t('crm:baglanti.donus.baslik')}>
          <p className={stiller.cumle}>{model.donusSorunu}</p>
        </UyariKutusu>
      ) : null}
      <SirketEpostasiBolumu />

      <div className={stiller.cumleler}>
        <p className={stiller.cumle}>{model.cumle}</p>
        <p className={stiller.ikincilCumle}>{t('crm:baglanti.guvenlik')}</p>
        <p className={stiller.cumle}>{t('crm:baglanti.kutular')}</p>
        <p className={stiller.ikincilCumle}>{t('crm:baglanti.uyari')}</p>
      </div>
      <IslemDurumu sonuc={model.sonuc} hata={model.hata} />

      {model.gruplar.map((grup) => (
        <Bolum key={grup.kimlik} baslik={grup.ad}>
          {grup.kuruldu ? (
            <ul
              className={baglantiStilleri.kisiler}
              aria-label={t('crm:baglanti.liste', { ad: grup.ad })}
            >
              {grup.satirlar.map((kart) => (
                <Satir
                  key={kart.tur}
                  kart={kart}
                  model={model}
                  kisiSec={yazabilir ? (tur) => setRehber({ tur, acik: true }) : null}
                />
              ))}
            </ul>
          ) : (
            <p className={stiller.cumle}>{t('crm:baglanti.kurulmamis', { ad: grup.ad })}</p>
          )}
        </Bolum>
      ))}

      <TelefonBolumu />
      <TelefonTakvimiBolumu />

      {/* Kurulum durumunu sunucu yalnız ayarları yönetebilen kullanıcıya gönderir. */}
      {model.kurulum.length > 0 ? (
        <Bolum baslik={t('crm:baglanti.kurulum.baslik')}>
          <div className={stiller.cumleler}>
            <p className={stiller.cumle}>{t('crm:baglanti.kurulum.aciklama')}</p>
            <p className={stiller.cumle}>{t('crm:baglanti.kurulum.yer')}</p>
          </div>
          <ul className={baglantiStilleri.telefonlar} aria-label={t('crm:baglanti.kurulum.liste')}>
            {model.kurulum.map((satir) => (
              <li key={satir.tur} data-tur={satir.tur}>
                <div className={baglantiStilleri.baslik}>
                  <h3 className={stiller.kartAdi}>{satir.ad}</h3>
                  <DurumEtiketi
                    durum={satir.kuruldu ? 'onayli' : 'kurulmadi'}
                    metin={satir.durumAdi}
                  />
                  {satir.takvimleKurulur ? (
                    <IkincilDugme
                      loading={model.bekleyen?.tur === satir.tur && model.bekleyen.is === 'kur'}
                      disabled={model.bekleyen !== null}
                      aria-label={t('crm:baglanti.kurulum.kurEtiketi', { ad: satir.ad })}
                      onClick={() => model.kur(satir.tur)}
                    >
                      {t('crm:baglanti.kurulum.kur')}
                    </IkincilDugme>
                  ) : null}
                </div>
                {satir.donusAdresi ? (
                  <DonusAdresi adres={satir.donusAdresi} kopyala={model.donusAdresiniKopyala} />
                ) : null}
              </li>
            ))}
          </ul>
        </Bolum>
      ) : null}
      {rehber ? (
        <RehberPenceresi
          key={rehber.tur}
          tur={rehber.tur}
          acik={rehber.acik}
          kapat={() => setRehber({ ...rehber, acik: false })}
        />
      ) : null}
    </>
  );
}

/**
 * "Hesap bağlantıları" sayfası. İlk sırada şirket e-postası durur.
 * Kullanıcı Google ve Microsoft hesabını da buradan bağlar. Ardından telefon adımları gelir.
 * Bağlantıyı sunucu yürütür. Google ve Microsoft izni sağlayıcının kendi sayfasında verilir.
 * Parolayı yalnız şirket e-postası bölümü ister. CRM parolası hiç istenmez.
 */
export default function BaglantilarSayfasi({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  const model = useBaglantilar();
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
