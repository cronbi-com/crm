import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { KayitArama } from '@/katalog/KayitArama';

const sonuc = {
  tur: 'musteri',
  kimlik: 'IST-0001',
  baslik: 'Örnek Lojistik',
  adres: '/musteriler/IST-0001',
};

describe('KayitArama', () => {
  it('liste açıkken Enter etkin kaydı açar', () => {
    const sec = vi.fn();
    render(
      <KayitArama sonuclar={[sonuc]} acik acikDegisti={() => {}} sec={sec} turAdi={() => 'Müşteri'}>
        {({ tusBasildi }) => <input aria-label="Kayıt arayın" onKeyDown={tusBasildi} />}
      </KayitArama>,
    );
    fireEvent.keyDown(screen.getByLabelText('Kayıt arayın'), { key: 'Enter' });
    expect(sec).toHaveBeenCalledWith(sonuc);
  });

  it('liste kapalıyken Enter kaydı açmaz', () => {
    const sec = vi.fn();
    render(
      <KayitArama
        sonuclar={[sonuc]}
        acik={false}
        acikDegisti={() => {}}
        sec={sec}
        turAdi={() => 'Müşteri'}
      >
        {({ tusBasildi }) => <input aria-label="Kayıt arayın" onKeyDown={tusBasildi} />}
      </KayitArama>,
    );
    fireEvent.keyDown(screen.getByLabelText('Kayıt arayın'), { key: 'Enter' });
    expect(sec).not.toHaveBeenCalled();
  });
});
