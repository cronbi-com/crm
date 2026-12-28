/**
 * Kabul cümlesi: Kullanıcı kişi listesinden "Yeni kişi ekleyin" düğmesine basar, formu doldurur ve
 * kişinin sayfasına gider. Benzer kişi varsa önce onu görür. Yazdıkları kaybolmaz.
 * İsterse yazdıklarını var olan kişiye ya da kuruma işler. İkinci kayıt açılmaz.
 */
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { api } from '@/baglanti/api';
import { crmDeposu, crmSifirla } from '@/baglanti/api/mock/crm';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { yonlendiriciIleCiz } from '@/test/cizim';
import { ornekOturum } from '@/test/sahteOturum';
import YeniKisiSayfasi from '../kisiler/YeniKisiSayfasi';
import YeniKurumSayfasi from '../kurumlar/YeniKurumSayfasi';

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

  it('yazılanları benzer kişiye işler, ikinci kişi açmaz', async () => {
    ornekRolSec('ortak');
    yonlendiriciIleCiz(<YeniKisiSayfasi adresKimligi="crm-kisi-yeni" />, {
      oturum: ornekOturum('ortak'),
    });
    const kisi = crmDeposu().kisiler.find((k) => k.kod === 'KSI-0001');
    if (!kisi) throw new Error('örnek kişi yok');
    kisi.unvan = null;
    const once = (await kisiler()).length;
    await userEvent.type(await screen.findByLabelText(/Ad ve soyad/), kisi.ad);
    await userEvent.type(screen.getByLabelText(/Kurumdaki görevi/), 'Satın alma');
    await userEvent.type(screen.getByLabelText(/E-posta/), 'kisi01@ornek.test');
    await userEvent.click(screen.getByRole('button', { name: 'Kişiyi kaydedin' }));
    await userEvent.click(await screen.findByRole('button', { name: /Bu kayıtla birleştirin/ }));
    await waitFor(() => expect(kisi.unvan).toBe('Satın alma'));
    expect(await kisiler()).toHaveLength(once);
  });
});

describe('yeni kurum sayfası', () => {
  it('yazılanları benzer kuruma işler, ikinci kurum açmaz', async () => {
    ornekRolSec('ortak');
    yonlendiriciIleCiz(<YeniKurumSayfasi adresKimligi="crm-kurum-yeni" />, {
      oturum: ornekOturum('ortak'),
    });
    const kurum = crmDeposu().kurumlar.find((k) => k.kod === 'KRM-0001');
    if (!kurum) throw new Error('örnek kurum yok');
    kurum.sehir = '';
    const once = crmDeposu().kurumlar.length;
    await userEvent.type(await screen.findByLabelText(/Kurumun adı/), kurum.ad);
    await userEvent.type(screen.getByLabelText(/Sektör/), kurum.sektor);
    await userEvent.type(screen.getByLabelText(/Şehir/), 'Bursa');
    await userEvent.click(screen.getByRole('button', { name: 'Kurumu kaydedin' }));
    await userEvent.click(await screen.findByRole('button', { name: /Bu kayıtla birleştirin/ }));
    await waitFor(() => expect(kurum.sehir).toBe('Bursa'));
    expect(crmDeposu().kurumlar).toHaveLength(once);
  });
});
