import { renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { sarmalayici } from '@/test/sarmalayici';
import { useAdresBasligi } from './useAdresBasligi';

/**
 * Kabul cümlesi: Ekran sorusu role uyar.
 * Yönetim ekibi ortağa yazılmış soruyu görmez. Ayrı soru yoksa ortak soru kullanılır.
 */
describe('useAdresBasligi', () => {
  it('adresin başlığını ve sorusunu döner', () => {
    const { result } = renderHook(() => useAdresBasligi('hakedis-ay'), {
      wrapper: sarmalayici('ortak'),
    });
    expect(result.current.baslik).toBe('Aylık hakediş');
    expect(result.current.soru).toBe('Bu ayki hakedişim nereden geldi?');
  });

  it('bulunamadı kimliği için hata metnini döner', () => {
    const { result } = renderHook(() => useAdresBasligi('hata-404'), {
      wrapper: sarmalayici('ortak'),
    });
    expect(result.current.baslik).toBe('Sayfa bulunamadı');
  });

  it('bilinmeyen kimlikte uygulama adını döner', () => {
    const { result } = renderHook(() => useAdresBasligi('boyle-bir-kimlik-yok'), {
      wrapper: sarmalayici('ortak'),
    });
    expect(result.current.baslik).toBe('Satış Ortaklığı');
    expect(result.current.soru).toBe('');
  });

  it('ortak ortağa yazılmış soruyu görür', async () => {
    const { result } = renderHook(() => useAdresBasligi('bugun'), {
      wrapper: sarmalayici('ortak'),
    });
    await waitFor(() =>
      expect(result.current.soru).toBe('Bu ay ne kadar kazandım? Ne zaman ödenecek?'),
    );
  });

  it('yönetim ekibi kendi sorusunu görür', async () => {
    const { result } = renderHook(() => useAdresBasligi('bugun'), {
      wrapper: sarmalayici('sahip'),
    });
    await waitFor(() =>
      expect(result.current.soru).toBe('Bu ay ortaklar ne kazandı? Ödemeler ne zaman?'),
    );
  });

  it('ayrı soru yoksa yönetim ekibi de ortak soruyu görür', async () => {
    const { result } = renderHook(() => useAdresBasligi('hakedis-satir'), {
      wrapper: sarmalayici('muhasebe'),
    });
    await waitFor(() => expect(result.current.soru).toBe('Bu tutar neden bu kadar?'));
  });
});
