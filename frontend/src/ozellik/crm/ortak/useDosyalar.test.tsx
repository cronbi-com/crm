/**
 * Kabul cümlesi: Kullanıcı kaydın dosyalarını görür, dosya ekler ve dosyayı onaylayarak siler.
 * Dosyayı sunucu denetler. Sunucunun ret cümlesi ekranda yazar.
 */
import { File as NodeDosyasi } from 'node:buffer';
import { act } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { crmSifirla } from '@/baglanti/api/mock/crm';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import type { KayitTuru } from '../sorgular';
import { bekle, hookCiz } from '../test/hookCiz';
import { useDosyalar } from './useDosyalar';

const ciz = (tur: KayitTuru, kod: string, rol: Parameters<typeof hookCiz>[1] = 'ortak') =>
  hookCiz(() => useDosyalar(tur, kod), rol, '/crm', '/crm');

beforeAll(async () => {
  sunucu.listen({ onUnhandledFrame: 'error' });
  // jsdom kendi FormData ve File sınıflarını kurar. Node fetch bu sınıfları çok parçalı
  // gövdeye çeviremez. Bu testte Node'un kendi sınıfları kullanılır. Tarayıcıda sorun yoktur.
  const yerelFormData = (await new Response(new URLSearchParams('a=b')).formData()).constructor;
  vi.stubGlobal('FormData', yerelFormData);
  vi.stubGlobal('File', NodeDosyasi);
});
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => {
  vi.unstubAllGlobals();
  sunucu.close();
});

describe('useDosyalar', () => {
  it('dosyaları, kuralı ve kimin eklediğini cümleyle verir', async () => {
    const m = await bekle(ciz('firsat', 'FRS-0001'), (x) => x.durum === 'hazir');
    expect(m.kural).toBe(
      'Dosya en çok 10 MB olabilir. PDF, PNG, JPG, WEBP, DOCX, XLSX, CSV ve TXT dosyası ekleyebilirsiniz.',
    );
    expect(m.kabul).toContain('.pdf');
    expect(m.dosyalar).toHaveLength(1);
    expect(m.dosyalar[0]).toMatchObject({
      kod: 'EKL-0001',
      ad: 'Kesif-notlari.txt',
      ekleyenCumlesi: 'Bu dosyayı 10 Kasım 2026 Salı günü siz eklediniz.',
      silinebilir: true,
    });
  });

  it('dosya ekler, sonucu söyler ve listeyi yeniler', async () => {
    const kayit = ciz('aday', 'ADY-0002');
    const ilk = await bekle(kayit, (x) => x.durum === 'hazir');
    expect(ilk.dosyalar).toEqual([]);
    await act(() => ilk.ekle(new File(['%PDF-1.4'], 'teklif.pdf', { type: 'application/pdf' })));
    const sonra = await bekle(kayit, (x) => x.dosyalar.length === 1);
    expect(sonra.sonuc).toBe('"teklif.pdf" dosyasını eklediniz.');
    expect(sonra.hata).toBeNull();
  });

  it('sunucunun ret cümlesini gösterir', async () => {
    const kayit = ciz('aday', 'ADY-0002');
    const ilk = await bekle(kayit, (x) => x.durum === 'hazir');
    await act(() => ilk.ekle(new File(['MZ'], 'kur.exe')));
    const sonra = await bekle(kayit, (x) => x.hata !== null);
    expect(sonra.hata).toBe(
      'Bu dosya türü eklenemez. PDF, PNG, JPG, WEBP, DOCX, XLSX, CSV ya da TXT dosyası seçin.',
    );
    expect(sonra.dosyalar).toEqual([]);
  });

  it('silmeden önce onay ister, vazgeçince silmez, onaylayınca siler', async () => {
    const kayit = ciz('firsat', 'FRS-0001');
    const ilk = await bekle(kayit, (x) => x.durum === 'hazir');
    act(() => ilk.silmeyiSor('EKL-0001'));
    const soruldu = await bekle(kayit, (x) => x.silinecek !== null);
    expect(soruldu.silinecek).toEqual({ kod: 'EKL-0001', ad: 'Kesif-notlari.txt' });
    act(() => soruldu.vazgec());
    const vazgecti = await bekle(kayit, (x) => x.silinecek === null);
    expect(vazgecti.dosyalar).toHaveLength(1);
    act(() => vazgecti.silmeyiSor('EKL-0001'));
    const yeniden = await bekle(kayit, (x) => x.silinecek !== null);
    await act(() => yeniden.sil());
    const sonra = await bekle(kayit, (x) => x.dosyalar.length === 0);
    expect(sonra.sonuc).toBe('"Kesif-notlari.txt" dosyasını sildiniz.');
    expect(sonra.silinecek).toBeNull();
  });

  it('başka ortağın kaydında hata durumuna düşer', async () => {
    const m = await bekle(ciz('aday', 'ADY-0008'), (x) => x.durum !== 'yukleniyor');
    expect(m.durum).toBe('hata');
  });

  it('destek talebinin dosyalarını verir ve talebe dosya ekler', async () => {
    const kayit = ciz('talep', 'TLP-0001');
    const ilk = await bekle(kayit, (x) => x.durum === 'hazir' && x.eklenebilir);
    expect(ilk.dosyalar).toEqual([]);
    await act(() => ilk.ekle(new File(['%PDF-1.4'], 'ekran.pdf', { type: 'application/pdf' })));
    const sonra = await bekle(kayit, (x) => x.dosyalar.length === 1);
    expect(sonra.sonuc).toBe('"ekran.pdf" dosyasını eklediniz.');
    expect(sonra.dosyalar[0]).toMatchObject({ ad: 'ekran.pdf', silinebilir: true });
  });

  it('muhasebe dosyaları görür ama ekleyemez ve silemez', async () => {
    const kayit = ciz('firsat', 'FRS-0001', 'muhasebe');
    const m = await bekle(kayit, (x) => x.durum === 'hazir');
    expect(m.dosyalar).toHaveLength(1);
    expect(m.dosyalar[0]?.silinebilir).toBe(false);
    expect(m.eklenebilir).toBe(false);
    await act(() => m.ekle(new File(['%PDF-1.4'], 'gizli.pdf', { type: 'application/pdf' })));
    // İstek gitmez. Liste değişmez ve hata yazmaz.
    const sonra = await bekle(kayit, (x) => x.durum === 'hazir');
    expect([sonra.dosyalar.length, sonra.hata]).toEqual([1, null]);
  });
});
