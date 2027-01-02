/**
 * Çok adımlı kayıt sayfasının iskeleti. Kayda bağlı değildir: aday kullanır, öteki kayıtlar da kullanabilir.
 * Üstte kaydın kimliği ve adım çubuğu durur. Altında yalnız açık adımın işi, yanında o işin bilgisi vardır.
 * Dar ekranda sıra şudur: kimlik, adımlar, iş, yan bilgi, kaynaklar. Klavye sırası da böyledir.
 */
import { useCallback, useId, useLayoutEffect, useRef, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Gecis } from '@/katalog/Gecis';
import { CheckIcon } from '@/tasarim/simge';
import { useCubukGerisi } from '../altCubuk/yuva';
import crm from '../crm.module.css';
import { KayitDurumu } from '../KayitDurumu';
import { satiriGoster } from '../Sayfali';
import stiller from './AdimliAkis.module.css';
import { useArdArdaDokunus } from './useArdArdaDokunus';

export interface AkisAdimi<A extends string = string> {
  kod: A;
  /** Çubuktaki kısa ad. */
  ad: string;
  /** Adımda ne yapıldığı ve kaydedilip kaydedilmediği. Örneğin "Açmadı, kaydedilmedi". */
  ozet?: string | null;
  /** Özet kendi başına okunuyorsa doğrudur. Dar ekranda önüne adımın adı yazılmaz. */
  ozetYeterli?: boolean;
  /** Adımın işi yapıldı mı? Yalnız seçilen ama kaydedilmeyen iş bitmiş sayılmaz. */
  bitti?: boolean;
}

function AdimCubugu<A extends string>({
  etiket,
  adimlar,
  simdiki,
  git,
}: {
  etiket: string;
  adimlar: readonly AkisAdimi<A>[];
  simdiki: A;
  git: (adim: A) => void;
}) {
  const { t } = useTranslation();
  const yapilan = adimlar.flatMap((adim) =>
    adim.ozet ? [adim.ozetYeterli ? `${adim.ozet}.` : `${adim.ad}: ${adim.ozet}.`] : [],
  );
  return (
    <>
      <ol className={stiller.adimlar} aria-label={etiket}>
        {adimlar.map((adim, sira) => {
          const acik = adim.kod === simdiki;
          return (
            <li key={adim.kod}>
              <button
                type="button"
                className={stiller.adim}
                aria-current={acik ? 'step' : undefined}
                data-bitti={adim.bitti || undefined}
                data-adim={adim.kod}
                onClick={() => git(adim.kod)}
              >
                <span className={stiller.cizgi} aria-hidden="true" />
                <span className={stiller.adimAdi}>
                  <span className={stiller.sira}>
                    {adim.bitti ? <CheckIcon aria-hidden weight="bold" /> : sira + 1}
                  </span>
                  {adim.ad}
                </span>
                {adim.ozet ? (
                  <>
                    {' '}
                    <span className={stiller.ozet}>{adim.ozet}</span>
                  </>
                ) : null}
                {adim.bitti ? <span className={crm.gizli}> {t('crm:akis.bitti')}</span> : null}
              </button>
            </li>
          );
        })}
      </ol>
      {/* Ekran okuyucu aynı bilgiyi adımın düğmesinde okur. */}
      {yapilan.length > 0 ? (
        <p className={stiller.yapilan} aria-hidden="true">
          {yapilan.join(' ')}
        </p>
      ) : null}
    </>
  );
}

export interface AdimliAkisOzellikleri<A extends string> {
  /** Kaydın adı. */
  ad: string;
  /** Adın yanındaki durum etiketi. */
  durum?: ReactNode;
  /** Kaydın düzenleme ve silme düğmeleri: `KayitYonetimi`. */
  yonetim?: ReactNode;
  /** Her adımda görünen kısa bilgi. Örneğin telefon numarası. */
  kimlik?: ReactNode;
  /** Adım çubuğunun erişilebilir adı. */
  etiket: string;
  /** Tek adım varsa çubuk çizilmez. Yalnız okuyan kişide böyledir. */
  adimlar: readonly AkisAdimi<A>[];
  simdiki: A;
  git: (adim: A) => void;
  /** Açık adımın başlığı. Adım değişince odak buraya gelir. */
  baslik: string;
  /** Başlığın altındaki cümle. Odak gelince ekran okuyucu bunu da okur. */
  aciklama?: ReactNode;
  /** Kaydın sonucu, hatası ve sıradaki işi. Her adımda başlığın altında, aynı yerde yazar. */
  kayit: { sonuc: string | null; hata: string | null; eylem?: ReactNode };
  /** Değişince, basılan düğme kalktıysa ve odak boşta kaldıysa odak başlığa gelir. */
  odakIstegi?: string | number;
  /** Başlık kısa ekranda da görünür. İşin adı yalnız başlıkta yazıyorsa verilir. */
  baslikKalir?: boolean;
  /** Açık adımda işe yarayan bilgi. Her adımda verilir, kartın genişliği böylece değişmez. */
  yan: ReactNode;
  /** Seyrek bakılan kaynaklar: `KaynakAkordeonu`. */
  kaynaklar?: ReactNode;
  children: ReactNode;
}

export function AdimliAkis<A extends string>({
  ad,
  durum,
  yonetim,
  kimlik,
  etiket,
  adimlar,
  simdiki,
  git,
  baslik,
  aciklama,
  kayit,
  odakIstegi,
  baslikKalir = false,
  yan,
  kaynaklar,
  children,
}: AdimliAkisOzellikleri<A>) {
  const { t } = useTranslation();
  const baslikKimligi = useId();
  const aciklamaKimligi = useId();
  const kayitKimligi = useId();
  const konumKimligi = useId();
  const is = useRef<HTMLDivElement>(null);
  const baslikOgesi = useRef<HTMLHeadingElement>(null);
  const konumOgesi = useRef<HTMLParagraphElement>(null);
  const onceki = useRef(simdiki);
  useArdArdaDokunus(simdiki);

  // Basılan düğme eski adımla gider. Odak yeni adımın başlığına gelir ve adım görünür alana alınır.
  useLayoutEffect(() => {
    if (onceki.current === simdiki) return;
    onceki.current = simdiki;
    baslikOgesi.current?.focus({ preventScroll: true });
    if (!is.current) return;
    satiriGoster(is.current);
    // Sayfa başındayken üst çubuk henüz yapışmamış olabilir. İkinci ölçü çubuğu hesaba katar.
    const konum = konumOgesi.current;
    // Alçak ekranda adımın ilk satırı kaydın adı ve adımın sırasıdır.
    const konumGorunur = konum !== null && konum.offsetHeight > 1;
    satiriGoster(konumGorunur ? konum : (baslikOgesi.current ?? is.current));
  }, [simdiki]);

  const oncekiIstek = useRef(odakIstegi);
  useLayoutEffect(() => {
    if (oncekiIstek.current === odakIstegi) return;
    oncekiIstek.current = odakIstegi;
    if (document.activeElement === document.body) {
      baslikOgesi.current?.focus({ preventScroll: true });
    }
  }, [odakIstegi]);

  const sira = adimlar.findIndex((adim) => adim.kod === simdiki);
  const ilk = sira === 0;
  const oncekiAdim = adimlar[sira - 1];
  const oncekiKod = oncekiAdim?.kod;
  const geriGit = useCallback(() => {
    if (oncekiKod !== undefined) git(oncekiKod);
  }, [git, oncekiKod]);
  useCubukGerisi(oncekiAdim ? t('crm:akis.geri', { adim: oncekiAdim.ad }) : null, geriGit);
  const cokAdimli = adimlar.length > 1;

  return (
    // Yan bilgi ikinci sütundur. Gövde bu yüzden okunur genişlikle sınırlanmaz.
    <div className={stiller.akis} data-iki-sutun>
      <section className={stiller.ust} aria-label={ad} data-parca="kayit-basi">
        <div className={stiller.kimlik}>
          <div className={stiller.adSatiri}>
            <h2 className={crm.kayitAdi}>{ad}</h2>
            {durum}
          </div>
          {yonetim}
          {kimlik ? <div className={stiller.iletisim}>{kimlik}</div> : null}
        </div>
        {cokAdimli ? (
          <AdimCubugu etiket={etiket} adimlar={adimlar} simdiki={simdiki} git={git} />
        ) : null}
      </section>
      <div className={stiller.govde}>
        <section ref={is} className={stiller.is} aria-labelledby={baslikKimligi} data-parca="adim">
          <Gecis anahtar={simdiki}>
            <div className={stiller.isIci}>
              {cokAdimli ? (
                // Alçak ekranda üst kart görünmez. Kişi kimin kaydında, kaçıncı adımda olduğunu burada okur.
                <p
                  ref={konumOgesi}
                  id={konumKimligi}
                  className={stiller.konum}
                  data-ilk={ilk || undefined}
                >
                  <span className={stiller.konumAdi} aria-hidden="true">
                    {ad}
                  </span>
                  <span className={stiller.konumSirasi} aria-hidden="true">
                    {t('crm:akis.konumKisa', { toplam: adimlar.length, sira: sira + 1 })}
                  </span>
                  <span className={crm.gizli}>
                    {t('crm:akis.konum', { toplam: adimlar.length, sira: sira + 1 })}
                  </span>
                </p>
              ) : null}
              <div
                className={stiller.isBasi}
                data-sessiz={(ilk && !aciklama && !baslikKalir) || undefined}
              >
                <h2
                  ref={baslikOgesi}
                  id={baslikKimligi}
                  tabIndex={-1}
                  className={stiller.isBasligi}
                  aria-describedby={
                    [
                      cokAdimli ? konumKimligi : '',
                      aciklama ? aciklamaKimligi : '',
                      kayit.sonuc ? kayitKimligi : '',
                    ]
                      .filter(Boolean)
                      .join(' ') || undefined
                  }
                >
                  {baslik}
                </h2>
                {aciklama ? (
                  <p id={aciklamaKimligi} className={stiller.aciklama}>
                    {aciklama}
                  </p>
                ) : null}
              </div>
              <KayitDurumu kimlik={kayitKimligi} {...kayit} />
              {children}
            </div>
          </Gecis>
        </section>
        <aside className={stiller.yan} aria-label={t('crm:akis.yan')}>
          {yan}
        </aside>
        {kaynaklar ? <div className={stiller.kaynaklar}>{kaynaklar}</div> : null}
      </div>
    </div>
  );
}
