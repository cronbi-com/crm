/**
 * Kabul cümlesi: Kullanıcı listenin filtresini, sırasını ve sütunlarını adıyla saklar.
 * Görünüm şeritte durur. Kullanıcı onu tek tıkla açar, adını değiştirir ve siler.
 */
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { api } from '@/baglanti/api';
import { crmSifirla } from '@/baglanti/api/mock/crm';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { yonlendiriciIleCiz } from '@/test/cizim';
import { matchMediaKur } from '@/test/matchMediaTaklidi';
import { ornekOturum } from '@/test/sahteOturum';
import AdayListesi from '../../adaylar/AdayListesi';
import { useKisiListesi } from '../../kisiler/useKisiler';
import { bekle, hookCiz } from '../../test/hookCiz';
import { kaydedilirMi } from './kayitliGorunum';

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
  localStorage.clear();
  vi.unstubAllGlobals();
});
afterAll(() => sunucu.close());

const ekle = async (body: { liste: 'aday' | 'kisi'; ad: string; ayar: object; ekip?: boolean }) =>
  (await api.POST('/crm/kayitli-gorunumler', { body })).data?.kod ?? '';

describe('kayıtlı görünümler', () => {
  it('görünümü kaydeder, adını değiştirir ve siler', async () => {
    matchMediaKur(1440);
    yonlendiriciIleCiz(<AdayListesi adresKimligi="crm-adaylar" />, {
      oturum: ornekOturum('sahip'),
      yol: '/crm/adaylar?adim=ilgi',
    });
    await userEvent.click(await screen.findByRole('button', { name: 'Görünümü kaydedin' }));
    const pencere = await screen.findByRole('dialog');
    await userEvent.type(within(pencere).getByLabelText('Görünümün adı'), 'İlgilenenler');
    await userEvent.click(within(pencere).getByRole('button', { name: 'Kaydedin' }));
    const serit = await screen.findByRole('group', { name: 'Kayıtlı görünümler' });
    await waitFor(() =>
      expect(within(serit).getByRole('button', { name: 'İlgilenenler' })).toHaveAttribute(
        'aria-pressed',
        'true',
      ),
    );
    await userEvent.click(within(serit).getByRole('button', { name: 'Tümü' }));
    await waitFor(() =>
      expect(within(serit).getByRole('button', { name: 'Tümü' })).toHaveAttribute(
        'aria-pressed',
        'true',
      ),
    );
    await userEvent.click(within(serit).getByRole('button', { name: 'İlgilenenler' }));
    await userEvent.click(
      await screen.findByRole('button', { name: 'Görünümü düzenleyin: İlgilenenler' }),
    );
    const duzenle = await screen.findByRole('dialog', { name: 'Görünümü düzenleyin' });
    const ad = within(duzenle).getByLabelText('Görünümün adı');
    await userEvent.clear(ad);
    await userEvent.type(ad, 'Sıcak adaylar');
    await userEvent.click(within(duzenle).getByRole('button', { name: 'Kaydedin' }));
    expect(await within(serit).findByRole('button', { name: 'Sıcak adaylar' })).toBeVisible();
    await userEvent.click(
      await screen.findByRole('button', { name: 'Görünümü düzenleyin: Sıcak adaylar' }),
    );
    const son = await screen.findByRole('dialog', { name: 'Görünümü düzenleyin' });
    await userEvent.click(within(son).getByRole('button', { name: 'Görünümü silin' }));
    expect(
      within(son).getByText('Yalnız görünüm silinir. Kayıtlarınız silinmez.'),
    ).toBeInTheDocument();
    await userEvent.click(within(son).getByRole('button', { name: 'Evet, görünümü silin' }));
    await waitFor(() =>
      expect(screen.queryByRole('group', { name: 'Kayıtlı görünümler' })).toBeNull(),
    );
  });

  it('yalnız görünüm türü seçiliyse kaydetme düğmesi satır tutmaz', () => {
    expect(kaydedilirMi({ gorunum: 'tablo' })).toBe(false);
    expect(kaydedilirMi({})).toBe(false);
    expect(kaydedilirMi({ gorunum: 'tablo', durum: 'yeni' })).toBe(true);
  });

  it('görünüm süzgeci, sırayı ve sütunları birlikte getirir, kendi sütunlarını bozmaz', async () => {
    const kosul = JSON.stringify({
      bag: 've',
      kurallar: [{ alan: 'ad', islem: 'icerir', deger: 'a' }],
    });
    const kod = await ekle({
      liste: 'kisi',
      ad: 'A harfi',
      ayar: { kosul, sirala: '-ad', sutunlar: ['ad', 'telefon'] },
    });
    const kayit = hookCiz(useKisiListesi, 'sahip', '/crm/kisiler', '/crm/kisiler');
    const ilk = await bekle(
      kayit,
      (m) => m.denetim.kayitli.gorunumler.length === 1 && m.denetim.sutunlar.length > 0,
    );
    const ilkSutunlar = ilk.denetim.sutunlar.map((s) => s.alan);
    act(() => ilk.denetim.kayitli.ac(ilk.denetim.kayitli.gorunumler[0] ?? null));
    const acik = await bekle(kayit, (m) => m.denetim.kayitli.acik?.kod === kod);
    expect(acik.denetim.sutunlar.map((s) => s.alan)).toEqual(['ad', 'telefon']);
    expect(acik.denetim.sorgu).toEqual({ kosul, sirala: '-ad' });
    expect(acik.denetim.kayitli.degisti).toBe(false);
    act(() => acik.denetim.sutunlariYaz(['ad']));
    const degisen = await bekle(kayit, (m) => m.denetim.kayitli.degisti);
    act(() => degisen.denetim.kayitli.ac(null));
    const son = await bekle(kayit, (m) => m.denetim.kayitli.acik === null);
    expect(son.denetim.sutunlar.map((s) => s.alan)).toEqual(ilkSutunlar);
    expect(son.denetim.kosul).toBeNull();
  });
});
