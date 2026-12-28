import { ArrowLeftOutlined } from '@ant-design/icons';
import {
  Link,
  useCanGoBack,
  useNavigate,
  useParams,
  useRouter,
  useSearch,
} from '@tanstack/react-router';
import { Card, Statistic, Tag } from 'antd';
import { useId, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { BosDurum } from '@/katalog/BosDurum';
import { DurumEtiketi } from '@/katalog/DurumEtiketi';
import { HataDurumu } from '@/katalog/HataDurumu';
import { EylemSatiri } from '@/katalog/EylemSatiri';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { TutarCumlesi } from '@/katalog/TutarCumlesi';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { tarih, tarihGunu, tutar } from '@/uygulama/bicim';
import type { MusteriAyrintisi as Ayrinti, MusteriOdemesi, MusteriOrtagi } from '../sorgular';
import { useMusteriAyrintisi, type MusteriAyrintisiModeli } from '../useMusteriAyrintisi';
import { durumMetni } from '../useMusteriler';
import { BasHarf, DURUM_ETIKETLERI } from './parcalar';
import { SATIR_AI_EYLEMLERI } from '@/katalog/VeriGorunumu/model';
import { SayfaBasligi, SayfaKapsami } from '@/katalog/SayfaBasligi';
import { aiOznitelikleri, type AiBaglami, UCLU_EYLEMLER } from '@/katalog/ai';
import { AiBaslikSatiri, AiDugmesi } from '@/katalog/AiDugmesi';
import { bolumAi, musteriAi, ortakAi, yalnizBaglam } from '../ai';
import { MusterininKurumu } from '../parcalar/MusterininKurumu';
import stiller from './telefon.module.css';

const LISTE_ADRESI = '/musteriler';
const TUTAR = '{{tutar}}';

/** Bütün ödemelerin görünüp görünmediği adreste durur. Geçmişe adım eklenmez. */
function useOdemeAdresi(kod: string): [boolean, () => void] {
  const arama: Record<string, unknown> = useSearch({ strict: false });
  const gezin = useNavigate();
  const butun = arama.odemeler === 'hepsi';
  function degistir() {
    void gezin({
      to: `${LISTE_ADRESI}/${kod}`,
      search: butun ? {} : { odemeler: 'hepsi' },
      replace: true,
    });
  }
  return [butun, degistir];
}

/** Listeden gelindiyse tarayıcı geçmişiyle döner. Süzgeç ve kaydırma yeri korunur. */
function GeriDugmesi() {
  const { t } = useTranslation();
  const router = useRouter();
  const geriGidebilir = useCanGoBack();
  const gezin = useNavigate();
  return (
    <button
      type="button"
      className={stiller.geri}
      onClick={() => {
        if (geriGidebilir) router.history.back();
        else void gezin({ to: LISTE_ADRESI });
      }}
    >
      <ArrowLeftOutlined aria-hidden="true" />
      {t('musteriler:telefon.geri')}
    </button>
  );
}

/** Başlıklı bölüm. `ai` verilirse başlık satırının sağında bölümün AI düğmesi durur. */
function Bolum({ baslik, ai, children }: { baslik: string; ai?: AiBaglami; children: ReactNode }) {
  const kimlik = useId();
  const baslikOgesi = (
    <h2 id={kimlik} className={stiller.bolumBasligi}>
      {baslik}
    </h2>
  );
  return (
    <section className={stiller.bolum} aria-labelledby={kimlik}>
      <AiBaslikSatiri ai={ai} varsayilanEylemler={UCLU_EYLEMLER}>
        {baslikOgesi}
      </AiBaslikSatiri>
      {children}
    </section>
  );
}

function BaslikKarti({ ayrinti }: { ayrinti: Ayrinti }) {
  const { t } = useTranslation();
  const { musteri } = ayrinti;
  const ai = musteriAi(t, musteri.kod, musteri.ad);
  return (
    <Card variant="borderless" className={stiller.yuzey} styles={{ body: { padding: 0 } }}>
      <div className={stiller.baslikKarti}>
        <div className={stiller.baslikSatiri}>
          <BasHarf ad={musteri.ad} buyuk />
          <div className={stiller.kartGovdesi}>
            <h1 className={stiller.baslik}>{musteri.ad}</h1>
            <p className={stiller.kod}>{musteri.kod}</p>
          </div>
          <AiDugmesi ai={ai} yer="baslik" />
        </div>
        <div className={stiller.etiketler}>
          <DurumEtiketi
            durum={DURUM_ETIKETLERI[musteri.durum]}
            metin={durumMetni(t, musteri.durum)}
            ai={yalnizBaglam(ai)}
          />
          <Tag variant="filled" className={stiller.turEtiketi}>
            {musteri.paket}
          </Tag>
        </div>
        <div className={stiller.cumleler}>
          <p className={stiller.cumle}>
            {t('musteriler:telefon.satisCumlesi', { tarih: tarihGunu(musteri.satis_tarihi) })}
          </p>
          {musteri.durum === 'ayrildi' ? (
            <p className={stiller.cumle}>
              {musteri.ayrilma_tarihi
                ? t('musteriler:satir.ayrildi', { tarih: tarihGunu(musteri.ayrilma_tarihi) })
                : t('musteriler:satir.ayrildiTarihsiz')}
            </p>
          ) : null}
          {musteri.durum === 'iade' ? (
            <p className={stiller.cumle}>{t('musteriler:satir.iade')}</p>
          ) : null}
          {musteri.calisan_sayisi !== null ? (
            <p className={stiller.ikincilCumle}>
              {t('musteriler:telefon.calisanSayisi', { sayi: musteri.calisan_sayisi })}
            </p>
          ) : null}
        </div>
      </div>
    </Card>
  );
}

/**
 * Sayı sunucudan biçimlenmiş gelir. Statistic yalnız gösterir, hesap yapmaz.
 * Kartın AI düğmesi başlığın sağında durur. Sayı altta bütün genişliği alır.
 * Kayıt müşterinin kendisidir.
 */
function SayiKarti({
  baslik,
  deger,
  ai,
  children,
}: {
  baslik: string;
  deger: string;
  ai: AiBaglami;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <li className={`${stiller.sayi} ${stiller.sayiGenis}`}>
      <AiBaslikSatiri ai={bolumAi(t, ai, baslik)} varsayilanEylemler={UCLU_EYLEMLER}>
        <span className={stiller.sayiBasligi}>{baslik}</span>
      </AiBaslikSatiri>
      <Statistic value={deger} formatter={() => deger} />
      <p className={stiller.ikincilCumle}>{children}</p>
    </li>
  );
}

function Sayilar({ ayrinti, personel }: { ayrinti: Ayrinti; personel: boolean }) {
  const { t } = useTranslation();
  const { musteri } = ayrinti;
  const ai = musteriAi(t, musteri.kod, musteri.ad);
  return (
    <ul className={stiller.sayilar} aria-label={t('musteriler:telefon.sayilarBasligi')}>
      <SayiKarti
        baslik={t('musteriler:telefon.toplamOdeme')}
        deger={tutar(musteri.toplam_odeme)}
        ai={ai}
      >
        {musteri.toplam_odeme > 0
          ? t('musteriler:telefon.toplamOdemeAciklama')
          : t('musteriler:satir.odemeYok')}
      </SayiKarti>
      <SayiKarti
        baslik={
          personel ? t('musteriler:telefon.hakedisProje') : t('musteriler:telefon.hakedisOrtak')
        }
        deger={tutar(musteri.toplam_hakedis)}
        ai={ai}
      >
        {personel
          ? t('musteriler:telefon.hakedisProjeAciklama')
          : t('musteriler:telefon.hakedisOrtakAciklama')}
      </SayiKarti>
      <SayiKarti baslik={t('musteriler:telefon.fiyat')} deger={tutar(musteri.aylik_fiyat)} ai={ai}>
        {musteri.odeme_tipi === 'yillik'
          ? t('musteriler:telefon.fiyatYillik')
          : t('musteriler:telefon.fiyatAylik')}
      </SayiKarti>
    </ul>
  );
}

function OrtakSatiri({
  ortak,
  rol,
  personel,
}: {
  ortak: MusteriOrtagi;
  rol: 'kapatan' | 'tanistiran';
  personel: boolean;
}) {
  const { t } = useTranslation();
  const ad = ortak.siz
    ? t('musteriler:telefon.siz')
    : (ortak.ad ?? t('musteriler:telefon.kodluOrtak', { kod: ortak.kod }));
  const cumle =
    rol === 'kapatan'
      ? ortak.siz
        ? t('musteriler:satir.kapatanSiz')
        : t('musteriler:telefon.kapatanCumlesi')
      : ortak.siz
        ? t('musteriler:satir.tanistiranSiz')
        : t('musteriler:telefon.tanistiranCumlesi');
  return (
    <li className={stiller.ortakSatiri}>
      <BasHarf ad={ortak.ad ?? ortak.kod} />
      <div className={stiller.kartGovdesi}>
        <AiBaslikSatiri
          ai={personel ? ortakAi(t, ortak.kod, ad) : undefined}
          varsayilanEylemler={UCLU_EYLEMLER}
        >
          <h3 className={stiller.satirBasligi}>{ad}</h3>
        </AiBaslikSatiri>
        <div className={stiller.etiketler}>
          <Tag variant="filled" className={stiller.turEtiketi}>
            {rol === 'kapatan'
              ? t('musteriler:telefon.kapatan')
              : t('musteriler:telefon.tanistiran')}
          </Tag>
          {ortak.tur_adi ? <span className={stiller.durumMetni}>{ortak.tur_adi}</span> : null}
        </div>
        <p className={stiller.cumle}>{cumle}</p>
        {personel ? (
          <Link to={`/yonetim/ortaklar/${ortak.kod}`} className={stiller.baglanti}>
            {t('musteriler:telefon.ortagiAc')}
          </Link>
        ) : null}
      </div>
    </li>
  );
}

function Getirenler({ ayrinti, personel }: { ayrinti: Ayrinti; personel: boolean }) {
  const { t } = useTranslation();
  const { musteri, kapatan, tanistiran } = ayrinti;
  const baslik = t('musteriler:telefon.getirenBasligi');
  // Yönetim ekibinde her ortak satırının kendi düğmesi vardır. Ortak bölümü müşteriyle açar.
  const ai = personel ? undefined : bolumAi(t, musteriAi(t, musteri.kod, musteri.ad), baslik);
  return (
    <Bolum baslik={baslik} ai={ai}>
      <div className={stiller.yuzey}>
        <ul className={stiller.liste}>
          {tanistiran ? (
            <OrtakSatiri ortak={tanistiran} rol="tanistiran" personel={personel} />
          ) : null}
          <OrtakSatiri ortak={kapatan} rol="kapatan" personel={personel} />
        </ul>
        {musteri.tanistirma_bitis_tarihi ? (
          <p className={stiller.ikincilCumle}>
            {musteri.tanistirma_gecerli
              ? t('musteriler:satir.tanistirmaGecerli', {
                  tarih: tarih(musteri.tanistirma_bitis_tarihi),
                })
              : t('musteriler:satir.tanistirmaGecersiz', {
                  tarih: tarih(musteri.tanistirma_bitis_tarihi),
                })}
          </p>
        ) : (
          <p className={stiller.ikincilCumle}>{t('musteriler:telefon.tanistiranYok')}</p>
        )}
      </div>
    </Bolum>
  );
}

/** Ödeme satırı. Kendi kaydı yoktur. Bölümün AI düğmesi müşterinin ödemelerini açar. */
function OdemeSatiri({ odeme, ai }: { odeme: MusteriOdemesi; ai?: AiBaglami }) {
  const { t } = useTranslation();
  return (
    <li
      className={stiller.satir}
      {...aiOznitelikleri('satir-listesi-satiri', ai, SATIR_AI_EYLEMLERI)}
    >
      <h3 className={stiller.satirBasligi}>
        <time dateTime={odeme.tarih}>{tarih(odeme.tarih)}</time>
      </h3>
      {odeme.iade ? (
        <div className={stiller.etiketler}>
          <DurumEtiketi durum="iptal" metin={t('musteriler:telefon.iadeEtiketi')} />
        </div>
      ) : null}
      <p className={stiller.cumle}>
        <TutarCumlesi
          deger={odeme.tutar}
          vurgu={!odeme.iade}
          kalip={
            odeme.iade
              ? t('musteriler:telefon.odemeIade', { tutar: TUTAR })
              : t('musteriler:telefon.odemeSatiri', { tutar: TUTAR })
          }
          ai={ai}
        />
      </p>
    </li>
  );
}

function Odemeler({
  model,
  degistir,
  ai,
}: {
  model: MusteriAyrintisiModeli;
  degistir: () => void;
  ai?: AiBaglami;
}) {
  const { t } = useTranslation();
  let govde: ReactNode;
  if (model.odemeDurumu === 'yukleniyor') {
    govde = <YukleniyorDurumu />;
  } else if (model.odemeDurumu === 'hata') {
    govde = <HataDurumu tekrarDene={model.odemeleriTekrarDene} />;
  } else if (model.odemeSayisi === 0) {
    govde = <BosDurum baslik={t('musteriler:satir.odemeYok')} />;
  } else {
    govde = (
      <>
        <div className={stiller.cumleler}>
          <p className={stiller.cumle}>
            {t('musteriler:telefon.odemeSayisi', { sayi: model.odemeSayisi })}
          </p>
          {model.iadeSayisi > 0 ? (
            <p className={stiller.ikincilCumle}>
              {t('musteriler:telefon.iadeSayisi', { sayi: model.iadeSayisi })}
            </p>
          ) : null}
          {model.dahaFazlaOdemeVar && !model.butunOdemeler ? (
            <p className={stiller.ikincilCumle}>
              {t('musteriler:telefon.sonOdemeler', { sayi: model.gorunenOdemeler.length })}
            </p>
          ) : null}
        </div>
        <ul className={stiller.liste}>
          {model.gorunenOdemeler.map((o) => (
            <OdemeSatiri key={o.id} odeme={o} ai={ai ? yalnizBaglam(ai) : undefined} />
          ))}
        </ul>
        {model.dahaFazlaOdemeVar ? (
          <EylemSatiri>
            <IkincilDugme onClick={degistir}>
              {model.butunOdemeler
                ? t('musteriler:telefon.sonOdemeleriGorun')
                : t('musteriler:telefon.butunOdemeleriGorun')}
            </IkincilDugme>
          </EylemSatiri>
        ) : null}
      </>
    );
  }
  const baslik = t('musteriler:telefon.odemelerBasligi');
  return (
    <Bolum baslik={baslik} ai={ai ? bolumAi(t, ai, baslik) : undefined}>
      {govde}
    </Bolum>
  );
}

/** Telefonda bir müşterinin sayfası. Getiren ortak ve ödemeler alt alta durur. */
export default function MusteriAyrintisi({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  const parametreler: Record<string, string | undefined> = useParams({ strict: false });
  const kod = parametreler.musteriKodu ?? '';
  const [butunOdemeler, odemeleriDegistir] = useOdemeAdresi(kod);
  const model = useMusteriAyrintisi(kod, butunOdemeler);
  const { ayrinti } = model;

  let govde: ReactNode;
  if (model.durum === 'yukleniyor') govde = <YukleniyorDurumu />;
  else if (model.durum === 'yasak') {
    govde = <HataDurumu baslik={t('musteriler:durum.yetkiYok')} aciklama={model.hataMesaji} />;
  } else if (model.durum === 'bulunamadi') {
    govde = (
      <BosDurum
        baslik={t('musteriler:telefon.bulunamadi')}
        aciklama={t('musteriler:telefon.bulunamadiAciklama')}
      />
    );
  } else if (model.durum === 'hata' || !ayrinti) {
    govde = <HataDurumu aciklama={model.hataMesaji} tekrarDene={model.tekrarDene} />;
  } else {
    govde = (
      <>
        <BaslikKarti ayrinti={ayrinti} />
        <SayfaKapsami />
        <Sayilar ayrinti={ayrinti} personel={model.personel} />
        <Getirenler ayrinti={ayrinti} personel={model.personel} />
        <MusterininKurumu kod={ayrinti.musteri.kod} />
        <Odemeler
          model={model}
          degistir={odemeleriDegistir}
          ai={musteriAi(t, ayrinti.musteri.kod, ayrinti.musteri.ad)}
        />
      </>
    );
  }

  return (
    <div className={stiller.sayfa}>
      <GeriDugmesi />
      {model.durum === 'hazir' && ayrinti ? null : (
        // Telefon kabuğu aynı adı üst satırda yazar. Ortak başlık parçası adı ikinci kez çizmez.
        <SayfaBasligi baslik={t(`musteriler:rotalar.${adresKimligi}.baslik`)} kapsam={false} />
      )}
      {govde}
    </div>
  );
}
