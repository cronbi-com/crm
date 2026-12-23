import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { useAdresBasligi } from '@/uygulama/hooks/useAdresBasligi';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { BosDurum } from '@/katalog/BosDurum';
import { CevapBolumu } from '@/katalog/CevapBolumu';
import { HataDurumu } from '@/katalog/HataDurumu';
import { SayfaBasligi, SayfaKapsami } from '@/katalog/SayfaBasligi';
import { SekmeGrubu } from '@/katalog/SekmeGrubu';
import { TutarCumlesi } from '@/katalog/TutarCumlesi';
import { UretimEtiketi } from '@/katalog/UretimEtiketi';
import { UyariKutusu } from '@/katalog/UyariKutusu';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { ay, tarihGunu } from '@/uygulama/bicim';
import { DokumCumlesi } from './parcalar/DokumCumlesi';
import { OdemeListesi } from './parcalar/OdemeListesi';
import { ayTalepleriAi, kaynakAi, odemeAi, VERI_URETIMI, yalnizBaglam } from './parcalar/ai';
import {
  listeOku,
  useOdemeler,
  type OdemeListesi as Liste,
  type OdemelerModeli,
} from './useOdemeler';
import stiller from './Odemeler.module.css';

/** TutarCumlesi kalıbındaki tutar yeri. Çeviri bu yeri olduğu gibi bırakır. */
const TUTAR = { tutar: '{{tutar}}' };

/**
 * Sayfanın özeti. Başlığı ekranın sorusudur. Cevap sorunun hemen altındadır.
 * Ortak sıradaki ödemesini görür.
 * Yönetim ekibi bekleyen ödeme sayısını, toplamı ve sıradaki ödeme gününü görür.
 * Bütün sayılar sunucudan gelir.
 *
 * AI düğmesi başlığın sağındadır ve bölümün kaydını açar:
 * - Ortakta kayıt sıradaki ödemedir. Açıklama, soru ve rapor açıktır.
 * - Yönetim ekibinde kayıt sıradaki ödemenin ayının talepleridir. Soru ve rapor açıktır.
 *   Açıklama kapalıdır ve nedeni çubukta yazar.
 * - Bekleyen ödeme yoksa kayıt da yoktur. O zaman düğme çizilmez.
 */
function Cevap({ m, soru }: { m: OdemelerModeli; soru: string }) {
  const { t } = useTranslation();
  const baslik = soru;
  const { cevap, bekleyenOzeti } = m;
  switch (cevap.tur) {
    case 'siradaki': {
      const ai = m.siradaki
        ? odemeAi(t, m.siradaki, false, { veriZamani: m.veriZamani })
        : undefined;
      return (
        <CevapBolumu baslik={baslik} ai={ai}>
          <p>{t('odemeler:cevap.siradaki', { tarih: tarihGunu(cevap.tarih) })}</p>
          <p>
            <DokumCumlesi
              satir={cevap.satir}
              personel={false}
              ai={ai ? yalnizBaglam(ai) : undefined}
            />
          </p>
          {bekleyenOzeti && bekleyenOzeti.sayi > 1 ? (
            <p>{t('odemeler:cevap.bekleyenSayisi', { sayi: bekleyenOzeti.sayi })}</p>
          ) : null}
        </CevapBolumu>
      );
    }
    case 'bekleyenYok':
      return (
        <CevapBolumu baslik={baslik} ai={kaynakAi(m.veriZamani)}>
          <p>{t('odemeler:cevap.bekleyenYok')}</p>
          <p>{t('odemeler:cevap.bekleyenYokAciklama')}</p>
        </CevapBolumu>
      );
    case 'personel': {
      const ai =
        bekleyenOzeti?.siradakiAy != null
          ? ayTalepleriAi(t, bekleyenOzeti.siradakiAy, m.veriZamani)
          : kaynakAi(m.veriZamani);
      return (
        <CevapBolumu baslik={baslik} ai={ai}>
          <p>{t('odemeler:cevap.personel', { sayi: cevap.sayi })}</p>
          {bekleyenOzeti && bekleyenOzeti.sayi > 0 ? (
            <>
              <p>
                <TutarCumlesi
                  deger={bekleyenOzeti.toplam}
                  kalip={t('odemeler:cevap.personelToplam', TUTAR)}
                  ai={yalnizBaglam(ai)}
                />
              </p>
              {bekleyenOzeti.siradakiGun ? (
                <p>
                  {t('odemeler:cevap.personelGun', {
                    tarih: tarihGunu(bekleyenOzeti.siradakiGun),
                  })}
                </p>
              ) : null}
            </>
          ) : (
            <p>{t('odemeler:cevap.personelAciklama')}</p>
          )}
        </CevapBolumu>
      );
    }
  }
}

function Icerik({
  m,
  soru,
  listeSec,
}: {
  m: OdemelerModeli;
  soru: string;
  listeSec: (liste: Liste) => void;
}) {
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
        <Cevap m={m} soru={soru} />
        <BosDurum baslik={t('odemeler:bos.baslik')} aciklama={t('odemeler:bos.aciklama')} />
      </>
    );
  }
  const { bekleyen, yapilan } = m.sayilar;
  // Kaydı olmayan parçalar yalnız verinin kaynağını ve zamanını taşır.
  const kaynak = kaynakAi(m.veriZamani);
  return (
    <>
      <Cevap m={m} soru={soru} />
      {m.belgeBekleyenAy !== null ? (
        <UyariKutusu baslik={t('odemeler:belge.baslik')} ai={kaynak}>
          <p className={stiller.paragraf}>
            {t('odemeler:belge.metin', { ay: ay(m.belgeBekleyenAy) })}
          </p>
          <p className={stiller.paragraf}>{t('odemeler:belge.sonuc')}</p>
          <Link to="/belgeler" className={stiller.baglanti}>
            {t('odemeler:belge.baglanti')}
          </Link>
        </UyariKutusu>
      ) : null}
      <div className={stiller.liste}>
        <SekmeGrubu<Liste>
          blok
          aria-label={t('odemeler:liste.secim')}
          value={m.liste}
          onChange={listeSec}
          ai={kaynak}
          options={[
            {
              value: 'bekleyen',
              label:
                bekleyen === null
                  ? t('odemeler:liste.bekleyen')
                  : t('odemeler:liste.bekleyenSayili', { sayi: bekleyen }),
            },
            {
              value: 'yapilan',
              label:
                yapilan === null
                  ? t('odemeler:liste.yapilan')
                  : t('odemeler:liste.yapilanSayili', { sayi: yapilan }),
            },
          ]}
        />
        <OdemeListesi key={m.liste} m={m} />
        {/* Kaynak etiketi: sayıları kim üretti ve veri hangi ana ait. Yapay zekâ tutar üretmez. */}
        <UretimEtiketi uretim={VERI_URETIMI} veriZamani={m.veriZamani} />
      </div>
      {m.cokOrtakli ? (
        <BilgiKutusu>
          <p className={stiller.paragraf}>{t('odemeler:personel.bilgi')}</p>
          <p className={stiller.paragraf}>{t('odemeler:personel.yonetim')}</p>
          <Link to="/yonetim/odemeler" className={stiller.baglanti}>
            {t('odemeler:personel.baglanti')}
          </Link>
        </BilgiKutusu>
      ) : null}
      <BilgiKutusu>{t('odemeler:stopajBilgi')}</BilgiKutusu>
    </>
  );
}

/**
 * Ödemelerim: hangi ödeme yapıldı, hangisi bekliyor?
 * Tek sütunlu tek görünümdür. Telefonda da masaüstünde de bu dosya yüklenir.
 * Üstte ekranın adı, hemen altında özet durur. Böylece 320 x 480 ekranda cevabın başı görünür.
 * Ekranın sorusu özetin başlığıdır. Soru ayrı paragraf olarak ikinci kez yazılmaz.
 * Özet yükleme ve hata durumunda çizilmez. O zaman soru ekranın adının altında yazar.
 * Sonra "Bekleyen" ve "Yapılan" seçimi ve seçili liste gelir.
 * Seçim adreste `liste` olarak durur. Böylece bağlantı aynı listeyi açar.
 * Asistanın kapsam çubuğu sayfanın sonundadır. Çubuk asistanın bu ekranda neyi gördüğünü yazar.
 */
export default function OdemelerSayfasi({ adresKimligi }: { adresKimligi: string }) {
  const navigate = useNavigate();
  const arama = useSearch({ strict: false }) as Record<string, unknown>;
  const m = useOdemeler(listeOku(arama));
  const { baslik, soru } = useAdresBasligi(adresKimligi);
  const ozetVar = !m.yukleniyor && m.hata === null;
  const listeSec = (liste: Liste) => {
    const search: Record<string, string> = liste === 'bekleyen' ? {} : { liste };
    void navigate({ to: '.', search, replace: true });
  };
  return (
    <div className={stiller.sayfa}>
      <SayfaBasligi baslik={baslik} aciklama={ozetVar ? undefined : soru} kapsam={false} />
      <Icerik m={m} soru={soru} listeSec={listeSec} />
      <SayfaKapsami />
    </div>
  );
}
