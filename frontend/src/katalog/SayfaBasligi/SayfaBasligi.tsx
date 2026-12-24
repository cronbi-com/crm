import { useRouter } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { aiOznitelikleri, type AiBaglami } from '@/katalog/ai';
import { KapsamCubugu } from '@/katalog/KapsamCubugu';
import { ASISTAN_VAR, useAsistanBaglami } from '@/uygulama/hooks/useAsistanBaglami';
import { useKabukBasligi } from '@/uygulama/hooks/useKabukBasligi';
import stiller from './SayfaBasligi.module.css';
import { tanim } from './tanim';

export interface SayfaBasligiOzellikleri {
  /** Ekranın adı. Ekranda tek `<h1>` olur. */
  baslik: string;
  /** Ekranın cevapladığı soru. Düz paragraf olarak yazılır. */
  aciklama?: string;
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
export function SayfaKapsami({ ay }: { ay?: string }) {
  return ASISTAN_VAR ? <AsistanKapsami ay={ay} /> : null;
}

function AsistanKapsami({ ay }: { ay?: string }) {
  const { parcalar, parcayiKaldir } = useAsistanBaglami({ ay });
  // Telefon kabuğunda yer azdır. Kapsam orada tek satırlık yoğun biçimde çizilir.
  const yogun = useKabukBasligi() !== null;
  return <KapsamCubugu parcalar={parcalar} kaldir={parcayiKaldir} yogun={yogun} />;
}

export function SayfaBasligi({
  baslik,
  aciklama,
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
      data-eylemli={eylem ? '' : undefined}
      {...aiOznitelikleri('sayfa-basligi', ai, tanim.ai.eylemler)}
    >
      {ust ? <div className={stiller.ust}>{ust}</div> : null}
      <h1 className={stiller.baslik} data-gorunmez={adTekrari || undefined}>
        {baslik}
      </h1>
      {aciklama ? <p className={stiller.aciklama}>{aciklama}</p> : null}
      {kapsam && yonlendirici ? <SayfaKapsami ay={kapsamAyi} /> : null}
      {eylem ? <div className={stiller.eylem}>{eylem}</div> : null}
    </header>
  );
}
