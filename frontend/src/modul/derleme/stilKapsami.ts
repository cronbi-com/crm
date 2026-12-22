/**
 * Modül derlemesinin stil kapsamı eklentisi (PostCSS).
 *
 * Uygulamanın genel stilleri (`tasarim/temel.css`, odak, hareket) `html`, `body`, `*` ve
 * çıplak etiket seçicileri kullanır. Modül başka bir uygulamanın sayfasında çalışır.
 * Bu kurallar o sayfayı bozmasın diye her seçici modülün kök sınıfının içine alınır.
 *
 * Kök sınıf `:where()` içinde yazılır. Böylece kuralların özgüllüğü artmaz.
 * Sayfaların kendi stilleri (CSS modülleri) eskisi gibi bu kuralların önüne geçer.
 * CSS modülleri (`*.module.css`) değiştirilmez. Sınıf adları zaten benzersizdir.
 */

export const KAPSAM_SINIFI = '.sp-crm-modulu';
/** Açılır pencere katmanının sınıfı. Katman kök sınıfı da taşır. */
export const KATMAN_SINIFI = '.sp-crm-modulu-katman';
const KAPSAM = `:where(${KAPSAM_SINIFI})`;
/** Ana içerik: modülün kökü. Açılır pencere katmanı ana içerik değildir. */
const ANA_KAPSAM = `:where(${KAPSAM_SINIFI}:not(${KATMAN_SINIFI}))`;

/** Virgülleri parantezlerin dışında ayırır. `:is(a, b) c, d` iki seçicidir. */
export function seciciListesiniAyir(metin: string): string[] {
  const parcalar: string[] = [];
  let derinlik = 0;
  let baslangic = 0;
  for (let i = 0; i < metin.length; i += 1) {
    const harf = metin[i];
    if (harf === '(' || harf === '[') derinlik += 1;
    else if (harf === ')' || harf === ']') derinlik -= 1;
    else if (harf === ',' && derinlik === 0) {
      parcalar.push(metin.slice(baslangic, i));
      baslangic = i + 1;
    }
  }
  parcalar.push(metin.slice(baslangic));
  return parcalar.map((p) => p.trim()).filter(Boolean);
}

const KOK_ETIKETI = /^(?:html|body|:root)(?![\w-])/;
const HTML_DURUMU = /^html((?:\[[^\]]*\])+)\s+/;
const ANA_ICERIK = /^:where\(main\)\s+/;
const EVRENSEL = /^\*(?![\w-])/;

/**
 * Tek bir seçiciyi kök sınıfın içine alır.
 * - `html`, `body`, `:root` kök öğenin kendisi olur.
 * - `html[data-x] a` belgenin durumunu korur: `html[data-x] :where(.kok) a`.
 * - `:where(main) a` içindeki `main` kök öğe olur. Modülde `main` öğesini ev sahibi çizer.
 *   Açılır pencere katmanı bunun dışındadır. Uygulamada da açılır pencereler `main` dışındadır.
 * - `*` hem kök öğeyi hem içindeki her öğeyi seçer.
 * - Kök sınıfı zaten yazan seçici değişmez.
 */
export function seciciyiKapsa(secici: string): string {
  const s = secici.trim();
  if (s.includes(KAPSAM_SINIFI)) return s;

  const htmlDurumu = HTML_DURUMU.exec(s);
  if (htmlDurumu) return `html${htmlDurumu[1]} ${KAPSAM} ${s.slice(htmlDurumu[0].length)}`;

  if (KOK_ETIKETI.test(s)) {
    const kalan = s.replace(KOK_ETIKETI, '');
    return `${KAPSAM}${kalan}`;
  }
  if (ANA_ICERIK.test(s)) return `${ANA_KAPSAM} ${s.replace(ANA_ICERIK, '')}`;
  if (s === ':where(*)') return `:where(${KAPSAM_SINIFI}, ${KAPSAM_SINIFI} *)`;
  if (EVRENSEL.test(s)) {
    const kalan = s.replace(EVRENSEL, '');
    return `${KAPSAM}${kalan}, ${KAPSAM} *${kalan}`;
  }
  return `${KAPSAM} ${s}`;
}

/** Virgüllü seçici listesinin her seçicisini kapsar. */
export function secicileriKapsa(metin: string): string {
  return seciciListesiniAyir(metin).map(seciciyiKapsa).join(', ');
}

/** PostCSS düğümlerinin bu eklentide kullanılan kısmı. */
interface KuralDugumu {
  selector: string;
  parent?: { type: string; name?: string };
  source?: { input: { file?: string } };
}

const DOKUNULMAYAN_BLOKLAR = /^(?:-\w+-)?keyframes$|^font-face$/;

/** Dosya CSS modülü mü? CSS modülleri kapsanmaz. */
export function kapsanacakDosyaMi(dosya: string | undefined): boolean {
  if (!dosya) return false;
  const yalin = dosya.split('?')[0] ?? dosya;
  return yalin.endsWith('.css') && !yalin.endsWith('.module.css');
}

/** Genel stil dosyalarındaki kuralları modülün kök sınıfının içine alan PostCSS eklentisi. */
export function stilKapsamiEklentisi() {
  return {
    postcssPlugin: 'sp-crm-modulu-stil-kapsami',
    Rule(kural: KuralDugumu) {
      if (!kapsanacakDosyaMi(kural.source?.input.file)) return;
      const ust = kural.parent;
      if (ust?.type === 'atrule' && DOKUNULMAYAN_BLOKLAR.test(ust.name ?? '')) return;
      kural.selector = secicileriKapsa(kural.selector);
    },
  };
}
