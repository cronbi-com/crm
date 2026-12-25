import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import stiller from './eposta.module.css';
import {
  baglantilariKapat,
  duzenlenebilirYap,
  yazmayiKilitle,
  type MetinDuzenleyici,
} from './metinDuzenleme';

/**
 * Düzenlenen belgenin güvenlik kuralı. Belgede betik, resim ve ağ isteği çalışmaz. Yalnız satır içi stil çalışır.
 * Safari, betiğe kapalı (`allow-scripts` yazılmamış) çerçevede yazma olaylarını bu ekrana da iletmez.
 * O zaman kullanıcı yazar ama yazdığı kaydedilmez. Bu yüzden betiği çerçeve değil bu kural kapatır.
 * Kural belgenin en başındadır. Belgenin içindeki hiçbir şey kuraldan önce okunmaz.
 */
const BETIKSIZ_BELGE =
  '<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; ' +
  "style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'\">";

/**
 * E-postanın çerçevesi. Çerçeve yalıtılmıştır: içinde betik çalışmaz ve bağlantı açılmaz.
 * `duzenleyici` verilirse kullanıcı metinleri e-postanın üstünde değiştirir.
 *
 * Kullanıcı yazarken belge yenilenmez. Yoksa imleç kaybolur. Yeni belge kullanıcı metinden çıkınca gelir.
 * Çerçeve içeriği kadar uzar. Böylece telefonda iç içe iki kaydırma olmaz.
 */
export function EpostaCercevesi({
  html,
  guncel = true,
  surum = 0,
  etiket,
  duzenleyici,
  kilitli = false,
  tamBoy = true,
}: {
  html: string;
  /** Yanlışsa bu belge eskidir ve yenisi yoldadır. Eski belge ekrandaki metnin yerine geçmez. */
  guncel?: boolean;
  /** Değişince belge aynı olsa da çerçeve yeniden çizilir. Ekrandaki yazı belgeden farklı olabilir. */
  surum?: number;
  etiket: string;
  duzenleyici?: Pick<MetinDuzenleyici, 'yaz' | 'adVer' | 'acikMi'>;
  /** Doğruysa metinler okunur ama değişmez. E-posta giderken yazılan metin e-postaya giremez. */
  kilitli?: boolean;
  /** Yanlışsa çerçevenin boyunu kabı belirler ve belge çerçevenin içinde kayar. */
  tamBoy?: boolean;
}) {
  const cerceve = useRef<HTMLIFrameElement>(null);
  const [odakta, setOdakta] = useState(false);
  const [cizilen, setCizilen] = useState({ html, surum, sira: 0 });
  // Kullanıcı bir metni boş bıraktı. Metinden çıkınca hazır metin geri çizilir.
  const [bosKaldi, setBosKaldi] = useState(false);
  const [boy, setBoy] = useState(0);
  if (guncel && !odakta && (html !== cizilen.html || surum !== cizilen.surum || bosKaldi)) {
    // Belge aynıysa tarayıcı onu yeniden yüklemez. O zaman çerçeve baştan kurulur.
    setCizilen({ html, surum, sira: cizilen.sira + (html === cizilen.html ? 1 : 0) });
    setBosKaldi(false);
  }

  const sonDuzenleyici = useRef(duzenleyici);
  useLayoutEffect(() => {
    sonDuzenleyici.current = duzenleyici;
  });

  function boyuOlc() {
    const govde = cerceve.current?.contentDocument?.body;
    const olculen = tamBoy && govde ? Math.ceil(govde.getBoundingClientRect().height) : 0;
    // Gizli çerçevenin boyu sıfır ölçülür. Çerçeve görününce yeniden ölçülür.
    if (olculen > 0) setBoy(olculen);
  }
  const sonOlc = useRef(boyuOlc);
  useLayoutEffect(() => {
    sonOlc.current = boyuOlc;
  });
  useEffect(() => {
    const oge = cerceve.current;
    if (!oge) return undefined;
    // Ekran döner ya da daralırsa satırlar yeniden kırılır ve belgenin boyu değişir.
    const gozlemci = new ResizeObserver(() => sonOlc.current());
    gozlemci.observe(oge);
    return () => gozlemci.disconnect();
  }, [cizilen.sira]);
  useEffect(() => {
    const belge = cerceve.current?.contentDocument;
    if (belge) yazmayiKilitle(belge, kilitli);
  }, [kilitli]);

  function yuklendi(belge: Document | null) {
    if (!belge?.body) return;
    setOdakta(false);
    baglantilariKapat(belge);
    if (duzenleyici) {
      duzenlenebilirYap(belge, {
        adVer: duzenleyici.adVer,
        acikMi: duzenleyici.acikMi,
        odak: setOdakta,
        yaz: (anahtar, deger, bitti) => {
          sonDuzenleyici.current?.yaz(anahtar, deger, bitti);
          boyuOlc();
          if (bitti && deger === '') setBosKaldi(true);
        },
      });
      yazmayiKilitle(belge, kilitli);
    }
    boyuOlc();
  }

  return (
    <iframe
      key={cizilen.sira}
      ref={cerceve}
      title={etiket}
      sandbox={duzenleyici ? 'allow-same-origin allow-scripts' : 'allow-same-origin'}
      srcDoc={duzenleyici ? BETIKSIZ_BELGE + cizilen.html : cizilen.html}
      className={stiller.cerceve}
      style={tamBoy && boy > 0 ? { blockSize: `${boy}px` } : undefined}
      onLoad={(olay) => yuklendi(olay.currentTarget.contentDocument)}
    />
  );
}
