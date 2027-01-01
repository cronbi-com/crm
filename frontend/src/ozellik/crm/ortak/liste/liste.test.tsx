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
import { FiltreBos, OzetHatasi } from './FiltreDurumlari';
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
    await userEvent.click(await within(form).findByRole('button', { name: '7 kaydı gösterin' }));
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
  const uygula = () => screen.getByRole('button', { name: /kaydı gösterin$|^Uygulayın$/ });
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
    await userEvent.click(await screen.findByRole('button', { name: /^En az 1\.000.*7 kayıt$/ }));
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
    const refetch = vi.fn();
    ozetSorgusu.mockReturnValue({ data: undefined, isError: true, isFetching: false, refetch });
    const denetim = denetimKur({ pencere: 'filtre', alanlar: [...ALANLAR, ASAMA] });
    render(<FiltrePenceresi denetim={denetim} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Filtre özeti yüklenemedi.');
    await userEvent.click(screen.getByRole('button', { name: 'Yeniden deneyin' }));
    expect(refetch).toHaveBeenCalledTimes(1);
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
    await waitFor(() =>
      expect(screen.getByRole('group', { name: '1. koşul' })).toContainElement(
        document.activeElement as HTMLElement,
      ),
    );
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

it('boş alanları sona alır ve telefon türünü numarayla birlikte sunar', async () => {
  const { AlanListesi } = await import('./AlanListesi');
  const yaz = vi.fn();
  render(
    <AlanListesi
      liste="aday"
      alanlar={[
        alan('unvan', 'metin'),
        alan('telefon', 'metin'),
        alan('telefon_turu', 'secim', { secenekler: [{ kod: 'GSM', ad: 'GSM' }] }),
      ]}
      acikAlan="telefon"
      ac={vi.fn()}
      durum={() => ({ tur: 'yok' })}
      filtrede={() => false}
      ozet={(ad) => ({
        alan: ad,
        kayit: 2,
        bos: ad === 'unvan' ? 2 : 1,
        degerler: ad === 'telefon_turu' ? [{ kod: 'GSM', sayi: 1 }] : [],
        dilimler: [],
      })}
      hata={() => null}
      yaz={yaz}
      kosullaraGit={vi.fn()}
    />,
  );
  expect(screen.getAllByRole('button')[0]).toHaveTextContent('telefon');
  expect(screen.getByText('Bu alanda henüz bilgi yok.')).toBeInTheDocument();
  fireEvent.click(within(screen.getByRole('group', { name: 'telefon' })).getByText('GSM'));
  expect(screen.getAllByText('Bilgi girilmemiş')).toHaveLength(1);
  expect(screen.getByRole('heading', { name: 'Numara araması' })).toBeInTheDocument();
  expect(yaz).toHaveBeenCalledWith('telefon_turu', { islem: 'biri', deger: ['GSM'] });
});

it.each(['aday', 'kisi'] as const)(
  '%s ilk dokuz filtreyi sütunlardan ayrı sıralar',
  async (liste) => {
    const { AlanListesi } = await import('./AlanListesi');
    const { listeAlanlari } = await import('@/baglanti/api/mock/crmListeAlanlari');
    const alanlar = listeAlanlari(liste, [], []);
    const { container } = render(
      <AlanListesi
        liste={liste}
        alanlar={alanlar}
        acikAlan={null}
        ac={vi.fn()}
        durum={() => ({ tur: 'yok' })}
        filtrede={() => false}
        ozet={() => undefined}
        hata={() => null}
        yaz={vi.fn()}
        kosullaraGit={vi.fn()}
      />,
    );
    expect(
      [...container.querySelectorAll('button[aria-expanded]')].map((node) => node.textContent),
    ).toEqual([
      'Alıcı ya da satıcı',
      'Sektör',
      'İşletme türü',
      'Telefon',
      'Şehir',
      'İlçe',
      'İş merkezi',
      'Durum',
      'Sorumlu',
    ]);
    expect(alanlar.filter((a) => a.varsayilan).map((a) => a.alan)).toEqual(
      liste === 'aday'
        ? ['ad', 'kurum_adi', 'adim', 'siradaki_is_tarihi', 'sahip_adi']
        : ['ad', 'unvan', 'kurum_adi', 'telefon', 'eposta', 'acik_firsat_sayisi'],
    );
    fireEvent.click(screen.getByRole('button', { name: /alan daha/ }));
    expect(screen.getByText('Kaynak etiketi')).toBeInTheDocument();
  },
);

it('tür koşulu tek telefon satırında görünür ve panel yalnız alan adıyla okunur', async () => {
  const { AlanListesi } = await import('./AlanListesi');
  const { container } = render(
    <AlanListesi
      liste="aday"
      alanlar={[
        alan('telefon', 'metin', { ad: 'Telefon' }),
        alan('telefon_turu', 'secim', {
          ad: 'Telefon türü',
          secenekler: [{ kod: 'GSM', ad: 'GSM' }],
        }),
      ]}
      acikAlan="telefon_turu"
      ac={vi.fn()}
      durum={(ad) =>
        ad === 'telefon_turu'
          ? { tur: 'tek', kural: { alan: ad, islem: 'biri', deger: ['GSM'] } }
          : { tur: 'yok' }
      }
      filtrede={(ad) => ad === 'telefon_turu'}
      ozet={() => undefined}
      hata={() => null}
      yaz={vi.fn()}
      kosullaraGit={vi.fn()}
    />,
  );
  const dugmeler = container.querySelectorAll('[data-parca="filtre-alani"]');
  expect(dugmeler).toHaveLength(1);
  expect(dugmeler[0]).toHaveAttribute('data-etkin', 'true');
  expect(dugmeler[0]).toHaveTextContent('GSM');
  expect(screen.getByRole('group', { name: 'Telefon' })).toBeInTheDocument();
  expect(screen.getByPlaceholderText('Rakamları yazın')).toBeInTheDocument();
});

it('uzun listede seçim üstte kalır, ilk on dolu seçenekten sonra bütün liste aranır', async () => {
  const { AlanSecenekleri } = await import('./AlanSecenekleri');
  const secenekler = Array.from({ length: 14 }, (_, i) => ({ kod: String(i), ad: 'İlçe ' + i }));
  render(
    <AlanSecenekleri
      alan={alan('ilce', 'secim', { secenekler })}
      kural={{ islem: 'biri', deger: ['1'] }}
      ozet={{
        alan: 'ilce',
        kayit: 91,
        bos: 0,
        dilimler: [],
        degerler: secenekler.map(({ kod }) => ({ kod, sayi: Number(kod) })),
      }}
      onDegis={vi.fn()}
    />,
  );
  const dugmeler = screen.getAllByRole('button');
  expect(dugmeler).toHaveLength(11);
  expect(dugmeler[0]).toHaveTextContent('İlçe 1');
  expect(dugmeler[1]).toHaveTextContent('İlçe 13');
  expect(screen.queryByText('İlçe 0')).toBeNull();
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'İlçe 0' } });
  expect(screen.getByText('İlçe 0')).toBeInTheDocument();
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: '' } });
  fireEvent.click(screen.getByText('Hepsini gösterin'));
  expect(screen.getByText('İlçe 2')).toBeInTheDocument();
  await waitFor(() => expect(screen.getByText('İlçe 4').closest('button')).toHaveFocus());
});

it('seçilen şehir ilçeleri ve merkezleri daraltır, boşluk ve sıralama filtresiz sayıya bağlıdır', async () => {
  const { AlanListesi } = await import('./AlanListesi');
  const secenekler = ['İstanbul', 'Ankara'].map((kod) => ({ kod, ad: kod, sehirler: [kod] }));
  const alanlar = [
    alan('sehir', 'secim', { secenekler }),
    alan('ilce', 'secim', { secenekler }),
    alan('is_merkezi', 'secim', { secenekler }),
    alan('kurum_adi', 'metin'),
    alan('unvan', 'metin'),
  ];
  const ozet = (ad: string) => ({
    alan: ad,
    kayit: 2,
    bos: ad === 'unvan' ? 2 : 0,
    dilimler: [],
    degerler: secenekler.map(({ kod }) => ({ kod, sayi: 1 })),
  });
  const ciz = (acikAlan: string, gecici = false) => (
    <AlanListesi
      liste="kisi"
      alanlar={alanlar}
      acikAlan={acikAlan}
      ac={vi.fn()}
      durum={(ad) =>
        ad === 'sehir'
          ? { tur: 'tek', kural: { alan: ad, islem: 'biri', deger: ['Ankara'] } }
          : { tur: 'yok' }
      }
      filtrede={(ad) => ad === 'sehir'}
      filtresiz={ozet}
      ozet={(ad) => (gecici ? { ...ozet(ad), bos: 2, degerler: [] } : ozet(ad))}
      hata={() => null}
      yaz={vi.fn()}
      kosullaraGit={vi.fn()}
    />
  );
  const { container, rerender } = render(ciz('ilce'));
  const sira = () =>
    [...container.querySelectorAll('[data-parca="filtre-alani"]')].map((d) => d.textContent);
  const once = sira();
  for (const ad of ['ilce', 'is_merkezi']) {
    rerender(ciz(ad));
    const grup = within(screen.getByRole('group', { name: ad }));
    expect(grup.getByText('Ankara')).toBeInTheDocument();
    expect(grup.queryByText('İstanbul')).toBeNull();
  }
  rerender(ciz('kurum_adi'));
  expect(screen.queryByText(/En sık geçen/)).toBeNull();
  expect(screen.getByPlaceholderText('Kurum adında geçen sözü yazın')).toBeInTheDocument();
  rerender(ciz('kurum_adi', true));
  expect(sira()).toEqual(once);
  expect(screen.getByText('Bu seçimle eşleşen bilgi yok.')).toBeInTheDocument();
  rerender(ciz('unvan', true));
  expect(screen.getAllByText('Bu alanda henüz bilgi yok.')).toHaveLength(1);
});

it('şehir değişince yalnız yeni şehre bağlı seçimleri korur', async () => {
  const { alaniYaz, taslakKur, kosulaCevir } = await import('./taslak');
  const alanlar = [
    alan('sehir', 'secim', { secenekler: ['Ankara', 'İstanbul'].map((kod) => ({ kod, ad: kod })) }),
    alan('ilce', 'secim', { secenekler: [{ ad: 'Şişli', kod: 'Şişli', sehirler: ['İstanbul'] }] }),
    alan('is_merkezi', 'secim', {
      secenekler: [{ ad: 'OSTİM', kod: 'OSTİM', sehirler: ['Ankara'] }],
    }),
  ];
  const taslak = taslakKur(
    {
      bag: 've',
      kurallar: [
        { alan: 'ilce', islem: 'biri', deger: ['Şişli'] },
        { alan: 'is_merkezi', islem: 'biri', deger: ['OSTİM'] },
      ],
    },
    alanlar,
  );
  const yeni = alaniYaz(taslak, alanlar, 'sehir', { islem: 'biri', deger: ['Ankara'] });
  const kayit = kosulaCevir(yeni);
  expect(kayit?.kurallar).toHaveLength(2);
  expect(kayit?.kurallar).toContainEqual({ alan: 'is_merkezi', islem: 'biri', deger: ['OSTİM'] });
});

it('panel açıkken seçenek yer değiştirmez, yeniden açınca seçili olan başa gelir', async () => {
  const { AlanSecenekleri } = await import('./AlanSecenekleri');
  const secenekler = ['A', 'B', 'C'].map((kod) => ({ kod, ad: kod }));
  const ciz = (key: string, secili: string[]) => (
    <AlanSecenekleri
      key={key}
      alan={alan('sektor', 'secim', { secenekler })}
      kural={{ islem: 'biri', deger: secili }}
      ozet={undefined}
      onDegis={vi.fn()}
    />
  );
  const { rerender } = render(ciz('ilk', []));
  const sira = () => screen.getAllByRole('button').map((x) => x.textContent);
  rerender(ciz('ilk', ['C']));
  expect(sira()).toEqual(['A', 'B', 'C']);
  rerender(ciz('yeni', ['C']));
  expect(sira()).toEqual(['C', 'A', 'B']);
});

it('metin özetinde gizli sayı görünür, genişletince odak ilk yeni seçeneğe gider', async () => {
  const degerler = Array.from({ length: 208 }, (_, i) => ({ kod: 'Kurum ' + i, sayi: 1 }));
  ozetSorgusu.mockImplementation(
    (_, sorgu: { metin_alani?: string; metin_baslangici?: number }) => {
      const baslangic = sorgu.metin_baslangici ?? 0;
      const adet = sorgu.metin_alani === 'kurum_adi' ? 200 : 6;
      return {
        data: {
          toplam: 208,
          alanlar: [
            {
              alan: 'kurum_adi',
              bos: 0,
              kayit: 208,
              dilimler: [],
              gizli: Math.max(0, 208 - baslangic - adet),
              degerler: degerler.slice(baslangic, baslangic + adet),
            },
          ],
        },
      };
    },
  );
  const denetim = denetimKur({ pencere: 'filtre', alanlar: [alan('kurum_adi', 'metin')] });
  render(<FiltrePenceresi denetim={denetim} />);
  expect(await screen.findByText('202 seçenek daha var.')).toBeInTheDocument();
  fireEvent.click(screen.getByText('İlk 200 seçeneği gösterin'));
  await waitFor(() => expect(screen.getByText('Kurum 6').closest('button')).toHaveFocus());
  expect(screen.getByText(/8 seçenek daha var. Arama/)).toBeInTheDocument();
  expect(screen.queryByText('Hepsini gösterin')).toBeNull();
  fireEvent.click(screen.getByText('Sonraki 8 seçeneği gösterin'));
  expect(ozetSorgusu).toHaveBeenCalledWith(
    'firsat',
    expect.objectContaining({ metin_baslangici: 200 }),
    true,
  );
  await waitFor(() => expect(screen.getByText('Kurum 200').closest('button')).toHaveFocus());
  expect(screen.getByText('Kurum 207').closest('button')).toBeEnabled();
  expect(screen.queryByText('Kurum 199')).toBeNull();
  fireEvent.click(screen.getByText('Önceki seçenekleri gösterin'));
  await waitFor(() => expect(screen.getByText('Kurum 0').closest('button')).toHaveFocus());
});

it('şehir seçilince kalkan ilçe ve iş merkezi adlarını bildirir', async () => {
  const alanlar = [
    alan('sehir', 'secim', { secenekler: [{ kod: 'Ankara', ad: 'Ankara' }] }),
    ...['ilce', 'is_merkezi'].map((ad, i) =>
      alan(ad, 'secim', {
        secenekler: [
          { kod: i ? 'Merkez' : 'Şişli', ad: i ? 'Merkez' : 'Şişli', sehirler: ['İstanbul'] },
        ],
      }),
    ),
  ];
  const denetim = denetimKur({
    pencere: 'filtre',
    alanlar,
    kosul: {
      bag: 've',
      kurallar: [
        { alan: 'ilce', islem: 'biri', deger: ['Şişli'] },
        { alan: 'is_merkezi', islem: 'biri', deger: ['Merkez'] },
      ],
    },
  });
  render(<FiltrePenceresi denetim={denetim} />);
  fireEvent.click(await screen.findByText('sehir'));
  fireEvent.click(await screen.findByText('Ankara'));
  expect(
    screen.getByText(/Ankara şehrinde olmayan seçimi kaldırdık: Şişli, Merkez/),
  ).toHaveAttribute('role', 'status');
});

it('sayı değişince açık panelin sırası sabit kalır, yeni sayı görünür', async () => {
  const { AlanSecenekleri } = await import('./AlanSecenekleri');
  const secenekler = ['A', 'B'].map((kod) => ({ kod, ad: kod }));
  const ciz = (adet: number) => (
    <AlanSecenekleri
      alan={alan('sektor', 'secim', { secenekler })}
      kural={null}
      ozet={{
        alan: 'sektor',
        bos: 0,
        dilimler: [],
        kayit: 10,
        degerler: [
          { kod: 'A', sayi: adet },
          { kod: 'B', sayi: 5 },
        ],
      }}
      onDegis={vi.fn()}
    />
  );
  const { rerender } = render(ciz(6));
  rerender(ciz(3));
  expect(screen.getAllByRole('button')[0]).toHaveTextContent(/^A 3 kayıt$/);
});

it('tek metin seçimi de yalnız panel yeniden açılınca başa gelir', async () => {
  const { AlanSecenekleri } = await import('./AlanSecenekleri');
  const ciz = (key: string, secili: boolean) => (
    <AlanSecenekleri
      key={key}
      alan={alan('kurum_adi', 'metin')}
      kural={secili ? { islem: 'esit', deger: 'B' } : null}
      ozet={{
        alan: 'kurum_adi',
        bos: 0,
        dilimler: [],
        kayit: 10,
        degerler: [
          { kod: 'A', sayi: 6 },
          { kod: 'B', sayi: 4 },
        ],
      }}
      onDegis={vi.fn()}
    />
  );
  const { rerender } = render(ciz('ilk', false));
  expect(screen.getByText('En sık geçen 2 kurum')).toBeInTheDocument();
  rerender(ciz('ilk', true));
  expect(screen.getAllByRole('button')[0]).toHaveTextContent(/^A 6 kayıt$/);
  rerender(ciz('yeni', true));
  expect(screen.getAllByRole('button')[0]).toHaveTextContent(/^B 4 kayıt$/);
});

it('arama kutusunun altında kalan odaklı satırı kaydırır', async () => {
  const { AlanSecenekleri } = await import('./AlanSecenekleri');
  render(
    <AlanSecenekleri
      alan={alan('telefon', 'metin')}
      kural={null}
      ozet={{
        alan: 'telefon',
        bos: 0,
        kayit: 1,
        dilimler: [],
        degerler: [{ kod: '05550000101', sayi: 1 }],
      }}
      onDegis={vi.fn()}
    />,
  );
  const kutu = screen.getByRole('searchbox');
  const satir = screen.getByRole('button');
  vi.spyOn(kutu, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 10, 250, 44));
  vi.spyOn(satir, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 35, 250, 44));
  satir.focus();
  expect(satir.scrollIntoView).toHaveBeenCalledWith({ block: 'start' });
});

it('geniş özet beklerken aramaya dönen kullanıcıdan odağı almaz', async () => {
  const { AlanSecenekleri } = await import('./AlanSecenekleri');
  const ciz = (adet: number) => (
    <AlanSecenekleri
      alan={alan('unvan', 'metin')}
      kural={null}
      ozet={{
        alan: 'unvan',
        bos: 0,
        gizli: 7 - adet,
        kayit: 7,
        dilimler: [],
        degerler: Array.from({ length: adet }, (_, i) => ({ kod: 'Unvan ' + i, sayi: 1 })),
      }}
      genislet={vi.fn()}
      onDegis={vi.fn()}
    />
  );
  const { rerender } = render(ciz(6));
  await userEvent.click(screen.getByText('Hepsini gösterin'));
  const kutu = screen.getByRole('searchbox');
  kutu.focus();
  rerender(ciz(7));
  expect(kutu).toHaveFocus();
});

it('kayıtlı telefon türüyle açılan panelde numara listesi genişler', async () => {
  const alanlar = [
    alan('telefon', 'metin'),
    alan('telefon_turu', 'secim', { secenekler: [{ kod: 'GSM', ad: 'GSM' }] }),
  ];
  const denetim = denetimKur({
    pencere: 'filtre',
    alanlar,
    kosul: { bag: 've', kurallar: [{ alan: 'telefon_turu', islem: 'biri', deger: ['GSM'] }] },
  });
  ozetSorgusu.mockImplementation((_, sorgu: { metin_alani?: string }) => {
    const adet = sorgu.metin_alani === 'telefon' ? 7 : 6;
    return {
      data: {
        toplam: 7,
        alanlar: [
          {
            alan: 'telefon',
            kayit: 7,
            bos: 0,
            dilimler: [],
            gizli: 7 - adet,
            degerler: Array.from({ length: adet }, (_, i) => ({ kod: '0555000010' + i, sayi: 1 })),
          },
        ],
      },
    };
  });
  render(<FiltrePenceresi denetim={denetim} />);
  fireEvent.click(await screen.findByText('Hepsini gösterin'));
  expect(screen.getByText('05550000106')).toBeInTheDocument();
});

it('arama silinince sonradan seçilen ilçe kısa listede kalır', async () => {
  const { AlanSecenekleri } = await import('./AlanSecenekleri');
  const secenekler = Array.from({ length: 14 }, (_, i) => ({ kod: String(i), ad: 'İlçe ' + i }));
  const ortak = { alan: alan('ilce', 'secim', { secenekler }), ozet: undefined, onDegis: vi.fn() };
  const { rerender } = render(<AlanSecenekleri {...ortak} kural={null} />);
  const ara = screen.getByRole('searchbox');
  fireEvent.change(ara, { target: { value: 'İlçe 13' } });
  fireEvent.click(screen.getByText('İlçe 13'));
  rerender(<AlanSecenekleri {...ortak} kural={{ islem: 'biri', deger: ['13'] }} />);
  fireEvent.change(ara, { target: { value: '' } });
  expect(screen.getByRole('button', { name: 'İlçe 13', pressed: true })).toBeVisible();
});

it('sütun yalnız seçili şehirdeki ilçeleri gösterir', async () => {
  const { SutunSuzgeci } = await import('./SutunSuzgeci');
  const ilce = alan('ilce', 'secim', {
    secenekler: [
      { ad: 'Şişli', kod: 'Şişli', sehirler: ['İstanbul'] },
      { ad: 'Çankaya', kod: 'Çankaya', sehirler: ['Ankara'] },
    ],
  });
  const denetim = denetimKur({
    alanlar: [ilce, alan('sehir', 'secim')],
    kosul: { bag: 've', kurallar: [{ alan: 'sehir', islem: 'biri', deger: ['Ankara'] }] },
  });
  render(<SutunSuzgeci denetim={denetim} alan={ilce} />);
  fireEvent.click(screen.getByRole('button'));
  await waitFor(() => expect(screen.getByText('Çankaya')).toBeVisible());
  expect(screen.queryByText('Şişli')).toBeNull();
});

it('telefon sütununda tür ve numara birlikte uygulanır', async () => {
  const { SutunSuzgeci } = await import('./SutunSuzgeci');
  const telefon = alan('telefon', 'metin');
  const tur = alan('telefon_turu', 'secim', { secenekler: [{ ad: 'GSM', kod: 'GSM' }] });
  const denetim = denetimKur({ alanlar: [telefon, tur] });
  render(<SutunSuzgeci denetim={denetim} alan={telefon} />);
  fireEvent.click(screen.getByRole('button'));
  fireEvent.click(await screen.findByText('GSM'));
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: '555' } });
  fireEvent.click(screen.getByRole('button', { name: /kaydı gösterin$|^Uygulayın$/ }));
  expect(denetim.kosulYaz).toHaveBeenCalledWith({
    bag: 've',
    kurallar: expect.arrayContaining([
      { alan: 'telefon_turu', islem: 'biri', deger: ['GSM'] },
      { alan: 'telefon', islem: 'icerir', deger: '555' },
    ]),
  });
});

it('özet beklerken önceki kayıt sayısı görünmez', async () => {
  const { GosterDugmesi } = await import('./FiltrePenceresi');
  const { rerender } = render(
    <GosterDugmesi eksik={false} canli={{ toplam: 7, bekliyor: true }} />,
  );
  expect(screen.getByRole('button')).toHaveTextContent('Uygulayın');
  expect(screen.getByRole('status')).toBeEmptyDOMElement();
  rerender(<GosterDugmesi eksik={false} canli={{ toplam: 2, bekliyor: false }} />);
  expect(screen.getByRole('button')).toHaveTextContent('2 kaydı gösterin');
});

it('sonradan seçilen satır seçimi kalkınca yerinde kalır, odak kaybolmaz', async () => {
  const { AlanSecenekleri } = await import('./AlanSecenekleri');
  const secenekler = Array.from({ length: 14 }, (_, i) => ({ kod: String(i), ad: 'İlçe ' + i }));
  const ilce = alan('ilce', 'secim', { secenekler });
  function Panel() {
    const [kural, setKural] = useState<Parameters<typeof AlanSecenekleri>[0]['kural']>(null);
    return <AlanSecenekleri alan={ilce} ozet={undefined} kural={kural} onDegis={setKural} />;
  }
  const { unmount } = render(<Panel />);
  const ara = screen.getByRole('searchbox');
  fireEvent.change(ara, { target: { value: 'İlçe 13' } });
  fireEvent.click(screen.getByRole('button', { name: 'İlçe 13' }));
  fireEvent.change(ara, { target: { value: '' } });
  const satir = screen.getByRole('button', { name: 'İlçe 13', pressed: true });
  satir.focus();
  fireEvent.click(satir);
  expect(satir).toBeInTheDocument();
  expect(satir).toHaveAttribute('aria-pressed', 'false');
  expect(satir).toHaveFocus();
  fireEvent.click(satir);
  expect(satir).toHaveAttribute('aria-pressed', 'true');
  // Panel yeniden açılınca işaretsiz satır kısa listede yer almaz.
  fireEvent.click(satir);
  unmount();
  render(<Panel />);
  expect(screen.queryByRole('button', { name: 'İlçe 13' })).toBeNull();
});

it('internet yokken duraklayan özet eski sayıyı yeni sonuç gibi göstermez', async () => {
  const { AlanSecenekleri } = await import('./AlanSecenekleri');
  const { useListeOzeti } = await import('./useListeOzeti');
  const { GosterDugmesi } = await import('./FiltrePenceresi');
  const refetch = vi.fn();
  // TanStack Query internet yokken isteği duraklatır: ne yoldadır ne de hatalıdır.
  ozetSorgusu.mockReturnValue({
    data: OZET,
    isError: false,
    isFetching: false,
    fetchStatus: 'paused',
    refetch,
  });
  const denetim = denetimKur();
  function Dugme() {
    const canli = useListeOzeti(denetim, null, true);
    return (
      <>
        <GosterDugmesi canli={canli} eksik={false} />
        <AlanSecenekleri
          alan={alan('ad', 'metin')}
          kural={null}
          ozet={canli.alan('ad')}
          bekliyor={canli.bekliyor}
          onDegis={vi.fn()}
        />
        <OzetHatasi birinci={canli.yenidenDene} internetYok={canli.durakladi} />
      </>
    );
  }
  render(<Dugme />);
  const uygula = document.querySelector('[data-parca="uygula"]');
  expect(uygula).toHaveTextContent('Uygulayın');
  // Seçenek yerinde kalır, eski sayısı yazılmaz.
  expect(screen.getByRole('button', { name: 'Akın' })).toBeVisible();
  // İstek yolda değildir. Ekran okuyucu düğmeyi meşgul duymaz.
  expect(uygula).toHaveAttribute('aria-busy', 'false');
  // Uyarı nedeni söyler. Düğme yerinde kalır, yoksa klavye kullanan kişi yerini kaybeder.
  expect(screen.getByRole('alert')).toHaveTextContent(
    'İnternet yok. Sayılar ve arama sonuçları bağlantı gelince görünür.',
  );
  const yenile = screen.getByRole('button', { name: 'Yeniden deneyin' });
  yenile.focus();
  fireEvent.click(yenile);
  expect(refetch).toHaveBeenCalled();
  expect(yenile).toHaveFocus();
});

it('özet beklerken seçenekler çalışır ve önceki satır sayıları görünmez', async () => {
  const { AlanSecenekleri } = await import('./AlanSecenekleri');
  const onDegis = vi.fn();
  const satirlar = (bekliyor: boolean) => (
    <>
      {[ASAMA, alan('tutar', 'tutar'), alan('ad', 'metin')].map((a) => (
        <AlanSecenekleri
          key={a.alan}
          alan={a}
          kural={null}
          ozet={OZET.alanlar.find((o) => o.alan === a.alan)}
          bekliyor={bekliyor}
          onDegis={onDegis}
        />
      ))}
    </>
  );
  const { rerender } = render(satirlar(false));
  const teklif = screen.getByRole('button', { name: /^Teklif.*4 kayıt$/ });
  teklif.focus();
  rerender(satirlar(true));
  expect(teklif).toHaveFocus();
  expect(screen.queryAllByRole('button', { name: /\d+ kayıt$/ })).toHaveLength(0);
  expect(screen.getByText('Akın')).toBeVisible();
  expect(screen.getByText('Bilgi girilmemiş')).toBeVisible();
  fireEvent.click(teklif);
  expect(onDegis).toHaveBeenCalledWith({ islem: 'biri', deger: ['teklif'] });
  rerender(satirlar(false));
  expect(teklif).toHaveTextContent('Teklif 4 kayıt');
  expect(teklif).toHaveAccessibleName('Teklif 4 kayıt');
});

it.each([
  ['053', true],
  ['0532', false],
  ['+90 53', true],
  ['532', false],
] as const)('telefon aramasında %s için baştaki kodu saymaz', async (deger, kisa) => {
  const { AlanSecenekleri } = await import('./AlanSecenekleri');
  render(
    <AlanSecenekleri
      alan={alan('telefon', 'metin')}
      kural={{ islem: 'icerir', deger }}
      ozet={undefined}
      onDegis={vi.fn()}
    />,
  );
  expect(Boolean(screen.queryByText('Baştaki 0 veya +90 dışında en az 3 rakam yazın.'))).toBe(kisa);
});

it('telefon sütununda kayıtlı boş tür seçimi kaldırılabilir', async () => {
  const { SutunSuzgeci } = await import('./SutunSuzgeci');
  const telefon = alan('telefon', 'metin');
  const tur = alan('telefon_turu', 'secim', { secenekler: [{ ad: 'GSM', kod: 'GSM' }] });
  const denetim = denetimKur({
    alanlar: [telefon, tur],
    kosul: { bag: 've', kurallar: [{ alan: 'telefon_turu', islem: 'bos' }] },
  });
  render(<SutunSuzgeci denetim={denetim} alan={telefon} />);
  fireEvent.click(screen.getByRole('button'));
  fireEvent.click(await screen.findByRole('button', { name: /Bilgi girilmemiş/, pressed: true }));
  fireEvent.click(screen.getByRole('button', { name: /kaydı gösterin$|^Uygulayın$/ }));
  expect(denetim.kosulYaz).toHaveBeenCalledWith(null);
});
