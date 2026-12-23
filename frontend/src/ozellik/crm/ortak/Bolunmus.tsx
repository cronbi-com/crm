import { Link, useSearch } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { useParcali } from '@/uygulama/hooks/useParcali';
import { useYerlesim } from '@/uygulama/hooks/useYerlesim';
import stiller from './crm.module.css';
import { DahaFazla } from './DahaFazla';
import { gecerliKodMu } from './model';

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
  metinler: { liste: string; ayrinti: string; telefon: string; secin: string };
}

/**
 * "Liste ve ayrıntı" görünümü. Geniş ekranda liste solda, seçili kayıt sağda durur.
 * Seçili kayıt adreste durur. Böylece adres paylaşılır ve geri tuşu önceki seçimi getirir.
 * Telefonda iki bölme sığmaz. Orada liste görünür ve kayda dokununca ayrıntı sayfası açılır.
 */
export function Bolunmus({
  adres,
  ogeler,
  ayrinti,
  telefonListesi,
  metinler,
}: BolunmusOzellikleri) {
  const yerlesim = useYerlesim();
  const parcali = useParcali(ogeler);
  const arama: Record<string, unknown> = useSearch({ strict: false });

  if (yerlesim === 'telefon') {
    return (
      <div className={stiller.bolum}>
        <p className={stiller.ikincilCumle}>{metinler.telefon}</p>
        {telefonListesi}
      </div>
    );
  }

  const istenen = typeof arama.secili === 'string' ? arama.secili : '';
  const secili =
    gecerliKodMu(istenen) && ogeler.some((oge) => oge.kod === istenen)
      ? istenen
      : (ogeler[0]?.kod ?? '');

  return (
    <div className={stiller.bolunmus}>
      <nav aria-label={metinler.liste} className={stiller.bolunmusListe}>
        <ul className={stiller.secimListesi}>
          {parcali.gorunen.map((oge) => (
            <li key={oge.kod}>
              <Link
                to={adres}
                // Öteki süzgeçler adreste kalır. Yalnız seçim değişir.
                search={(onceki: Record<string, unknown>) => ({
                  ...onceki,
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
        <DahaFazla parcali={parcali} />
      </nav>
      <section aria-label={metinler.ayrinti} className={stiller.bolunmusAyrinti}>
        {secili ? ayrinti(secili) : <p className={stiller.ikincilCumle}>{metinler.secin}</p>}
      </section>
    </div>
  );
}
