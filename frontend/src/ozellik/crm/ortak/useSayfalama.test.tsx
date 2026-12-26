/**
 * Kabul cümlesi: Uzayan liste önce ilk sayfasını çizer. Kullanıcı "Daha fazla gösterin" düğmesiyle
 * bir sayfa daha açar. Süzgeç değişince liste ilk sayfaya döner. Seçili kayıt pencerenin dışındaysa
 * pencere o kayda kadar genişler. Sayaç cümlesi kaç kaydın göründüğünü söyler.
 */
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DahaFazla, cubukBosluklari, satiriGoster, sayfaOdagi } from './Sayfali';
import {
  adresAnahtari,
  useSayfalama,
  type SayfalamaSecenekleri,
  type UzakListe,
} from './useSayfalama';
import { useRef } from 'react';

interface Satir {
  kod: string;
  ad: string;
}

const satirlar = (adet: number, onek = 'ADY'): Satir[] =>
  Array.from({ length: adet }, (_, sira) => ({
    kod: `${onek}-${String(sira + 1).padStart(4, '0')}`,
    ad: `Kayıt ${sira + 1}`,
  }));

const kodu = (satir: Satir) => satir.kod;

function ciz(ilk: Partial<SayfalamaSecenekleri<Satir>> = {}) {
  const baslangic: SayfalamaSecenekleri<Satir> = {
    satirlar: satirlar(100),
    kodu,
    boyut: 24,
    tur: 'aday',
    anahtar: 'a',
    ...ilk,
  };
  return renderHook((ozellikler: SayfalamaSecenekleri<Satir>) => useSayfalama(ozellikler), {
    initialProps: baslangic,
  });
}

describe('useSayfalama', () => {
  it('yalnız ilk sayfayı gösterir ve sayaç cümlesini yazar', () => {
    const { result } = ciz({ satirlar: satirlar(5100) });
    expect(result.current.gorunen).toHaveLength(24);
    expect(result.current.gorunen[0]?.kod).toBe('ADY-0001');
    expect(result.current.toplam).toBe(5100);
    expect(result.current.dahaVar).toBe(true);
    expect(result.current.cumle).toBe('5.100 adayın 24 tanesi görünüyor.');
    expect(result.current.odakKodu).toBeNull();
  });

  it('liste tek sayfaya sığıyorsa cümle ve düğme yoktur', () => {
    const { result } = ciz({ satirlar: satirlar(24) });
    expect(result.current.gorunen).toHaveLength(24);
    expect(result.current.dahaVar).toBe(false);
    expect(result.current.cumle).toBeNull();
  });

  it('"daha fazla" bir sayfa ekler ve odağı yeni gelen ilk satıra yollar', () => {
    const { result } = ciz();
    act(() => result.current.dahaFazla());
    expect(result.current.gorunen).toHaveLength(48);
    expect(result.current.odakKodu).toBe('ADY-0025');
    expect(result.current.cumle).toBe('100 adayın 48 tanesi görünüyor.');
    act(() => result.current.odakTamam());
    expect(result.current.odakKodu).toBeNull();
    expect(result.current.gorunen).toHaveLength(48);
  });

  it('son sayfada düğme kalkar ve cümle hepsinin göründüğünü söyler', () => {
    const { result } = ciz({ satirlar: satirlar(50) });
    act(() => result.current.dahaFazla());
    act(() => result.current.dahaFazla());
    expect(result.current.gorunen).toHaveLength(50);
    expect(result.current.dahaVar).toBe(false);
    expect(result.current.cumle).toBe('50 adayın hepsi görünüyor.');
    // Düğme yokken yeniden çağrılırsa bir şey değişmez.
    act(() => result.current.dahaFazla());
    expect(result.current.gorunen).toHaveLength(50);
  });

  it('süzgeç, arama, sıra ya da görünüm değişince ilk sayfaya döner', () => {
    const { result, rerender } = ciz();
    act(() => result.current.dahaFazla());
    act(() => result.current.dahaFazla());
    expect(result.current.gorunen).toHaveLength(72);
    rerender({ satirlar: satirlar(60), kodu, boyut: 24, tur: 'aday', anahtar: 'b' });
    expect(result.current.gorunen).toHaveLength(24);
    expect(result.current.odakKodu).toBeNull();
    expect(result.current.cumle).toBe('60 adayın 24 tanesi görünüyor.');
  });

  it('veri yenilenince pencere yerinde kalır', () => {
    const { result, rerender } = ciz();
    act(() => result.current.dahaFazla());
    rerender({ satirlar: satirlar(101), kodu, boyut: 24, tur: 'aday', anahtar: 'a' });
    expect(result.current.gorunen).toHaveLength(48);
    expect(result.current.toplam).toBe(101);
  });

  it('seçili kayıt ilk sayfada değilse pencere o kaydın sayfasına kadar genişler', () => {
    const { result, rerender } = ciz({ boyut: 30, secili: 'ADY-0070' });
    expect(result.current.gorunen).toHaveLength(90);
    expect(result.current.gorunen.some((s) => s.kod === 'ADY-0070')).toBe(true);
    expect(result.current.cumle).toBe('100 adayın 90 tanesi görünüyor.');
    // Seçim odağı taşımaz. Odak yalnız düğmeyle taşınır.
    expect(result.current.odakKodu).toBeNull();
    // Seçim ilk sayfadaki bir kayda dönünce pencere daralmaz.
    rerender({
      satirlar: satirlar(100),
      kodu,
      boyut: 30,
      tur: 'aday',
      anahtar: 'a',
      secili: 'ADY-0002',
    });
    expect(result.current.gorunen).toHaveLength(90);
    act(() => result.current.dahaFazla());
    expect(result.current.gorunen).toHaveLength(100);
    expect(result.current.odakKodu).toBe('ADY-0091');
  });

  it('listede olmayan seçim pencereyi genişletmez', () => {
    const { result } = ciz({ boyut: 30, secili: 'ADY-9999' });
    expect(result.current.gorunen).toHaveLength(30);
  });

  it('kayıtların kalanı sunucudaysa toplamı sunucudan alır ve sona gelmeden sonraki parçayı ister', () => {
    const getir = vi.fn();
    const uzak = { toplam: 45000, getir };
    const { result } = ciz({ satirlar: satirlar(100), uzak });
    expect(result.current.cumle).toBe('45.000 adayın 24 tanesi görünüyor.');
    expect(result.current.toplam).toBe(45000);
    // 100 satır geldi. İlk iki basıştan sonra 72 satır görünür, daha bir sayfalık satır vardır.
    act(() => result.current.dahaFazla());
    act(() => result.current.dahaFazla());
    expect(getir).not.toHaveBeenCalled();
    act(() => result.current.dahaFazla());
    expect(getir).toHaveBeenCalledTimes(1);
    expect(result.current.gorunen).toHaveLength(96);
    expect(result.current.odakKodu).toBe('ADY-0073');
  });

  it('gelen satırlar bitince pencere yeni parça gelir gelmez büyür', () => {
    const getir = vi.fn();
    const uzak = { toplam: 300, getir };
    const ortak = { kodu, boyut: 50, tur: 'aday' as const, anahtar: 'a', uzak };
    const { result, rerender } = ciz({ satirlar: satirlar(100), ...ortak });
    act(() => result.current.dahaFazla());
    expect(result.current.gorunen).toHaveLength(100);
    expect(result.current.dahaVar).toBe(true);
    act(() => result.current.odakTamam());
    // Satırlar daha gelmedi. Art arda basış pencereyi yalnız bir sayfa büyütür.
    act(() => result.current.dahaFazla());
    act(() => result.current.dahaFazla());
    expect(result.current.gorunen).toHaveLength(100);
    expect(result.current.odakKodu).toBeNull();
    rerender({ satirlar: satirlar(200), ...ortak });
    expect(result.current.gorunen).toHaveLength(150);
    expect(result.current.cumle).toBe('300 adayın 150 tanesi görünüyor.');
  });

  it('her kayıt türünün kendi cümlesi vardır', () => {
    const cumle = (tur: SayfalamaSecenekleri<Satir>['tur']) =>
      ciz({ tur, satirlar: satirlar(30), boyut: 10 }).result.current.cumle;
    expect(cumle('firsat')).toBe('30 fırsatın 10 tanesi görünüyor.');
    expect(cumle('kisi')).toBe('30 kişinin 10 tanesi görünüyor.');
    expect(cumle('kurum')).toBe('30 kurumun 10 tanesi görünüyor.');
    expect(cumle('gorev')).toBe('30 görevin 10 tanesi görünüyor.');
    expect(cumle('talep')).toBe('30 talebin 10 tanesi görünüyor.');
    expect(cumle('sutun')).toBe('30 sütunun 10 tanesi görünüyor.');
    expect(cumle('kayit')).toBe('30 kaydın 10 tanesi görünüyor.');
    expect(cumle('bildirim')).toBe('30 bildirimin 10 tanesi görünüyor.');
    expect(cumle('grup')).toBe('30 grubun 10 tanesi görünüyor.');
  });
});

describe('adresAnahtari', () => {
  it('süzgeç, arama ve görünüm değişince değişir. Seçili kayıt değişince değişmez', () => {
    const ilk = adresAnahtari({ gorunum: 'bolunmus', ara: 'akın', secili: 'KSI-0001' });
    expect(adresAnahtari({ secili: 'KSI-0009', ara: 'akın', gorunum: 'bolunmus' })).toBe(ilk);
    expect(adresAnahtari({ gorunum: 'bolunmus', ara: 'kara', secili: 'KSI-0001' })).not.toBe(ilk);
    expect(adresAnahtari({ gorunum: 'tablo', ara: 'akın' })).not.toBe(ilk);
    expect(adresAnahtari({ gorunum: 'bolunmus', ara: 'akın', durum: 'yeni' })).not.toBe(ilk);
  });
});

function Liste({ adet, boyut = 3, uzak }: { adet: number; boyut?: number; uzak?: UzakListe }) {
  const kap = useRef<HTMLDivElement>(null);
  const sayfalama = useSayfalama({
    satirlar: satirlar(adet),
    kodu,
    boyut,
    tur: 'aday',
    anahtar: 'a',
    uzak,
  });
  return (
    <div ref={kap}>
      <ul>
        {sayfalama.gorunen.map((satir) => (
          <li key={satir.kod} data-kod={satir.kod}>
            <span>{satir.kod}</span>
            <a href={`/crm/adaylar/${satir.kod}`}>{satir.ad}</a>
            <button type="button">Düzenleyin</button>
          </li>
        ))}
      </ul>
      <DahaFazla sayfalama={sayfalama} kapsayici={kap} />
    </div>
  );
}

describe('DahaFazla', () => {
  it('sayaç cümlesini sessizce duyurur ve düğmeyi cümleye bağlar', () => {
    render(<Liste adet={8} />);
    const cumle = screen.getByText('8 adayın 3 tanesi görünüyor.');
    expect(cumle.getAttribute('aria-live')).toBe('polite');
    const dugme = screen.getByRole('button', { name: 'Daha fazla gösterin' });
    expect(dugme.getAttribute('aria-describedby')).toBe(cumle.id);
  });

  it('düğme bir sayfa ekler ve odağı yeni gelen ilk satırın bağlantısına taşır', () => {
    render(<Liste adet={8} />);
    fireEvent.click(screen.getByRole('button', { name: 'Daha fazla gösterin' }));
    expect(screen.getAllByRole('listitem')).toHaveLength(6);
    expect(document.activeElement).toBe(screen.getByRole('link', { name: 'Kayıt 4' }));
    // Düğme yerinde kalır. Kullanıcı bir sayfa daha açabilir.
    fireEvent.click(screen.getByRole('button', { name: 'Daha fazla gösterin' }));
    expect(screen.getAllByRole('listitem')).toHaveLength(8);
    expect(document.activeElement).toBe(screen.getByRole('link', { name: 'Kayıt 7' }));
    expect(screen.queryByRole('button', { name: 'Daha fazla gösterin' })).toBeNull();
    expect(screen.getByText('8 adayın hepsi görünüyor.')).toBeTruthy();
  });

  it('sonraki parça gelmediyse bunu duyurur ve düğmeyi yerinde bırakır', () => {
    const { rerender } = render(<Liste adet={8} />);
    expect(screen.queryByRole('alert')).toBeNull();
    rerender(<Liste adet={8} uzak={{ toplam: 20, getir: () => undefined, hata: true }} />);
    expect(screen.getByRole('alert').textContent).toBe(
      'Kalan kayıtlar gelmedi. “Daha fazla gösterin” düğmesine yeniden basın.',
    );
    expect(screen.getByRole('button', { name: 'Daha fazla gösterin' })).toBeTruthy();
  });

  it('liste tek sayfaya sığıyorsa hiçbir şey çizmez', () => {
    render(<Liste adet={3} />);
    expect(screen.queryByRole('button', { name: 'Daha fazla gösterin' })).toBeNull();
    expect(screen.queryByText(/görünüyor/)).toBeNull();
  });
});

describe('sayfaOdagi', () => {
  function kok(html: string): HTMLElement {
    const oge = document.createElement('div');
    oge.innerHTML = html;
    document.body.append(oge);
    return oge;
  }

  it('satırın kendisi bağlantıysa onu, değilse içindeki ilk denetimi bulur', () => {
    const liste = kok(
      '<a data-kod="KSI-0002" href="/x">Kişi</a><li data-kod="GRV-0001"><input type="checkbox" /><a href="/y">Kayıt</a></li>',
    );
    expect(sayfaOdagi(liste, 'KSI-0002')?.tagName).toBe('A');
    expect(sayfaOdagi(liste, 'GRV-0001')?.tagName).toBe('INPUT');
  });

  it('çoklu seçimin kutusunu atlar, kaydın bağlantısını bulur', () => {
    const liste = kok(
      '<li data-kod="ADY-0002"><label data-coklu-secim=""><input type="checkbox" /></label><a href="/z">Aday</a></li>',
    );
    expect(sayfaOdagi(liste, 'ADY-0002')?.getAttribute('href')).toBe('/z');
  });

  it('tablo satırını, satır listesini ve çizelge satırını da bulur', () => {
    const liste = kok(
      '<table><tbody><tr data-row-key="ADY-0001"><td><a href="/a">A</a></td></tr>' +
        '<tr data-kayit="firsat:FRS-0001"><th><a href="/f">F</a></th></tr></tbody></table>' +
        '<ul><li data-satir="TLP-0001"><a href="/t">T</a></li></ul>',
    );
    expect(sayfaOdagi(liste, 'ADY-0001')?.getAttribute('href')).toBe('/a');
    expect(sayfaOdagi(liste, 'firsat:FRS-0001')?.getAttribute('href')).toBe('/f');
    expect(sayfaOdagi(liste, 'TLP-0001')?.getAttribute('href')).toBe('/t');
  });

  it('satır yoksa ya da satırda denetim yoksa boş döner', () => {
    const liste = kok('<li data-kod="ADY-0001"><span>Yalnız metin</span></li>');
    expect(sayfaOdagi(liste, 'ADY-0002')).toBeNull();
    expect(sayfaOdagi(liste, 'ADY-0001')).toBeNull();
    expect(sayfaOdagi(null, 'ADY-0001')).toBeNull();
  });
});

describe('satiriGoster', () => {
  const kutu = (top: number, bottom: number) =>
    ({ top, bottom, left: 16, right: 304, width: 288, height: bottom - top }) as DOMRect;

  /** 480 piksel yüksek ekran: üstte 113 piksel yapışkan çubuk, altta 64 piksel sabit çubuk. */
  function ekranKur(): void {
    const ust = document.createElement('header');
    ust.style.position = 'sticky';
    ust.getBoundingClientRect = () => kutu(0, 113);
    const alt = document.createElement('nav');
    alt.style.position = 'fixed';
    alt.getBoundingClientRect = () => kutu(416, 480);
    const icerik = document.createElement('main');
    document.body.append(ust, alt, icerik);
    vi.stubGlobal('innerHeight', 480);
    Object.defineProperty(document, 'elementFromPoint', {
      configurable: true,
      value: (_x: number, y: number) => (y < 113 ? ust : y >= 416 ? alt : icerik),
    });
  }

  function satir(top: number, bottom: number) {
    const oge = document.createElement('li');
    oge.getBoundingClientRect = () => kutu(top, bottom);
    const kaydir = vi.fn();
    oge.scrollIntoView = kaydir;
    document.body.append(oge);
    return { oge, kaydir };
  }

  afterEach(() => {
    vi.unstubAllGlobals();
    Reflect.deleteProperty(document, 'elementFromPoint');
    document.body.replaceChildren();
  });

  it('sabit üst ve alt çubuğun kapladığı yüksekliği ölçer', () => {
    ekranKur();
    expect(cubukBosluklari(160)).toEqual({ ust: 113, alt: 64 });
  });

  it('çubuk yoksa boşluk sıfırdır', () => {
    const icerik = document.createElement('main');
    document.body.append(icerik);
    vi.stubGlobal('innerHeight', 480);
    Object.defineProperty(document, 'elementFromPoint', {
      configurable: true,
      value: () => icerik,
    });
    expect(cubukBosluklari(160)).toEqual({ ust: 0, alt: 0 });
  });

  it('satır iki çubuğun arasındaysa sayfayı kaydırmaz', () => {
    ekranKur();
    const { oge, kaydir } = satir(150, 320);
    satiriGoster(oge);
    expect(kaydir).not.toHaveBeenCalled();
  });

  it('alt çubuğun altında kalan satırı çubuğun üstüne kaydırır', () => {
    ekranKur();
    const { oge, kaydir } = satir(192, 443);
    satiriGoster(oge);
    // Satır boş alana sığar. En yakın kenara kaydırılır ve çubuklar kadar pay bırakılır.
    expect(kaydir).toHaveBeenCalledWith({ block: 'nearest' });
    expect(oge.style.scrollMarginBlockStart).toBe('');
    expect(oge.style.scrollMarginBlockEnd).toBe('');
  });

  it('boş alana sığmayan satırın başını üst çubuğun altına getirir', () => {
    ekranKur();
    const { oge, kaydir } = satir(82, 478);
    let pay = '';
    kaydir.mockImplementation(() => {
      pay = `${oge.style.scrollMarginBlockStart}|${oge.style.scrollMarginBlockEnd}`;
    });
    satiriGoster(oge);
    expect(kaydir).toHaveBeenCalledWith({ block: 'start' });
    // Kaydırma sırasında satır çubuklar kadar pay taşır. Sonra pay kaldırılır.
    expect(pay).toBe('121px|72px');
    expect(oge.style.scrollMarginBlockStart).toBe('');
  });

  it('giriş hareketi süren satırda hareketin kaydıracağı kadar pay ekler', () => {
    ekranKur();
    // Yeni gelen satır 12 piksel aşağıdan yerine kayar. Ölçü hareket bitmiş gibi alınır.
    const { oge, kaydir } = satir(94, 490);
    oge.style.transform = 'matrix(1, 0, 0, 1, 0, 12)';
    let pay = '';
    kaydir.mockImplementation(() => {
      pay = `${oge.style.scrollMarginBlockStart}|${oge.style.scrollMarginBlockEnd}`;
    });
    satiriGoster(oge);
    expect(kaydir).toHaveBeenCalledWith({ block: 'start' });
    expect(pay).toBe('133px|60px');
  });

  it('hareket bitince çubukların arasında kalacak satır için sayfayı kaydırmaz', () => {
    ekranKur();
    // Satır şimdi 125 ile 412 arasında görünür. Hareket bitince 113 pikselin altına inmez.
    const { oge, kaydir } = satir(135, 412);
    oge.style.transform = 'matrix(1, 0, 0, 1, 0, 12)';
    satiriGoster(oge);
    expect(kaydir).not.toHaveBeenCalled();
  });
});
