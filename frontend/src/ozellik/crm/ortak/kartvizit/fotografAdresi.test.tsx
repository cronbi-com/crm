/**
 * Kabul cümlesi: Kart fotoğrafı `data:` adresiyle görünür. Panelin güvenlik kuralı `blob:` resmini açmaz.
 * Geç okunan eski fotoğraf yeni fotoğrafın yerine yazılmaz.
 */
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fotografiKucult } from '../../saha/fotograf';
import { useFotografAdresi, veriAdresi } from './fotografAdresi';

const foto = (metin: string, tur = 'image/jpeg') => new Blob([metin], { type: tur });

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** Okumayı test bitirir. Böylece geç gelen sonuç denenir. */
function elleOkunan() {
  const okuyucular: { bitir: (adres: string) => void; boz: () => void }[] = [];
  class Okuyucu {
    result: string | null = null;
    error = new Error('okunamadı');
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    readAsDataURL() {
      okuyucular.push({
        bitir: (adres) => {
          this.result = adres;
          this.onload?.();
        },
        boz: () => this.onerror?.(),
      });
    }
  }
  vi.stubGlobal('FileReader', Okuyucu);
  return okuyucular;
}

describe('veriAdresi', () => {
  it('fotoğrafı `data:` adresine çevirir', async () => {
    expect(await veriAdresi(foto('abc'))).toBe('data:image/jpeg;base64,YWJj');
  });

  it('verilen türü yazar: sunucu dosyayı indirme türüyle gönderir', async () => {
    const adres = await veriAdresi(foto('abc', 'application/octet-stream'), 'image/jpeg');
    expect(adres).toBe('data:image/jpeg;base64,YWJj');
  });
});

describe('useFotografAdresi', () => {
  it('okunurken adres yoktur, okununca gelir', async () => {
    const resim = foto('abc');
    const { result } = renderHook(() => useFotografAdresi(resim));
    expect(result.current.adres).toBeUndefined();
    await waitFor(() => expect(result.current.adres).toBe('data:image/jpeg;base64,YWJj'));
  });

  it('fotoğraf değişince geç gelen eski sonuç yazılmaz', async () => {
    const okuyucular = elleOkunan();
    const [bir, iki] = [foto('bir'), foto('iki')];
    const { result, rerender } = renderHook(({ resim }) => useFotografAdresi(resim), {
      initialProps: { resim: bir },
    });
    rerender({ resim: iki });
    await act(async () => okuyucular[1]?.bitir('data:iki'));
    expect(result.current.adres).toBe('data:iki');
    await act(async () => okuyucular[0]?.bitir('data:bir'));
    expect(result.current.adres).toBe('data:iki');
  });

  it('yeni fotoğraf okunurken eski fotoğraf görünmez', async () => {
    const okuyucular = elleOkunan();
    const [bir, iki] = [foto('bir'), foto('iki')];
    const { result, rerender } = renderHook(({ resim }) => useFotografAdresi(resim), {
      initialProps: { resim: bir },
    });
    await act(async () => okuyucular[0]?.bitir('data:bir'));
    rerender({ resim: iki });
    expect(result.current.adres).toBeUndefined();
  });

  it('okunamayan, bulunamayan ve çizilemeyen fotoğraf `null` döner', async () => {
    const okuyucular = elleOkunan();
    const resim = foto('abc');
    const bozuk = renderHook(() => useFotografAdresi(resim));
    await act(async () => okuyucular[0]?.boz());
    expect(bozuk.result.current.adres).toBeNull();

    expect(renderHook(() => useFotografAdresi(null)).result.current.adres).toBeNull();

    const cizilmeyen = renderHook(() => useFotografAdresi(resim));
    await act(async () => okuyucular[1]?.bitir('data:abc'));
    act(() => cizilmeyen.result.current.cizilemedi());
    expect(cizilmeyen.result.current.adres).toBeNull();
  });
});

describe('fotografiKucult', () => {
  it('eski tarayıcının yedek yolu da resmi `data:` adresiyle açar', async () => {
    const adresler: string[] = [];
    class Resim {
      width = 10;
      height = 10;
      set src(adres: string) {
        adresler.push(adres);
      }
      decode = () => Promise.resolve();
    }
    vi.stubGlobal('createImageBitmap', undefined);
    vi.stubGlobal('Image', Resim);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      drawImage: vi.fn(),
    } as never);
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((bitti) =>
      bitti(foto('küçük')),
    );
    await fotografiKucult(new File(['abc'], 'kart.png', { type: 'image/png' }));
    expect(adresler).toEqual(['data:image/png;base64,YWJj']);
  });
});
