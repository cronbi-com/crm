/**
 * Kabul cümlesi: Menüdeki "Yapay zekâ" öğesini yalnız sistem yöneticisi görür.
 * Oturum yanıtı bu bilgiyi taşımaz. Menü cevabı sunucudan alır: ayar ucu 403 dönerse öğe çizilmez.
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
import { gezinmeModeli, YAPAY_ZEKA_KIMLIGI } from './gezinme';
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

function ciz(genislik: number, rol: Rol, yonetici: boolean) {
  matchMediaKur(genislik);
  ornekRolSec(rol);
  ornekSistemYoneticisiSec(yonetici);
  yonlendiriciIleCiz(
    <Kabuk>
      <p>Sayfa içeriği</p>
    </Kabuk>,
    { oturum: ornekOturum(rol) },
  );
}

const ayarIstegiGitti = () => istekler.includes('/api/v1/yapay-zeka/ayarlar');

describe('menüdeki "Yapay zekâ" öğesi', () => {
  it('sistem yöneticisi masaüstü menüsünde öğeyi görür', async () => {
    ciz(1440, 'sahip', true);
    const menu = await screen.findByRole('navigation', { name: 'Ana menü' });
    const baglanti = await within(menu).findByRole('link', { name: 'Yapay zekâ' });
    expect(baglanti).toHaveAttribute('href', '/crm/ayarlar/yapay-zeka');
  });

  it('sistem yöneticisi telefonda "Daha fazla" listesinde öğeyi görür', async () => {
    ciz(320, 'sahip', true);
    const sekmeler = await screen.findByRole('navigation', { name: 'Ana sekmeler' });
    await waitFor(() => expect(ayarIstegiGitti()).toBe(true));
    fireEvent.click(within(sekmeler).getByRole('button', { name: 'Daha fazla' }));
    const cekmece = await screen.findByRole('navigation', { name: 'Diğer sayfalar' });
    expect(await within(cekmece).findByRole('link', { name: 'Yapay zekâ' })).toBeInTheDocument();
  });

  it.each(['sahip', 'muhasebe', 'operasyon', 'ag-lideri', 'ortak'] as const)(
    '%s rolü sistem yöneticisi değilse öğeyi görmez',
    async (rol) => {
      ciz(1440, rol, false);
      const menu = await screen.findByRole('navigation', { name: 'Ana menü' });
      // Sunucunun 403 cevabı gelsin diye istek ve başka bir menü öğesi beklenir.
      await waitFor(() => expect(ayarIstegiGitti()).toBe(true));
      await within(menu).findByRole('link', { name: 'Adaylar' });
      await new Promise((coz) => setTimeout(coz, 50));
      expect(within(menu).queryByRole('link', { name: 'Yapay zekâ' })).toBeNull();
    },
  );
});

describe('gezinme modeli ve yapay zekâ izni', () => {
  const t = i18n.t.bind(i18n);

  it('izin verilmezse hiçbir rolde öğe yoktur', () => {
    for (const rol of ['sahip', 'muhasebe', 'operasyon', 'ag-lideri', 'ortak'] as const) {
      const model = gezinmeModeli(rol, t, '2026-11');
      const hepsi = [...model.satis, ...model.dahaFazla, ...model.masaustuAna, ...model.yonetim];
      expect(hepsi.some((o) => o.kimlik === YAPAY_ZEKA_KIMLIGI)).toBe(false);
    }
  });

  it('izin verilirse öğe satış ayarları grubunun sonundadır', () => {
    const model = gezinmeModeli('sahip', t, '2026-11', { yapayZekaAyari: true });
    const ayarlar = model.satisGruplari.find((g) => g.kimlik === 'satis-ayarlari');
    expect(ayarlar?.ogeler.at(-1)).toEqual({
      kimlik: YAPAY_ZEKA_KIMLIGI,
      yol: '/crm/ayarlar/yapay-zeka',
      etiket: 'Yapay zekâ',
    });
    expect(model.dahaFazla.some((o) => o.kimlik === YAPAY_ZEKA_KIMLIGI)).toBe(true);
  });
});
