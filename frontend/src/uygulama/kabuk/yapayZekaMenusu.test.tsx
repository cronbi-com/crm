/**
 * Kabul cümlesi: Yapay zekâ ayarı "Ayarlar" sayfasının içindedir. Menüde ayrı öğesi yoktur.
 * Ayarı yalnız sistem yöneticisi görür. Bilgi oturum yanıtındadır. Menü bunun için ayrı istek göndermez.
 * Eski backend bu bilgiyi göndermez. O zaman menü cevabı ayar ucundan alır.
 * İşletme sahibi sistem yöneticisi değildir. Rol adından izin çıkarılmaz.
 */
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import i18n from 'i18next';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { crmSifirla } from '@/baglanti/api/mock/crm';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { ornekSistemYoneticisiSec } from '@/baglanti/api/mock/oturumYoneticiSecimi';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { yapayZekaSifirla } from '@/baglanti/api/mock/yapayZeka';
import type { Rol } from '@/baglanti/oturum';
import { yonlendiriciIleCiz } from '@/test/cizim';
import { matchMediaKur } from '@/test/matchMediaTaklidi';
import { ornekOturum } from '@/test/sahteOturum';
import { yuvalariSifirla } from '@/uygulama/yuvalar';
import '@/uygulama/i18n';
import { AYARLAR_KIMLIGI, gezinmeModeli } from './gezinme';
import { Kabuk } from './Kabuk';

const istekler: string[] = [];

beforeAll(() => {
  sunucu.listen({ onUnhandledFrame: 'bypass' });
  sunucu.events.on('request:start', ({ request }) => {
    istekler.push(new URL(request.url).pathname);
  });
});
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  yapayZekaSifirla();
  ornekRolSec('sahip');
  ornekSistemYoneticisiSec(false);
  yuvalariSifirla();
  istekler.length = 0;
});
afterAll(() => sunucu.close());

function ciz(genislik: number, rol: Rol, yonetici: boolean, oturumda = false) {
  matchMediaKur(genislik);
  ornekRolSec(rol);
  ornekSistemYoneticisiSec(yonetici);
  yonlendiriciIleCiz(
    <Kabuk>
      <p>Sayfa içeriği</p>
    </Kabuk>,
    { oturum: { ...ornekOturum(rol), ...(oturumda ? { sistemYoneticisi: yonetici } : {}) } },
  );
}

const ayarIstegiGitti = () => istekler.includes('/api/v1/yapay-zeka/ayarlar');

describe('menüdeki "Ayarlar" öğesi', () => {
  it('sistem yöneticisi masaüstü menüsünde tek "Ayarlar" öğesi görür', async () => {
    ciz(1440, 'sahip', true);
    const menu = await screen.findByRole('navigation', { name: 'Ana menü' });
    expect(await within(menu).findByRole('link', { name: 'Ayarlar' })).toHaveAttribute(
      'href',
      '/crm/ayarlar',
    );
    await waitFor(() => expect(ayarIstegiGitti()).toBe(true));
    for (const ad of ['Yapay zekâ', 'Teklif koşulları', 'Kullanıcılar', 'E-posta ayarları']) {
      expect(within(menu).queryByRole('link', { name: ad }), ad).toBeNull();
    }
  });

  it('telefonda "Daha fazla" listesinde "Ayarlar" vardır, "Yapay zekâ" yoktur', async () => {
    ciz(320, 'sahip', true);
    const sekmeler = await screen.findByRole('navigation', { name: 'Ana sekmeler' });
    await waitFor(() => expect(ayarIstegiGitti()).toBe(true));
    fireEvent.click(within(sekmeler).getByRole('button', { name: 'Daha fazla' }));
    const cekmece = await screen.findByRole('navigation', { name: 'Diğer sayfalar' });
    expect(await within(cekmece).findByRole('link', { name: 'Ayarlar' })).toBeInTheDocument();
    expect(within(cekmece).queryByRole('link', { name: 'Yapay zekâ' })).toBeNull();
  });

  it('açabileceği ayar olmayan rol öğeyi görmez', async () => {
    ciz(1440, 'ortak', false);
    const menu = await screen.findByRole('navigation', { name: 'Ana menü' });
    await waitFor(() => expect(ayarIstegiGitti()).toBe(true));
    await within(menu).findByRole('link', { name: 'Hesap bağlantıları' });
    expect(within(menu).queryByRole('link', { name: 'Ayarlar' })).toBeNull();
  });
});

describe('oturum yanıtındaki yetki', () => {
  it('menü yetkiyi oturumdan okur, ayar ucuna istek göndermez', async () => {
    ciz(1440, 'ortak', true, true);
    const menu = await screen.findByRole('navigation', { name: 'Ana menü' });
    expect(await within(menu).findByRole('link', { name: 'Ayarlar' })).toBeInTheDocument();
    await waitFor(() => expect(istekler).not.toHaveLength(0));
    expect(ayarIstegiGitti()).toBe(false);
  });
});

describe('gezinme modeli ve ayar izni', () => {
  const t = i18n.t.bind(i18n);
  const ayarVarMi = (rol: Rol, yapayZekaAyari = false) =>
    gezinmeModeli(rol, t, '2026-11', { yapayZekaAyari }).genel.some(
      (o) => o.kimlik === AYARLAR_KIMLIGI,
    );

  it('yönetim rolleri öğeyi görür, satışçılar görmez', () => {
    expect((['sahip', 'muhasebe', 'operasyon'] as const).map((rol) => ayarVarMi(rol))).toEqual([
      true,
      true,
      true,
    ]);
    expect((['ag-lideri', 'ortak'] as const).map((rol) => ayarVarMi(rol))).toEqual([false, false]);
  });

  it('satışçı sistem yöneticisiyse öğeyi görür', () => {
    expect(ayarVarMi('ortak', true)).toBe(true);
  });
});
