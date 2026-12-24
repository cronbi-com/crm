import { CloseOutlined } from '@ant-design/icons';
import { ConfigProvider, Drawer } from 'antd';
import {
  lazy,
  use,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentType,
} from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { AiEylemCubugu } from '@/katalog/AiEylemCubugu';
import { altSayfaStilleri } from '@/katalog/altSayfa';
import {
  AI_EYLEMLERI_AC_OLAYI,
  AI_OZNITELIK,
  aiBaglaminiOku,
  aiEylemleriDurumu,
  UCLU_EYLEMLER,
  type AiBaglami,
  type AiEylemleriAcAyrintisi,
  type AiEylemTuru,
  type AiNesne,
} from '@/katalog/ai';
import { asistanaSorOlayiYayinla, useAsistanaSor } from '@/uygulama/hooks/asistanaSor';
import { useAciklama, type AciklamaNesnesi } from '@/uygulama/hooks/useAciklama';
import { useRapor } from '@/uygulama/hooks/useRapor';
import { useYerlesim } from '@/uygulama/hooks/useYerlesim';
import { gecisVarMi } from '@/katalog/Gecis';

/*
 * İki panel Ant Design X kullanır ve ağırdır. Panel ilk açılışta iner, sayfa açılırken inmez.
 * Panel bir kez açıldıktan sonra ağaçta kalır. Böylece kapanış hareketi oynar.
 */
const AciklamaPaneli = lazy(() =>
  import('@/katalog/AciklamaPaneli').then((m) => ({ default: m.AciklamaPaneli })),
);
const RaporPaneli = lazy(() =>
  import('@/katalog/RaporPaneli').then((m) => ({ default: m.RaporPaneli })),
);

function IlkAcilistaInen<O extends { acik: boolean }>({
  Panel,
  ozellikler,
}: {
  Panel: ComponentType<O>;
  ozellikler: O;
}) {
  const [acildi, acildiAyarla] = useState(ozellikler.acik);
  if (ozellikler.acik && !acildi) acildiAyarla(true);
  if (!acildi && !ozellikler.acik) return null;
  return (
    <Suspense fallback={null}>
      <Panel {...ozellikler} />
    </Suspense>
  );
}

/** Uzun basma süresi (dokunma). Bu süre bir etkileşim eşiğidir, hareket süresi değildir. */
const UZUN_BASMA = 500;
/** Çubuk ile AI düğmesi arasındaki boşluk ve ekran kenarı payı (CSS piksel). */
const ARALIK = 8;

interface Acik {
  /** Çubuğu açan öğe: AI düğmesi ya da klavye kısayolunda kaydın kendisi. */
  oge: HTMLElement;
  baglam: AiBaglami & { nesne: AiNesne };
  /**
   * "dugme": çubuğu AI düğmesi açtı. Çubuk düğmenin altında durur.
   * "kayit": çubuk kısayolla bir kayıtta açıldı. Çubuk kaydın üstünde durur.
   */
  kaynak: 'dugme' | 'kayit';
}

/** Çubuğun tercih ettiği yön. AI düğmesinde altı, kayıtta üstü tercih edilir. */
function tercihYonu(acik: Acik): Yer['yon'] {
  return acik.kaynak === 'kayit' ? 'ust' : 'alt';
}

interface Yer {
  ust: number;
  sol: number;
  yon: 'alt' | 'ust';
}

function kayitOgesi(hedef: EventTarget | null): Acik | null {
  if (!(hedef instanceof Element)) return null;
  const oge = hedef.closest<HTMLElement>(`[${AI_OZNITELIK.eylemler}]`);
  if (!oge) return null;
  const baglam = aiBaglaminiOku(oge);
  if (!baglam?.nesne) return null;
  // Yalnız kapalı eylem olsa da çubuk açılır. Kullanıcı nedeni görür.
  if (!baglam.eylemler?.length && !baglam.yasakEylemler?.length) return null;
  const dugmeMi = oge.getAttribute(AI_OZNITELIK.parca) === 'ai-dugmesi';
  return { oge, baglam, kaynak: dugmeMi ? 'dugme' : 'kayit' };
}

/**
 * Uygulama geneli AI katmanı. Bütün katalog parçaları AI davranışını buradan kalıtır.
 *
 * Her alandaki AI düğmesi (AiDugmesi) `sp:ai-eylemleri-ac` olayını yayınlar. Katman şunları yapar:
 * - Masaüstü: düğmenin yanında üçlü hap çubuk açılır. Odak çubuğa geçer.
 *   Escape ve dışarı tıklama çubuğu kapatır. Escape odağı düğmeye geri verir.
 * - Telefon: üç eylem alttan açılan sayfada yan yana çıkar.
 * - Klavye kısayolu: odak bir kayıttayken Alt + Enter aynı çubuğu açar.
 * - Dokunmatik ekranda kayda uzun basmak da aynı çubuğu açar.
 * - Masaüstünde Tab çubuktan çıkar. Çubuk kapanır ve odak AI düğmesinden sonra devam eder.
 * - Eylemler: açıklama (sunucunun hesap izi), asistana sorma ve rapor oluşturma.
 *   Para ve kural işlemlerinde onayı her zaman bir insan verir. Katman hiçbir işlemi kendisi yapmaz.
 *
 * Fare kaydın üstüne gelince çubuk açılmaz. Böylece ekran gezinirken hiçbir şey zıplamaz.
 */
export function AiKatmani() {
  const { t } = useTranslation();
  const yerlesim = useYerlesim();
  const aciklama = useAciklama();
  const rapor = useRapor();
  const asistanaSor = useAsistanaSor();
  // Modül başka bir panelin içindeyse çubuk modülün katmanında durur. Biçimler yalnız orada geçerlidir.
  const { getPopupContainer } = use(ConfigProvider.ConfigContext);
  const [acik, acikAyarla] = useState<Acik | null>(null);
  const [yer, yerAyarla] = useState<Yer | null>(null);
  /** Çubuk görünür mü? Yanlışken çubuk çıkış geçişini oynar, sonra ağaçtan kalkar. */
  const [gorunur, gorunurAyarla] = useState(false);
  const [sayfaAcik, sayfaAcikAyarla] = useState(false);
  const cubuk = useRef<HTMLDivElement>(null);
  const sayfaCubugu = useRef<HTMLDivElement>(null);
  /** Mantıksal olarak açık olan çubuk. Çıkış hareketi sırasında boştur. */
  const acikRef = useRef<Acik | null>(null);

  /**
   * Kapanış geçişi bitince çubuğu ağaçtan kaldırır. Zamanlayıcı kullanılmaz.
   * Kullanıcı geçiş bitmeden yeniden açtıysa çubuk kalır.
   */
  const kapanisBitti = useCallback(() => {
    if (!acikRef.current) acikAyarla(null);
  }, []);

  // Geçiş yoksa bitiş olayı da gelmez (az hareket tercihi). Çubuk hemen kalkar.
  useLayoutEffect(() => {
    if (gorunur || !cubuk.current) return;
    // Çubuk daha görünür olmadan kapandıysa geçiş başlamaz. O zaman da hemen kalkar.
    const gizli = getComputedStyle(cubuk.current).opacity === '0';
    if (gizli || !gecisVarMi(cubuk.current)) kapanisBitti();
  }, [gorunur, kapanisBitti]);

  /*
   * Çubuk AI düğmesinin altına konur. Altta yer yoksa düğmenin üstüne konur.
   * Klavye kısayolunda çubuk kaydın üstüne konur. Böylece kaydın yazısını örtmez.
   * Öğe ekranın sol yarısındaysa çubuk sağa, sağ yarısındaysa sola doğru açılır.
   * Çubuk ekranın kenarından taşmaz ve yapışık başlığın altında kalmaz.
   */
  const konumla = useCallback((oge: HTMLElement, istenenYon?: Yer['yon']) => {
    const kutu = oge.getBoundingClientRect();
    const genislik = cubuk.current?.offsetWidth ?? 360;
    const yukseklik = cubuk.current?.offsetHeight ?? 52;
    const baslikAlti = document.querySelector('header')?.getBoundingClientRect().bottom ?? 0;
    const altta = kutu.bottom + ARALIK;
    const ustte = kutu.top - ARALIK - yukseklik;
    const altaSigar = altta + yukseklik <= window.innerHeight - ARALIK;
    const usteSigar = ustte >= baslikAlti + ARALIK;
    const yon: Yer['yon'] =
      istenenYon === 'ust' && usteSigar ? 'ust' : altaSigar || !usteSigar ? 'alt' : 'ust';
    const soldan = kutu.left + kutu.width / 2 < window.innerWidth / 2;
    const istenen = soldan ? kutu.left : kutu.right - genislik;
    const sol = Math.min(Math.max(ARALIK, istenen), window.innerWidth - genislik - ARALIK);
    yerAyarla({ ust: yon === 'alt' ? altta : ustte, sol, yon });
  }, []);

  /**
   * Çubuğu kapatır. Masaüstünde çubuk silikleşerek gider.
   * `odakGeri` doğruysa odak çubuğu açan düğmeye döner.
   * `sonra` verilirse odak döndükten sonra çağrılır. Böylece açılan panel odağı düğmeye geri verir.
   */
  const kapat = useCallback(
    (secenek: { odakGeri: boolean; sonra?: () => void }) => {
      const onceki = acikRef.current;
      if (!onceki) return;
      acikRef.current = null;
      aiEylemleriDurumu({ dugme: onceki.oge, acik: false });
      const bitir = () => {
        if (secenek.odakGeri && onceki.oge.isConnected) onceki.oge.focus();
        secenek.sonra?.();
      };
      if (yerlesim === 'masaustu') {
        // Çubuk silikleşir. Geçişin bitiş olayı çubuğu ağaçtan kaldırır (kapanisBitti).
        gorunurAyarla(false);
        bitir();
        return;
      }
      sayfaAcikAyarla(false);
      // Sayfanın odak kilidi kalktıktan sonra odak düğmeye döner.
      requestAnimationFrame(bitir);
    },
    [yerlesim],
  );

  /**
   * Çubuğu bir düğme ya da kayıt için açar.
   * Düğmeye ikinci kez basılırsa çubuk kapanır. Kısayol ikinci kez basılırsa odak çubuğa geçer.
   */
  const ac = useCallback(
    (yeni: Acik, basildi: boolean) => {
      const onceki = acikRef.current;
      if (onceki?.oge === yeni.oge) {
        if (basildi) kapat({ odakGeri: true });
        else (cubuk.current ?? sayfaCubugu.current)?.querySelector('button')?.focus();
        return;
      }
      if (onceki) aiEylemleriDurumu({ dugme: onceki.oge, acik: false });
      acikRef.current = yeni;
      acikAyarla(yeni);
      aiEylemleriDurumu({ dugme: yeni.oge, acik: true });
      if (yerlesim !== 'masaustu') {
        sayfaAcikAyarla(true);
        return;
      }
      /*
       * Çubuk ağaçtaysa yeniden kurulmaz. Çıkış sürerken açılırsa geçiş kaldığı yerden geri döner.
       * Başka düğmeye geçilirse çubuk yeni yerine kayar, ışınlanmaz. Konum geçişi kalıptadır.
       */
      gorunurAyarla(true);
      konumla(yeni.oge, tercihYonu(yeni));
      requestAnimationFrame(() => cubuk.current?.querySelector('button')?.focus());
    },
    [kapat, konumla, yerlesim],
  );

  // AI düğmesinin olayı. Düğme hem masaüstünde hem telefonda aynı olayı yayınlar.
  useEffect(() => {
    const dinle = (olay: Event) => {
      const ayrinti = (olay as CustomEvent<AiEylemleriAcAyrintisi>).detail;
      const nesne = ayrinti?.ai.nesne;
      if (!ayrinti?.dugme || !nesne || ayrinti.ai.kapali) return;
      olay.preventDefault();
      ac({ oge: ayrinti.dugme, baglam: { ...ayrinti.ai, nesne }, kaynak: 'dugme' }, true);
    };
    window.addEventListener(AI_EYLEMLERI_AC_OLAYI, dinle);
    return () => window.removeEventListener(AI_EYLEMLERI_AC_OLAYI, dinle);
  }, [ac]);

  // Klavye kısayolu: odak bir kayıttayken Alt + Enter aynı çubuğu açar.
  useEffect(() => {
    const tus = (olay: KeyboardEvent) => {
      if (olay.key !== 'Enter' || !olay.altKey) return;
      if (cubuk.current?.contains(document.activeElement)) return;
      const yeni = kayitOgesi(document.activeElement);
      if (!yeni) return;
      olay.preventDefault();
      ac(yeni, false);
    };
    document.addEventListener('keydown', tus);
    return () => document.removeEventListener('keydown', tus);
  }, [ac]);

  // Masaüstü: dışarı tıklama ve odağın dışarı çıkması çubuğu kapatır. Odak yerinde kalır.
  useEffect(() => {
    if (yerlesim !== 'masaustu' || !acik) return undefined;
    const icerdeMi = (hedef: EventTarget | null) =>
      hedef instanceof Node &&
      (cubuk.current?.contains(hedef) === true || acikRef.current?.oge.contains(hedef) === true);
    // Başka bir AI düğmesine basmak çubuğu kapatmaz. Çubuk o düğmeye kayar.
    const baskaDugmeMi = (hedef: EventTarget | null) =>
      hedef instanceof Element && hedef.closest(`[${AI_OZNITELIK.parca}="ai-dugmesi"]`) !== null;
    const bas = (olay: PointerEvent) => {
      if (!icerdeMi(olay.target) && !baskaDugmeMi(olay.target)) kapat({ odakGeri: false });
    };
    const odak = (olay: FocusEvent) => {
      if (acikRef.current && !icerdeMi(olay.target) && !baskaDugmeMi(olay.target)) {
        kapat({ odakGeri: false });
      }
    };
    /*
     * Çubuk sayfanın sonuna eklenir. Tab ile çubuktan çıkınca odak sayfanın sonuna gitmez.
     * Çubuk kapanır ve odak önce AI düğmesine döner. Sonra tarayıcı odağı bir sonraki öğeye taşır.
     */
    const tus = (olay: KeyboardEvent) => {
      if (olay.key !== 'Tab' || !cubuk.current?.contains(document.activeElement)) return;
      kapat({ odakGeri: true });
    };
    document.addEventListener('pointerdown', bas, true);
    document.addEventListener('focusin', odak);
    document.addEventListener('keydown', tus, true);
    return () => {
      document.removeEventListener('pointerdown', bas, true);
      document.removeEventListener('focusin', odak);
      document.removeEventListener('keydown', tus, true);
    };
  }, [acik, kapat, yerlesim]);

  /*
   * Dokunmatik ekran: kayda uzun basmak da aynı çubuğu açar. Fare ile basılı tutmak açmaz.
   * Uzun basma sırasında tarayıcının kendi bağlam menüsü açılmaz.
   */
  useEffect(() => {
    let sayac: ReturnType<typeof setTimeout> | null = null;
    let baslangic: { x: number; y: number } | null = null;
    let uzunBasildi = false;
    const basla = (olay: PointerEvent) => {
      uzunBasildi = false;
      if (olay.pointerType === 'mouse' || !olay.isPrimary || olay.button !== 0) return;
      const yeni = kayitOgesi(olay.target);
      if (!yeni) return;
      baslangic = { x: olay.clientX, y: olay.clientY };
      sayac = setTimeout(() => {
        uzunBasildi = true;
        ac(yeni, false);
      }, UZUN_BASMA);
    };
    const birak = () => {
      if (sayac) clearTimeout(sayac);
      sayac = null;
      baslangic = null;
    };
    /*
     * Uzun basmadan sonra parmak kalkınca tarayıcı bir tıklama üretir.
     * Bu tıklama yeni açılan sayfanın arka planına düşer ve sayfayı kapatırdı. Tek seferlik yutulur.
     */
    const tiklamayiYut = (olay: MouseEvent) => {
      if (!uzunBasildi) return;
      uzunBasildi = false;
      olay.preventDefault();
      olay.stopPropagation();
    };
    const menuyuEngelle = (olay: Event) => {
      if (sayac || uzunBasildi) olay.preventDefault();
    };
    // Parmak yalnız gerçekten kayınca uzun basma iptal olur. Küçük titremeler sayılmaz.
    const kaydir = (olay: PointerEvent) => {
      if (!baslangic) return;
      if (Math.hypot(olay.clientX - baslangic.x, olay.clientY - baslangic.y) > 10) birak();
    };
    document.addEventListener('pointerdown', basla);
    document.addEventListener('pointerup', birak);
    document.addEventListener('pointercancel', birak);
    document.addEventListener('pointermove', kaydir);
    document.addEventListener('click', tiklamayiYut, true);
    document.addEventListener('contextmenu', menuyuEngelle);
    return () => {
      document.removeEventListener('click', tiklamayiYut, true);
      document.removeEventListener('contextmenu', menuyuEngelle);
      birak();
      document.removeEventListener('pointerdown', basla);
      document.removeEventListener('pointerup', birak);
      document.removeEventListener('pointercancel', birak);
      document.removeEventListener('pointermove', kaydir);
    };
  }, [ac]);

  // Çubuk çizildikten sonra gerçek boyutuyla yeniden yerleşir. Böylece ekrandan taşmaz.
  useLayoutEffect(() => {
    if (acik && yerlesim === 'masaustu' && acikRef.current) konumla(acik.oge, tercihYonu(acik));
  }, [acik, konumla, yerlesim]);

  // Kaydırma ve boyut değişince çubuk düğmenin yanında kalır. Düğme ekrandan kalkarsa çubuk kapanır.
  useEffect(() => {
    if (!acik || yerlesim !== 'masaustu') return undefined;
    const izle = () => {
      if (!acikRef.current) return;
      if (!acik.oge.isConnected) {
        kapat({ odakGeri: false });
        return;
      }
      konumla(acik.oge, yer?.yon);
    };
    const gozlemci = new MutationObserver(() => {
      if (acikRef.current && !acik.oge.isConnected) kapat({ odakGeri: false });
    });
    gozlemci.observe(document.body, { childList: true, subtree: true });
    window.addEventListener('scroll', izle, { passive: true, capture: true });
    window.addEventListener('resize', izle);
    return () => {
      gozlemci.disconnect();
      window.removeEventListener('scroll', izle, { capture: true });
      window.removeEventListener('resize', izle);
    };
  }, [acik, kapat, konumla, yer?.yon, yerlesim]);

  // Yerleşim değişirse (pencere daralırsa) açık çubuk kapanır.
  useEffect(() => {
    const onceki = acikRef.current;
    if (!onceki) return;
    acikRef.current = null;
    aiEylemleriDurumu({ dugme: onceki.oge, acik: false });
    sayfaAcikAyarla(false);
    gorunurAyarla(false);
    acikAyarla(null);
  }, [yerlesim]);

  /** Seçilen eylemi çalıştırır. Önce çubuk kapanır ve odak düğmeye döner. */
  const eylemiCalistir = useCallback(
    (eylem: AiEylemTuru, nesne: AiNesne, konu: string) => {
      if (eylem === 'acikla') {
        aciklama
          .eylemler({ nesne: nesne.tur as AciklamaNesnesi, kimlik: nesne.kimlik, konu })
          .aciklayin?.();
      } else if (eylem === 'sor') {
        asistanaSor(nesne, konu);
      } else if (eylem === 'rapor') {
        rapor.ac({ nesne: nesne.tur, kimlik: nesne.kimlik, konu });
      } else {
        // Eski kayıtlarla uyum: özet ve taslak isteği asistana gider.
        const soru =
          eylem === 'ozetle'
            ? t('ortak:aiKatmani.ozetSorusu', { konu })
            : t('ortak:aiKatmani.taslakSorusu', { konu });
        const islendi = asistanaSorOlayiYayinla({ nesne, konu, soru });
        if (!islendi) asistanaSor(nesne, konu);
      }
    },
    [aciklama, asistanaSor, rapor, t],
  );

  const sec = useCallback(
    (eylem: AiEylemTuru) => {
      const hedef = acikRef.current;
      if (!hedef) return;
      const { nesne, konu } = hedef.baglam;
      kapat({ odakGeri: true, sonra: () => eylemiCalistir(eylem, nesne, konu ?? nesne.kimlik) });
    },
    [eylemiCalistir, kapat],
  );

  const vazgec = useCallback(() => kapat({ odakGeri: true }), [kapat]);

  const eylemler = acik?.baglam.eylemler ?? UCLU_EYLEMLER;
  const yasakEylemler = acik?.baglam.yasakEylemler ?? [];
  const konu = acik?.baglam.konu ?? acik?.baglam.nesne.kimlik ?? '';

  return (
    <>
      {yerlesim === 'masaustu' && acik && yer
        ? createPortal(
            <AiEylemCubugu
              ref={cubuk}
              uclu
              eylemler={eylemler}
              yasakEylemler={yasakEylemler}
              konu={konu}
              sec={sec}
              vazgec={vazgec}
              bicim="yuzen"
              style={{ translate: `${yer.sol}px ${yer.ust}px` }}
              acik={gorunur}
              kapanisBitti={kapanisBitti}
              yon={yer.yon}
            />,
            getPopupContainer?.(document.body) ?? document.body,
          )
        : null}
      {yerlesim === 'telefon' ? (
        <Drawer
          open={sayfaAcik}
          onClose={vazgec}
          placement="bottom"
          size="auto"
          title={konu}
          closeIcon={<CloseOutlined aria-label={t('ortak:aiKatmani.kapat')} />}
          focusable={{ focusTriggerAfterClose: false }}
          styles={altSayfaStilleri('icerik')}
          afterOpenChange={(gorunur) => {
            if (gorunur) sayfaCubugu.current?.querySelector('button')?.focus();
            else if (!acikRef.current) acikAyarla(null);
          }}
        >
          {acik ? (
            <AiEylemCubugu
              ref={sayfaCubugu}
              uclu
              eylemler={eylemler}
              yasakEylemler={yasakEylemler}
              konu={konu}
              sec={sec}
              vazgec={vazgec}
              bicim="sayfa"
            />
          ) : null}
        </Drawer>
      ) : null}
      <IlkAcilistaInen Panel={AciklamaPaneli} ozellikler={aciklama.panel} />
      <IlkAcilistaInen Panel={RaporPaneli} ozellikler={rapor.panel} />
    </>
  );
}
