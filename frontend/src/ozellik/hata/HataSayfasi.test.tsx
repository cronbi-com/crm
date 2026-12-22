import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { giristeCizHata } from './test/cizim';
import HataSayfasi from './index';

describe('HataSayfasi', () => {
  it.each([
    ['hata-403', 'Yetkiniz yok', 'Bu sayfayı görme izniniz yok.', 'Ana sayfaya dönün'],
    ['hata-404', 'Sayfa bulunamadı', 'Bu adreste bir sayfa yok.', 'Ana sayfaya dönün'],
    ['hata-500', 'Bir sorun oldu', 'Sorun sizden kaynaklanmıyor.', 'Ana sayfaya dönün'],
    ['hata-cevrimdisi', 'İnternet bağlantınız yok', 'internete bağlı değil', 'Yeniden deneyin'],
  ])(
    '%s has a plain heading, explanation and exactly one action',
    async (kimlik, h1, metin, eylem) => {
      giristeCizHata(<HataSayfasi adresKimligi={kimlik} />);
      expect(await screen.findByRole('heading', { level: 1, name: h1 })).toBeInTheDocument();
      expect(screen.getByText(new RegExp(metin.replace('.', '\\.')))).toBeInTheDocument();
      const dugmeler = screen.getAllByRole('button');
      expect(dugmeler).toHaveLength(1);
      expect(dugmeler[0]).toHaveTextContent(eylem);
    },
  );
});
