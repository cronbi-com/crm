import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { govdesizGonder } from '@/baglanti/api/istemci';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { SayfaBasligi } from '@/katalog/SayfaBasligi';
import { useTemaModu, type TemaModu } from '@/tasarim';
import stiller from './sohbet.module.css';

/**
 * Sohbet modülü ayrı bir depodan gelir ve `public/sohbet-modul/` klasöründe durağan dosyadır.
 * Tarayıcı modülü çalışma anında yükler. Böylece sohbet bu uygulamanın paketine girmez.
 */
const KLASOR = (import.meta.env.VITE_SOHBET_KLASORU as string | undefined) ?? 'sohbet-modul/';
const TABAN = import.meta.env.BASE_URL;
/**
 * Panele gömülü derlemenin tabanı "./" olur. O zaman klasör sayfanın adresine göre değil,
 * modülün kendi dosyasına göre bulunur. Panel sayfası başka bir yoldadır.
 */
const MODUL_ADRESI = TABAN.startsWith('.')
  ? new URL(TABAN + KLASOR, import.meta.url).href
  : TABAN + KLASOR;
/**
 * Yerel denemede sohbet sitesinin adresi ve kod ucu ortamdan verilebilir.
 * Kurulu sitede ikisi de boştur: adresi ve kodu CRM'in kendi sunucusu verir.
 * Böylece tek derleme her sitede çalışır.
 */
const YEREL_ADRES = (import.meta.env.VITE_SOHBET_ADRESI as string | undefined) ?? '';
const YEREL_KOD_UCU = (import.meta.env.VITE_SOHBET_KOD_UCU as string | undefined) ?? '';

/**
 * Kapalı sohbet bu aralıkla yeniden sorulur. Böylece kişiye izin verilince sayfayı yenilemesi gerekmez.
 * İki istek arasındaki en kısa ara, sunucunun kişi başına istek sınırını aşmayı önler.
 */
const YENIDEN_SORMA_MS = 60_000;
const EN_KISA_ARA_MS = 35_000;

type ModulTemasi = 'acik' | 'koyu';
type Engel = 'siteYoneticisi' | 'ayarEksik';
type Durum = 'aciliyor' | 'acik' | 'kapali' | Engel;

/** Sohbet açık değilken ekranda duran cümlenin çeviri anahtarı. */
const DURUM_YAZISI = {
  aciliyor: 'sohbet:yukleniyor',
  kapali: 'sohbet:kapali',
  siteYoneticisi: 'sohbet:siteYoneticisi',
  ayarEksik: 'sohbet:ayarEksik',
} as const;

interface SohbetBaglantisi {
  kaldir: () => void;
  temaAyarla: (tema: ModulTemasi) => void;
}

/** Modül temayı kendi adlarıyla bilir. Panelin teması modülün adına çevrilir. */
const modulTemasi = (mod: TemaModu): ModulTemasi => (mod === 'karanlik' ? 'koyu' : 'acik');

interface SohbetModulu {
  sohbetModulunuBagla: (
    oge: HTMLElement,
    secenekler: {
      sohbetAdresi: string;
      modulAdresi: string;
      tema: ModulTemasi;
      kodAl: () => Promise<string | null>;
      gizle: () => void;
    },
  ) => SohbetBaglantisi;
}

/**
 * Modülü bir <script type="module"> etiketiyle yükler. Kayıt dosyası modülü `window.CronbiSohbet`
 * adına yazar. Paketleyici bu durağan dosyalara dokunmaz.
 */
function modulYukle(): Promise<SohbetModulu> {
  const pencere = window as unknown as { CronbiSohbet?: SohbetModulu };
  if (pencere.CronbiSohbet) return Promise.resolve(pencere.CronbiSohbet);
  return new Promise((coz, reddet) => {
    const betik = document.createElement('script');
    betik.type = 'module';
    betik.src = `${MODUL_ADRESI}kayit.js`;
    betik.onload = () =>
      pencere.CronbiSohbet ? coz(pencere.CronbiSohbet) : reddet(new Error('sohbet modülü yok'));
    betik.onerror = () => reddet(new Error('sohbet modülü yüklenemedi'));
    document.head.append(betik);
  });
}

interface SohbetGirisi {
  kod: string;
  /** Sohbet sitesinin adresi, örneğin "https://chat.ornek.com". */
  adres: string;
}

/** Yalnız http ve https adresi kabul edilir. Yol ve sorgu atılır. */
function siteAdresi(deger: unknown): string | null {
  if (typeof deger !== 'string') return null;
  try {
    const adres = new URL(deger);
    return adres.protocol === 'https:' || adres.protocol === 'http:' ? adres.origin : null;
  } catch {
    return null;
  }
}

/** Sunucu geçici olarak yanıt veremedi. Modül `durum` alanını okur ve sohbeti kapatmadan bekler. */
class GeciciHata extends Error {
  constructor(readonly durum: number) {
    super(`sohbet kodu alınamadı: ${durum}`);
  }
}

/**
 * Beklemekle geçmeyen iki engel vardır. Sunucu ikisini ayrı hata koduyla bildirir:
 * sohbet sitesi `Administrator` hesabını içeri almaz ya da bu sitenin sohbet ayarı eksiktir.
 */
async function engeliOku(yanit: Response): Promise<Engel | null> {
  if (yanit.status !== 403) return null;
  const govde = (await yanit.json().catch(() => {
    throw new GeciciHata(502);
  })) as { kod?: unknown } | null;
  if (govde?.kod === 'site-yoneticisi') return 'siteYoneticisi';
  return govde?.kod === 'ayar-eksik' ? 'ayarEksik' : null;
}

/** CRM sunucusu sohbet sitesini en çok 10 saniye bekler. Panel ondan biraz uzun bekler. */
const KOD_SURESI_MS = 15_000;

/** Yanıt gelmezse bekleme `TimeoutError` ile biter. Modül bu adı ağ hatası sayar. */
function sureyle<T>(is: Promise<T>): Promise<T> {
  let zaman: ReturnType<typeof setTimeout> | undefined;
  const sure = new Promise<never>((_, reddet) => {
    zaman = setTimeout(
      () => reddet(new DOMException('Sunucudan yanıt gelmedi.', 'TimeoutError')),
      KOD_SURESI_MS,
    );
  });
  return Promise.race([is, sure]).finally(() => clearTimeout(zaman));
}

/**
 * Giriş yapmış kişi için tek kullanımlık kod ister. Kişiye izin yoksa `null` döner.
 * Neden biliniyorsa engelin adı döner. Sunucuya ulaşılamazsa hata fırlatır.
 */
async function girisIste(): Promise<SohbetGirisi | Engel | null> {
  const yanit = YEREL_KOD_UCU
    ? await fetch(YEREL_KOD_UCU, { method: 'POST', credentials: 'include' })
    : await govdesizGonder('/sohbet/kod');
  if (yanit.status === 429 || yanit.status >= 500) throw new GeciciHata(yanit.status);
  if (!yanit.ok) return engeliOku(yanit);
  // Ara sunucu 200 koduyla bakım sayfası dönebilir. Bu, kişinin izninin kalktığını göstermez.
  const govde = (await yanit.json().catch(() => null)) as {
    kod?: unknown;
    adres?: unknown;
  } | null;
  const adres = siteAdresi(YEREL_ADRES || govde?.adres);
  if (typeof govde?.kod !== 'string' || !adres) throw new GeciciHata(502);
  return { kod: govde.kod, adres };
}

/** Öğeyi kaydıran kutu. TradeHub panelinde pencere değil, içerik kolonu kayar. */
function kaydiranKutu(oge: HTMLElement): HTMLElement | null {
  for (let kutu = oge.parentElement; kutu && kutu !== document.body; kutu = kutu.parentElement) {
    if (/auto|scroll/.test(getComputedStyle(kutu).overflowY)) return kutu;
  }
  return null;
}

/** Sohbet sayfası. Sohbet açılamazsa sayfa yalın bir cümle yazar ve yeniden deneme düğmesi verir. */
export default function SohbetSayfasi({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  const kap = useRef<HTMLDivElement>(null);
  const [durum, durumAyarla] = useState<Durum>('aciliyor');
  const [deneme, denemeAyarla] = useState(0);
  // Ayar sonradan dolabilir ve izin sonradan verilebilir. `Administrator` için beklemek işe yaramaz.
  const yenidenSorulur = durum === 'kapali' || durum === 'ayarEksik';
  const sonDeneme = useRef(0);
  const tema = modulTemasi(useTemaModu());
  // Modül bir kez bağlanır. Tema sonradan değişirse bağlantı yenilenmez, modüle yalnız yeni tema bildirilir.
  const sonTema = useRef(tema);
  const baglantiKutusu = useRef<SohbetBaglantisi | undefined>(undefined);

  useEffect(() => {
    const oge = kap.current;
    if (!oge) return;
    let baglanti: SohbetBaglantisi | undefined;
    let iptal = false;
    sonDeneme.current = Date.now();
    const kapat = () => {
      if (!iptal) durumAyarla('kapali');
    };
    void (async () => {
      const giris = await sureyle(girisIste());
      if (iptal) return;
      if (!giris) {
        kapat();
        return;
      }
      if (typeof giris === 'string') {
        durumAyarla(giris);
        return;
      }
      const modul = await modulYukle();
      if (iptal) return;
      // İlk kod zaten elimizdedir. Oturum yenilenirken modül yeni kod ister.
      let ilkKod: string | null = giris.kod;
      baglanti = modul.sohbetModulunuBagla(oge, {
        sohbetAdresi: giris.adres,
        modulAdresi: MODUL_ADRESI,
        tema: sonTema.current,
        // Ağ hatası modüle gider. Modül `null` alınca sohbeti kapatır.
        kodAl: async () => {
          if (ilkKod) {
            const kod = ilkKod;
            ilkKod = null;
            return kod;
          }
          const yeni = await sureyle(girisIste());
          return yeni && typeof yeni !== 'string' ? yeni.kod : null;
        },
        gizle: kapat,
      });
      baglantiKutusu.current = baglanti;
      durumAyarla('acik');
    })().catch(kapat);
    return () => {
      iptal = true;
      baglantiKutusu.current = undefined;
      baglanti?.kaldir();
    };
  }, [deneme]);

  useEffect(() => {
    if (!yenidenSorulur) return;
    const yenidenSor = () => {
      if (document.hidden || Date.now() - sonDeneme.current < EN_KISA_ARA_MS) return;
      denemeAyarla((n) => n + 1);
    };
    const sayac = setInterval(yenidenSor, YENIDEN_SORMA_MS);
    document.addEventListener('visibilitychange', yenidenSor);
    return () => {
      clearInterval(sayac);
      document.removeEventListener('visibilitychange', yenidenSor);
    };
  }, [yenidenSorulur, durum]);

  useEffect(() => {
    sonTema.current = tema;
    baglantiKutusu.current?.temaAyarla(tema);
  }, [tema]);

  /*
   * Telefonda sohbet bir uygulama ekranı gibi açılır: üstten alt menüye kadar bütün alanı kaplar.
   * Geniş ekranda sohbet, sayfanın kalan yüksekliğini doldurur. Böylece mesaj kutusu hep ekrandadır.
   */
  useLayoutEffect(() => {
    const oge = kap.current;
    if (!oge) return;
    const olc = () => {
      const telefon = getComputedStyle(oge).getPropertyValue('--kabuk-alt-sekme').trim() !== '';
      oge.dataset.telefon = telefon ? 'evet' : 'hayir';
      if (!telefon) {
        oge.dataset.telefon = 'hayir';
        const kutu = kaydiranKutu(oge);
        const ust = oge.getBoundingClientRect().top + (kutu ? kutu.scrollTop : window.scrollY);
        oge.style.setProperty('--sohbet-ust', `${Math.round(ust)}px`);
        // Panel, alt çubuğunun örttüğü yeri kaydırma payıyla bildirir. Mesaj kutusu çubuğun altında kalmaz.
        const alt = kutu ? parseFloat(getComputedStyle(kutu).scrollPaddingBottom) || 0 : 0;
        oge.style.setProperty('--sohbet-alt', `${Math.round(alt)}px`);
      }
    };
    olc();
    // Üstteki içerik sonradan yerleşebilir. Sayfanın boyu değişince ölçüm yenilenir.
    const gozlemci = new ResizeObserver(olc);
    gozlemci.observe(document.body);
    window.addEventListener('resize', olc);
    return () => {
      gozlemci.disconnect();
      window.removeEventListener('resize', olc);
    };
  }, [durum]);

  const yenidenDene = () => {
    durumAyarla('aciliyor');
    denemeAyarla((onceki) => onceki + 1);
  };

  return (
    <div className={stiller.sayfa}>
      <SayfaBasligi
        baslik={t(`sohbet:rotalar.${adresKimligi}.baslik`)}
        aciklama={t(`sohbet:rotalar.${adresKimligi}.soru`)}
      />
      {durum === 'acik' ? null : (
        <p className={stiller.durum} role="status">
          {t(DURUM_YAZISI[durum])}
        </p>
      )}
      {yenidenSorulur ? (
        <IkincilDugme className={stiller.dugme} onClick={yenidenDene}>
          {t('sohbet:yenidenDene')}
        </IkincilDugme>
      ) : null}
      <div ref={kap} className={stiller.kap} hidden={durum !== 'acik'} />
    </div>
  );
}
