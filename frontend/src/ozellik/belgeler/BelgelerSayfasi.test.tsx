import { screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import BelgelerSayfasi from './index';
import { testOturumu, yonlendiriciIleCiz } from './test/cizim';

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('Belgelerim sayfası', () => {
  it('kadrolu uzman primin bordroya eklendiğini görür ve dosya alanı görmez', async () => {
    sunucu.use(
      http.get('*/api/v1/belgeler', () =>
        HttpResponse.json({ belgeler: [], ortak_belge_turu: 'bordro' }),
      ),
    );
    ornekRolSec('ortak');
    const { container } = yonlendiriciIleCiz(<BelgelerSayfasi adresKimligi="belgeler" />);
    expect(await screen.findByText('Priminiz bordroya eklenir.')).toBeInTheDocument();
    expect(screen.getByText('Fatura kesmeniz gerekmez.')).toBeInTheDocument();
    expect(container.querySelector('input[type="file"]')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Faturayı yükleyin' })).toBeNull();
  });

  it('ortak faturayı, adımları ve yükleme alanını görür', async () => {
    ornekRolSec('ortak');
    yonlendiriciIleCiz(<BelgelerSayfasi adresKimligi="belgeler" />);
    expect(
      await screen.findByText('Ekim 2026 için 87.392,04 ₺ tutarında fatura kesin.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Belgelerim' })).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 2, name: 'Faturaya yazacaklarınız' }),
    ).toBeVisible();
    expect(screen.getByRole('list', { name: 'Faturayı nasıl keseceksiniz' })).toBeInTheDocument();
    expect(screen.getByLabelText('Dosya seçin')).toHaveAttribute('type', 'file');
    expect(screen.getAllByRole('button', { name: 'Faturayı yükleyin' })).toHaveLength(1);
  });

  it('yönetim ekibi yükleme alanı yerine bilgi notunu görür', async () => {
    ornekRolSec('muhasebe');
    const { container } = yonlendiriciIleCiz(<BelgelerSayfasi adresKimligi="belgeler" />, {
      oturum: testOturumu('muhasebe'),
    });
    expect(await screen.findByText('Belgeyi yalnız ortak yükler.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Vergi profillerini açın' })).toHaveAttribute(
      'href',
      '/yonetim/vergi',
    );
    expect(container.querySelector('input[type="file"]')).toBeNull();
  });
});
