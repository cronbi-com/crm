import { Link } from '@tanstack/react-router';
import { Avatar } from 'antd';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { AiDugmesi } from '@/katalog/AiDugmesi';
import { DurumEtiketi } from '@/katalog/DurumEtiketi';
import { TarihMetni } from '@/katalog/TarihMetni';
import { TutarCumlesi } from '@/katalog/TutarCumlesi';
import { ay as ayAdi, tarih, tutar } from '@/uygulama/bicim';
import { hakedisAyiAi, hakedisSatiriAi, yalnizBaglam } from '../parcalar/ai';
import { donemSozu, katkiSozu, satirTuruSozu } from '../parcalar/sozler';
import type { OrtakGrubu, SatirGrubu, SatirModeli } from './useAy';
import stiller from './AySayfasi.module.css';

const TUTAR = '{{tutar}}';

/**
 * Satırın hesabına giden bağlantı.
 * Görünen söz her satırda aynıdır. Gizli ek müşteriyi, tarihi ve tutarı söyler.
 * Böylece ekran okuyucu bağlantıları birbirinden ayırır.
 */
function HesapBaglantisi({ satir, personel }: { satir: SatirModeli; personel: boolean }) {
  const { t } = useTranslation();
  const baglam = personel
    ? t('hakedis:ay.satirlar.personelNedenBaglam', {
        ortak: satir.ortakAdi,
        musteri: satir.musteriAdi,
        tarih: tarih(satir.tarih),
        tutar: tutar(satir.hakedis),
      })
    : t('hakedis:ay.satirlar.nedenBaglam', {
        musteri: satir.musteriAdi,
        tarih: tarih(satir.tarih),
        tutar: tutar(satir.hakedis),
      });
  return (
    <Link to={satir.adres.yol} search={satir.adres.arama} className={stiller.neden}>
      {t('hakedis:ay.satirlar.neden')} <span className={stiller.gizli}>({baglam})</span>
    </Link>
  );
}

function SatirNumarasi({ no }: { no: number }) {
  const { t } = useTranslation();
  return <span className={stiller.no}>{t('hakedis:ay.satirlar.no', { no })}</span>;
}

/**
 * Tek hakediş satırı. AI düğmesi satırın sonunda durur.
 * Tutar cümlesi yalnız satırın bağlamını taşır. Satırın eylemlerini düğme açar.
 */
function NormalSatir({
  satir,
  personel,
  ortakIcinde,
}: {
  satir: SatirModeli;
  personel: boolean;
  ortakIcinde: boolean;
}) {
  const { t } = useTranslation();
  const ai = hakedisSatiriAi(t, satir.kimlik, satir.no, personel ? satir.ortakAdi : null);
  return (
    <li className={stiller.satir} data-satir={satir.no}>
      <div className={stiller.satirGovdesi}>
        <p className={stiller.satirBilgi}>
          <SatirNumarasi no={satir.no} />
          <TarihMetni deger={satir.tarih} />
          <span className={stiller.katki}>{katkiSozu(t, satir.katki)}</span>
        </p>
        <p className={stiller.satirTutar}>
          <TutarCumlesi
            deger={satir.hakedis}
            ai={yalnizBaglam(ai)}
            kalip={
              ortakIcinde
                ? t('hakedis:ay.satirlar.ortakIciTutar', { tutar: TUTAR })
                : personel
                  ? t('hakedis:ay.satirlar.personelTutar', { ortak: satir.ortakAdi, tutar: TUTAR })
                  : t('hakedis:ay.satirlar.tutar', { tutar: TUTAR })
            }
          />
        </p>
        <div className={stiller.baglantilar}>
          <HesapBaglantisi satir={satir} personel={personel} />
        </div>
      </div>
      <AiDugmesi ai={ai} yer="satir" />
    </li>
  );
}

/** Müşteri ve dönem grupları. Başlık düzeyi üstteki gruba göre seçilir. */
function MusteriGruplari({
  gruplar,
  personel,
  altBaslik,
}: {
  gruplar: SatirGrubu[];
  personel: boolean;
  altBaslik: boolean;
}) {
  const { t } = useTranslation();
  const Baslik = altBaslik ? 'h4' : 'h3';
  return (
    <ul className={altBaslik ? stiller.gruplar : stiller.tekilGruplar}>
      {gruplar.map((grup) => (
        <li key={grup.anahtar} className={stiller.grup}>
          <Baslik className={stiller.grupBasligi}>
            <span>{grup.musteriAdi}</span>{' '}
            <span className={stiller.donem}>{donemSozu(t, grup.donem)}</span>
          </Baslik>
          <ul className={stiller.satirlar}>
            {grup.satirlar.map((satir) => (
              <NormalSatir
                key={satir.kimlik}
                satir={satir}
                personel={personel}
                ortakIcinde={altBaslik}
              />
            ))}
          </ul>
        </li>
      ))}
    </ul>
  );
}

/** Adın ilk iki harfi. Yalnız görsel işarettir. Ekran okuyucu bunu okumaz. */
function basHarfler(ad: string): string {
  return ad
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((parca) => parca.charAt(0).toLocaleUpperCase('tr'))
    .join('');
}

/**
 * Normal satırlar. Tek ortakta gruplar müşteri ve dönemdir.
 * Süzgeçsiz bakan yönetim ekibinde önce ortak, sonra müşteri gelir.
 * Her ortak kartının başında ortağın ayı için AI düğmesi durur.
 */
export function SatirBolumu({
  ay,
  gruplar,
  ortaklar,
  personel,
}: {
  /** Ay kodu, örneğin `2026-11`. Ortak kartının AI bağlamı bu ayı kullanır. */
  ay: string;
  gruplar: SatirGrubu[];
  ortaklar: OrtakGrubu[] | null;
  personel: boolean;
}) {
  const { t } = useTranslation();
  const baslikKimligi = useId();
  return (
    <section className={stiller.bolum} aria-labelledby={baslikKimligi} data-bolum="satirlar">
      <h2 id={baslikKimligi} className={stiller.bolumBasligi}>
        {t('hakedis:ay.satirlar.baslik')}
      </h2>
      <p className={stiller.metin}>
        {ortaklar ? t('hakedis:ay.satirlar.personelAciklama') : t('hakedis:ay.satirlar.aciklama')}
      </p>
      {ortaklar ? (
        <ul className={stiller.ortaklar}>
          {ortaklar.map((ortak) => (
            <li key={ortak.kod} className={stiller.ortak} data-ortak={ortak.kod}>
              <div className={stiller.ortakBasi}>
                <Avatar size={48} className={stiller.ortakIsareti} aria-hidden>
                  {basHarfler(ortak.ad)}
                </Avatar>
                <div className={stiller.ortakKimligi}>
                  <h3 className={stiller.ortakBasligi}>{ortak.ad}</h3>
                  <p className={stiller.ortakOzeti}>
                    {t('hakedis:ay.satirlar.ortakOzeti', {
                      musteri: ortak.gruplar.length,
                      satir: ortak.gruplar.reduce((adet, grup) => adet + grup.satirlar.length, 0),
                    })}
                  </p>
                </div>
                <Link to={ortak.adres.yol} search={ortak.adres.arama} className={stiller.neden}>
                  {t('hakedis:ay.satirlar.ortakAyi')}{' '}
                  <span className={stiller.gizli}>({ortak.ad})</span>
                </Link>
                <AiDugmesi
                  ai={hakedisAyiAi(t, ay, ayAdi(ay), { kod: ortak.kod, ad: ortak.ad })}
                  yer="baslik"
                  className={stiller.ortakAiDugmesi}
                />
              </div>
              <MusteriGruplari gruplar={ortak.gruplar} personel={personel} altBaslik />
            </li>
          ))}
        </ul>
      ) : (
        <MusteriGruplari gruplar={gruplar} personel={personel} altBaslik={false} />
      )}
    </section>
  );
}

/** Tek düzeltme ya da geri alma satırı. AI düğmesi satırın sonunda durur. */
function DuzeltmeSatiri({ satir, personel }: { satir: SatirModeli; personel: boolean }) {
  const { t } = useTranslation();
  const ai = hakedisSatiriAi(t, satir.kimlik, satir.no, personel ? satir.ortakAdi : null);
  return (
    <li className={stiller.duzeltmeSatiri} data-satir={satir.no} data-satir-turu={satir.satirTuru}>
      <div className={stiller.satirGovdesi}>
        <p className={stiller.satirBilgi}>
          <DurumEtiketi durum="uyari" metin={satirTuruSozu(t, satir.satirTuru)} />
          <SatirNumarasi no={satir.no} />
          <TarihMetni deger={satir.tarih} />
        </p>
        <p className={stiller.satirMetni}>
          <strong>{satir.musteriAdi}</strong>
        </p>
        {personel ? (
          <p className={stiller.satirMetni}>
            {t('hakedis:ay.duzeltmeler.ortak', { ortak: satir.ortakAdi })}
          </p>
        ) : null}
        {satir.ilgiliNo !== null ? (
          <p className={stiller.satirMetni}>
            {satir.satirTuru === 'geri_alma'
              ? t('hakedis:ay.duzeltmeler.geriAlir', { no: satir.ilgiliNo })
              : t('hakedis:ay.duzeltmeler.duzeltir', { no: satir.ilgiliNo })}
          </p>
        ) : null}
        <p className={stiller.satirTutar}>
          <TutarCumlesi
            deger={satir.hakedis}
            ai={yalnizBaglam(ai)}
            kalip={t('hakedis:ay.duzeltmeler.tutar', { tutar: TUTAR })}
          />
        </p>
        <div className={stiller.baglantilar}>
          {satir.ilgiliAdres && satir.ilgiliNo !== null ? (
            <Link
              to={satir.ilgiliAdres.yol}
              search={satir.ilgiliAdres.arama}
              className={stiller.neden}
            >
              {t('hakedis:ay.duzeltmeler.ilgiliGorun', { no: satir.ilgiliNo })}
            </Link>
          ) : null}
          <HesapBaglantisi satir={satir} personel={personel} />
        </div>
      </div>
      <AiDugmesi ai={ai} yer="satir" />
    </li>
  );
}

/** Düzeltme ve geri alma satırları. Normal satırlardan ayrı ve farklı görünür. */
export function DuzeltmeBolumu({
  satirlar,
  personel,
}: {
  satirlar: SatirModeli[];
  personel: boolean;
}) {
  const { t } = useTranslation();
  const baslikKimligi = useId();
  return (
    <section
      className={stiller.duzeltmeBolumu}
      aria-labelledby={baslikKimligi}
      data-bolum="duzeltmeler"
    >
      <h2 id={baslikKimligi} className={stiller.bolumBasligi}>
        {t('hakedis:ay.duzeltmeler.baslik')}
      </h2>
      <p className={stiller.metin}>{t('hakedis:ay.duzeltmeler.aciklama')}</p>
      <ul className={stiller.duzeltmeListesi}>
        {satirlar.map((satir) => (
          <DuzeltmeSatiri key={satir.kimlik} satir={satir} personel={personel} />
        ))}
      </ul>
    </section>
  );
}
