/**
 * Kabul cümlesi: Kullanıcı bölge penceresinde il, ilçe ve iş merkezi seçer.
 * İl değişince kalkan seçimi okur. Seçim tek dokunuşla listeye uygulanır.
 */
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EN_COK_KURAL, type ListeAlani, type ListeKosulu } from '@/baglanti/api/crmListeIslemleri';
import { matchMediaKur } from '@/test/matchMediaTaklidi';
import { BolgePenceresi } from './BolgePenceresi';
import { EtkinFiltreler } from './EtkinFiltreler';
import { listeIsleri } from './ListeEkleri';
import type { ListeDenetimi } from './useListeDenetimi';

const ozetSorgusu = vi.hoisted(() => vi.fn());
vi.mock('../../sorgular', async (asil) => ({
  ...(await asil<typeof import('../../sorgular')>()),
  useListeOzetiSorgusu: ozetSorgusu,
}));

const alan = (ad: string, etiket: string, secenekler: ListeAlani['secenekler']): ListeAlani => ({
  alan: ad,
  ad: etiket,
  tur: 'secim',
  secenekler,
  varsayilan: false,
  ozel: false,
});
const yer = (ad: string, ...sehirler: string[]) => ({ kod: ad, ad, sehirler });
const ALANLAR = [
  alan('sehir', 'Şehir', [
    { kod: 'Ankara', ad: 'Ankara' },
    { kod: 'İstanbul', ad: 'İstanbul' },
  ]),
  alan('ilce', 'İlçe', [yer('Bağcılar', 'İstanbul'), yer('Yenimahalle', 'Ankara')]),
  alan('is_merkezi', 'İş merkezi', [yer('İSTOÇ', 'İstanbul'), yer('OSTİM', 'Ankara')]),
];
const ozetAlani = (ad: string, ...degerler: [string, number][]) => ({
  alan: ad,
  kayit: 10,
  degerler: degerler.map(([kod, sayi]) => ({ kod, sayi })),
  dilimler: [],
  bos: 4,
});
const biri = (ad: string, ...deger: string[]) => ({ alan: ad, islem: 'biri' as const, deger });

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  matchMediaKur(1280);
  ozetSorgusu.mockReturnValue({
    data: {
      liste: 'aday',
      toplam: 3,
      alanlar: [
        ozetAlani('sehir', ['Ankara', 1], ['İstanbul', 5]),
        ozetAlani('ilce', ['Bağcılar', 3], ['Yenimahalle', 1]),
        ozetAlani('is_merkezi', ['İSTOÇ', 3], ['OSTİM', 1]),
      ],
    },
    isError: false,
    isFetching: false,
  });
});

function ciz(ek: Partial<ListeDenetimi> = {}) {
  const denetim = {
    liste: 'aday',
    alanlar: ALANLAR,
    alanSorgusu: { isError: false, error: null, refetch: vi.fn() },
    kosul: null as ListeKosulu | null,
    kuralSayisi: 0,
    siralar: [],
    kosulYaz: vi.fn(),
    baglam: {},
    pencere: 'bolge',
    pencereAc: vi.fn(),
    pencereKapat: vi.fn(),
    ...ek,
  } as unknown as ListeDenetimi;
  render(<BolgePenceresi denetim={denetim} sayili />);
  return denetim;
}
async function ilSec(k: ReturnType<typeof userEvent.setup>, ara: string, ad: RegExp) {
  const kutu = screen.getByRole('combobox', { name: 'Şehir' });
  await k.click(kutu);
  await k.type(kutu, ara);
  await k.click(await screen.findByTitle(ad));
}

describe('BolgePenceresi', () => {
  it('iş merkezi il seçmeden iki dokunuşla uygulanır', async () => {
    const k = userEvent.setup();
    const denetim = ciz();
    await k.click(screen.getByRole('button', { name: /^İSTOÇ.*3 kayıt$/ }));
    await k.click(await screen.findByRole('button', { name: '3 kaydı gösterin' }));
    expect(denetim.kosulYaz).toHaveBeenCalledWith({
      bag: 've',
      kurallar: [biri('is_merkezi', 'İSTOÇ')],
    });
    expect(denetim.pencereKapat).toHaveBeenCalled();
  });

  it('sunucudan yalnız üç bölge alanının sayılarını ister', async () => {
    const k = userEvent.setup();
    ciz({ baglam: { durum: 'yeni' } });
    await k.click(screen.getByRole('button', { name: /^İSTOÇ/ }));
    const istekler = ozetSorgusu.mock.calls.filter(([, , etkin]) => etkin === true);
    expect(istekler.length).toBeGreaterThan(1);
    for (const [, sorgu] of istekler) {
      expect(sorgu).toMatchObject({ durum: 'yeni', alanlar: 'sehir,ilce,is_merkezi' });
    }
  });

  it('il Türkçe harf yazmadan bulunur, liste daralır ve kalkan seçim yazar', async () => {
    const k = userEvent.setup();
    ciz();
    expect(screen.getByRole('combobox', { name: 'İlçe' })).toBeDisabled();
    await k.click(screen.getByRole('button', { name: /^İSTOÇ/ }));
    await ilSec(k, 'ankara', /^Ankara/);
    expect(screen.queryByRole('button', { name: /^İSTOÇ/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^OSTİM/ })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'İlçe' })).toBeEnabled();
    expect(
      screen.getByText('Ankara şehrinde olmayan seçimi kaldırdık: İSTOÇ.'),
    ).toBeInTheDocument();
  });

  it('kalkan seçim bildiriminin yeri baştan durur, metni sonra gelir', async () => {
    const k = userEvent.setup();
    ciz();
    const bildirim = document.querySelector('[data-parca="kalkan-secim"]');
    expect(bildirim).toHaveAttribute('role', 'status');
    expect(bildirim).not.toHaveAttribute('hidden');
    expect(bildirim).toBeEmptyDOMElement();
    await k.click(screen.getByRole('button', { name: /^İSTOÇ/ }));
    await ilSec(k, 'ankara', /^Ankara/);
    expect(document.querySelector('[data-parca="kalkan-secim"]')).toBe(bildirim);
    expect(bildirim).toHaveTextContent('İSTOÇ');
  });

  it('şehir satırındaki sayı, o şehir seçilince gelecek kayıt sayısıdır', async () => {
    const k = userEvent.setup();
    const ozet = (ankara: number) => ({
      data: {
        liste: 'aday',
        toplam: 3,
        alanlar: [ozetAlani('sehir', ['Ankara', ankara], ['İstanbul', 3])],
      },
      isError: false,
      isFetching: false,
    });
    ozetSorgusu.mockImplementation((_liste: string, sorgu: { kosul?: string }) =>
      ozet(sorgu.kosul?.includes('İSTOÇ') ? 0 : 1),
    );
    ciz({ kosul: { bag: 've', kurallar: [biri('is_merkezi', 'İSTOÇ')] } });
    await k.click(screen.getByRole('combobox', { name: 'Şehir' }));
    // Sayılar kısa bir beklemeden sonra gelir. Liste o sırada yeniden çizilebilir.
    await waitFor(() => expect(screen.getByTitle('Ankara')).toHaveTextContent(/1 kayıt$/), {
      timeout: 5000,
    });
    await waitFor(() => expect(screen.getByTitle('İstanbul')).toHaveTextContent(/3 kayıt$/));
  });

  it('pencere koşulu düzenleyemiyorsa gerçek nedeni yazar', () => {
    const AD = { alan: 'ad', islem: 'icerir' as const, deger: 'a' };
    const grup = { bag: 've' as const, kurallar: [AD] };
    ciz({ kosul: { bag: 'veya', kurallar: [AD, grup] } });
    expect(screen.getByText(/“veya” ile bağlı koşullar var/)).toBeInTheDocument();
    expect(screen.queryByText(/daha ayrıntılı bir bölge koşulu var/)).not.toBeInTheDocument();
  });

  it('temizleme yalnız bölgeyi kaldırır, öteki koşul kalır', async () => {
    const k = userEvent.setup();
    const ad = { alan: 'ad', islem: 'icerir' as const, deger: 'a' };
    const denetim = ciz({
      kosul: { bag: 've', kurallar: [ad, biri('sehir', 'İstanbul'), biri('is_merkezi', 'İSTOÇ')] },
    });
    expect(screen.getByRole('button', { name: /^İSTOÇ/ })).toHaveAttribute('aria-pressed', 'true');
    await k.click(screen.getByRole('button', { name: 'Temizleyin' }));
    await k.click(await screen.findByRole('button', { name: '3 kaydı gösterin' }));
    expect(denetim.kosulYaz).toHaveBeenCalledWith({ bag: 've', kurallar: [ad] });
  });

  it('burada düzenlenemeyen koşulda ayrıntılı filtreye yollar', async () => {
    const k = userEvent.setup();
    const denetim = ciz({ kosul: { bag: 've', kurallar: [biri('sehir', 'Ankara', 'İstanbul')] } });
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    await k.click(screen.getByRole('button', { name: 'Ayrıntılı filtreyi açın' }));
    expect(denetim.pencereKapat).toHaveBeenCalled();
    expect(denetim.kosulYaz).not.toHaveBeenCalled();
  });

  it('bölge bilgisi yoksa ne yapılacağını yazar', () => {
    ciz({ alanlar: ALANLAR.map((a) => ({ ...a, secenekler: [] })) });
    expect(screen.getByText('Bu listede bölge bilgisi yok')).toBeInTheDocument();
    expect(screen.getByText(/Aday kaydına şehir, ilçe ya da iş merkezi yazın/)).toBeInTheDocument();
  });

  it('alanlar gelmezse hatayı ve yeniden denemeyi gösterir', async () => {
    const refetch = vi.fn();
    ciz({
      alanlar: [],
      alanSorgusu: { isError: true, error: new Error('x'), refetch } as never,
    });
    await userEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: /dene/i }),
    );
    expect(refetch).toHaveBeenCalled();
  });

  it('koşul sınırı aşılırsa uygulamaz ve nedenini yazar', async () => {
    const k = userEvent.setup();
    const kurallar = Array.from({ length: EN_COK_KURAL }, (_, i) => ({
      alan: `ozel.a${i}`,
      islem: 'dolu' as const,
    }));
    const denetim = ciz({ kosul: { bag: 've', kurallar } });
    await k.click(screen.getByRole('button', { name: /^İSTOÇ/ }));
    await k.click(screen.getByRole('button', { name: 'Uygulayın' }));
    expect(denetim.kosulYaz).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent(`En çok ${EN_COK_KURAL} koşul`);
  });
});

describe('“Bölge” düğmesi', () => {
  const ISTOC = biri('is_merkezi', 'İSTOÇ');
  const AD = { alan: 'ad', islem: 'icerir' as const, deger: 'a' };
  const isler = (ek: object) =>
    listeIsleri(
      ((a: string) => a) as never,
      { liste: 'aday', alanlar: ALANLAR, kosul: null, siralar: [], ...ek } as never,
      'liste',
    );
  const kodlar = (ek: object) => isler(ek).map((is) => is.kod);
  const sayilar = (kurallar: ListeKosulu['kurallar'], ek: object = {}) =>
    Object.fromEntries(
      isler({ kosul: { bag: 've', kurallar }, ...ek }).map((is) => [is.kod, is.sayi]),
    );
  it('yalnız bölgesi olan listede görünür', () => {
    expect(kodlar({})).toEqual(['filtre', 'bolge', 'sirala']);
    expect(kodlar({ alanlar: [] })).toContain('bolge');
    expect(kodlar({ alanlar: ALANLAR.slice(1) })).not.toContain('bolge');
    expect(kodlar({ liste: 'gorev', alanlar: [] })).not.toContain('bolge');
  });
  it('koşul yalnız bir düğmede sayılır, hiçbiri sayılmadan kalmaz', () => {
    expect(sayilar([ISTOC])).toMatchObject({ filtre: 0, bolge: 1 });
    expect(sayilar([AD, ISTOC, biri('sehir', 'İstanbul')])).toMatchObject({ filtre: 1, bolge: 2 });
    // Pencere iki şehri düzenleyemez. Koşullar "Filtre" düğmesinde sayılır.
    const ikiSehir = [biri('sehir', 'Ankara', 'İstanbul'), ISTOC];
    expect(sayilar(ikiSehir)).toMatchObject({ filtre: 2, bolge: 0 });
    expect(sayilar([ISTOC], { alanlar: ALANLAR.slice(1) }).filtre).toBe(1);
  });
  it('etkin filtredeki bölge koşulu “Bölge” penceresini, öteki koşul “Filtre” penceresini açar', async () => {
    const k = userEvent.setup();
    const pencereAc = vi.fn();
    const goster = (kurallar: ListeKosulu['kurallar']) => {
      const denetim = {
        liste: 'aday',
        alanlar: [...ALANLAR, { ...alan('ad', 'Aday', []), tur: 'metin' }],
        kosul: { bag: 've', kurallar },
        siralar: [],
        pencereAc,
      } as unknown as ListeDenetimi;
      return render(<EtkinFiltreler denetim={denetim} toplam={3} uygulanmaz={false} />);
    };
    const ilk = goster([ISTOC, AD]);
    await k.click(screen.getByTitle('İş merkezi: İSTOÇ'));
    expect(pencereAc).toHaveBeenLastCalledWith('bolge');
    await k.click(screen.getByTitle(/^Aday: /));
    expect(pencereAc).toHaveBeenLastCalledWith('filtre');
    ilk.unmount();
    goster([ISTOC, biri('sehir', 'Ankara', 'İstanbul')]);
    await k.click(screen.getByTitle('İş merkezi: İSTOÇ'));
    expect(pencereAc).toHaveBeenLastCalledWith('filtre');
  });

  it('çubukta şehir kalkınca ilçe de kalkar, iş merkezi kalır', async () => {
    const k = userEvent.setup();
    const kosulYaz = vi.fn();
    const goster = (kurallar: ListeKosulu['kurallar']) =>
      render(
        <EtkinFiltreler
          denetim={
            {
              liste: 'aday',
              alanlar: ALANLAR,
              kosul: { bag: 've', kurallar },
              siralar: [],
              kosulYaz,
              pencereAc: vi.fn(),
            } as unknown as ListeDenetimi
          }
          toplam={3}
          uygulanmaz={false}
        />,
      );
    const [sehir, ilce] = [biri('sehir', 'İstanbul'), biri('ilce', 'Bağcılar')];
    const ilk = goster([sehir, ilce, ISTOC]);
    await k.click(screen.getByRole('button', { name: 'Koşulu kaldırın: Şehir: İstanbul' }));
    expect(kosulYaz).toHaveBeenLastCalledWith({ bag: 've', kurallar: [ISTOC] });
    await k.click(screen.getByRole('button', { name: 'Koşulu kaldırın: İlçe: Bağcılar' }));
    expect(kosulYaz).toHaveBeenLastCalledWith({ bag: 've', kurallar: [sehir, ISTOC] });
    ilk.unmount();
    // "Veya" ile bağlı koşulu pencere düzenleyemez. Yalnız basılan koşul kalkar.
    goster([biri('sehir', 'Ankara', 'İstanbul'), ilce]);
    await k.click(screen.getByRole('button', { name: /^Koşulu kaldırın: Şehir/ }));
    expect(kosulYaz).toHaveBeenLastCalledWith({ bag: 've', kurallar: [ilce] });
  });
});
