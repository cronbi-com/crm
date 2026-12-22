import { Sources } from '@ant-design/x';
import { Link, useRouter } from '@tanstack/react-router';
import { aiOznitelikleri, type AiBaglami } from '@/katalog/ai';
import { tanim } from './tanim';
import stiller from './KaynakListesi.module.css';

export interface KaynakOgesi {
  baslik: string;
  /** Uygulama içi yol. Örneğin `/hakedis/2026-11`. Başka siteye giden adres atılır. */
  adres: string;
}

export interface KaynakListesiOzellikleri {
  kaynaklar: readonly KaynakOgesi[];
  /** Listenin başlığı. Örneğin "Kaynaklar (2)". */
  baslik: string;
  /** Başlığın altındaki kısa cümle. */
  aciklama?: string;
  /** Parçanın AI bağlamı. */
  ai?: AiBaglami;
}

/** Uygulama içi yol mu? `//` ya da ters bölü ile başlayan adres başka siteye gidebilir. */
const IC_YOL = /^\/(?![/\\])[^\s\\]*$/;

export function icKaynakMi(adres: string): boolean {
  return IC_YOL.test(adres);
}

/** "/yonetim/odemeler?ay=2026-10" adresini yol ve arama değerlerine ayırır. */
function adresiAyir(adres: string): { yol: string; arama: Record<string, string> } {
  const [yol = '/', sorgu = ''] = adres.split('?');
  return { yol, arama: Object.fromEntries(new URLSearchParams(sorgu)) };
}

/**
 * Ana kaynak listesi. Bir cevabın ya da açıklamanın dayandığı kayıtları gösterir.
 * Ant Design X `Sources` üzerine kuruludur. Liste hep açıktır.
 * Başlık kapatma düğmesi değildir. Çünkü X başlığı klavyeyle açılmaz.
 * Bağlantılar uygulama içi yoldur. Sayfa yenilenmez. Başka siteye giden kaynak atılır.
 */
export function KaynakListesi({ kaynaklar, baslik, aciklama, ai }: KaynakListesiOzellikleri) {
  // Yönlendirici yoksa (örneğin katalog örneğinde) düz bağlantı çizilir.
  const yonlendirici = useRouter({ warn: false }) as ReturnType<typeof useRouter> | undefined;
  const gecerli = kaynaklar.filter((k) => icKaynakMi(k.adres));
  if (gecerli.length === 0) return null;
  return (
    <Sources
      title={baslik}
      expanded
      rootClassName={stiller.kok}
      classNames={{ title: stiller.baslik }}
      {...aiOznitelikleri('kaynak-listesi', ai, tanim.ai.eylemler)}
    >
      {aciklama ? <p className={stiller.aciklama}>{aciklama}</p> : null}
      <ul className={stiller.liste}>
        {gecerli.map((k) => {
          const { yol, arama } = adresiAyir(k.adres);
          return (
            <li key={k.adres}>
              {yonlendirici ? (
                <Link to={yol} search={arama} className={stiller.baglanti}>
                  {k.baslik}
                </Link>
              ) : (
                <a href={k.adres} className={stiller.baglanti}>
                  {k.baslik}
                </a>
              )}
            </li>
          );
        })}
      </ul>
    </Sources>
  );
}
