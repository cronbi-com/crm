import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ORNEK_MODEL } from '@/katalog/VeriGorunumu/ornekVeri';
import { VeriTablosu } from './VeriTablosu';

describe('VeriTablosu', () => {
  it('tabloyu kendi kaydırma bölgesi içinde gösterir', () => {
    render(<VeriTablosu model={ORNEK_MODEL} baslik="Ödüller" />);
    const bolge = screen.getByRole('region', { name: 'Ödüller tablosu' });
    expect(bolge).toHaveAttribute('tabindex', '0');
    expect(within(bolge).getByRole('table')).toBeInTheDocument();
  });

  it('sütun başlıklarını ve uzun adları bölmeden gösterir', () => {
    render(<VeriTablosu model={ORNEK_MODEL} baslik="Ödüller" />);
    const basliklar = screen.getAllByRole('columnheader').map((h) => h.textContent);
    expect(basliklar).toEqual(['Ödül adı', 'Kayıt kodu', 'Tutar', 'Tarih', 'Durum', 'Açıklama']);
    expect(screen.getByText('Mevcut müşteri tavsiye ödülü')).toBeInTheDocument();
    expect(screen.getByText('istoc-cozum-01')).toBeInTheDocument();
  });

  it('sütunlara içerik türüne göre en az genişlik verir', () => {
    render(<VeriTablosu model={ORNEK_MODEL} baslik="Ödüller" />);
    const tarihBasligi = screen.getByRole('columnheader', { name: 'Tarih' });
    expect(tarihBasligi.style.minWidth).toBe('14rem');
  });

  it('bağlantı verilince birincil hücreyi bağlantı yapar', () => {
    render(
      <VeriTablosu
        model={{ ...ORNEK_MODEL, satirBaglantisi: (s) => `/oduller/${s.kimlik}` }}
        baslik="Ödüller"
      />,
    );
    expect(screen.getByRole('link', { name: 'Yeni mağaza açılış ödülü' })).toHaveAttribute(
      'href',
      '/oduller/istoc-cozum-02',
    );
  });
});

/**
 * Kabul cümlesi: Tablo sığmıyorsa kullanıcı yana kaydığını görür ve nasıl kaydıracağını bilir.
 * Tablo sığıyorsa hiçbir işaret çizilmez.
 */
describe('VeriTablosu yana kaydırma', () => {
  afterEach(() => vi.restoreAllMocks());

  /** jsdom yerleşim yapmaz. Bölge 600 piksel, her sütun 200 pikseldir. */
  function olculeriKur(toplam: number) {
    const { prototype } = HTMLElement;
    vi.spyOn(prototype, 'clientWidth', 'get').mockReturnValue(600);
    vi.spyOn(prototype, 'scrollWidth', 'get').mockReturnValue(toplam);
    vi.spyOn(prototype, 'offsetWidth', 'get').mockReturnValue(200);
    vi.spyOn(prototype, 'offsetLeft', 'get').mockImplementation(function (this: HTMLElement) {
      return this.tagName === 'TH' ? (this as HTMLTableCellElement).cellIndex * 200 : 0;
    });
  }
  const bolge = () => screen.getByRole('region', { name: 'Ödüller tablosu' });
  const serit = () => screen.queryByRole('group', { name: 'Ödüller tablosunu yana kaydırın' });
  const dugme = (yon: 'sola' | 'sağa') =>
    screen.getByRole('button', { name: `Ödüller tablosunu ${yon} kaydırın` });
  const kay = (sol: number) => {
    bolge().scrollLeft = sol;
    fireEvent.scroll(bolge());
  };

  it('tablo sığıyorsa hiçbir işaret çizmez', () => {
    olculeriKur(600);
    const { container } = render(<VeriTablosu model={ORNEK_MODEL} baslik="Ödüller" />);
    expect(serit()).toBeNull();
    expect(container.querySelector('[data-kenar]')).toBeNull();
  });

  it('gizli sütunları sayar ve yalnız içerik olan kenarda gölge gösterir', () => {
    olculeriKur(1200);
    const { container } = render(<VeriTablosu model={ORNEK_MODEL} baslik="Ödüller" />);
    const kenar = (ad: string) =>
      container.querySelector(`[data-kenar="${ad}"]`)?.getAttribute('data-acik');
    expect(serit()).toHaveTextContent('Sağda 3 sütun daha var.');
    expect([kenar('sol'), kenar('sag')]).toEqual(['false', 'true']);

    kay(200);
    expect(serit()).toHaveTextContent('Solda 1, sağda 2 sütun daha var.');
    expect([kenar('sol'), kenar('sag')]).toEqual(['true', 'true']);

    kay(600);
    expect(serit()).toHaveTextContent('Solda 3 sütun daha var.');
    expect([kenar('sol'), kenar('sag')]).toEqual(['true', 'false']);
  });

  it('düğme bölgeyi kaydırır, sona gelince kapanır ama odağı kaybetmez', () => {
    olculeriKur(1200);
    render(<VeriTablosu model={ORNEK_MODEL} baslik="Ödüller" />);
    const kaydir = vi.fn();
    bolge().scrollBy = kaydir;
    expect(dugme('sola')).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(dugme('sola'));
    expect(kaydir).not.toHaveBeenCalled();
    fireEvent.click(dugme('sağa'));
    expect(kaydir).toHaveBeenCalledWith({ left: 480, behavior: 'smooth' });

    dugme('sağa').focus();
    kay(600);
    expect(dugme('sağa')).toHaveAttribute('aria-disabled', 'true');
    expect(dugme('sağa')).toHaveFocus();
  });

  it('az hareket tercihinde hemen kaydırır', () => {
    olculeriKur(1200);
    vi.spyOn(window, 'matchMedia').mockImplementation(
      (sorgu) => ({ matches: sorgu.includes('reduce'), media: sorgu }) as MediaQueryList,
    );
    render(<VeriTablosu model={ORNEK_MODEL} baslik="Ödüller" />);
    const kaydir = vi.fn();
    bolge().scrollBy = kaydir;
    fireEvent.click(dugme('sağa'));
    expect(kaydir).toHaveBeenCalledWith({ left: 480, behavior: 'auto' });
  });

  it('çubuğun yerini tabloyu içermeyen satıra yazar', () => {
    olculeriKur(1200);
    const { container } = render(<VeriTablosu model={ORNEK_MODEL} baslik="Ödüller" />);
    kay(300);
    expect(serit()?.style.getPropertyValue('--tutamak-yeri')).toBe('0.5');
    expect(serit()?.style.getPropertyValue('--tutamak-boyu')).toBe('0.5');
    for (const oge of container.querySelectorAll<HTMLElement>('[style*="--tutamak"]')) {
      expect(oge.querySelector('table')).toBeNull();
    }
  });

  it('yalnız kesik sütun kaldıysa sayı vermez', () => {
    olculeriKur(1200);
    render(<VeriTablosu model={ORNEK_MODEL} baslik="Ödüller" />);
    kay(500);
    expect(serit()).toHaveTextContent('Solda 2 sütun, sağda devamı var.');
    kay(100);
    expect(serit()).toHaveTextContent('Sağda 2 sütun, solda devamı var.');
  });

  it('yeni konumu yalnız düğmeyle kaydırınca bildirir', () => {
    olculeriKur(1200);
    render(<VeriTablosu model={ORNEK_MODEL} baslik="Ödüller" />);
    bolge().scrollBy = vi.fn();
    const duyuru = () => screen.getByRole('status');
    expect(duyuru()).toHaveAttribute('aria-live', 'polite');
    expect(duyuru()).toBeEmptyDOMElement();
    kay(200);
    expect(duyuru()).toBeEmptyDOMElement();

    // 200 + 480 en sona, 600 piksele denk gelir. Bildirim varılacak yeri söyler.
    dugme('sağa').focus();
    fireEvent.click(dugme('sağa'));
    expect(duyuru()).toHaveTextContent('Solda 3 sütun daha var.');
    kay(400);
    expect(duyuru()).toHaveTextContent('Solda 3 sütun daha var.');
    // Düğmeden ayrılınca eski cümle okunmaz.
    fireEvent.blur(dugme('sağa'));
    expect(duyuru()).toBeEmptyDOMElement();
  });
});
