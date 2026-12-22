import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { BosDurum } from '@/katalog/BosDurum';
import { CevapBolumu } from '@/katalog/CevapBolumu';
import { HataDurumu } from '@/katalog/HataDurumu';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { MarkaliSecim } from '@/katalog/MarkaliSecim';
import { SayfaBasligi } from '@/katalog/SayfaBasligi';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { MusteriSatiri } from './parcalar/MusteriSatiri';
import type { MusterilerGorunumu, SecimDegeri } from './useMusteriler';
import stiller from './Musteriler.module.css';

export interface MusterilerOzellikleri {
  baslik: string;
  soru: string;
  gorunum: MusterilerGorunumu;
}

/** Yalnız çizer. Cümleler görünüm modelinden hazır gelir. */
export function Musteriler({ baslik, soru, gorunum }: MusterilerOzellikleri) {
  const { t } = useTranslation();
  const listeRef = useRef<HTMLUListElement>(null);
  const { yeniIlkSira } = gorunum;

  // "Daha fazla" basılınca odak yeni açılan ilk müşteriye taşınır.
  useEffect(() => {
    if (yeniIlkSira === null) return;
    const satir = listeRef.current?.children.item(yeniIlkSira);
    satir?.querySelector<HTMLElement>('h2')?.focus();
  }, [yeniIlkSira]);

  let govde;
  if (gorunum.yukleniyor) {
    govde = <YukleniyorDurumu metin={t('musteriler:durum.yukleniyor')} />;
  } else if (gorunum.yetkiYok) {
    govde = <BilgiKutusu>{t('musteriler:durum.yetkiYok')}</BilgiKutusu>;
  } else if (gorunum.hata) {
    govde = (
      <HataDurumu baslik={t('musteriler:durum.hataBaslik')} tekrarDene={gorunum.tekrarDene} />
    );
  } else if (gorunum.bos) {
    const { bos } = gorunum;
    govde = (
      <BosDurum
        baslik={bos.baslik}
        aciklama={bos.aciklama}
        eylem={
          bos.hepsiniGoster ? (
            <IkincilDugme onClick={() => gorunum.durumSec('hepsi')}>
              {bos.hepsiniGoster}
            </IkincilDugme>
          ) : undefined
        }
      />
    );
  } else {
    govde = (
      <>
        <ul ref={listeRef} className={stiller.liste} aria-label={t('musteriler:liste.baslik')}>
          {gorunum.satirlar.map((satir) => (
            <MusteriSatiri key={satir.kod} satir={satir} />
          ))}
        </ul>
        {gorunum.dahaFazlaVar ? (
          <div className={stiller.sayfa}>
            <p className={stiller.sayfaMetni}>{gorunum.sayfaMetni}</p>
            <IkincilDugme onClick={gorunum.dahaFazlaGoster}>
              {t('musteriler:liste.dahaFazla')}
            </IkincilDugme>
          </div>
        ) : null}
      </>
    );
  }

  return (
    <div className={stiller.kok}>
      <SayfaBasligi baslik={baslik} aciklama={soru} />
      {gorunum.ozet.length > 0 ? (
        <CevapBolumu baslik={gorunum.ozetBasligi}>
          {gorunum.ozet.map((cumle) => (
            <p key={cumle}>{cumle}</p>
          ))}
        </CevapBolumu>
      ) : null}
      {gorunum.yetkiYok || gorunum.hata ? null : (
        <div className={stiller.suzgec}>
          <MarkaliSecim
            etiket={t('musteriler:secim.etiket')}
            value={gorunum.secimDegeri}
            options={gorunum.secenekler}
            onChange={(deger) => gorunum.durumSec(deger as SecimDegeri)}
          />
        </div>
      )}
      {govde}
      {gorunum.satirlar.length > 0 ? (
        <BilgiKutusu baslik={t('musteriler:bilgi.baslik')}>
          <p className={stiller.bilgi}>{t('musteriler:bilgi.kapatan')}</p>
          <p className={stiller.bilgi}>{t('musteriler:bilgi.tanistirma')}</p>
          <p className={stiller.bilgi}>{t('musteriler:bilgi.takip')}</p>
          <p className={stiller.bilgi}>{t('musteriler:bilgi.odeme')}</p>
        </BilgiKutusu>
      ) : null}
    </div>
  );
}
