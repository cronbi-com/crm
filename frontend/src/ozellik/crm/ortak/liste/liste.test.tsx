/**
 * Kabul cümlesi: Kullanıcı listenin neden kısa olduğunu cümleyle okur ve her koşulu tek basışla kaldırır.
 * Sütun başlığından sıralar ve süzer. Eksik değerle filtre uygulanmaz.
 */
import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState, type ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ListeAlani, ListeKosulu } from '@/baglanti/api/crmListeIslemleri';
import { testSorguIstemcisi } from '@/test/cizim';
import { matchMediaKur } from '@/test/matchMediaTaklidi';
import { EtkinFiltreler, FILTRE_DUGMESI } from './EtkinFiltreler';
import { FiltrePenceresi } from './FiltrePenceresi';
import { FiltreBos } from './FiltreDurumlari';
import { KayitTablosu } from './KayitTablosu';
import { ListeEkleri } from './ListeEkleri';
import { SiralamaPenceresi } from './SiralamaPenceresi';
import { SutunPenceresi } from './SutunPenceresi';
import type { ListeDenetimi } from './useListeDenetimi';

const ozetSorgusu = vi.hoisted(() => vi.fn());
vi.mock('../../sorgular', async (asil) => ({
  ...(await asil<typeof import('../../sorgular')>()),
  useListeOzetiSorgusu: ozetSorgusu,
}));
const OZET = {
  liste: 'firsat',
  toplam: 7,
  alanlar: [
    { alan: 'ad', kayit: 10, degerler: [{ kod: 'Akın', sayi: 2 }], dilimler: [], bos: 0 },
    {
      alan: 'tutar',
      kayit: 10,
      degerler: [],
      dilimler: [{ en_az: 1000, en_cok: null, sayi: 7 }],
      bos: 3,
    },
    {
      alan: 'asama',
      kayit: 10,
      degerler: [
        { kod: 'teklif', sayi: 4 },
        { kod: 'kayip', sayi: 0 },
      ],
      dilimler: [],
      bos: 0,
    },
  ],
};
beforeEach(() => {
  // jsdom kaydırmayı bilmez.
  Element.prototype.scrollIntoView = vi.fn();
  ozetSorgusu.mockReturnValue({ data: OZET, isError: false, isFetching: false });
});

function alan(ad: string, tur: ListeAlani['tur'], ek: Partial<ListeAlani> = {}): ListeAlani {
  return { alan: ad, ad, tur, secenekler: [], varsayilan: true, ozel: false, ...ek };
}
const ALANLAR = [
  alan('ad', 'metin', { ad: 'Kişi' }),
  alan('tutar', 'tutar', { ad: 'Tutar' }),
  alan('ozel.bolge', 'metin', { ad: 'Bölge', ozel: true }),
];
const ASAMA = alan('asama', 'secim', {
  ad: 'Aşama',
  varsayilan: false,
  secenekler: [
    { kod: 'teklif', ad: 'Teklif' },
    { kod: 'kayip', ad: 'Kaybedildi' },
  ],
});
const TEK: ListeKosulu = { bag: 've', kurallar: [{ alan: 'ad', islem: 'icerir', deger: 'Akın' }] };
const COK: ListeKosulu = {
  bag: 've',
  kurallar: [
    { alan: 'ad', islem: 'icerir', deger: 'Akın' },
    {
      bag: 'veya',
      kurallar: [
        { alan: 'tutar', islem: 'buyuk', deger: 1000 },
        { alan: 'tutar', islem: 'bos' },
      ],
    },
  ],
};

/** Tablo, satır düğmeleri için kullanıcının izinlerini sorar. İzin gelmeden düğme çizilmez. */
function Sorguyla({ children }: { children: ReactNode }) {
  const [istemci] = useState(testSorguIstemcisi);
  return <QueryClientProvider client={istemci}>{children}</QueryClientProvider>;
}

function denetimKur(ek: Partial<ListeDenetimi> = {}) {
  const denetim = {
    liste: 'firsat',
    alanlar: ALANLAR,
    alanSorgusu: { isError: false, error: null, refetch: vi.fn() },
    kosul: null,
    kuralSayisi: 0,
    kosulYaz: vi.fn(),
    siralar: [],
    siralaYaz: vi.fn(),
    sutunlar: ALANLAR,
    baglam: {},
    kayitli: {
      gorunumler: [],
      paylasabilir: false,
      acik: null,
      ayar: {},
      degisti: false,
      ac: vi.fn(),
    },
    pencere: null,
    pencereAc: vi.fn(),
    pencereKapat: vi.fn(),
    ...ek,
  };
  return denetim as typeof denetim & ListeDenetimi;
}

describe('EtkinFiltreler', () => {
  it('filtre ve sıralama yoksa hiçbir şey çizmez', () => {
    const { container } = render(
      <EtkinFiltreler denetim={denetimKur()} toplam={3} uygulanmaz={false} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('sayıyı ve her koşulu yazar, kaldırılan koşuldan sonra odak filtre düğmesine gider', async () => {
    const denetim = denetimKur({ kosul: COK });
    render(
      <>
        <button type="button" id={FILTRE_DUGMESI}>
          Filtre
        </button>
        <EtkinFiltreler denetim={denetim} toplam={4} uygulanmaz={false} />
      </>,
    );
    const cubuk = screen.getByRole('region', { name: 'Etkin filtre ve sıralama' });
    expect(within(cubuk).getByRole('status')).toHaveTextContent('4');
    const kaldir = within(cubuk).getAllByRole('button', { name: /^Koşulu kaldırın:/ });
    expect(kaldir).toHaveLength(2);
    await userEvent.click(kaldir[0] as HTMLElement);
    expect(denetim.kosulYaz).toHaveBeenCalledWith({ bag: 've', kurallar: [COK.kurallar[1]] });
    expect(screen.getByRole('button', { name: 'Filtre' })).toHaveFocus();
  });

  it('filtreyi kullanmayan görünümde bunu söyler ve sayı yazmaz', () => {
    render(<EtkinFiltreler denetim={denetimKur({ kosul: TEK })} toplam={4} uygulanmaz />);
    expect(screen.getByRole('status')).not.toHaveTextContent('4');
    expect(screen.getByText(/Bu görünüm/)).toBeInTheDocument();
  });
});

describe('KayitTablosu', () => {
  const SATIR = {
    kod: 'FRS-1',
    adres: '/crm/firsatlar/FRS-1',
    kayit: { ad: 'Akın', tutar: null, ozel_alanlar: [{ anahtar: 'bolge', deger: 'Marmara' }] },
  };
  function ciz(denetim: ListeDenetimi) {
    matchMediaKur(1440);
    render(
      <KayitTablosu
        denetim={denetim}
        baslik="Fırsatlar"
        satirlar={[SATIR]}
        hucreler={{ ad: (k) => k.ad }}
      />,
      { wrapper: Sorguyla },
    );
  }

  it('özel alanı ve boş değeri yazar, başlığa basınca sıralar', async () => {
    const denetim = denetimKur({ siralar: [{ alan: 'ad', ters: false }] });
    ciz(denetim);
    expect(screen.getByRole('columnheader', { name: /Kişi/ })).toHaveAttribute(
      'aria-sort',
      'ascending',
    );
    expect(screen.getByText('Marmara')).toBeInTheDocument();
    await userEvent.click(
      within(screen.getByRole('columnheader', { name: /Tutar/ })).getByRole('button', {
        name: 'Tutar',
      }),
    );
    expect(denetim.siralaYaz).toHaveBeenCalledTimes(1);
    expect(vi.mocked(denetim.siralaYaz).mock.calls[0]?.[0][0]?.alan).toBe('tutar');
  });

  it('sütun filtresi gerçek veriyi gösterir, satıra basınca uygulanır', async () => {
    const denetim = denetimKur();
    ciz(denetim);
    await userEvent.click(screen.getByRole('button', { name: 'Filtreleyin: Kişi' }));
    const form = await screen.findByRole('dialog', { name: 'Kişi' });
    await userEvent.click(within(form).getByRole('button', { name: /^Akın.*2 kayıt$/ }));
    await userEvent.click(within(form).getByRole('button', { name: '7 kaydı gösterin' }));
    expect(denetim.kosulYaz).toHaveBeenCalledWith({
      bag: 've',
      kurallar: [{ alan: 'ad', islem: 'esit', deger: 'Akın' }],
    });
  });

  it('sütun filtresinde ters aralık uygulanmaz, hata kutuya bağlanır', async () => {
    const denetim = denetimKur();
    ciz(denetim);
    await userEvent.click(screen.getByRole('button', { name: 'Filtreleyin: Tutar' }));
    const form = await screen.findByRole('dialog', { name: 'Tutar' });
    const enAz = within(form).getByRole('spinbutton', { name: 'En az' });
    fireEvent.change(enAz, { target: { value: '500' } });
    fireEvent.change(within(form).getByRole('spinbutton', { name: 'En çok' }), {
      target: { value: '100' },
    });
    await userEvent.click(within(form).getByRole('button', { name: 'Uygulayın' }));
    expect(await within(form).findByRole('alert')).toBeInTheDocument();
    expect(enAz).toHaveAccessibleDescription(/./);
    await waitFor(() => expect(enAz).toHaveFocus());
    expect(denetim.kosulYaz).not.toHaveBeenCalled();
  });

  it.each([
    ['grup içindeyse', COK],
    [
      'hazır seçimlerle gösterilemiyorsa',
      { bag: 've', kurallar: [{ alan: 'tutar', islem: 'buyuk', deger: 1000 }] },
    ],
  ] as [string, ListeKosulu][])(
    'sütunun koşulu %s düğme ayrıntılı filtreyi açar',
    async (_, kosul) => {
      const denetim = denetimKur({ kosul });
      ciz(denetim);
      await userEvent.click(screen.getByRole('button', { name: 'Filtre etkin: Tutar' }));
      expect(denetim.pencereAc).toHaveBeenCalledWith('filtre');
    },
  );
});

describe('alanlar gelmeden', () => {
  const HATALI = { isError: true, error: new Error('kapalı'), refetch: vi.fn() };

  it('tablo sonsuza kadar beklemez, hatayı ve yeniden deneme düğmesini gösterir', async () => {
    const denetim = denetimKur({
      alanlar: [],
      sutunlar: [],
      alanSorgusu: HATALI as unknown as ListeDenetimi['alanSorgusu'],
    });
    render(<KayitTablosu denetim={denetim} baslik="Fırsatlar" satirlar={[]} hucreler={{}} />, {
      wrapper: Sorguyla,
    });
    await userEvent.click(screen.getByRole('button', { name: /deneyin/ }));
    expect(HATALI.refetch).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['sutunlar', SutunPenceresi, /uygulayın/i],
    ['sirala', SiralamaPenceresi, /uygulayın|sıralayın/i],
  ] as const)(
    '%s penceresi boş seçimi uygulamaz, alanlar gelince seçimle dolar',
    async (pencere, Pencere, ad) => {
      const bos = denetimKur({
        alanlar: [],
        sutunlar: [],
        pencere,
        siralar: [{ alan: 'tutar', ters: true }],
        sutunlariYaz: vi.fn(),
      });
      const { rerender } = render(<Pencere denetim={bos} />);
      expect(await screen.findByRole('button', { name: ad })).toBeDisabled();
      const dolu = denetimKur({ ...bos, alanlar: ALANLAR, sutunlar: ALANLAR.slice(0, 2) });
      rerender(<Pencere denetim={dolu} />);
      await userEvent.click(screen.getByRole('button', { name: ad }));
      if (pencere === 'sutunlar') {
        expect(dolu.sutunlariYaz).toHaveBeenCalledWith(['ad', 'tutar']);
      } else {
        expect(dolu.siralaYaz).toHaveBeenCalledWith([{ alan: 'tutar', ters: true }]);
      }
    },
  );
});

describe('FiltreBos', () => {
  const filtreDugmesi = (
    <button type="button" id={FILTRE_DUGMESI}>
      Filtre
    </button>
  );
  const tablo = (denetim: ListeDenetimi) => (
    <KayitTablosu denetim={denetim} baslik="Fırsatlar" satirlar={[]} hucreler={{}} />
  );

  it('odağı taşıyan tablo kalkınca odak filtre düğmesine geçer', () => {
    matchMediaKur(1440);
    const denetim = denetimKur({ kosul: TEK });
    const ciz = (icerik: ReactNode) => (
      <>
        {filtreDugmesi}
        {icerik}
      </>
    );
    const { rerender } = render(ciz(tablo(denetim)), { wrapper: Sorguyla });
    screen.getByRole('button', { name: 'Filtre etkin: Kişi' }).focus();
    rerender(ciz(<FiltreBos denetim={denetim} />));
    expect(screen.getByRole('button', { name: 'Filtre' })).toHaveFocus();
  });

  it('sayfa boş sonuçla açılırsa odağı kendine çekmez', () => {
    render(
      <>
        {filtreDugmesi}
        <FiltreBos denetim={denetimKur({ kosul: TEK })} />
      </>,
    );
    expect(document.body).toHaveFocus();
  });
});

describe('FiltrePenceresi', () => {
  const uygula = () => screen.getByRole('button', { name: /gösterin$|^Uygulayın$/ });
  const alanDugmesi = (ad: string) =>
    screen
      .getAllByRole('button', { name: new RegExp(`^${ad}`) })
      .find((d) => d.hasAttribute('aria-expanded')) as HTMLElement;

  it('alan seçilir, seçenek sayısıyla görünür, basılan seçenek filtre olur', async () => {
    const denetim = denetimKur({ pencere: 'filtre', alanlar: [...ALANLAR, ASAMA] });
    render(<FiltrePenceresi denetim={denetim} />);
    await screen.findByRole('dialog');
    // Filtre boşken seçimli alan açık gelir. Kullanıcı ilk bakışta veri görür.
    expect(alanDugmesi('Aşama')).toHaveAttribute('aria-expanded', 'true');
    const teklif = screen.getByRole('button', { name: /^Teklif.*4 kayıt$/ });
    await userEvent.click(teklif);
    expect(teklif).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(alanDugmesi('Tutar'));
    await userEvent.click(screen.getByRole('button', { name: /^En az 1\.000.*7 kayıt$/ }));
    await userEvent.click(uygula());
    expect(denetim.kosulYaz).toHaveBeenCalledWith({
      bag: 've',
      kurallar: [
        { alan: 'asama', islem: 'biri', deger: ['teklif'] },
        { alan: 'tutar', islem: 'en-az', deger: 1000 },
      ],
    });
  });

  it('seçeneğe yeniden basınca seçim kalkar ve filtre temizlenir', async () => {
    const denetim = denetimKur({
      pencere: 'filtre',
      alanlar: [...ALANLAR, ASAMA],
      kosul: { bag: 've', kurallar: [{ alan: 'asama', islem: 'biri', deger: ['teklif'] }] },
    });
    render(<FiltrePenceresi denetim={denetim} />);
    await userEvent.click(await screen.findByRole('button', { name: /^Teklif.*kayıt$/ }));
    await userEvent.click(uygula());
    expect(denetim.kosulYaz).toHaveBeenCalledWith(null);
  });

  it('ek alanlar tek düğmenin arkasındadır, açılınca odak ilk yeni alana geçer', async () => {
    const denetim = denetimKur({
      pencere: 'filtre',
      alanlar: [...ALANLAR, alan('not', 'metin', { ad: 'Not', varsayilan: false })],
    });
    render(<FiltrePenceresi denetim={denetim} />);
    await userEvent.click(await screen.findByRole('button', { name: '1 alan daha' }));
    await waitFor(() => expect(alanDugmesi('Not')).toHaveFocus());
  });

  it('sayılar gelmezse seçenekler yine seçilir', async () => {
    ozetSorgusu.mockReturnValue({ data: undefined, isError: true, isFetching: false });
    const denetim = denetimKur({ pencere: 'filtre', alanlar: [...ALANLAR, ASAMA] });
    render(<FiltrePenceresi denetim={denetim} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Teklif' }));
    await userEvent.click(screen.getByRole('button', { name: 'Uygulayın' }));
    expect(denetim.kosulYaz).toHaveBeenCalledTimes(1);
  });

  it('hazır seçimlerle gösterilemeyen koşul boş görünmez, koşullara yönlendirir', async () => {
    const denetim = denetimKur({
      pencere: 'filtre',
      alanlar: [...ALANLAR, ASAMA],
      kosul: { bag: 've', kurallar: [{ alan: 'asama', islem: 'hicbiri', deger: ['teklif'] }] },
    });
    render(<FiltrePenceresi denetim={denetim} />);
    await userEvent.click(await screen.findByText('Alanlar'));
    expect(alanDugmesi('Aşama')).toHaveAttribute('aria-expanded', 'true');
    expect(screen.queryByRole('button', { name: /^Teklif.*kayıt$/ })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Koşullar' }));
    expect(screen.getByRole('group', { name: '1. koşul' })).toBeInTheDocument();
  });

  it('görünüm filtreyi kullanmıyorsa ya da değer eksikse düğme sayı sözü vermez', async () => {
    const denetim = denetimKur({ pencere: 'filtre', kosul: TEK });
    const { rerender } = render(<FiltrePenceresi denetim={denetim} sayili={false} />);
    expect(await screen.findByRole('button', { name: 'Uygulayın' })).toBeInTheDocument();
    rerender(<FiltrePenceresi denetim={denetim} />);
    expect(screen.getByRole('button', { name: '7 kaydı gösterin' })).toBeInTheDocument();
    await userEvent.click(alanDugmesi('Tutar'));
    fireEvent.change(screen.getByRole('spinbutton', { name: 'En az' }), { target: { value: '9' } });
    fireEvent.change(screen.getByRole('spinbutton', { name: 'En çok' }), {
      target: { value: '1' },
    });
    expect(screen.getByRole('button', { name: 'Uygulayın' })).toBeInTheDocument();
  });

  it('temizleme klavye odağını kaybettirmez', async () => {
    render(<FiltrePenceresi denetim={denetimKur({ pencere: 'filtre', kosul: TEK })} />);
    const temizle = await screen.findByRole('button', { name: 'Temizleyin' });
    await userEvent.click(temizle);
    expect(temizle).toHaveFocus();
    expect(temizle).toBeEnabled();
  });

  it('koşullarda eksik değerde odak hatalı kutuya gider, kutu hata cümlesine bağlıdır', async () => {
    const denetim = denetimKur({
      pencere: 'filtre',
      kosul: { bag: 've', kurallar: [{ alan: 'tutar', islem: 'buyuk', deger: 1000 }] },
    });
    render(<FiltrePenceresi denetim={denetim} />);
    await userEvent.click(await screen.findByRole('button', { name: /^Tutar/ }));
    const kutu = await screen.findByRole('spinbutton', { name: 'Değer' });
    fireEvent.change(kutu, { target: { value: '' } });
    await userEvent.click(uygula());
    await waitFor(() => expect(kutu).toHaveFocus());
    expect(kutu).toHaveAccessibleDescription('Bir sayı yazın.');
    fireEvent.change(kutu, { target: { value: '50.000' } });
    await userEvent.click(uygula());
    expect(denetim.kosulYaz).toHaveBeenCalledWith({
      bag: 've',
      kurallar: [{ alan: 'tutar', islem: 'buyuk', deger: 50000 }],
    });
  });

  it('gruplu filtre koşullarda açılır ve değişmeden uygulanınca aynı filtreyi verir', async () => {
    const denetim = denetimKur({ kosul: COK, pencere: 'filtre' });
    render(<FiltrePenceresi denetim={denetim} />);
    await screen.findByRole('group', { name: '2. koşul: grup' });
    await userEvent.click(uygula());
    expect(denetim.kosulYaz).toHaveBeenCalledWith(COK);
  });

  it('bağlaca basınca “ve” ile “ya da” yer değiştirir', async () => {
    const denetim = denetimKur({ kosul: COK, pencere: 'filtre' });
    render(<FiltrePenceresi denetim={denetim} />);
    await userEvent.click(await screen.findByRole('button', { name: 've: “ya da” yapın' }));
    await userEvent.click(uygula());
    expect(denetim.kosulYaz).toHaveBeenCalledWith({ ...COK, bag: 'veya' });
  });
});

describe('ListeEkleri', () => {
  it.each([
    ['pano', {}],
    ['liste', { durum: 'acik' }],
  ])('görevlerde %s görünümünün sayıları ekrandaki görevleri sayar', async (gorunum, sorgu) => {
    const denetim = denetimKur({ liste: 'gorev', baglam: { durum: 'acik' }, pencere: 'filtre' });
    render(
      <QueryClientProvider client={testSorguIstemcisi()}>
        <ListeEkleri denetim={denetim} gorunum={gorunum} toplam={null} />
      </QueryClientProvider>,
    );
    await screen.findByRole('dialog');
    expect(ozetSorgusu).toHaveBeenLastCalledWith('gorev', sorgu, true);
  });
});

describe('SutunPenceresi', () => {
  it('sütun taşınınca yeni yerini söyler, sona gelince odak öteki oka geçer', async () => {
    render(<SutunPenceresi denetim={denetimKur({ pencere: 'sutunlar' })} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Yukarı taşıyın: Tutar' }));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Aşağı taşıyın: Tutar' })).toHaveFocus(),
    );
    expect(screen.getByRole('status')).toHaveTextContent('Tutar artık 1. sırada.');
  });
});
