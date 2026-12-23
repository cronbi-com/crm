import { Link } from '@tanstack/react-router';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AiDugmesi } from '@/katalog/AiDugmesi';
import { DurumEtiketi } from '@/katalog/DurumEtiketi';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { TutarCumlesi } from '@/katalog/TutarCumlesi';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { ay, tarihGunu } from '@/uygulama/bicim';
import type { DokumSatiri, OdemeGunu, OdemelerModeli, OdemeSatiri } from '../useOdemeler';
import { kaynakAi, odemeAi, yalnizBaglam } from './ai';
import { DokumCumlesi } from './DokumCumlesi';
import { GecmisTutarCumlesi } from './GecmisTutarCumlesi';
import { YilOzeti } from './YilOzeti';
import stiller from './OdemeListesi.module.css';

/** TutarCumlesi kalıbındaki tutar yeri. Çeviri bu yeri olduğu gibi bırakır. */
const TUTAR = { tutar: '{{tutar}}' };

function BelgeSatiri({ odeme, personel }: { odeme: OdemeSatiri; personel: boolean }) {
  const { t } = useTranslation();
  if (odeme.belgeDurumu === 'gerekmiyor') {
    return <p className={stiller.dokumCumlesi}>{t('odemeler:telefon.gecmis.belgeGerekmiyor')}</p>;
  }
  if (personel) {
    return (
      <p className={stiller.dokumCumlesi}>
        {odeme.belgeDurumu === 'geldi'
          ? t('odemeler:telefon.gecmis.belgeGeldiPersonel')
          : t('odemeler:telefon.gecmis.belgeBekleniyorPersonel')}
      </p>
    );
  }
  return (
    <Link to="/belgeler" className={stiller.baglanti}>
      {odeme.belgeDurumu === 'geldi'
        ? t('odemeler:telefon.gecmis.belgeGorun')
        : t('odemeler:telefon.gecmis.belgeYukleyin')}
    </Link>
  );
}

/** Hesaba yatan ya da yatacak tutarın cümlesi mi? Yapılmış ödemede bu cümle geçmiş zamanla yazılır. */
function yatanCumlesiMi(
  satir: DokumSatiri,
): satir is Extract<DokumSatiri, { tur: 'odenecek' | 'odenecekBelirsiz' | 'bordro' | 'ucretsiz' }> {
  return (
    satir.tur === 'odenecek' ||
    satir.tur === 'odenecekBelirsiz' ||
    satir.tur === 'bordro' ||
    satir.tur === 'ucretsiz'
  );
}

/**
 * Bir ödemenin tek satırı: kim, hangi ay, tutar cümlesi ve durum.
 * Vergi dökümü yalnız istenince açılır. Aynı anda tek satırın dökümü açıktır.
 */
function Satir({
  odeme,
  personel,
  veriZamani,
  acik,
  acKapat,
}: {
  odeme: OdemeSatiri;
  personel: boolean;
  veriZamani: string | undefined;
  acik: boolean;
  acKapat: () => void;
}) {
  const { t } = useTranslation();
  const baslikKimligi = useId();
  const dokumKimligi = useId();
  // Satır kendi kaydıdır. AI düğmesi satırın sonundadır ve üç eylemi açar.
  // İçteki tutar, durum ve döküm düğmesi aynı kaydı taşır ama eylem sunmaz.
  const ai = odemeAi(t, odeme, personel, { veriZamani });
  const icAi = yalnizBaglam(ai);
  const ayBasligi = t('odemeler:bekleyen.blokBaslik', { ay: ay(odeme.ay) });
  return (
    <li className={stiller.satir} data-odeme={odeme.no}>
      <div className={stiller.satirUst}>
        <div className={stiller.kim} id={baslikKimligi}>
          <p className={stiller.satirBasligi}>{personel ? odeme.ortakAdi : ayBasligi}</p>
          {personel ? <p className={stiller.ikincil}>{ayBasligi}</p> : null}
        </div>
        <p className={stiller.tutar}>
          {odeme.yapildi ? (
            <GecmisTutarCumlesi satir={odeme.tutarSatiri} personel={personel} ai={icAi} />
          ) : (
            <DokumCumlesi satir={odeme.tutarSatiri} personel={personel} ai={icAi} />
          )}
        </p>
        <div className={stiller.altSira}>
          <div className={stiller.durum}>
            <DurumEtiketi durum={odeme.etiket} ai={icAi} />
          </div>
          <IkincilDugme
            className={stiller.dokumDugmesi}
            aria-expanded={acik}
            aria-controls={dokumKimligi}
            aria-describedby={baslikKimligi}
            onClick={acKapat}
            ai={icAi}
          >
            {acik ? t('odemeler:liste.dokumuKapatin') : t('odemeler:liste.dokumuGorun')}
          </IkincilDugme>
        </div>
        <AiDugmesi ai={ai} yer="satir" className={stiller.ai} />
      </div>
      {acik ? (
        <div id={dokumKimligi} className={stiller.dokum} data-bolum="dokum">
          <ul className={stiller.dokumListesi}>
            {odeme.satirlar.map((satir) => (
              <li key={satir.tur} className={stiller.dokumCumlesi}>
                {odeme.yapildi && yatanCumlesiMi(satir) ? (
                  <GecmisTutarCumlesi satir={satir} personel={personel} ai={icAi} />
                ) : (
                  <DokumCumlesi
                    satir={satir}
                    personel={personel}
                    ai={icAi}
                    yapildi={odeme.yapildi}
                  />
                )}
              </li>
            ))}
          </ul>
          <BelgeSatiri odeme={odeme} personel={personel} />
        </div>
      ) : null}
    </li>
  );
}

/**
 * Bir ödeme günü. Başlıkta gün, sayı ve toplam durur. Sayıyı ve toplamı sunucu verir.
 * Günde tek ödeme varsa sayı ve toplam yazılmaz. Satır zaten o ödemeyi gösterir.
 */
function Gun({
  gun,
  yapilan,
  personel,
  veriZamani,
  acikNo,
  acKapat,
}: {
  gun: OdemeGunu;
  yapilan: boolean;
  personel: boolean;
  veriZamani: string | undefined;
  acikNo: string | null;
  acKapat: (no: string) => void;
}) {
  const { t } = useTranslation();
  const baslikKimligi = useId();
  return (
    <section className={stiller.gun} aria-labelledby={baslikKimligi} data-gun={gun.tarih}>
      <header className={stiller.gunBasligi}>
        <h3 id={baslikKimligi} className={stiller.gunAdi}>
          {tarihGunu(gun.tarih)}
        </h3>
        {gun.sayi !== null && gun.toplam !== null && gun.sayi > 1 ? (
          <p className={stiller.ikincil}>
            {yapilan
              ? t('odemeler:liste.gunYapilan', { sayi: gun.sayi })
              : t('odemeler:liste.gunBekleyen', { sayi: gun.sayi })}{' '}
            <TutarCumlesi
              deger={gun.toplam}
              kalip={t('odemeler:liste.gunToplam', TUTAR)}
              vurgu={false}
              ai={kaynakAi(veriZamani)}
            />
          </p>
        ) : null}
      </header>
      <ul className={stiller.satirlar} aria-labelledby={baslikKimligi}>
        {gun.odemeler.map((odeme) => (
          <Satir
            key={odeme.no}
            odeme={odeme}
            personel={personel}
            veriZamani={veriZamani}
            acik={acikNo === odeme.no}
            acKapat={() => acKapat(odeme.no)}
          />
        ))}
      </ul>
    </section>
  );
}

/**
 * Seçili ödeme listesi. Satırlar ödeme gününün altında durur.
 * İlk sayfa görünür. Sonraki sayfayı "Daha fazla gösterin" düğmesi sunucudan ister.
 * Sayaç cümlesini sunucu verir. Ekran sayı ve toplam hesaplamaz.
 */
export function OdemeListesi({ m }: { m: OdemelerModeli }) {
  const { t } = useTranslation();
  const baslikKimligi = useId();
  const [acikNo, setAcikNo] = useState<string | null>(null);
  const yapilan = m.liste === 'yapilan';
  const acKapat = (no: string) => setAcikNo((onceki) => (onceki === no ? null : no));

  let govde;
  if (m.listeYukleniyor) {
    govde = <YukleniyorDurumu metin={t('odemeler:liste.yukleniyor')} />;
  } else if (m.gunler.length === 0) {
    govde = (
      <p className={stiller.bosMetin}>
        {yapilan ? t('odemeler:yapilan.bos') : t('odemeler:bekleyen.bos')}
      </p>
    );
  } else {
    govde = (
      <>
        <div className={stiller.yuzey}>
          {m.gunler.map((gun) => (
            <Gun
              key={gun.tarih}
              gun={gun}
              yapilan={yapilan}
              personel={m.cokOrtakli}
              veriZamani={m.veriZamani}
              acikNo={acikNo}
              acKapat={acKapat}
            />
          ))}
        </div>
        <div className={stiller.altSatir}>
          {m.sayacCumlesi ? (
            <p className={stiller.ikincil} aria-live="polite" data-bolum="sayac">
              {m.sayacCumlesi}
            </p>
          ) : null}
          {m.dahaFazlaVar ? (
            <IkincilDugme
              className={stiller.dahaFazla}
              loading={m.dahaFazlaYukleniyor}
              onClick={m.dahaFazlaGoster}
              ai={kaynakAi(m.veriZamani)}
            >
              {t('odemeler:yapilan.dahaFazla')}
            </IkincilDugme>
          ) : null}
        </div>
      </>
    );
  }

  return (
    <section className={stiller.bolum} aria-labelledby={baslikKimligi} data-bolum={m.liste}>
      <h2 id={baslikKimligi} className={stiller.bolumBasligi}>
        {yapilan ? t('odemeler:yapilan.baslik') : t('odemeler:bekleyen.baslik')}
      </h2>
      {yapilan && m.ozet ? (
        <YilOzeti ozet={m.ozet} personel={m.cokOrtakli} veriZamani={m.veriZamani} />
      ) : null}
      {govde}
    </section>
  );
}
