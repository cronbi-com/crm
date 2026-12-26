import { ArrowLeftOutlined } from '@ant-design/icons';
import {
  Link,
  useCanGoBack,
  useNavigate,
  useParams,
  useRouter,
  useSearch,
} from '@tanstack/react-router';
import { Card, Descriptions, Statistic, Tag, Timeline } from 'antd';
import { Sekmeler } from '@/katalog/Sekmeler';
import { lazy, Suspense, useId, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { BosDurum } from '@/katalog/BosDurum';
import { DurumEtiketi, type EtiketDurumu } from '@/katalog/DurumEtiketi';
import { HataDurumu } from '@/katalog/HataDurumu';
import { EylemSatiri } from '@/katalog/EylemSatiri';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { TutarCumlesi } from '@/katalog/TutarCumlesi';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { ay, sayi, tarih, tarihGunu, tutar } from '@/uygulama/bicim';
import type { OrtakAyrintisi as Ayrinti, OrtakMusterisi } from '../sorgular';
import { sekmeOku, type SekmeAdi } from '../useOrtakSekmeleri';
import { useOrtakSayfasi, type AlanDegeri, type OrtakSayfasiModeli } from '../useOrtakSayfasi';
import { BasHarf, OrtakDurumRozeti } from './parcalar';
import { SATIR_AI_EYLEMLERI } from '@/katalog/VeriGorunumu/model';
import { SayfaBasligi, SayfaKapsami } from '@/katalog/SayfaBasligi';
import { aiOznitelikleri, type AiBaglami, UCLU_EYLEMLER } from '@/katalog/ai';
import { AiBaslikSatiri, AiDugmesi } from '@/katalog/AiDugmesi';
import { bolumAi, musteriAi, ortakAi, yalnizBaglam } from '../ai';
import stiller from './telefon.module.css';

const OdemelerSekmesi = lazy(() => import('./OdemelerSekmesi'));
const KurallarSekmesi = lazy(() => import('./KurallarSekmesi'));

const LISTE_ADRESI = '/yonetim/ortaklar';
const TUTAR = '{{tutar}}';

const MUSTERI_ETIKETLERI: Record<OrtakMusterisi['durum'], EtiketDurumu> = {
  aktif: 'onayli',
  ayrildi: 'kapandi',
  iade: 'iptal',
};

interface AyrintiAdresi {
  sekme: SekmeAdi;
  butunAylar: boolean;
}

/**
 * Sekme ve ay seçimi adreste durur. Adres paylaşılınca aynı sekme açılır.
 * Bu seçimler geçmişe yeni adım eklemez. Geri düğmesi doğrudan listeye döner.
 */
function useAyrintiAdresi(kod: string): [AyrintiAdresi, (yeni: AyrintiAdresi) => void] {
  const arama: Record<string, unknown> = useSearch({ strict: false });
  const gezin = useNavigate();
  const adres = { sekme: sekmeOku(arama.sekme), butunAylar: arama.aylar === 'hepsi' };
  function degistir(yeni: AyrintiAdresi) {
    void gezin({
      to: `${LISTE_ADRESI}/${kod}`,
      search: {
        ...(yeni.sekme === 'ozet' ? {} : { sekme: yeni.sekme }),
        ...(yeni.butunAylar ? { aylar: 'hepsi' } : {}),
      },
      replace: true,
    });
  }
  return [adres, degistir];
}

/** Listeden gelindiyse tarayıcı geçmişiyle döner. Böylece süzgeç ve kaydırma yeri korunur. */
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
      {t('yonetim-ortaklar:ayrinti.geri')}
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

function AlanDegeriMetni({ deger }: { deger: AlanDegeri }) {
  const { t } = useTranslation();
  switch (deger.tur) {
    case 'metin':
      return <>{deger.metin}</>;
    case 'evetHayir':
      return (
        <>
          {deger.deger ? t('yonetim-ortaklar:ayrinti.evet') : t('yonetim-ortaklar:ayrinti.hayir')}
        </>
      );
    case 'tarih':
      return <time dateTime={deger.deger}>{tarih(deger.deger)}</time>;
    case 'sayi':
      return <>{sayi(deger.deger)}</>;
  }
}

function BaslikKarti({ ayrinti }: { ayrinti: Ayrinti }) {
  const { t } = useTranslation();
  const { ortak } = ayrinti;
  const ai = ortakAi(t, ortak.kod, ortak.ad);
  return (
    <Card variant="borderless" className={stiller.yuzey} styles={{ body: { padding: 0 } }}>
      <div className={stiller.baslikKarti}>
        <div className={stiller.baslikSatiri}>
          <BasHarf ad={ortak.ad} buyuk />
          <div className={stiller.kartGovdesi}>
            <h1 className={stiller.baslik}>{ortak.ad}</h1>
            <p className={stiller.kod}>{ortak.kod}</p>
          </div>
          <AiDugmesi ai={ai} yer="baslik" />
        </div>
        <div className={stiller.etiketler}>
          <Tag variant="filled" className={stiller.turEtiketi}>
            {ortak.tur_adi}
          </Tag>
          <OrtakDurumRozeti durum={ortak.durum} />
        </div>
        <p className={stiller.cumle}>
          {t('yonetim-ortaklar:ayrinti.baslangicCumlesi', {
            ad: ortak.ad,
            tarih: tarihGunu(ortak.baslangic_tarihi),
          })}
        </p>
      </div>
    </Card>
  );
}

/**
 * Sayı sunucudan biçimlenmiş gelir. Statistic yalnız gösterir, hesap yapmaz.
 * Kartın AI düğmesi başlığın sağında durur. Sayı altta bütün genişliği alır.
 * Kayıt ortağın kendisidir.
 */
function SayiKarti({
  baslik,
  deger,
  cumle,
  ai,
  genis = false,
}: {
  baslik: string;
  deger: string;
  cumle: string;
  ai: AiBaglami;
  genis?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <li className={genis ? `${stiller.sayi} ${stiller.sayiGenis}` : stiller.sayi}>
      <AiBaslikSatiri ai={bolumAi(t, ai, baslik)} varsayilanEylemler={UCLU_EYLEMLER}>
        <span className={stiller.sayiBasligi}>{baslik}</span>
      </AiBaslikSatiri>
      <Statistic value={deger} formatter={() => deger} />
      <p className={stiller.ikincilCumle}>{cumle}</p>
    </li>
  );
}

function Sayilar({ ayrinti }: { ayrinti: Ayrinti }) {
  const { t } = useTranslation();
  const musteriSayisi = ayrinti.musteriler.length;
  const aktifSayisi = ayrinti.musteriler.filter((m) => m.durum === 'aktif').length;
  const ai = ortakAi(t, ayrinti.ortak.kod, ayrinti.ortak.ad);
  return (
    <ul className={stiller.sayilar} aria-label={t('yonetim-ortaklar:telefon.sayilarBasligi')}>
      <SayiKarti
        baslik={t('yonetim-ortaklar:liste.sutun.toplam')}
        ai={ai}
        genis
        deger={tutar(ayrinti.toplam_hakedis)}
        cumle={t('yonetim-ortaklar:telefon.toplamAciklama', { ad: ayrinti.ortak.ad })}
      />
      <SayiKarti
        baslik={t('yonetim-ortaklar:liste.sutun.buAy')}
        ai={ai}
        genis
        deger={tutar(ayrinti.bu_ay_hakedis)}
        cumle={
          ayrinti.bu_ay_hakedis > 0
            ? t('yonetim-ortaklar:telefon.buAyAciklama')
            : t('yonetim-ortaklar:telefon.buAyYok')
        }
      />
      <SayiKarti
        baslik={t('yonetim-ortaklar:telefon.musteriSayisi')}
        ai={ai}
        deger={sayi(musteriSayisi)}
        cumle={t('yonetim-ortaklar:telefon.musteriAciklama', { sayi: musteriSayisi })}
      />
      <SayiKarti
        baslik={t('yonetim-ortaklar:telefon.aktifMusteri')}
        ai={ai}
        deger={sayi(aktifSayisi)}
        cumle={t('yonetim-ortaklar:telefon.aktifAciklama', { sayi: aktifSayisi })}
      />
    </ul>
  );
}

function OzetSekmesi({
  model,
  ayrinti,
  aylariDegistir,
}: {
  model: OrtakSayfasiModeli;
  ayrinti: Ayrinti;
  aylariDegistir: () => void;
}) {
  const { t } = useTranslation();
  const { ortak } = ayrinti;
  const ortakBaglami = ortakAi(t, ortak.kod, ortak.ad);
  const bolum = (baslik: string) => ({ baslik, ai: bolumAi(t, ortakBaglami, baslik) });
  const bilgiler = [
    { key: 'tur', label: t('yonetim-ortaklar:ayrinti.tur'), children: ortak.tur_adi },
    {
      key: 'vergi',
      label: t('yonetim-ortaklar:ayrinti.vergiProfili'),
      children: model.vergiProfili,
    },
    { key: 'eposta', label: t('yonetim-ortaklar:ayrinti.eposta'), children: ortak.eposta },
    ...model.alanlar.map((alan) => ({
      key: alan.anahtar,
      label: alan.etiket,
      children: <AlanDegeriMetni deger={alan.deger} />,
    })),
  ];

  return (
    <div className={stiller.sayfa}>
      <Bolum {...bolum(t('yonetim-ortaklar:ayrinti.performansBasligi'))}>
        {ayrinti.performans.length > 0 ? (
          <ul className={`${stiller.yuzey} ${stiller.cumleler}`}>
            {ayrinti.performans.map((cumle) => (
              <li key={cumle} className={stiller.cumle}>
                {cumle}
              </li>
            ))}
          </ul>
        ) : (
          <p className={stiller.ikincilCumle}>{t('yonetim-ortaklar:ayrinti.performansBos')}</p>
        )}
      </Bolum>

      <Bolum {...bolum(t('yonetim-ortaklar:ayrinti.bilgiBasligi'))}>
        <div className={stiller.yuzey}>
          <Descriptions
            className={stiller.bilgiler}
            column={1}
            layout="vertical"
            items={bilgiler}
          />
        </div>
      </Bolum>

      <Bolum {...bolum(t('yonetim-ortaklar:ayrinti.aylarBasligi'))}>
        {model.toplamAySayisi === 0 ? (
          <p className={stiller.ikincilCumle}>{t('yonetim-ortaklar:ayrinti.aylarBos')}</p>
        ) : (
          <div className={stiller.yuzey}>
            {model.dahaFazlaAyVar ? (
              <p className={stiller.ikincilCumle}>
                {model.butunAylar
                  ? t('yonetim-ortaklar:ayrinti.butunAylarCumlesi', { sayi: model.toplamAySayisi })
                  : t('yonetim-ortaklar:ayrinti.sonAylarCumlesi', {
                      sayi: model.gorunenAylar.length,
                      toplam: model.toplamAySayisi,
                    })}
              </p>
            ) : null}
            <Timeline
              className={stiller.aylar}
              items={model.gorunenAylar.map((a) => ({
                key: a.ay,
                content: (
                  <TutarCumlesi
                    deger={a.hakedis}
                    vurgu={false}
                    kalip={t('yonetim-ortaklar:ayrinti.aySatiri', { ay: ay(a.ay), tutar: TUTAR })}
                    ai={yalnizBaglam(ortakBaglami)}
                  />
                ),
              }))}
            />
            {model.dahaFazlaAyVar ? (
              <EylemSatiri>
                <IkincilDugme onClick={aylariDegistir}>
                  {model.butunAylar
                    ? t('yonetim-ortaklar:ayrinti.sonAylariGorun')
                    : t('yonetim-ortaklar:ayrinti.butunAylariGorun')}
                </IkincilDugme>
              </EylemSatiri>
            ) : null}
          </div>
        )}
      </Bolum>
    </div>
  );
}

function MusteriSatiri({ musteri }: { musteri: OrtakMusterisi }) {
  const { t } = useTranslation();
  const durumMetni = {
    aktif: t('yonetim-ortaklar:ayrinti.musteriDurumu.aktif'),
    ayrildi: t('yonetim-ortaklar:ayrinti.musteriDurumu.ayrildi'),
    iade: t('yonetim-ortaklar:ayrinti.musteriDurumu.iade'),
  }[musteri.durum];
  const ai = musteriAi(t, musteri.kod, musteri.ad);
  return (
    <li
      className={stiller.satir}
      {...aiOznitelikleri('satir-listesi-satiri', ai, SATIR_AI_EYLEMLERI)}
    >
      <AiBaslikSatiri ai={ai} varsayilanEylemler={UCLU_EYLEMLER}>
        <h3 className={stiller.satirBasligi}>{musteri.ad}</h3>
      </AiBaslikSatiri>
      <div className={stiller.etiketler}>
        <Tag variant="filled" className={stiller.turEtiketi}>
          {musteri.katki === 'tanistir'
            ? t('yonetim-ortaklar:ayrinti.katki.tanistir')
            : t('yonetim-ortaklar:ayrinti.katki.kapatir')}
        </Tag>
        <DurumEtiketi
          durum={MUSTERI_ETIKETLERI[musteri.durum]}
          metin={durumMetni}
          ai={yalnizBaglam(ai)}
        />
      </div>
      <p className={stiller.ikincilCumle}>
        {musteri.satis_tarihi
          ? t('yonetim-ortaklar:telefon.satisCumlesi', { tarih: tarihGunu(musteri.satis_tarihi) })
          : t('yonetim-ortaklar:ayrinti.satisYok')}
      </p>
      <p className={stiller.cumle}>
        {musteri.toplam_hakedis > 0 ? (
          <TutarCumlesi
            deger={musteri.toplam_hakedis}
            kalip={t('yonetim-ortaklar:telefon.musteriHakedisi', { tutar: TUTAR })}
            ai={yalnizBaglam(ai)}
          />
        ) : (
          t('yonetim-ortaklar:telefon.musteriHakedisiYok')
        )}
      </p>
      <Link to={`/musteriler/${musteri.kod}`} className={stiller.baglanti}>
        {t('yonetim-ortaklar:telefon.musteriyiAc')}
      </Link>
    </li>
  );
}

function MusterilerSekmesi({ musteriler }: { musteriler: OrtakMusterisi[] }) {
  const { t } = useTranslation();
  if (musteriler.length === 0) {
    return <BosDurum baslik={t('yonetim-ortaklar:ayrinti.musterilerBos')} />;
  }
  return (
    <Bolum baslik={t('yonetim-ortaklar:ayrinti.musterilerBasligi')}>
      <p className={stiller.cumle}>
        {t('yonetim-ortaklar:ayrinti.musterilerSayi', { sayi: musteriler.length })}
      </p>
      <ul className={stiller.liste}>
        {musteriler.map((m) => (
          <MusteriSatiri key={m.kod} musteri={m} />
        ))}
      </ul>
    </Bolum>
  );
}

function Icerik({
  model,
  adres,
  adresiDegistir,
}: {
  model: OrtakSayfasiModeli;
  adres: AyrintiAdresi;
  adresiDegistir: (yeni: AyrintiAdresi) => void;
}) {
  const { t } = useTranslation();
  const { ayrinti } = model;

  if (model.durum === 'yukleniyor') return <YukleniyorDurumu />;
  if (model.durum === 'yasak') {
    return (
      <HataDurumu baslik={t('yonetim-ortaklar:hata.yasakBaslik')} aciklama={model.hataMesaji} />
    );
  }
  if (model.durum === 'bulunamadi') {
    return (
      <BosDurum
        baslik={t('yonetim-ortaklar:hata.bulunamadiBaslik')}
        aciklama={t('yonetim-ortaklar:hata.bulunamadiAciklama')}
      />
    );
  }
  if (model.durum === 'hata' || !ayrinti) {
    return <HataDurumu aciklama={model.hataMesaji} tekrarDene={model.tekrarDene} />;
  }

  const { ortak } = ayrinti;
  const bekleme = <YukleniyorDurumu />;
  return (
    <>
      <BaslikKarti ayrinti={ayrinti} />
      <SayfaKapsami />
      <Sayilar ayrinti={ayrinti} />
      <Sekmeler
        className={stiller.sekmeler}
        activeKey={adres.sekme}
        onChange={(anahtar) => adresiDegistir({ ...adres, sekme: sekmeOku(anahtar) })}
        items={[
          {
            key: 'ozet',
            label: t('yonetim-ortaklar:telefon.sekme.ozet'),
            children: (
              <OzetSekmesi
                model={model}
                ayrinti={ayrinti}
                aylariDegistir={() => adresiDegistir({ ...adres, butunAylar: !adres.butunAylar })}
              />
            ),
          },
          {
            key: 'musteriler',
            label: t('yonetim-ortaklar:telefon.sekme.musteriler'),
            children: <MusterilerSekmesi musteriler={ayrinti.musteriler} />,
          },
          {
            key: 'odemeler',
            label: t('yonetim-ortaklar:telefon.sekme.odemeler'),
            children: (
              <Suspense fallback={bekleme}>
                <OdemelerSekmesi kod={ortak.kod} ad={ortak.ad} />
              </Suspense>
            ),
          },
          {
            key: 'kurallar',
            label: t('yonetim-ortaklar:telefon.sekme.kurallar'),
            children: (
              <Suspense fallback={bekleme}>
                <KurallarSekmesi tur={ortak.tur} />
              </Suspense>
            ),
          },
        ]}
      />
    </>
  );
}

/** Telefonda bir ortağın sayfası. Üstte özet kartları, altta sekmeler vardır. */
export default function OrtakAyrintisi({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  const parametreler: Record<string, string | undefined> = useParams({ strict: false });
  const kod = parametreler.ortakKodu ?? '';
  const [adres, adresiDegistir] = useAyrintiAdresi(kod);
  const model = useOrtakSayfasi(kod, adres.butunAylar, (butun) =>
    adresiDegistir({ ...adres, butunAylar: butun }),
  );
  const hazir = model.durum === 'hazir' && model.ayrinti;

  return (
    <div className={stiller.sayfa}>
      <GeriDugmesi />
      {hazir ? null : (
        // Telefon kabuğu aynı adı üst satırda yazar. Ortak başlık parçası adı ikinci kez çizmez.
        <SayfaBasligi
          baslik={t(`yonetim-ortaklar:rotalar.${adresKimligi}.baslik`)}
          kapsam={false}
        />
      )}
      <Icerik model={model} adres={adres} adresiDegistir={adresiDegistir} />
    </div>
  );
}
