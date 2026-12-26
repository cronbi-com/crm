/**
 * Kabul cümlesi: Kullanıcı tablodaki telefona basınca arama, e-postaya basınca yeni e-posta açılır.
 * Telefonda bu bağlantılar satırın kendi bağlantısının dışındadır.
 */
import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { ListeAlani } from '@/baglanti/api/crmListeIslemleri';
import { testSorguIstemcisi } from '@/test/cizim';
import { matchMediaKur } from '@/test/matchMediaTaklidi';
import { KayitTablosu } from './KayitTablosu';
import type { ListeDenetimi } from './useListeDenetimi';

const alan = (kod: string, ad: string): ListeAlani => ({
  alan: kod,
  ad,
  tur: 'metin',
  secenekler: [],
  varsayilan: true,
  ozel: false,
});
const ALANLAR = [alan('ad', 'Ad'), alan('telefon', 'Telefon'), alan('eposta', 'E-posta')];
const DENETIM = {
  alanlar: ALANLAR,
  sutunlar: ALANLAR,
  siralar: [],
  siralaYaz: () => undefined,
  kosul: null,
} as unknown as ListeDenetimi;
const SATIR = {
  kod: 'KSI-0001',
  adres: '/crm/kisiler/KSI-0001',
  kayit: { ad: 'Selin Akın', telefon: '+90 555 000 02 01', eposta: 'kisi01@ornek.test' },
};

const ciz = (satir: typeof SATIR) =>
  render(
    <QueryClientProvider client={testSorguIstemcisi()}>
      <KayitTablosu denetim={DENETIM} baslik="Kişiler" satirlar={[satir]} hucreler={{}} />
    </QueryClientProvider>,
  );

describe('tablodaki telefon ve e-posta', () => {
  it.each([320, 1440])('%i genişlikte bağlantıdır ve iç içe bağlantı yoktur', (genislik) => {
    matchMediaKur(genislik);
    ciz(SATIR);
    const telefon = screen.getByRole('link', { name: /\+90 555 000 02 01$/ });
    expect(telefon).toHaveAttribute('href', 'tel:+905550000201');
    expect(screen.getByRole('link', { name: /kisi01@ornek\.test$/ })).toHaveAttribute(
      'href',
      'mailto:kisi01@ornek.test',
    );
    expect(document.querySelector('a a')).toBeNull();
  });

  it('biçimi bozuk telefon düz yazıdır', () => {
    matchMediaKur(1440);
    ciz({ ...SATIR, kayit: { ...SATIR.kayit, telefon: 'santral' } });
    expect(screen.getByText('santral').closest('a')).toBeNull();
  });
});
