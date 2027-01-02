/**
 * İstisna durumda bakılan kaynaklar. Her kaynak bir satırdır ve satır kapalıyken içini söyler:
 * simge, başlık, gerçek veriden bir cümle, sayı ve varsa dikkat etiketi. Kişi açmadan ne bulacağını bilir.
 * Birden çok satır açık kalabilir. Satırın tamamı düğmedir.
 */
import { useLocation } from '@tanstack/react-router';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Acilir } from '@/katalog/Gecis';
import { CaretDownIcon, type Simge } from '@/tasarim/simge';
import { sayi as sayiYaz } from '@/uygulama/bicim';
import crm from '../crm.module.css';
import { BaslikYazildi } from '../parcalar';
import { satiriGoster } from '../Sayfali';
import stiller from './KaynakAkordeonu.module.css';

export interface Kaynak {
  kod: string;
  simge: Simge;
  baslik: string;
  /** Satırın içini anlatan cümle. Gerçek veriden kurulur. Boş kaynakta ne yapılabileceğini söyler. */
  ozet: string;
  /** İçindeki kayıt sayısı. Sayılmayan kaynakta verilmez. */
  sayi?: number;
  /** Dikkat isteyen kaynağın yazılı etiketi. Örneğin "Gecikti". */
  dikkat?: string | null;
  icerik: ReactNode;
}

/**
 * Açık satırlar, adrese göre. Ekran telefon düzeninden masaüstüne geçince sayfa yeniden kurulur.
 * Kişinin açtığı satır o zaman kapanmaz.
 */
const acikSatirlar = new WeakMap<object, readonly string[]>();

/** Bir kaynağı dışarıdan açma isteği. `sira` her istekte artar. */
export interface KaynakIstegi {
  kod: string;
  sira: number;
}

function KaynakSatiri({
  kaynak,
  acik,
  degistir,
}: {
  kaynak: Kaynak;
  acik: boolean;
  degistir: () => void;
}) {
  const { t } = useTranslation();
  const kimlik = useId();
  const { simge: KaynakSimgesi, sayi, dikkat } = kaynak;
  const bos = sayi === 0;
  return (
    <li className={stiller.satir} data-kaynak={kaynak.kod} data-bos={bos || undefined}>
      <h3 className={stiller.baslik}>
        <button
          type="button"
          className={stiller.dugme}
          aria-expanded={acik}
          aria-controls={`${kimlik}-icerik`}
          onClick={degistir}
        >
          <span className={stiller.simge} aria-hidden="true">
            <KaynakSimgesi size="1.5em" />
          </span>
          <span className={stiller.yazi}>
            <span className={stiller.ad}>
              {kaynak.baslik}
              {sayi ? (
                <>
                  {' '}
                  <span className={stiller.sayi}>
                    {sayiYaz(sayi)}
                    <span className={crm.gizli}> {t('crm:akis.kayit')}</span>
                  </span>
                </>
              ) : null}
              {dikkat ? (
                <>
                  {' '}
                  <span className={stiller.dikkat}>{dikkat}</span>
                </>
              ) : null}
            </span>
            <span className={stiller.ozet}> {kaynak.ozet}</span>
          </span>
          <span className={stiller.ok} data-acik={acik || undefined} aria-hidden="true">
            <CaretDownIcon size="1.25em" weight="bold" />
          </span>
        </button>
      </h3>
      <div id={`${kimlik}-icerik`}>
        <Acilir acik={acik} className={stiller.icerik}>
          <BaslikYazildi value>{kaynak.icerik}</BaslikYazildi>
        </Acilir>
      </div>
    </li>
  );
}

export function KaynakAkordeonu({
  baslik,
  aciklama,
  kaynaklar,
  istek = null,
  acikBaslar = null,
}: {
  baslik: string;
  aciklama?: string;
  kaynaklar: readonly Kaynak[];
  istek?: KaynakIstegi | null;
  /** İlk açılışta açık duran kaynak. Adres o kaynağın içindeki bir yeri gösteriyorsa verilir. */
  acikBaslar?: string | null;
}) {
  const kimlik = useId();
  const liste = useRef<HTMLUListElement>(null);
  const konum = useLocation();
  const [acik, setAcik] = useState<readonly string[]>(
    () => acikSatirlar.get(konum) ?? (acikBaslar ? [acikBaslar] : []),
  );
  useEffect(() => {
    acikSatirlar.set(konum, acik);
  }, [konum, acik]);
  const [karsilanan, setKarsilanan] = useState(0);
  if (istek && istek.sira !== karsilanan) {
    setKarsilanan(istek.sira);
    if (!acik.includes(istek.kod)) setAcik([...acik, istek.kod]);
  }
  // Kaynağı başka bir düğme açtı. Kişi açılan satıra götürülür.
  useEffect(() => {
    if (!istek) return;
    const satir = liste.current?.querySelector<HTMLElement>(`[data-kaynak="${istek.kod}"]`);
    satir?.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
    if (satir) satiriGoster(satir);
  }, [istek]);

  if (kaynaklar.length === 0) return null;
  return (
    <section className={stiller.akordeon} aria-labelledby={kimlik}>
      <div className={stiller.giris}>
        <h2 id={kimlik} className={stiller.girisBasligi}>
          {baslik}
        </h2>
        {aciklama ? <p className={crm.ikincilCumle}>{aciklama}</p> : null}
      </div>
      <ul ref={liste} className={stiller.liste}>
        {kaynaklar.map((kaynak) => (
          <KaynakSatiri
            key={kaynak.kod}
            kaynak={kaynak}
            acik={acik.includes(kaynak.kod)}
            degistir={() =>
              setAcik((onceki) =>
                onceki.includes(kaynak.kod)
                  ? onceki.filter((kod) => kod !== kaynak.kod)
                  : [...onceki, kaynak.kod],
              )
            }
          />
        ))}
      </ul>
    </section>
  );
}
