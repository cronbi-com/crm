import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ornekVeriyiCanliTut } from './canliTutma';

/** jsdom'da servis çalışanı yoktur. Testler sahte bir çalışan koyar. */
function calisanKoy(deger: unknown): void {
  Object.defineProperty(window.navigator, 'serviceWorker', { configurable: true, value: deger });
}

function gorunurlukAyarla(durum: DocumentVisibilityState): void {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => durum });
}

describe('ornekVeriyiCanliTut', () => {
  const iletiGonder = vi.fn();
  let birak: () => void = () => {};

  beforeEach(() => {
    iletiGonder.mockClear();
    calisanKoy({ controller: { postMessage: iletiGonder } });
    gorunurlukAyarla('visible');
    birak = ornekVeriyiCanliTut();
  });

  afterEach(() => {
    birak();
    Reflect.deleteProperty(window.navigator, 'serviceWorker');
    Reflect.deleteProperty(document, 'visibilityState');
  });

  it('kurulurken ileti yollamaz', () => {
    expect(iletiGonder).not.toHaveBeenCalled();
  });

  it('sekme yeniden görününce sayfayı çalışana tanıtır', () => {
    document.dispatchEvent(new Event('visibilitychange'));
    expect(iletiGonder).toHaveBeenCalledExactlyOnceWith('MOCK_ACTIVATE');
  });

  it('sekme gizlenince ileti yollamaz', () => {
    gorunurlukAyarla('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    expect(iletiGonder).not.toHaveBeenCalled();
  });

  it('pencere öne gelince sayfayı çalışana tanıtır', () => {
    window.dispatchEvent(new Event('focus'));
    expect(iletiGonder).toHaveBeenCalledExactlyOnceWith('MOCK_ACTIVATE');
  });

  it('sayfa önbellekten geri gelince sayfayı çalışana tanıtır', () => {
    window.dispatchEvent(new Event('pageshow'));
    expect(iletiGonder).toHaveBeenCalledExactlyOnceWith('MOCK_ACTIVATE');
  });

  it('sayfayı yöneten çalışan yoksa hata vermez', () => {
    calisanKoy({ controller: null });
    expect(() => window.dispatchEvent(new Event('focus'))).not.toThrow();
    expect(iletiGonder).not.toHaveBeenCalled();
  });

  it('bırakınca olayları dinlemez', () => {
    birak();
    window.dispatchEvent(new Event('focus'));
    document.dispatchEvent(new Event('visibilitychange'));
    expect(iletiGonder).not.toHaveBeenCalled();
  });
});
