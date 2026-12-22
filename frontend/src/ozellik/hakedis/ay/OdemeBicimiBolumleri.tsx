import { useId, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { Sema } from '@/baglanti/api';
import { UCLU_EYLEMLER, type AiBaglami } from '@/katalog/ai';
import { AiBaslikSatiri, AiDugmesi } from '@/katalog/AiDugmesi';
import { HataDurumu } from '@/katalog/HataDurumu';
import { TarihMetni } from '@/katalog/TarihMetni';
import { TutarCumlesi } from '@/katalog/TutarCumlesi';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { sayi } from '@/uygulama/bicim';
import { VERI_URETIMI, yalnizBaglam } from '../parcalar/ai';
import type { BolumDurumu } from './useAy';
import stiller from './AySayfasi.module.css';

const TUTAR = '{{tutar}}';

/**
 * Bölümün başlığını, yükleniyor ve hata durumunu tek yerde çizer.
 * `ai` verilirse bölüm tek kaydı gösterir. AI düğmesi başlık satırının sağında durur.
 */
function Bolum<T>({
  baslik,
  veriBolumu,
  bolum,
  ai,
  children,
}: {
  baslik: string;
  veriBolumu: string;
  bolum: BolumDurumu<T>;
  ai?: AiBaglami;
  children: (veri: T) => ReactNode;
}) {
  const { t } = useTranslation();
  const baslikKimligi = useId();
  return (
    <section className={stiller.bolum} aria-labelledby={baslikKimligi} data-bolum={veriBolumu}>
      <AiBaslikSatiri ai={ai} varsayilanEylemler={UCLU_EYLEMLER} acik={bolum.durum === 'hazir'}>
        <h2 id={baslikKimligi} className={stiller.bolumBasligi}>
          {baslik}
        </h2>
      </AiBaslikSatiri>
      {bolum.durum === 'yukleniyor' ? (
        <YukleniyorDurumu metin={t('hakedis:ortak.yukleniyor')} />
      ) : bolum.durum === 'hata' ? (
        <HataDurumu
          baslik={t('hakedis:ortak.hataBaslik')}
          aciklama={t('hakedis:ortak.hataAciklama')}
          tekrarDene={bolum.tekrarDene}
        />
      ) : (
        children(bolum.veri)
      )}
    </section>
  );
}

/**
 * Kadrolu uzmanın maaş, kota, satış ve primi. Her sayı bir cümlenin içindedir.
 * Bölüm ayın kaydıdır. AI düğmesi başlıkta durur. Tutarlar yalnız ayın bağlamını taşır.
 */
export function BordroBolumu({
  bolum,
  personel,
  ai,
}: {
  bolum: BolumDurumu<Sema<'KadroluAyi'> | null>;
  personel: boolean;
  ai?: AiBaglami;
}) {
  const { t } = useTranslation();
  const tutarAi = ai ? yalnizBaglam(ai) : undefined;
  return (
    <Bolum
      baslik={t('hakedis:ay.bordro.baslik')}
      veriBolumu="bordro"
      bolum={bolum}
      // Kayıt yoksa bölüm yalnız "bordro yok" cümlesini gösterir. O zaman AI düğmesi de yoktur.
      ai={bolum.durum === 'hazir' && bolum.veri ? ai : undefined}
    >
      {(kayit) =>
        kayit ? (
          <ul className={stiller.cumleler}>
            <li>
              <TutarCumlesi
                deger={kayit.maas}
                ai={tutarAi}
                kalip={
                  personel
                    ? t('hakedis:ay.bordro.personelMaas', { tutar: TUTAR })
                    : t('hakedis:ay.bordro.maas', { tutar: TUTAR })
                }
              />
            </li>
            <li>
              <TutarCumlesi
                deger={kayit.kota}
                ai={tutarAi}
                kalip={
                  personel
                    ? t('hakedis:ay.bordro.personelKota', { tutar: TUTAR })
                    : t('hakedis:ay.bordro.kota', { tutar: TUTAR })
                }
              />{' '}
              <span>{t('hakedis:ay.bordro.kotaTerimi')}</span>
            </li>
            <li>
              <TutarCumlesi
                deger={kayit.ciro}
                ai={tutarAi}
                kalip={
                  personel
                    ? t('hakedis:ay.bordro.personelCiro', { tutar: TUTAR })
                    : t('hakedis:ay.bordro.ciro', { tutar: TUTAR })
                }
              />
            </li>
            <li data-kota-tamam={kayit.kota_tamam}>
              {kayit.kota_tamam
                ? personel
                  ? t('hakedis:ay.bordro.personelKotaTamam')
                  : t('hakedis:ay.bordro.kotaTamam')
                : personel
                  ? t('hakedis:ay.bordro.personelKotaEksik')
                  : t('hakedis:ay.bordro.kotaEksik')}
            </li>
            <li>
              <TutarCumlesi
                deger={kayit.prim}
                ai={tutarAi}
                kalip={
                  personel
                    ? t('hakedis:ay.bordro.personelPrim', { tutar: TUTAR })
                    : t('hakedis:ay.bordro.prim', { tutar: TUTAR })
                }
              />
            </li>
            <li>
              {personel ? t('hakedis:ay.bordro.personelBordroya') : t('hakedis:ay.bordro.bordroya')}
            </li>
          </ul>
        ) : (
          <p className={stiller.metin}>{t('hakedis:ay.bordro.yok')}</p>
        )
      }
    </Bolum>
  );
}

function OdulCumleleri({
  odul,
  personel,
}: {
  odul: Sema<'UcretsizKullanimOdulu'>;
  personel: boolean;
}) {
  const { t } = useTranslation();
  switch (odul.durum) {
    case 'kazandi':
      return (
        <>
          <p className={stiller.satirMetni}>
            {personel ? t('hakedis:ay.ucretsiz.personelGeldi') : t('hakedis:ay.ucretsiz.geldi')}
          </p>
          <p className={stiller.satirMetni}>
            {personel
              ? t('hakedis:ay.ucretsiz.personelKazandi', {
                  adet: sayi(odul.tavsiye_eden_ucretsiz_ay),
                })
              : t('hakedis:ay.ucretsiz.kazandi', { adet: sayi(odul.tavsiye_eden_ucretsiz_ay) })}
          </p>
          <p className={stiller.satirMetni}>
            {t('hakedis:ay.ucretsiz.yeniMusteri', { adet: sayi(odul.yeni_musteri_ucretsiz_ay) })}
          </p>
        </>
      );
    case 'sinir_doldu':
      return (
        <p className={stiller.satirMetni}>
          {personel
            ? t('hakedis:ay.ucretsiz.personelSinirDoldu')
            : t('hakedis:ay.ucretsiz.sinirDoldu')}
        </p>
      );
    case 'kosul_yok':
      return (
        <p className={stiller.satirMetni}>
          {t('hakedis:ay.ucretsiz.kosulYok', { musteri: odul.musteri_adi })}
        </p>
      );
    case 'bekliyor':
      return <p className={stiller.satirMetni}>{t('hakedis:ay.ucretsiz.bekliyor')}</p>;
  }
}

/**
 * Ücretsiz kullanım ödülleri. Ödül nakit değildir.
 * Bu yüzden ödülün parasal değeri hiç yazılmaz.
 * Her ödül bir müşteriye bağlıdır. Satırın sonundaki AI düğmesi müşterinin eylemlerini açar.
 */
export function OdulBolumu({
  bolum,
  personel,
}: {
  bolum: BolumDurumu<Sema<'UcretsizKullanimOdulu'>[]>;
  personel: boolean;
}) {
  const { t } = useTranslation();
  return (
    <Bolum baslik={t('hakedis:ay.ucretsiz.baslik')} veriBolumu="oduller" bolum={bolum}>
      {(oduller) =>
        oduller.length > 0 ? (
          <ul className={stiller.odulListesi}>
            {oduller.map((odul) => (
              <li key={`${odul.musteri_kodu}-${odul.tarih}`} className={stiller.odul}>
                <div className={stiller.satirGovdesi}>
                  <h3 className={stiller.grupBasligi}>{odul.musteri_adi}</h3>
                  <p className={stiller.satirBilgi}>
                    <TarihMetni deger={odul.tarih} />
                  </p>
                  <OdulCumleleri odul={odul} personel={personel} />
                </div>
                <AiDugmesi
                  ai={{
                    nesne: { tur: 'musteri', kimlik: odul.musteri_kodu },
                    konu: t('aciklama:konu.musteri', { musteri: odul.musteri_adi }),
                    uretim: VERI_URETIMI,
                  }}
                  yer="satir"
                />
              </li>
            ))}
          </ul>
        ) : (
          <p className={stiller.metin}>{t('hakedis:ay.ucretsiz.bos')}</p>
        )
      }
    </Bolum>
  );
}
