import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { crmSifirla } from '@/baglanti/api/mock/crm';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { yonlendiriciIleCiz } from '@/test/cizim';
import { matchMediaKur } from '@/test/matchMediaTaklidi';
import { ornekOturum } from '@/test/sahteOturum';
import { Kabuk } from './Kabuk';

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
beforeEach(() => ornekRolSec('sahip'));
afterEach(() => {
  sunucu.resetHandlers();
  crmSifirla();
});
afterAll(() => sunucu.close());

function ciz(genislik: number) {
  matchMediaKur(genislik);
  yonlendiriciIleCiz(<Kabuk>içerik</Kabuk>, { oturum: ornekOturum('sahip') });
}

async function sekmeler() {
  const nav = await screen.findByRole('navigation', { name: 'Ana sekmeler', hidden: true });
  return (
    within(nav)
      .getAllByRole('listitem', { hidden: true })
      // Ortadaki "+" düğmesi sekme değildir. Hızlı kaydı açar.
      .filter(
        (o) => !within(o).queryByRole('link', { name: 'Yeni müşteri kaydedin', hidden: true }),
      )
      .map((o) => o.textContent.replace(/\d+\+?$/, ''))
  );
}

async function ayariAc(kullanici: ReturnType<typeof userEvent.setup>) {
  await kullanici.click(await screen.findByRole('button', { name: /^Daha fazla/ }));
  await kullanici.click(await screen.findByRole('button', { name: 'Alt menüyü değiştirin' }));
  return screen.findByRole('dialog', { name: 'Alt menünüz' });
}

async function sec(kullanici: ReturnType<typeof userEvent.setup>, yer: string, ekran: string) {
  await kullanici.click(screen.getByRole('combobox', { name: yer }));
  const adaylar = await screen.findAllByTitle(ekran);
  const secenek = adaylar.find((o) => o.classList.contains('ant-select-item-option'));
  if (!secenek) throw new Error(`"${ekran}" listede yok.`);
  await kullanici.click(secenek);
}

describe('alt menü ayarı', () => {
  it('kullanıcı iki yeri seçer, alt menü değişir ve odak kaybolmaz', async () => {
    const kullanici = userEvent.setup();
    ciz(320);
    expect(await sekmeler()).toEqual(['Bugün', 'Adaylar', 'Fırsatlar', 'Daha fazla']);
    const pencere = await ayariAc(kullanici);
    expect(within(pencere).getByText(/^Alt menüde dört yer vardır/)).toHaveFocus();
    await sec(kullanici, '2. yer', 'Görevler');
    await kullanici.click(screen.getByRole('button', { name: 'Alt menüyü kaydedin' }));
    expect(await screen.findByText('Alt menünüz değişti.')).toBeInTheDocument();
    expect(await sekmeler()).toEqual(['Bugün', 'Görevler', 'Fırsatlar', 'Daha fazla']);
    await kullanici.click(screen.getByRole('button', { name: 'Sayfa listesine dönün' }));
    expect(await screen.findByRole('button', { name: 'Alt menüyü değiştirin' })).toHaveFocus();
  });

  it('öteki yerdeki ekran seçilirse iki ekran yer değiştirir', async () => {
    const kullanici = userEvent.setup();
    ciz(320);
    await ayariAc(kullanici);
    await sec(kullanici, '2. yer', 'Fırsatlar');
    await kullanici.click(screen.getByRole('button', { name: 'Alt menüyü kaydedin' }));
    await waitFor(async () =>
      expect(await sekmeler()).toEqual(['Bugün', 'Fırsatlar', 'Adaylar', 'Daha fazla']),
    );
  });

  it('kayıt reddedilirse sebep yazar ve alt menü değişmez', async () => {
    const kullanici = userEvent.setup();
    ciz(320);
    await ayariAc(kullanici);
    sunucu.use(
      http.put('*/api/v1/crm/menu-tercihi', () =>
        HttpResponse.json({ kod: 'surum-eski', mesaj: 'Bu kayıt değişti.' }, { status: 409 }),
      ),
    );
    await sec(kullanici, '3. yer', 'Raporlar');
    await kullanici.click(screen.getByRole('button', { name: 'Alt menüyü kaydedin' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Bu kayıt değişti.');
    expect(await sekmeler()).toEqual(['Bugün', 'Adaylar', 'Fırsatlar', 'Daha fazla']);
  });

  it('seçim ucu yanıt vermezse ayar görünmez', async () => {
    sunucu.use(
      http.get('*/api/v1/crm/menu-tercihi', () =>
        HttpResponse.json({ kod: 'yetki-yok', mesaj: 'Yok.' }, { status: 403 }),
      ),
    );
    const kullanici = userEvent.setup();
    ciz(320);
    await kullanici.click(await screen.findByRole('button', { name: /^Daha fazla/ }));
    expect(await screen.findByRole('dialog', { name: 'Diğer sayfalar' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Alt menüyü değiştirin' })).not.toBeInTheDocument();
  });

  it('masaüstünde ayar yoktur ve seçim istenmez', async () => {
    const istekler: string[] = [];
    const dinle = ({ request }: { request: Request }) => istekler.push(request.url);
    sunucu.events.on('request:start', dinle);
    ciz(1440);
    await screen.findByRole('navigation', { name: 'Ana menü' });
    await waitFor(() => expect(istekler.length).toBeGreaterThan(0));
    expect(istekler.some((u) => u.includes('menu-tercihi'))).toBe(false);
    expect(screen.queryByRole('button', { name: 'Alt menüyü değiştirin' })).not.toBeInTheDocument();
    sunucu.events.removeListener('request:start', dinle);
  });
});
