/**
 * Kabul cümlesi: Sahip koşullu kuralın ayarlarını kaydeder.
 * Koşul eksikse kayıt gönderilmez. İlk hata kaydet düğmesinin yanında görünür ve odak ona gider.
 * Önizleme kayıtlı sonuca göre yazılır. Çekmecenin kapatma düğmesinin Türkçe adı vardır.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { BlokGorunumu } from '../../useKuralSurumu';
import { AyarCekmecesi } from './AyarCekmecesi';

function kosulluBlok(kosul: unknown): BlokGorunumu {
  return {
    anahtar: 'kosullu-kural#0',
    yer: 0,
    sira: 1,
    tur: 'kosullu-kural',
    ad: 'Koşullu kural',
    gorev: null,
    aciklama: 'Müşteri 120 gün içinde tıkladıysa tanıştırma geçerlidir.',
    ayarSemasi: {
      type: 'object',
      required: ['kosul', 'sonuc'],
      properties: {
        kosul: {
          type: 'object',
          title: 'Koşul',
          'x-duzenleyici': 'jsonlogic',
          'x-degiskenler': [
            { ad: 'tiklamadan_satisa_gun', etiket: 'Gün', tur: 'sayi', birim: 'gün' },
          ],
        },
        sonuc: {
          type: 'object',
          title: 'Sonuç',
          properties: { oran: { type: 'number', title: 'Uygulanacak oran' } },
        },
      },
    } as BlokGorunumu['ayarSemasi'],
    ayarlar: { kosul, sonuc: { oran: 0.1 } },
  };
}

describe('AyarCekmecesi', () => {
  it('eksik koşulda kaydı göndermez, hatayı gösterir ve odağı ona taşır', async () => {
    const onKaydet = vi.fn(() => Promise.resolve(null));
    render(
      <AyarCekmecesi
        blok={kosulluBlok({ '<=': [{ var: 'tiklamadan_satisa_gun' }, null] })}
        onKapat={vi.fn()}
        onKaydet={onKaydet}
        kaydediliyor={false}
      />,
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Ayarları kaydedin' }));
    const uyari = await screen.findByRole('alert');
    expect(uyari).toHaveTextContent('1. koşulun değerini girin.');
    await waitFor(() => expect(uyari).toHaveFocus());
    expect(onKaydet).not.toHaveBeenCalled();
  });

  it('geçerli koşulu sonuçla birleştirip gönderir', async () => {
    const onKaydet = vi.fn(() => Promise.resolve(null));
    render(
      <AyarCekmecesi
        blok={kosulluBlok({ '<=': [{ var: 'tiklamadan_satisa_gun' }, 120] })}
        onKapat={vi.fn()}
        onKaydet={onKaydet}
        kaydediliyor={false}
      />,
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Ayarları kaydedin' }));
    await waitFor(() =>
      expect(onKaydet).toHaveBeenCalledWith({
        sonuc: { oran: 0.1 },
        kosul: { '<=': [{ var: 'tiklamadan_satisa_gun' }, 120] },
      }),
    );
  });

  it('önizlemenin formdaki sonuca dayandığını ve kapatma düğmesinin adını söyler', async () => {
    render(
      <AyarCekmecesi
        blok={kosulluBlok({ '<=': [{ var: 'tiklamadan_satisa_gun' }, 120] })}
        onKapat={vi.fn()}
        onKaydet={vi.fn(() => Promise.resolve(null))}
        kaydediliyor={false}
      />,
    );
    expect(
      await screen.findByText(
        'Önizleme formdaki sonuca göre yazılır. Sonucu değiştirince önizleme de değişir.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Çekmeceyi kapatın' })).toBeInTheDocument();
  });

  it('sonuç alanı değişince önizleme kaydetmeden değişir', async () => {
    render(
      <AyarCekmecesi
        blok={kosulluBlok({ '<=': [{ var: 'tiklamadan_satisa_gun' }, 120] })}
        onKapat={vi.fn()}
        onKaydet={vi.fn(() => Promise.resolve(null))}
        kaydediliyor={false}
      />,
    );
    const bolum = await screen.findByRole('region');
    const once = bolum.textContent;
    const sayi = screen.getAllByRole('spinbutton').at(-1);
    expect(sayi).toBeDefined();
    if (!sayi) return;
    fireEvent.change(sayi, { target: { value: '0.25' } });
    await waitFor(() => expect(bolum.textContent).not.toBe(once));
  });
});
