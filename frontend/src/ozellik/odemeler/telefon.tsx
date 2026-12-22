import { Link } from '@tanstack/react-router';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import type { AiBaglami } from '@/katalog/ai';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { BosDurum } from '@/katalog/BosDurum';
import { CevapBolumu } from '@/katalog/CevapBolumu';
import { HataDurumu } from '@/katalog/HataDurumu';
import { SayfaBasligi } from '@/katalog/SayfaBasligi';
import { UyariKutusu } from '@/katalog/UyariKutusu';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { ay, tarihGunu } from '@/uygulama/bicim';
import { DokumCumlesi } from './parcalar/DokumCumlesi';
import { BekleyenKarti } from './telefon/BekleyenKarti';
import { OdemeZamanCizelgesi } from './telefon/OdemeZamanCizelgesi';
import { YilOzeti } from './parcalar/YilOzeti';
import { odemeAi } from './parcalar/ai';
import { useOdemeler, type OdemelerModeli } from './useOdemeler';
import stiller from './telefon/telefon.module.css';

function Cevap({
  cevap,
  ai,
}: {
  cevap: OdemelerModeli['cevap'];
  /** Sıradaki ödemenin AI bağlamı. Bölümün AI düğmesi bu ödemenin eylemlerini açar. */
  ai?: AiBaglami;
}) {
  const { t } = useTranslation();
  switch (cevap.tur) {
    case 'siradaki':
      return (
        <CevapBolumu ai={ai}>
          <p>{t('odemeler:cevap.siradaki', { tarih: tarihGunu(cevap.tarih) })}</p>
          <p>
            <DokumCumlesi satir={cevap.satir} personel={false} />
          </p>
        </CevapBolumu>
      );
    case 'bekleyenYok':
      return (
        <CevapBolumu>
          <p>{t('odemeler:cevap.bekleyenYok')}</p>
          <p>{t('odemeler:cevap.bekleyenYokAciklama')}</p>
        </CevapBolumu>
      );
    case 'personel':
      return (
        <CevapBolumu>
          <p>{t('odemeler:cevap.personel', { sayi: cevap.sayi })}</p>
          <p>{t('odemeler:cevap.personelAciklama')}</p>
        </CevapBolumu>
      );
  }
}

function Bekleyenler({ m }: { m: OdemelerModeli }) {
  const { t } = useTranslation();
  const baslikKimligi = useId();
  return (
    <section className={stiller.bolum} aria-labelledby={baslikKimligi} data-bolum="bekleyen">
      <h2 id={baslikKimligi} className={stiller.bolumBasligi}>
        {t('odemeler:bekleyen.baslik')}
      </h2>
      <BilgiKutusu>{t('odemeler:stopajBilgi')}</BilgiKutusu>
      {m.bekleyenler.map((odeme) => (
        <BekleyenKarti
          key={odeme.no}
          odeme={odeme}
          personel={m.cokOrtakli}
          ai={odemeAi(t, odeme, m.cokOrtakli)}
        />
      ))}
    </section>
  );
}

function Icerik({ m }: { m: OdemelerModeli }) {
  const { t } = useTranslation();
  const siradakiAi = m.siradaki ? odemeAi(t, m.siradaki, false) : undefined;
  if (m.yukleniyor) return <YukleniyorDurumu metin={t('odemeler:yukleniyor')} />;
  if (m.hata !== null) {
    return (
      <HataDurumu baslik={t('odemeler:hata.baslik')} aciklama={m.hata} tekrarDene={m.yenidenDene} />
    );
  }
  if (m.bos) {
    return (
      <>
        <Cevap cevap={m.cevap} ai={siradakiAi} />
        <BosDurum baslik={t('odemeler:bos.baslik')} aciklama={t('odemeler:bos.aciklama')} />
      </>
    );
  }
  const belgeBekleyen = m.belgeEksik ? m.bekleyenler[0] : undefined;
  return (
    <>
      <Cevap cevap={m.cevap} ai={siradakiAi} />
      {m.ozet ? <YilOzeti ozet={m.ozet} personel={m.cokOrtakli} /> : null}
      {m.cokOrtakli ? (
        <BilgiKutusu>
          <p className={stiller.paragraf}>{t('odemeler:personel.bilgi')}</p>
          <p className={stiller.paragraf}>{t('odemeler:personel.yonetim')}</p>
          <Link to="/yonetim/odemeler" className={stiller.baglanti}>
            {t('odemeler:personel.baglanti')}
          </Link>
        </BilgiKutusu>
      ) : null}
      {belgeBekleyen ? (
        <UyariKutusu baslik={t('odemeler:belge.baslik')}>
          <p className={stiller.paragraf}>
            {t('odemeler:belge.metin', { ay: ay(belgeBekleyen.ay) })}
          </p>
          <p className={stiller.paragraf}>{t('odemeler:belge.sonuc')}</p>
          <Link to="/belgeler" className={stiller.baglanti}>
            {t('odemeler:belge.baglanti')}
          </Link>
        </UyariKutusu>
      ) : null}
      {m.bekleyenler.length > 0 ? <Bekleyenler m={m} /> : null}
      <OdemeZamanCizelgesi
        aylar={m.gorunenAylar}
        toplam={m.yapilanlar.length}
        gorunen={m.gorunenYapilanlar.length}
        personel={m.cokOrtakli}
        dahaFazlaVar={m.dahaFazlaVar}
        dahaFazlaGoster={m.dahaFazlaGoster}
      />
    </>
  );
}

/**
 * Ödemelerim, telefon görünümü. Yalnız telefon kabuğunda yüklenir.
 * Sıradaki ödeme, yıl özeti, bekleyen kartlar ve aylara bölünmüş zaman çizelgesi.
 */
export default function OdemelerTelefon({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  const m = useOdemeler();
  return (
    <div className={stiller.sayfa}>
      <SayfaBasligi
        baslik={t(`odemeler:rotalar.${adresKimligi}.baslik`)}
        aciklama={t(`odemeler:rotalar.${adresKimligi}.soru`)}
      />
      <Icerik m={m} />
    </div>
  );
}
