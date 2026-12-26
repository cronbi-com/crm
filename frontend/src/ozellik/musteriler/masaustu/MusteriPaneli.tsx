import { Link } from '@tanstack/react-router';
import { ConfigProvider, Statistic, Table, Tag, type TableColumnsType } from 'antd';
import { Sekmeler } from '@/katalog/Sekmeler';
import type { HTMLAttributes, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { BosDurum } from '@/katalog/BosDurum';
import { DurumEtiketi } from '@/katalog/DurumEtiketi';
import { HataDurumu } from '@/katalog/HataDurumu';
import { EylemSatiri } from '@/katalog/EylemSatiri';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { tarih, tarihGunu, tutar } from '@/uygulama/bicim';
import type { MusteriAyrintisi as Ayrinti, MusteriOdemesi, MusteriOrtagi } from '../sorgular';
import { useMusteriAyrintisi, type MusteriAyrintisiModeli } from '../useMusteriAyrintisi';
import { durumMetni } from '../useMusteriler';
import type { PanelAdresi } from './MusterilerBolunmus';
import { BasHarf, Bolum, DURUM_ETIKETLERI, TABLO_TEMASI } from './parcalar';
import { AiBaslikSatiri, AiDugmesi } from '@/katalog/AiDugmesi';
import { SATIR_AI_EYLEMLERI } from '@/katalog/VeriGorunumu/model';
import { aiOznitelikleri, type AiBaglami, UCLU_EYLEMLER } from '@/katalog/ai';
import { MusterininKurumu } from '../parcalar/MusterininKurumu';
import { bolumAi, musteriAi, ortakAi, yalnizBaglam } from '../ai';
import stiller from './masaustu.module.css';

function BaslikKarti({ ayrinti }: { ayrinti: Ayrinti }) {
  const { t } = useTranslation();
  const { musteri } = ayrinti;
  const ai = musteriAi(t, musteri.kod, musteri.ad);
  return (
    <div className={stiller.yuzey}>
      <div className={stiller.baslikSatiri}>
        <BasHarf ad={musteri.ad} buyuk />
        <div className={stiller.baslikGovdesi}>
          <h2 className={stiller.baslik}>{musteri.ad}</h2>
          <p className={stiller.kod}>{musteri.kod}</p>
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
        </div>
        <AiDugmesi ai={ai} yer="baslik" />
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
  );
}

/**
 * Sayı sunucudan gelir. Statistic yalnız gösterir, hesap yapmaz.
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
    <li className={stiller.sayi}>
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
      <div className={stiller.adGovdesi}>
        <AiBaslikSatiri
          ai={personel ? ortakAi(t, ortak.kod, ad) : undefined}
          varsayilanEylemler={UCLU_EYLEMLER}
        >
          <h4 className={stiller.altBaslik}>{ad}</h4>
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

function OzetSekmesi({ ayrinti, personel }: { ayrinti: Ayrinti; personel: boolean }) {
  const { t } = useTranslation();
  const { musteri, kapatan, tanistiran } = ayrinti;
  const baslik = t('musteriler:telefon.getirenBasligi');
  // Yönetim ekibinde her ortak satırının kendi düğmesi vardır. Ortak bölümü müşteriyle açar.
  const ai = personel ? undefined : bolumAi(t, musteriAi(t, musteri.kod, musteri.ad), baslik);
  return (
    <Bolum baslik={baslik} ai={ai}>
      <div className={stiller.yuzey}>
        <ul className={stiller.ortaklar}>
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

function OdemelerSekmesi({
  model,
  degistir,
  ai,
}: {
  model: MusteriAyrintisiModeli;
  degistir: () => void;
  ai: AiBaglami;
}) {
  const { t } = useTranslation();
  if (model.odemeDurumu === 'yukleniyor') return <YukleniyorDurumu />;
  if (model.odemeDurumu === 'hata') return <HataDurumu tekrarDene={model.odemeleriTekrarDene} />;
  if (model.odemeSayisi === 0) return <BosDurum baslik={t('musteriler:satir.odemeYok')} />;

  const sutunlar: TableColumnsType<MusteriOdemesi> = [
    {
      key: 'tarih',
      title: t('musteriler:masaustu.odemeSutun.tarih'),
      render: (_: unknown, o) => (
        <time dateTime={o.tarih} className={stiller.tutarHucresi}>
          {tarih(o.tarih)}
        </time>
      ),
    },
    {
      key: 'durum',
      title: t('musteriler:masaustu.odemeSutun.durum'),
      render: (_: unknown, o) =>
        o.iade ? (
          <DurumEtiketi durum="iptal" metin={t('musteriler:telefon.iadeEtiketi')} />
        ) : (
          <DurumEtiketi durum="odendi" metin={t('musteriler:masaustu.odendi')} />
        ),
    },
    {
      key: 'tutar',
      title: t('musteriler:masaustu.odemeSutun.tutar'),
      align: 'right',
      render: (_: unknown, o) => <span className={stiller.tutarHucresi}>{tutar(o.tutar)}</span>,
    },
  ];

  return (
    <section className={stiller.bolum} aria-label={t('musteriler:telefon.odemelerBasligi')}>
      {/* Ödemelerin kendi kaydı yoktur. Bölümün tek AI düğmesi müşterinin ödemelerini açar. */}
      <AiBaslikSatiri
        ai={bolumAi(t, ai, t('musteriler:telefon.odemelerBasligi'))}
        varsayilanEylemler={UCLU_EYLEMLER}
      >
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
          <p className={stiller.ikincilCumle}>{t('musteriler:masaustu.iadeAciklama')}</p>
        </div>
      </AiBaslikSatiri>
      <div
        className={stiller.tabloBolgesi}
        role="region"
        aria-label={t('liste:veri.tabloBolgesi', {
          baslik: t('musteriler:telefon.odemelerBasligi'),
        })}
        tabIndex={0}
      >
        <ConfigProvider theme={TABLO_TEMASI}>
          <Table<MusteriOdemesi>
            className={stiller.tablo}
            columns={sutunlar}
            dataSource={model.gorunenOdemeler}
            rowKey={(o) => o.id}
            pagination={false}
            tableLayout="auto"
            onRow={() =>
              aiOznitelikleri(
                'veri-tablosu-satiri',
                yalnizBaglam(ai),
                SATIR_AI_EYLEMLERI,
              ) as HTMLAttributes<HTMLTableRowElement>
            }
          />
        </ConfigProvider>
      </div>
      {model.dahaFazlaOdemeVar ? (
        <EylemSatiri>
          <IkincilDugme onClick={degistir}>
            {model.butunOdemeler
              ? t('musteriler:telefon.sonOdemeleriGorun')
              : t('musteriler:telefon.butunOdemeleriGorun')}
          </IkincilDugme>
        </EylemSatiri>
      ) : null}
    </section>
  );
}

/**
 * Bölünmüş görünümün sağ paneli. Seçili müşterinin kartlarını ve sekmelerini gösterir.
 * Özet sekmesi müşteriyi kimin getirdiğini, Ödemeler sekmesi ödemelerini gösterir.
 */
export default function MusteriPaneli({
  kod,
  adres,
  adresiDegistir,
}: {
  kod: string;
  adres: PanelAdresi;
  adresiDegistir: (yeni: PanelAdresi) => void;
}) {
  const { t } = useTranslation();
  const model = useMusteriAyrintisi(kod, adres.butunOdemeler);
  const { ayrinti } = model;

  if (model.durum === 'yukleniyor') return <YukleniyorDurumu />;
  if (model.durum === 'yasak') {
    return <HataDurumu baslik={t('musteriler:durum.yetkiYok')} aciklama={model.hataMesaji} />;
  }
  if (model.durum === 'bulunamadi') {
    return (
      <div className={stiller.yuzey}>
        <BosDurum
          yuzey="yok"
          baslik={t('musteriler:telefon.bulunamadi')}
          aciklama={t('musteriler:telefon.bulunamadiAciklama')}
        />
      </div>
    );
  }
  if (model.durum === 'hata' || !ayrinti) {
    return <HataDurumu aciklama={model.hataMesaji} tekrarDene={model.tekrarDene} />;
  }

  return (
    <section
      className={stiller.panel}
      aria-label={t('musteriler:masaustu.panelBasligi', { ad: ayrinti.musteri.ad })}
    >
      <BaslikKarti ayrinti={ayrinti} />
      <Sayilar ayrinti={ayrinti} personel={model.personel} />
      <Sekmeler
        className={stiller.sekmeler}
        activeKey={adres.sekme}
        onChange={(anahtar) =>
          adresiDegistir({ ...adres, sekme: anahtar === 'odemeler' ? 'odemeler' : 'ozet' })
        }
        items={[
          {
            key: 'ozet',
            label: t('musteriler:masaustu.sekme.ozet'),
            children: (
              <>
                <OzetSekmesi ayrinti={ayrinti} personel={model.personel} />
                <MusterininKurumu kod={ayrinti.musteri.kod} />
              </>
            ),
          },
          {
            key: 'odemeler',
            label: t('musteriler:masaustu.sekme.odemeler'),
            children: (
              <OdemelerSekmesi
                model={model}
                degistir={() => adresiDegistir({ ...adres, butunOdemeler: !adres.butunOdemeler })}
                ai={musteriAi(t, ayrinti.musteri.kod, ayrinti.musteri.ad)}
              />
            ),
          },
        ]}
      />
    </section>
  );
}
