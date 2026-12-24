import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SayfaBasligi } from '@/katalog/SayfaBasligi';
import { useTemaModu, type TemaModu } from '@/tasarim';
import stiller from './sohbet.module.css';

/**
 * Sohbet modülü ayrı bir depodan gelir ve `public/sohbet-modul/` klasöründe durağan dosyadır.
 * Tarayıcı modülü çalışma anında yükler. Böylece sohbet bu uygulamanın paketine girmez.
 */
const MODUL_ADRESI = `${import.meta.env.BASE_URL}sohbet-modul/`;
const SOHBET_ADRESI = (import.meta.env.VITE_SOHBET_ADRESI as string | undefined) ?? '';
/** Backend bu uçta, giriş yapmış kişi için sohbet sitesinden tek kullanımlık kod ister. */
const KOD_UCU = (import.meta.env.VITE_SOHBET_KOD_UCU as string | undefined) ?? '/api/v1/sohbet/kod';

type ModulTemasi = 'acik' | 'koyu';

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

async function kodAl(): Promise<string | null> {
  try {
    const yanit = await fetch(KOD_UCU, { method: 'POST', credentials: 'include' });
    if (!yanit.ok) return null;
    const govde = (await yanit.json()) as { kod?: unknown };
    return typeof govde.kod === 'string' ? govde.kod : null;
  } catch {
    return null;
  }
}

/** Sohbet sayfası. Sohbet açılamazsa sayfa hata göstermez, yalın bir cümle yazar. */
export default function SohbetSayfasi({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  const kap = useRef<HTMLDivElement>(null);
  const [kapali, kapaliAyarla] = useState(!SOHBET_ADRESI);
  const tema = modulTemasi(useTemaModu());
  // Modül bir kez bağlanır. Tema sonradan değişirse bağlantı yenilenmez, modüle yalnız yeni tema bildirilir.
  const sonTema = useRef(tema);
  const baglantiKutusu = useRef<SohbetBaglantisi | undefined>(undefined);

  useEffect(() => {
    const oge = kap.current;
    if (!SOHBET_ADRESI || !oge) return;
    let baglanti: SohbetBaglantisi | undefined;
    let iptal = false;
    modulYukle()
      .then((modul) => {
        if (iptal) return;
        baglanti = modul.sohbetModulunuBagla(oge, {
          sohbetAdresi: SOHBET_ADRESI,
          modulAdresi: MODUL_ADRESI,
          tema: sonTema.current,
          kodAl,
          gizle: () => kapaliAyarla(true),
        });
        baglantiKutusu.current = baglanti;
      })
      .catch(() => kapaliAyarla(true));
    return () => {
      iptal = true;
      baglantiKutusu.current = undefined;
      baglanti?.kaldir();
    };
  }, []);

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
        const ust = oge.getBoundingClientRect().top + window.scrollY;
        oge.style.setProperty('--sohbet-ust', `${Math.round(ust)}px`);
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
  }, [kapali]);

  return (
    <div className={stiller.sayfa}>
      <SayfaBasligi
        baslik={t(`sohbet:rotalar.${adresKimligi}.baslik`)}
        aciklama={t(`sohbet:rotalar.${adresKimligi}.soru`)}
      />
      {kapali ? (
        <p className={stiller.durum}>{t('sohbet:kapali')}</p>
      ) : (
        <div ref={kap} className={stiller.kap} />
      )}
    </div>
  );
}
