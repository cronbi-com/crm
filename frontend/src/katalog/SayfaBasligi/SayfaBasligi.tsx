import { useRouter } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { aiOznitelikleri, type AiBaglami } from '@/katalog/ai';
import { KapsamCubugu } from '@/katalog/KapsamCubugu';
import { ASISTAN_VAR, useAsistanBaglami } from '@/uygulama/hooks/useAsistanBaglami';
import { useKabukBasligi } from '@/uygulama/hooks/useKabukBasligi';
import { useKapsam } from '@/uygulama/hooks/useKapsam';
import stiller from './SayfaBasligi.module.css';
import { tanim } from './tanim';

export interface SayfaBasligiOzellikleri {
  /** Ekranın adı. Ekranda tek `<h1>` olur. */
  baslik: string;
  /** Ekranın cevapladığı soru. Düz paragraf olarak yazılır. */
  aciklama?: string;
  /**
   * Ekranın kısa özeti. Başlıkla aynı satırda durur. Genelde yoğun `CevapBolumu` parçasıdır.
   * Özet varsa soru cümlesini yalnız ekran okuyucu okur: özet o sorunun cevabıdır.
   */
  ozet?: ReactNode;
  /** Başlığın üstündeki yuva. Örneğin geri bağlantısı. */
  ust?: ReactNode;
  /** Sayfanın ana eylemi. Geniş ekranda başlığın sağında, telefonda sorunun altında durur. */
  eylem?: ReactNode;
  /**
   * Kapsam çubuğu. Varsayılan olarak açıktır ve yönlendiriciden kurulur.
   * `false` verilirse çizilmez. Yönlendirici yoksa da çizilmez.
   */
  kapsam?: boolean;
  /** Ekranın gösterdiği ay adreste yoksa verilir. Kapsam çubuğu bu ayı yazar. */
  kapsamAyi?: string;
  /** Parçanın AI bağlamı: kayıt, konu, üretim ve izin verilen eylemler. */
  ai?: AiBaglami;
}

/**
 * Kapsam çubuğunu ekranın asistan bağlamına bağlar. Asistan aynı bağlamı görür.
 * Başlığı kendi kartında çizen ekranlar (örneğin telefondaki kayıt sayfası) bunu doğrudan kullanır.
 * Yalnız yönlendirici içinde çizilir.
 */
export function SayfaKapsami({ ay, yalnizYeni = false }: SayfaKapsamiOzellikleri) {
  return ASISTAN_VAR ? <AsistanKapsami ay={ay} yalnizYeni={yalnizYeni} /> : null;
}

interface SayfaKapsamiOzellikleri {
  ay?: string;
  /** Sayfanın üstünde açık olur: çubuk yalnız başlıkta ve kabukta yazmayan bir bilgi varsa çizilir. */
  yalnizYeni?: boolean;
}

function AsistanKapsami({ ay, yalnizYeni }: SayfaKapsamiOzellikleri) {
  const { parcalar, parcayiKaldir, ay: ekranAyi } = useAsistanBaglami({ ay });
  const kabukAyi = useKapsam().ay;
  /*
   * Ekranın adı başlıkta, seçili ay kabuğun ay kutusunda yazar. Çubuk bunları yinelemez.
   * Çubuk yalnız yeni bir şey söyleyince çizilir: seçili kayıt, süzgeç ya da kabuktan başka bir ay.
   */
  const yeniBilgi = parcalar.some(
    (parca) => parca.kaldirilabilir || (parca.tur === 'ay' && ekranAyi !== kabukAyi),
  );
  // Telefon kabuğunda yer azdır. Kapsam orada tek satırlık yoğun biçimde çizilir.
  const yogun = useKabukBasligi() !== null;
  if (yalnizYeni && !yeniBilgi) return null;
  return <KapsamCubugu parcalar={parcalar} kaldir={parcayiKaldir} yogun={yogun} />;
}

export function SayfaBasligi({
  baslik,
  aciklama,
  ozet,
  ust,
  eylem,
  kapsam = true,
  kapsamAyi,
  ai,
}: SayfaBasligiOzellikleri) {
  // Katalog örnekleri ve testler yönlendiricisiz çizilir. O zaman kapsam çubuğu çizilmez.
  const yonlendirici = useRouter({ warn: false }) as ReturnType<typeof useRouter> | undefined;
  /*
   * Telefon kabuğu ekran adını kendi yapışık satırında yazar. Aynı ad burada ikinci kez çizilmez.
   * `h1` sayfada kalır: ekran okuyucu onu okur ve başlıklar arasında gezinir.
   * Ad farklıysa (örneğin kaydın adı) başlık görünür kalır.
   */
  const kabukBasligi = useKabukBasligi();
  const yogun = kabukBasligi !== null;
  const adTekrari = yogun && kabukBasligi.trim() === baslik.trim();
  return (
    <header
      className={stiller.kok}
      data-yogun={yogun || undefined}
      {...aiOznitelikleri('sayfa-basligi', ai, tanim.ai.eylemler)}
    >
      {ust ? <div className={stiller.ust}>{ust}</div> : null}
      <div className={stiller.satir}>
        <div className={stiller.metin}>
          <h1 className={stiller.baslik} data-gorunmez={adTekrari || undefined}>
            {baslik}
          </h1>
          {aciklama ? (
            <p className={stiller.aciklama} data-gorunmez={ozet ? true : undefined}>
              {aciklama}
            </p>
          ) : null}
          {ozet ? <div className={stiller.ozet}>{ozet}</div> : null}
        </div>
        {eylem ? <div className={stiller.eylem}>{eylem}</div> : null}
      </div>
      {kapsam && yonlendirici ? <SayfaKapsami ay={kapsamAyi} yalnizYeni /> : null}
    </header>
  );
}
