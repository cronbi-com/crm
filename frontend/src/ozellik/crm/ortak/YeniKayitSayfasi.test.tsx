/**
 * Kabul cümlesi: Kullanıcı kişi listesinden "Yeni kişi ekleyin" düğmesine basar, formu doldurur ve
 * kişinin sayfasına gider. Benzer kişi varsa önce onu görür. Yazdıkları kaybolmaz.
 */
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { api } from '@/baglanti/api';
import { crmSifirla } from '@/baglanti/api/mock/crm';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { yonlendiriciIleCiz } from '@/test/cizim';
import { ornekOturum } from '@/test/sahteOturum';
import YeniKisiSayfasi from '../kisiler/YeniKisiSayfasi';

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

const kisiler = async () => (await api.GET('/crm/kisiler')).data?.kisiler ?? [];

describe('yeni kişi sayfası', () => {
  it('benzer kişiyi gösterir, kullanıcı onaylarsa kişiyi ekler', async () => {
    ornekRolSec('ortak');
    yonlendiriciIleCiz(<YeniKisiSayfasi adresKimligi="crm-kisi-yeni" />, {
      oturum: ornekOturum('ortak'),
    });
    const once = (await kisiler()).length;
    await userEvent.type(await screen.findByLabelText(/Ad ve soyad/), 'Yeni Kişi');
    await userEvent.type(screen.getByLabelText(/E-posta/), 'kisi01@ornek.test');
    await userEvent.click(screen.getByRole('button', { name: 'Kişiyi kaydedin' }));
    expect(await screen.findByRole('link', { name: 'Selin Akın kaydını açın' })).toHaveAttribute(
      'href',
      '/crm/kisiler/KSI-0001',
    );
    expect(await kisiler()).toHaveLength(once);
    expect(screen.getByLabelText(/Ad ve soyad/)).toHaveValue('Yeni Kişi');
    await userEvent.click(screen.getByRole('button', { name: 'Yine de yeni kişi ekleyin' }));
    await waitFor(async () => expect(await kisiler()).toHaveLength(once + 1));
  });
});
