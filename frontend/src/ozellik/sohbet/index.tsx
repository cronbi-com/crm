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
type Durum = 'aciliyor' | 'acik' | 'kapali' | 'siteYoneticisi';

/** Sohbet açık değilken ekranda duran cümlenin çeviri anahtarı. */
const DURUM_YAZISI = {
  aciliyor: 'sohbet:yukleniyor',
  kapali: 'sohbet:kapali',
  siteYoneticisi: 'sohbet:siteYoneticisi',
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

/** Sohbet sitesi `Administrator` hesabını içeri almaz. Sunucu bu durumu ayrı bir hata koduyla bildirir. */
async function siteYoneticisiMi(yanit: Response): Promise<boolean> {
  if (yanit.status !== 403) return false;
  const govde = (await yanit.json()) as { kod?: unknown } | null;
  return govde?.kod === 'site-yoneticisi';
}

/**
 * Giriş yapmış kişi için tek kullanımlık kod ister. Kod alınamazsa `null` döner.
 * Hesap sohbete hiç giremiyorsa `site-yoneticisi` döner.
 */
async function girisIste(): Promise<SohbetGirisi | 'site-yoneticisi' | null> {
  try {
    const yanit = YEREL_KOD_UCU
      ? await fetch(YEREL_KOD_UCU, { method: 'POST', credentials: 'include' })
      : await govdesizGonder('/sohbet/kod');
    if (!yanit.ok) return (await siteYoneticisiMi(yanit)) ? 'site-yoneticisi' : null;
    const govde = (await yanit.json()) as { kod?: unknown; adres?: unknown };
    const adres = siteAdresi(YEREL_ADRES || govde.adres);
    return typeof govde.kod === 'string' && adres ? { kod: govde.kod, adres } : null;
  } catch {
    return null;
  }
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
      const giris = await girisIste();
      if (iptal) return;
      if (!giris) {
        kapat();
        return;
      }
      if (giris === 'site-yoneticisi') {
        durumAyarla('siteYoneticisi');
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
        kodAl: async () => {
          if (ilkKod) {
            const kod = ilkKod;
            ilkKod = null;
            return kod;
          }
          const yeni = await girisIste();
          return yeni && yeni !== 'site-yoneticisi' ? yeni.kod : null;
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
    if (durum !== 'kapali') return;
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
  }, [durum]);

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
      {durum === 'kapali' ? (
        <IkincilDugme className={stiller.dugme} onClick={yenidenDene}>
          {t('sohbet:yenidenDene')}
        </IkincilDugme>
      ) : null}
      <div ref={kap} className={stiller.kap} hidden={durum !== 'acik'} />
    </div>
  );
}
