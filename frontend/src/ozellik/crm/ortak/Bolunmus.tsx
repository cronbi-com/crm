import { Link, useSearch } from '@tanstack/react-router';
import { useRef, type ReactNode } from 'react';
import { Gecis } from '@/katalog/Gecis';
import { useYerlesim } from '@/uygulama/hooks/useYerlesim';
import { akissiz } from './adimli/akisSorgusu';
import stiller from './crm.module.css';
import { gecerliKodMu } from './model';
import { DahaFazla } from './Sayfali';
import {
  SAYFA_BOYUTU,
  adresAnahtari,
  useSayfalama,
  type SayfalamaTuru,
  type UzakListe,
} from './useSayfalama';

export interface BolunmusOgesi {
  kod: string;
  ad: string;
  /** Adın altındaki kısa bilgi. Örneğin kurumun adı. */
  alt: string | null;
  /** Durumu gösteren etiket. */
  etiket?: ReactNode;
}

export interface BolunmusOzellikleri {
  /** Listenin adresi. Seçim bu adresin sorgusuna yazılır. */
  adres: string;
  ogeler: readonly BolunmusOgesi[];
  /** Seçili kaydın ayrıntısını çizer. */
  ayrinti: (kod: string) => ReactNode;
  /** Telefonda gösterilen kart listesi. */
  telefonListesi: ReactNode;
  /** Listedeki kaydın türü. Sayaç cümlesi bu türle kurulur. */
  tur: SayfalamaTuru;
  /** Kayıtların geri kalanı sunucudaysa verilir. O zaman seçili kayıt listede olmasa da açılır. */
  uzak?: UzakListe;
  /** Yarım işi olan kaydın kodu. Liste değişse de ayrıntısı ekranda kalır (`yarimIs.ts`). */
  tutulan?: string | null;
  /** Liste yükleniyorsa, boşsa ya da gelmediyse listenin yerinde bu yazar. Ayrıntı yerinde kalır. */
  listeDurumu?: ReactNode;
  metinler: { liste: string; ayrinti: string; telefon: string; secin: string };
}

/**
 * "Liste ve ayrıntı" görünümü. Geniş ekranda liste solda, seçili kayıt sağda durur.
 * Seçili kayıt adreste durur. Böylece adres paylaşılır ve geri tuşu önceki seçimi getirir.
 * Telefonda iki bölme sığmaz. Orada liste görünür ve kayda dokununca ayrıntı sayfası açılır.
 * Başka kayıt seçilince ayrıntı ortak Gecis parçasıyla değişir. Eski kayıt hemen gider,
 * yeni kayıt kısa bir girişle görünür. Yeni kayıt yüklenirken bölme eski boyunu tutar.
 * Liste önce ilk sayfasını çizer. Seçili kayıt ilk sayfada değilse liste o kayda kadar açılır.
 */
export function Bolunmus({
  adres,
  ogeler,
  ayrinti,
  telefonListesi,
  metinler,
  tur,
  uzak,
  tutulan = null,
  listeDurumu = null,
}: BolunmusOzellikleri) {
  const yerlesim = useYerlesim();
  const arama: Record<string, unknown> = useSearch({ strict: false });
  const liste = useRef<HTMLElement>(null);

  const istenen = typeof arama.secili === 'string' ? arama.secili : '';
  const secili =
    gecerliKodMu(istenen) && (uzak || ogeler.some((oge) => oge.kod === istenen))
      ? istenen
      : (tutulan ?? ogeler[0]?.kod ?? '');
  const sayfalama = useSayfalama({
    satirlar: ogeler,
    kodu: (oge) => oge.kod,
    boyut: SAYFA_BOYUTU.bolunmus,
    tur,
    anahtar: adresAnahtari(arama),
    secili,
    uzak,
  });

  if (yerlesim === 'telefon') {
    return (
      <div className={stiller.bolum}>
        <p className={stiller.ikincilCumle}>{metinler.telefon}</p>
        {telefonListesi}
      </div>
    );
  }

  return (
    <div className={stiller.bolunmus}>
      <nav ref={liste} aria-label={metinler.liste} className={stiller.bolunmusListe}>
        {listeDurumu ?? (
          <>
            <ul className={stiller.secimListesi}>
              {sayfalama.gorunen.map((oge) => (
                <li key={oge.kod}>
                  <Link
                    to={adres}
                    // Öteki süzgeçler adreste kalır. Yalnız seçim değişir. Başka kayıt ilk adımdan başlar.
                    search={(onceki: Record<string, unknown>) => ({
                      ...(oge.kod === secili ? onceki : akissiz(onceki)),
                      gorunum: 'bolunmus',
                      secili: oge.kod,
                    })}
                    className={stiller.secimOgesi}
                    // Seçim adresteyse yönlendirici bu bağlantıya aria-current="page" yazar. İkisi de geçerlidir.
                    aria-current={oge.kod === secili ? 'true' : undefined}
                    data-secili={oge.kod === secili ? 'evet' : undefined}
                    data-kod={oge.kod}
                  >
                    <span className={stiller.secimAdi}>{oge.ad}</span>
                    {oge.alt ? <span className={stiller.ikincilCumle}>{oge.alt}</span> : null}
                    {oge.etiket}
                  </Link>
                </li>
              ))}
            </ul>
            <DahaFazla sayfalama={sayfalama} kapsayici={liste} />
          </>
        )}
      </nav>
      <section aria-label={metinler.ayrinti} className={stiller.bolunmusAyrinti}>
        {secili ? (
          <Gecis anahtar={secili}>{ayrinti(secili)}</Gecis>
        ) : (
          <p className={stiller.ikincilCumle}>{metinler.secin}</p>
        )}
      </section>
    </div>
  );
}
