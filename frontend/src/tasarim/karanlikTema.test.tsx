import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act, render, screen } from '@testing-library/react';
import { theme } from 'antd';
import { describe, expect, it } from 'vitest';
import { cssDegiskenleri, cssMetni, TEMA_OZNITELIGI } from './cssDegiskenleri';
import { KoyuBolum } from './KoyuBolum';
import { TasarimSaglayici, useTemaModu } from './TasarimSaglayici';
import { karanlikTema, koyuTema, sayfaTemasi } from './tema';
import type { TemaKaynagi, TemaModu } from './temaSecimi';
import { BOLGELER, durumRenkleri, golgeler, markaliRenkler, markalar } from './tokenlar';

/**
 * Kabul cümlesi: Karanlık temada bütün ekran koyu renkleri kullanır.
 * Her renk tokenının karanlık değeri vardır. Bileşenler renk yazmaz, yalnız tokenı kullanır.
 */
function elleKaynak(ilk: TemaModu): TemaKaynagi & { degistir: (yeni: TemaModu) => void } {
  let mod = ilk;
  const dinleyenler = new Set<() => void>();
  return {
    oku: () => mod,
    aboneOl(bildir) {
      dinleyenler.add(bildir);
      return () => dinleyenler.delete(bildir);
    },
    degistir(yeni) {
      mod = yeni;
      for (const bildir of dinleyenler) bildir();
    },
  };
}

function Prob({ ad }: { ad: string }) {
  const { token } = theme.useToken();
  const mod = useTemaModu();
  return (
    <span data-testid={ad}>
      {mod} {token.colorBgContainer} {token.colorText} {token.colorPrimary}
    </span>
  );
}

describe('karanlık renk tokenları', () => {
  it('her bölge aynı renk adlarını taşır', () => {
    for (const marka of Object.keys(markalar) as (keyof typeof markalar)[]) {
      const setler = markaliRenkler(marka);
      const adlar = Object.keys(setler.acik).sort();
      for (const bolge of BOLGELER) {
        expect(Object.keys(setler[bolge]).sort(), `${marka} ${bolge}`).toEqual(adlar);
        expect(Object.keys(durumRenkleri[bolge]).sort()).toEqual(
          Object.keys(durumRenkleri.acik).sort(),
        );
      }
    }
    expect(Object.keys(golgeler.karanlik).sort()).toEqual(Object.keys(golgeler.aydinlik).sort());
  });

  it('karanlık sayfa, karanlık temadaki koyu bölüm ve sıradan yüzey birbirinden ayrıdır', () => {
    const { karanlik, karanlikKoyu } = markaliRenkler('istoc');
    expect(karanlikKoyu.zemin).not.toBe(karanlik.zemin);
    expect(karanlikKoyu.zemin).not.toBe(karanlik.yuzey);
    expect(karanlikKoyu.zemin).not.toBe(karanlik.yuzeyIkincil);
  });
});

describe('karanlık CSS değişkenleri', () => {
  it('karanlık sayfa açık sayfanın bütün renk, durum ve gölge değişkenlerini yeniden yazar', () => {
    const acik = cssDegiskenleri('istoc', 'acik');
    const karanlik = cssDegiskenleri('istoc', 'karanlik');
    const temaliAdlar = Object.keys(acik).filter((ad) =>
      /^--sp-(renk|durum|golge|odak-renk)/.test(ad),
    );
    expect(temaliAdlar.length).toBeGreaterThan(30);
    for (const ad of temaliAdlar) expect(karanlik[ad], ad).toBeTruthy();
    expect(karanlik['--sp-renk-zemin']).toBe(markaliRenkler('istoc').karanlik.zemin);
    expect(karanlik['--sp-golge-yuzey']).toBe(golgeler.karanlik.yuzey);
    // Yazı ve boşluk temaya bağlı değildir.
    expect(karanlik['--sp-yazi-govde']).toBeUndefined();
  });

  it('stil metni temayı öznitelikle açar ve color-scheme değerini yazar', () => {
    const metin = cssMetni('istoc');
    const { karanlik, karanlikKoyu } = markaliRenkler('istoc');
    const sayfa = new RegExp(
      `\\[${TEMA_OZNITELIGI}='karanlik'\\] \\{\\s*color-scheme: dark;[^}]*--sp-renk-zemin: ${karanlik.zemin};`,
    );
    expect(metin).toMatch(sayfa);
    expect(metin).toMatch(/\[data-sp-tema='aydinlik'\] \{\s*color-scheme: light;/);
    const bolum = new RegExp(
      `\\[${TEMA_OZNITELIGI}='karanlik'\\] \\.sp-koyu \\{[^}]*--sp-renk-zemin: ${karanlikKoyu.zemin};`,
    );
    expect(metin).toMatch(bolum);
    // Karanlık kurallar açık kurallardan sonra gelir. Aynı özgüllükte sonraki kural kazanır.
    expect(metin.indexOf("[data-sp-tema='karanlik'] {")).toBeGreaterThan(metin.indexOf(':root {'));
    expect(metin.indexOf("[data-sp-tema='karanlik'] .sp-koyu")).toBeGreaterThan(
      metin.indexOf('.sp-koyu {'),
    );
  });
});

describe('karanlık antd teması', () => {
  it('yüzey, metin ve durum renklerini karanlık tokenlardan alır', () => {
    const tema = karanlikTema('istoc');
    const { karanlik } = markaliRenkler('istoc');
    expect(tema.token?.colorBgLayout).toBe(karanlik.zemin);
    expect(tema.token?.colorBgContainer).toBe(karanlik.yuzey);
    expect(tema.token?.colorBgElevated).toBe(karanlik.yuzey);
    expect(tema.token?.colorText).toBe(karanlik.metin);
    expect(tema.token?.colorPrimary).toBe(karanlik.birincil);
    expect(tema.token?.colorErrorBg).toBe(durumRenkleri.karanlik.hata.zemin);
    expect(tema.token?.boxShadowSecondary).toBe(golgeler.karanlik.acilir);
  });

  it('karanlık temadaki koyu bölüm yükseltilmiş yüzey renklerini kullanır', () => {
    const { koyu, karanlikKoyu } = markaliRenkler('segika');
    expect(koyuTema('segika').token?.colorBgContainer).toBe(koyu.yuzey);
    expect(koyuTema('segika', 'karanlik').token?.colorBgContainer).toBe(karanlikKoyu.yuzey);
    expect(koyuTema('segika', 'karanlik').token?.colorPrimary).toBe(karanlikKoyu.birincil);
  });
});

describe('antd işaretleri her bölgede okunur', () => {
  // İnceleme bulgusu: karanlık sayfada onay işareti ve topuz beyaz kalıyordu, zemin kâğıt rengiydi.
  for (const bolge of BOLGELER) {
    it(`${bolge}: onay işareti, seçim noktası, anahtar topuzu ve ipucu bölgenin rengini alır`, () => {
      const mod = bolge === 'karanlik' || bolge === 'karanlikKoyu' ? 'karanlik' : 'aydinlik';
      const koyuBolum = bolge === 'koyu' || bolge === 'karanlikKoyu';
      const tema = koyuBolum ? koyuTema('istoc', mod) : sayfaTemasi('istoc', mod);
      const renkler = markaliRenkler('istoc')[bolge];
      const parca = tema.components ?? {};
      expect(parca.Checkbox?.colorWhite).toBe(renkler.birincilUstuMetin);
      expect(parca.Radio?.colorWhite).toBe(renkler.birincilUstuMetin);
      expect(parca.Switch?.handleBg).toBe(renkler.birincilUstuMetin);
      expect(parca.Switch?.colorTextQuaternary).toBe(renkler.kenar);
      expect(tema.token?.colorBgSpotlight).toBe(renkler.ipucuZemin);
      expect(parca.Tooltip?.colorTextLightSolid).toBe(renkler.ipucuMetin);
    });
  }
});

describe('TasarimSaglayici: tema', () => {
  it('kaynak karanlıksa antd karanlık temayı alır ve öznitelik hedeflere yazılır', () => {
    const kok = document.createElement('div');
    const katman = document.createElement('div');
    document.body.append(kok, katman);
    render(
      <TasarimSaglayici
        marka="istoc"
        temaKaynagi={elleKaynak('karanlik')}
        temaHedefleri={[kok, katman]}
      >
        <Prob ad="sayfa" />
        <KoyuBolum>
          <Prob ad="bolum" />
        </KoyuBolum>
      </TasarimSaglayici>,
    );
    const { karanlik, karanlikKoyu } = markaliRenkler('istoc');
    expect(screen.getByTestId('sayfa')).toHaveTextContent(
      `karanlik ${karanlik.yuzey} ${karanlik.metin} ${karanlik.birincil}`,
    );
    expect(screen.getByTestId('bolum')).toHaveTextContent(
      `karanlik ${karanlikKoyu.yuzey} ${karanlikKoyu.metin} ${karanlikKoyu.birincil}`,
    );
    expect(kok.getAttribute(TEMA_OZNITELIGI)).toBe('karanlik');
    expect(katman.getAttribute(TEMA_OZNITELIGI)).toBe('karanlik');
    kok.remove();
    katman.remove();
  });

  it('kaynak değişince tema yeniden yükleme olmadan değişir', () => {
    const kaynak = elleKaynak('aydinlik');
    const kok = document.createElement('div');
    document.body.append(kok);
    const { unmount } = render(
      <TasarimSaglayici marka="istoc" temaKaynagi={kaynak} temaHedefleri={[kok]}>
        <Prob ad="sayfa" />
      </TasarimSaglayici>,
    );
    const { acik, karanlik } = markaliRenkler('istoc');
    expect(screen.getByTestId('sayfa')).toHaveTextContent(`aydinlik ${acik.yuzey}`);
    expect(kok.getAttribute(TEMA_OZNITELIGI)).toBe('aydinlik');
    act(() => kaynak.degistir('karanlik'));
    expect(screen.getByTestId('sayfa')).toHaveTextContent(`karanlik ${karanlik.yuzey}`);
    expect(kok.getAttribute(TEMA_OZNITELIGI)).toBe('karanlik');
    expect(kok.style.colorScheme).toBe('dark');
    act(() => kaynak.degistir('aydinlik'));
    expect(kok.getAttribute(TEMA_OZNITELIGI)).toBe('aydinlik');
    unmount();
    // Sağlayıcı kalkınca öznitelik de kalkar.
    expect(kok.hasAttribute(TEMA_OZNITELIGI)).toBe(false);
    kok.remove();
  });

  it('kaynak verilmezse sistemi izler ve temayı html öğesine yazar', () => {
    const { unmount } = render(
      <TasarimSaglayici marka="istoc">
        <Prob ad="sayfa" />
      </TasarimSaglayici>,
    );
    // Test ortamında sistem tercihi aydınlıktır.
    expect(screen.getByTestId('sayfa')).toHaveTextContent('aydinlik');
    expect(document.documentElement.getAttribute(TEMA_OZNITELIGI)).toBe('aydinlik');
    unmount();
  });
});

describe('index.html', () => {
  it('ilk boyamada doğru zemin rengini verir. Uygulama yüklenirken yanlış tema parlamaz', () => {
    // Biçimleyici renk kodunu küçük harfe çevirir. Karşılaştırma harf büyüklüğüne bakmaz.
    const html = readFileSync(resolve(process.cwd(), 'index.html'), 'utf8').toLowerCase();
    const { acik, karanlik } = markaliRenkler('istoc');
    expect(html).toContain('<meta name="color-scheme" content="light dark" />');
    expect(html).toContain(`background: ${acik.zemin.toLowerCase()}`);
    expect(html).toContain(`background: ${karanlik.zemin.toLowerCase()}`);
    expect(html).toMatch(/@media \(prefers-color-scheme: dark\)/);
  });
});
