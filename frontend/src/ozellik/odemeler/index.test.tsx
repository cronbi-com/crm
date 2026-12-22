import { screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Sema } from '@/baglanti/api';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import OdemelerSayfasi from './index';
import { rolOturumu, sayfayiCiz } from './test/cizim';

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

const BORDRO: Sema<'OdemeTalebi'> = {
  no: 'OT-2026-10-0090',
  ortak_kodu: 'istoc-kadrolu-01',
  ortak_adi: 'Selin Çetin',
  ay: '2026-10',
  tutar: 11127,
  odeme_bicimi: 'bordro',
  durum: 'bekliyor',
  odeme_tarihi: '2026-11-30',
  belge_durumu: 'gerekmiyor',
  dokum: null,
};

describe('Ödemelerim sayfası', () => {
  it('bordroyla prim alan uzmana bordro cümlesini gösterir', async () => {
    sunucu.use(
      http.get('*/api/v1/odemeler', () => HttpResponse.json({ odeme_talepleri: [BORDRO] })),
    );
    ornekRolSec('ortak');
    sayfayiCiz(<OdemelerSayfasi adresKimligi="odemeler" />, rolOturumu('ortak'));

    const cevap = await screen.findByText(
      'Sıradaki ödemeniz 30 Kasım 2026 Pazartesi günü yapılacak.',
    );
    expect(cevap.closest('[data-katalog="cevap-bolumu"]')).toHaveTextContent(
      'Priminiz maaşınızla birlikte bordroya eklenir.',
    );
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Ödemelerim');
    expect(screen.getByRole('region', { name: 'Ekim 2026 hakedişi' })).toHaveTextContent(
      'Bekliyor',
    );
    expect(screen.queryByText('Belgelerime gidin')).not.toBeInTheDocument();
    expect(screen.getByText('Henüz yapılmış ödeme yok.')).toBeInTheDocument();
  });

  it('sunucu hatasında yeniden deneme düğmesi gösterir', async () => {
    sunucu.use(
      http.get('*/api/v1/odemeler', () =>
        HttpResponse.json(
          { kod: 'sunucu-hatasi', mesaj: 'Sunucuda bir sorun oldu.' },
          { status: 500 },
        ),
      ),
    );
    sayfayiCiz(<OdemelerSayfasi adresKimligi="odemeler" />, rolOturumu('ortak'));
    expect(await screen.findByText('Sunucuda bir sorun oldu.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tekrar deneyin' })).toBeInTheDocument();
  });

  it('liste boşsa boş durumu gösterir', async () => {
    sunucu.use(http.get('*/api/v1/odemeler', () => HttpResponse.json({ odeme_talepleri: [] })));
    sayfayiCiz(<OdemelerSayfasi adresKimligi="odemeler" />, rolOturumu('ortak'));
    expect(await screen.findByText('Henüz ödeme kaydınız yok.')).toBeInTheDocument();
    expect(screen.getByText('Bekleyen ödemeniz yok.')).toBeInTheDocument();
  });
});
