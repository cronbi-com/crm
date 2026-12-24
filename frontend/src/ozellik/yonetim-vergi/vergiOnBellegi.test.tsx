/**
 * Kabul cümlesi: Vergi profillerini üç ekran okur. Üçü de aynı ön belleği paylaşır.
 * Bir ekranın ardından öteki açılınca vergi adları kaybolmaz.
 */
import { QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { sorguAnahtari, type Sema } from '@/baglanti/api';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { testSorguIstemcisi } from '@/test/cizim';
import { useVergiProfilleriSorgusu } from './model';

beforeAll(() => {
  ornekRolSec('sahip');
  sunucu.listen();
});
afterAll(() => sunucu.close());

it('ön bellekte sunucunun cevabı olduğu gibi durur', async () => {
  const istemci = testSorguIstemcisi();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={istemci}>{children}</QueryClientProvider>
  );
  const vergi = renderHook(() => useVergiProfilleriSorgusu(), { wrapper });
  await waitFor(() => expect(vergi.result.current.data?.length).toBeGreaterThan(0));
  // Tür formu ve ortak sayfası aynı anahtarı okur ve sunucunun cevabını olduğu gibi bekler.
  const saklanan = istemci.getQueryData<Sema<'VergiProfiliListesi'>>(
    sorguAnahtari.vergiProfilleri(),
  );
  expect(saklanan?.profiller.length).toBeGreaterThan(0);
  expect(vergi.result.current.data?.map((p) => p.kod)).toContain('fatura');
});
