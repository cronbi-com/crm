import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { BosDurum } from '@/katalog/BosDurum';
import { CevapBolumu } from '@/katalog/CevapBolumu';
import { HataDurumu } from '@/katalog/HataDurumu';
import { SayfaBasligi } from '@/katalog/SayfaBasligi';
import { UyariKutusu } from '@/katalog/UyariKutusu';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { ay, tarihGunu } from '@/uygulama/bicim';
import { DokumCumlesi } from './parcalar/DokumCumlesi';
import { OdemeBlogu } from './parcalar/OdemeBlogu';
import { YapilanOdemeler } from './parcalar/YapilanOdemeler';
import { odemeAi } from './parcalar/ai';
import { useOdemeler, type OdemelerModeli } from './useOdemeler';
import stiller from './Odemeler.module.css';

function Cevap({ cevap }: { cevap: OdemelerModeli['cevap'] }) {
  const { t } = useTranslation();
  switch (cevap.tur) {
    case 'siradaki':
      return (
        <CevapBolumu>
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

function Icerik({ m }: { m: OdemelerModeli }) {
  const { t } = useTranslation();
  if (m.yukleniyor) return <YukleniyorDurumu metin={t('odemeler:yukleniyor')} />;
  if (m.hata !== null) {
    return (
      <HataDurumu baslik={t('odemeler:hata.baslik')} aciklama={m.hata} tekrarDene={m.yenidenDene} />
    );
  }
  if (m.bos) {
    return (
      <>
        <Cevap cevap={m.cevap} />
        <BosDurum baslik={t('odemeler:bos.baslik')} aciklama={t('odemeler:bos.aciklama')} />
      </>
    );
  }
  const belgeBekleyen = m.belgeEksik ? m.bekleyenler[0] : undefined;
  const stopajBilgisi = <BilgiKutusu>{t('odemeler:stopajBilgi')}</BilgiKutusu>;
  return (
    <>
      <Cevap cevap={m.cevap} />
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
      {m.bekleyenler.length > 0 ? (
        <section className={stiller.bolum} aria-labelledby="bekleyen-odemeler-basligi">
          <h2 id="bekleyen-odemeler-basligi" className={stiller.baslik}>
            {t('odemeler:bekleyen.baslik')}
          </h2>
          {stopajBilgisi}
          {m.bekleyenler.map((odeme) => (
            <OdemeBlogu
              key={odeme.no}
              odeme={odeme}
              personel={m.cokOrtakli}
              ai={odemeAi(t, odeme, m.cokOrtakli)}
            />
          ))}
        </section>
      ) : (
        stopajBilgisi
      )}
      <YapilanOdemeler
        satirlar={m.gorunenYapilanlar}
        toplam={m.yapilanlar.length}
        cokOrtakli={m.cokOrtakli}
        dahaFazlaVar={m.dahaFazlaVar}
        dahaFazlaGoster={m.dahaFazlaGoster}
      />
    </>
  );
}

/** Ödemelerim: hangi ödeme yapıldı, hangisi bekliyor? */
export default function OdemelerSayfasi({ adresKimligi }: { adresKimligi: string }) {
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
