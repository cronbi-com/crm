import { describe, expect, it } from 'vitest';
import * as tokenlar from '../src/tasarim/tokenlar.ts';
import {
  ISTISNALAR,
  KALIPLAR,
  metniDenetle,
  tokenlariDenetle,
  denetlenirMi,
} from './hareket-denetim.mjs';

const izinli = [tokenlar.hareket.egri.varsayilan, tokenlar.hareket.egri.guclu];

describe('metniDenetle', () => {
  it('kötü CSS örneğini yakalar', () => {
    const kotu = `
      .a { transition: all 200ms ease; }
      .b { transition-property: all; }
      .c { transition-timing-function: cubic-bezier(0.4, 0, 0.2, 1); }
      .d { animation: donme 1s linear infinite; }
      .e { transition: opacity var(--sp-sure-kisa-acilis) ease-in-out; }
    `;
    const hatalar = metniDenetle(kotu, 'kotu.css', izinli);
    const metin = hatalar.map((hata) => hata.neden).join('\n');
    expect(metin).toContain('all');
    expect(metin).toContain('cubic-bezier');
    expect(metin).toContain('ease');
    expect(metin).toContain('linear');
    expect(metin).toContain('süre');
    expect(hatalar.some((hata) => hata.satir === 2)).toBe(true);
  });

  it('kötü TS stil nesnesini yakalar', () => {
    const kotu = `const stil = { transition: 'transform 0.3s ease-out' };`;
    expect(metniDenetle(kotu, 'kotu.tsx', izinli).length).toBeGreaterThan(0);
  });

  it('iyi örneği geçirir', () => {
    const iyi = `
      .a { transition: opacity var(--sp-sure-kisa-acilis) var(--sp-egri); }
      .b { transition-property: opacity, transform; transition-duration: var(--sp-sure-orta-kapanis); }
      .c { transition-timing-function: cubic-bezier(.65, 0, .35, 1); }
      .d { transition-timing-function: cubic-bezier(0.76, 0, 0.24, 1); }
      .g { background: linear-gradient(red, blue); }
      @media (prefers-reduced-motion: reduce) {
        .e { transition: none; }
        .f { animation: none; }
      }
    `;
    expect(metniDenetle(iyi, 'iyi.css', izinli)).toEqual([]);
  });
});

/*
 * Kasıtlı kötü örnekler. Sahibin gördüğü kusurlar bunlardır:
 * eski ve yeni içerik üst üste, hareket eden boyut ve kırpılan yazı.
 * Yeni bir bileşen bunları geri getirirse denetim durmalıdır.
 */
describe('metniDenetle: hareket tasarımı kuralları', () => {
  const nedenler = (metin, yol = 'src/ozellik/yeni/Yeni.module.css') =>
    metniDenetle(metin, yol, izinli)
      .map((hata) => hata.neden)
      .join('\n');

  it('boyut geçişini reddeder', () => {
    const kotu = `
      .panel { transition: height var(--sp-sure-orta-acilis) var(--sp-egri); }
      .liste { transition: max-height var(--sp-sure-orta-acilis) var(--sp-egri), opacity var(--sp-sure-orta-acilis) var(--sp-egri); }
      .izgara { transition: grid-template-rows var(--sp-sure-orta-acilis) var(--sp-egri); }
      .kutu { transition-property: width, padding; }
    `;
    const metin = nedenler(kotu);
    for (const ozellik of ['height', 'max-height', 'grid-template-rows', 'width', 'padding']) {
      expect(metin).toContain(`"${ozellik}"`);
    }
    expect(metin).not.toContain('"opacity"');
  });

  it('birkaç satıra yazılmış geçişin her satırını okur', () => {
    const kotu = `
      .panel {
        transition:
          opacity var(--sp-sure-orta-acilis) var(--sp-egri),
          height 300ms ease;
      }
    `;
    const metin = nedenler(kotu);
    expect(metin).toContain('"height"');
    expect(metin).toContain('300ms');
    expect(metin).toContain('"ease"');
  });

  it('TS stil nesnesindeki boyut geçişini reddeder', () => {
    const kotu = `const stil = { transition: 'max-height var(--sp-sure-orta-acilis) var(--sp-egri)' };`;
    expect(nedenler(kotu, 'src/ozellik/yeni/Yeni.tsx')).toContain('"max-height"');
  });

  it('bileşenin kendi yazdığı @keyframes kuralını reddeder', () => {
    const kotu = `
      .giren { animation: panelGir var(--sp-sure-orta-acilis) var(--sp-egri) backwards; }
      .cikan { animation: panelCik var(--sp-sure-orta-kapanis) var(--sp-egri) both; }
      @keyframes panelGir { from { opacity: 0; } to { opacity: 1; } }
      @keyframes panelCik { from { opacity: 1; } to { opacity: 0; } }
    `;
    const metin = nedenler(kotu);
    expect(metin).toContain('@keyframes');
    expect(metin).toContain('animation');
  });

  it('ortak dosyada bile kırpan ve boyut değiştiren kareyi reddeder', () => {
    const kotu = `
      @keyframes spKotu {
        from { clip-path: inset(0 0 100% 0); height: 0; }
        to { clip-path: inset(0); height: auto; }
      }
    `;
    const metin = nedenler(kotu, 'src/tasarim/hareket.css');
    expect(metin).toContain('"clip-path"');
    expect(metin).toContain('"height"');
  });

  it('eski ve yeni içeriği üst üste gösteren araçları reddeder', () => {
    const kotu = `
      import { AnimatePresence } from 'framer-motion';
      import CSSMotion from 'rc-motion';
      document.startViewTransition(() => guncelle());
    `;
    const metin = nedenler(kotu, 'src/ozellik/yeni/Yeni.tsx');
    expect(metin).toContain('framer-motion');
    expect(metin).toContain('rc-motion');
    expect(metin).toContain('startViewTransition');
    expect(nedenler('.a { view-transition-name: panel; }')).toContain('view-transition');
  });

  it('bilinmeyen geçiş kalıbını reddeder', () => {
    expect(nedenler(`<div data-gecis="capraz-solma" />`, 'src/ozellik/yeni/Yeni.tsx')).toContain(
      'capraz-solma',
    );
    expect(nedenler(`[data-gecis='uydurma'] { opacity: 1; }`)).toContain('uydurma');
  });

  it('eski Gecis kusurunun kaynağını bütün olarak reddeder', () => {
    // Bu örnek, eski ve yeni içeriği aynı hücrede üst üste oynatan eski parçanın özüdür.
    const kotu = `
      .kap > * { grid-area: 1 / 1; }
      .giren { animation: panelGir var(--sp-sure-sahne-acilis) var(--sp-egri) backwards; }
      .cikan { animation: panelCik var(--sp-sure-sahne-kapanis) var(--sp-egri) both; }
      @keyframes panelGir {
        from { transform: translateX(24px); clip-path: inset(0 0 0 16%); }
        to { transform: translateX(0); clip-path: inset(0 0 0 0); }
      }
    `;
    const hatalar = metniDenetle(kotu, 'src/katalog/Eski/Eski.module.css', izinli);
    expect(hatalar.length).toBeGreaterThanOrEqual(4);
  });

  it('iyi örnekleri geçirir', () => {
    const iyi = `
      .satir { transition: background-color var(--sp-sure-kisa-kapanis) var(--sp-egri), box-shadow var(--sp-sure-kisa-kapanis) var(--sp-egri); }
      .ok { transition: transform var(--sp-sure-orta-kapanis) var(--sp-egri); }
      .etiket { transition-property: background-color, color; }
      .bolum { transition: opacity var(--sp-sure-orta-kapanis) var(--sp-egri), display var(--sp-sure-orta-kapanis) var(--sp-egri) allow-discrete; }
      @media (prefers-reduced-motion: reduce) { .iskelet * { animation: none; } }
      .parilti { animation-duration: var(--sp-sure-uzun-acilis); animation-timing-function: var(--sp-egri); }
    `;
    expect(metniDenetle(iyi, 'src/ozellik/yeni/Yeni.module.css', izinli)).toEqual([]);
    const tsx = KALIPLAR.map((kalip) => `<div data-gecis="${kalip}" />`).join('\n');
    expect(metniDenetle(tsx, 'src/ozellik/yeni/Yeni.tsx', izinli)).toEqual([]);
  });

  it('ortak dosyadaki opacity ve transform karelerini geçirir', () => {
    const iyi = `
      [data-gecis='belir'] { animation: spBelir var(--sp-sure-orta-acilis) var(--sp-egri) backwards; }
      @keyframes spBelir { from { opacity: 0; } to { opacity: 1; } }
      @keyframes spKatmanGir { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: translateY(0); } }
    `;
    expect(metniDenetle(iyi, 'src/tasarim/hareket.css', izinli)).toEqual([]);
  });

  it('hareket bildiriminde hareket tokenı olmayan değişkeni reddeder', () => {
    const kotu = `
      .a { --x: 2s; transition: opacity var(--x) var(--sp-egri); }
      .b { transition: opacity var(--sp-sure-orta-acilis) var(--benim-egrim); }
      .c { animation-duration: var(--sp-bosluk-b2); }
    `;
    const metin = nedenler(kotu);
    expect(metin).toContain('--x');
    expect(metin).toContain('--benim-egrim');
    expect(metin).toContain('--sp-bosluk-b2');
    const iyi = `.a { transition: opacity var(--sp-sure-orta-acilis) var(--sp-egri) var(--sp-gecikme-yukleniyor); }`;
    expect(nedenler(iyi)).toBe('');
  });

  it('animation-name ile yazılan adlı animasyonu da reddeder', () => {
    expect(nedenler('.a { animation-name: panelGir; }')).toContain('panelGir');
    expect(
      nedenler(`const stil = { animationName: 'panelGir' };`, 'src/ozellik/yeni/Yeni.tsx'),
    ).toContain('panelGir');
  });

  it('normal durumda none ve sıfır süreyi reddeder, az hareket dalında kabul eder', () => {
    const kotu = `
      .a { transition: none; }
      .b { animation: none; }
      .c { transition-duration: 0ms; }
      .d { transition: opacity 0s var(--sp-egri); }
    `;
    const hatalar = metniDenetle(kotu, 'src/ozellik/yeni/Yeni.module.css', izinli);
    expect(hatalar.map((h) => h.satir).sort()).toEqual([2, 3, 4, 5]);
    expect(nedenler(`const stil = { transition: 'none' };`, 'src/ozellik/yeni/Yeni.tsx')).toContain(
      'none',
    );
    const iyi = `
      @media (prefers-reduced-motion: reduce) {
        .a { transition: none; }
        .b { animation: none; }
        .c { transition-duration: 0ms; }
      }
    `;
    expect(nedenler(iyi)).toBe('');
    // Başka bir medya sorgusu az hareket dalı değildir.
    expect(nedenler('@media (min-width: 600px) { .a { transition: none; } }')).toContain('none');
  });

  it('yalnız :hover içinde tanımlı geçişi reddeder', () => {
    const kotu = `
      .kart { background: white; }
      .kart:hover { background: black; transition: background-color var(--sp-sure-kisa-acilis) var(--sp-egri); }
      .dugme:is(:hover, :focus-visible) { transition-property: color; }
    `;
    const metin = nedenler(kotu);
    expect(metin).toContain('.kart:hover');
    expect(metin).toContain('.dugme:is(:hover, :focus-visible)');
    const iyi = `
      .kart { transition: background-color var(--sp-sure-kisa-kapanis) var(--sp-egri); }
      .kart:hover { transition: background-color var(--sp-sure-kisa-acilis) var(--sp-egri); }
      .satir { transition: color var(--sp-sure-kisa-kapanis) var(--sp-egri); }
      .satir:hover { transition-duration: var(--sp-sure-kisa-acilis); }
    `;
    expect(nedenler(iyi)).toBe('');
  });

  it('betikle yazılan hareketi ve kütüphane hareket ayarını reddeder', () => {
    const tsx = 'src/ozellik/yeni/Yeni.tsx';
    expect(nedenler(`oge.animate([{ opacity: 0 }, { opacity: 1 }], 300);`, tsx)).toContain(
      'animate',
    );
    expect(nedenler(`const tema = { token: { motionDurationMid: '0.5s' } };`, tsx)).toContain(
      'motionDurationMid',
    );
    expect(nedenler(`const tema = { token: { motion: false } };`, tsx)).toContain('motion');
    expect(nedenler(`<Modal transitionName="" maskTransitionName="" />`, tsx)).toContain(
      'transitionName',
    );
    expect(nedenler(`const secenek = { animationDurationUpdate: 900 };`, tsx)).toContain(
      'animationDurationUpdate',
    );
    expect(nedenler(`const secenek = { animationEasing: 'bounceOut' };`, tsx)).toContain(
      'animationEasing',
    );
    // Tema uyarlaması ve grafik parçası bu ayarların tek yeridir.
    expect(
      nedenler(
        `const t = { motionDurationMid: ms(hareket.sure.ortaAcilis) };`,
        'src/tasarim/tema.ts',
      ),
    ).toBe('');
  });

  it('çarpılarak uzatılan süre tokenını reddeder', () => {
    // Ekran ölçümünün bulgusu (R11): süre tokenı üçle çarpılmış, hareket 660 milisaniye sürüyordu.
    // Çarpım süre ölçeğinin üst sınırını (240 milisaniye) sessizce aşar.
    const kotu = `
      .a { animation-duration: calc(var(--sp-sure-uzun-acilis) * 3); }
      .b { transition: opacity calc(var(--sp-sure-orta-acilis) * 2) var(--sp-egri); }
      .c { transition-duration: calc(2 * var(--sp-sure-kisa-acilis)); }
    `;
    const hatalar = metniDenetle(kotu, 'src/ozellik/yeni/Yeni.module.css', izinli);
    expect(hatalar.map((h) => h.satir)).toEqual([2, 3, 4]);
    expect(hatalar[0].neden).toContain('çarp');
    // Tokenın kendisi ve gecikme olarak kullanımı serbesttir.
    const iyi = `.a { transition: opacity var(--sp-sure-orta-acilis) var(--sp-egri) var(--sp-sure-kisa-acilis); }`;
    expect(nedenler(iyi)).toBe('');
  });

  it('süs hareketinin uzun süresi yalnız kayıtlı dosyada ve kayıtlı çarpanla geçerlidir', () => {
    const suslu = ISTISNALAR.filter((i) => i.icerir.includes('calc(var(--sp-sure-'));
    expect(suslu.length).toBeGreaterThan(0);
    for (const istisna of suslu) {
      const css = `.a { animation-duration: ${istisna.icerir}; }`;
      expect(nedenler(css, istisna.yol), istisna.icerir).toBe('');
      expect(nedenler(css), istisna.icerir).toContain('çarp');
    }
  });

  it('istisna yalnız kayıtlı dosyada ve kayıtlı bildirimde geçerlidir', () => {
    expect(ISTISNALAR.length).toBeGreaterThan(0);
    for (const istisna of ISTISNALAR) {
      expect(istisna.neden.length, istisna.yol).toBeGreaterThan(20);
    }
    const bildirim = `.cubuk { transition: left var(--sp-sure-orta-acilis) var(--sp-egri), width var(--sp-sure-orta-acilis) var(--sp-egri); }`;
    // Aynı bildirim başka bir dosyada hatadır.
    expect(nedenler(bildirim)).toContain('"left"');
  });
});

describe('tokenlariDenetle', () => {
  it('gerçek tokenları geçirir', () => {
    expect(tokenlariDenetle(tokenlar.hareket)).toEqual([]);
  });

  it('yanlış eğriyi ve sıfır süreyi yakalar', () => {
    const kotu = {
      egri: { varsayilan: 'ease', guclu: tokenlar.hareket.egri.guclu },
      sure: { ...tokenlar.hareket.sure, kisaKapanis: 0 },
    };
    expect(tokenlariDenetle(kotu).length).toBe(2);
  });

  it('uzun süreyi ve kapanışı olmayan açılışı yakalar', () => {
    const uzun = { ...tokenlar.hareket, sure: { ...tokenlar.hareket.sure, uzunAcilis: 520 } };
    expect(tokenlariDenetle(uzun).join('\n')).toContain('uzunAcilis');
    const kapanissiz = Object.fromEntries(
      Object.entries(tokenlar.hareket.sure).filter(([ad]) => ad !== 'kisaKapanis'),
    );
    const eksik = { ...tokenlar.hareket, sure: kapanissiz };
    expect(tokenlariDenetle(eksik).join('\n')).toContain('kisaKapanis');
  });
});

describe('denetlenirMi', () => {
  it('testleri ve üretilen API tiplerini atlar', () => {
    expect(denetlenirMi('src/katalog/A/A.tsx')).toBe(true);
    expect(denetlenirMi('src/tasarim/temel.css')).toBe(true);
    expect(denetlenirMi('src/katalog/A/A.test.tsx')).toBe(false);
    expect(denetlenirMi('src/baglanti/api/tipler.ts')).toBe(false);
    expect(denetlenirMi('src/katalog/A/A.md')).toBe(false);
  });
});
