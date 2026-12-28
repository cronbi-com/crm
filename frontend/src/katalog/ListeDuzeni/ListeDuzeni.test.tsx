import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { genislikAyarla, matchMediaKur } from '@/test/matchMediaTaklidi';
import { ListeDuzeni, type ListeDuzeniOzellikleri } from './ListeDuzeni';

const GORUNUM = {
  etiket: 'Adayları nasıl görmek istiyorsunuz?',
  secenekler: [
    { kod: 'liste', ad: 'Liste', aciklama: 'Liste, adayları dizer.' },
    { kod: 'tablo', ad: 'Tablo', aciklama: 'Tablo, adayları alt alta gösterir.' },
  ],
  secili: 'liste',
  sec: vi.fn(),
};

function suzgec(ek = {}) {
  return {
    baslik: 'Adayları süzün',
    araEtiketi: 'Ad ya da kurum yazın',
    ara: undefined,
    aramaYap: vi.fn(),
    secili: false,
    temizle: vi.fn(),
    secimler: [
      {
        kod: 'durum',
        etiket: 'Adayın durumu',
        kisaEtiket: 'Durum',
        deger: 'hepsi',
        secenekler: [
          { value: 'hepsi', label: 'Hepsi' },
          { value: 'kayip', label: 'Kayıp' },
        ],
        sec: vi.fn(),
      },
    ],
    ...ek,
  };
}

function ciz(genislik: number, ek: Partial<ListeDuzeniOzellikleri> = {}) {
  matchMediaKur(genislik);
  const ozellikler: ListeDuzeniOzellikleri = {
    baslik: 'Adaylarım',
    soru: 'Bugün hangi adayla ilgilenmeliyim?',
    anaEylem: { etiket: 'Yeni aday ekleyin', tikla: vi.fn() },
    suzgec: suzgec(),
    gorunum: GORUNUM,
    acilanlar: [
      {
        kod: 'dosya',
        etiket: 'Dosya aktarın',
        icerik: <button type="button">Listeyi dışa aktarın</button>,
      },
    ],
    children: <p>Kayıtlar</p>,
    ...ek,
  };
  return render(<ListeDuzeni {...ozellikler} />);
}

describe('ListeDuzeni', () => {
  it('telefonda arama görünür, öteki ayarlar tek düğmenin altında kapalı başlar', async () => {
    ciz(320);
    expect(screen.getByRole('searchbox', { name: 'Ad ya da kurum yazın' })).toBeInTheDocument();
    const dugme = screen.getByRole('button', { name: 'Listeyi ayarlayın' });
    expect(dugme).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('combobox', { name: 'Adayın durumu' })).not.toBeInTheDocument();

    await userEvent.click(dugme);

    expect(dugme).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('combobox', { name: 'Adayın durumu' })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: GORUNUM.etiket })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Listeyi dışa aktarın' })).toBeInTheDocument();
  });

  it('masaüstünde seçimler aramanın yanındadır, dosya işleri kapalı başlar', async () => {
    ciz(1280);
    expect(screen.getByRole('combobox', { name: 'Adayın durumu' })).toBeInTheDocument();
    expect(
      screen.getByRole('combobox', { name: `Görünüm: ${GORUNUM.etiket}` }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument();
    // Kutuların adı içindedir. Böylece araçlar tek satırda durur.
    expect(screen.getByText('Durum:')).toBeInTheDocument();
    expect(screen.getByText('Görünüm:')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Listeyi dışa aktarın' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Dosya aktarın' }));
    expect(screen.getByRole('button', { name: 'Listeyi dışa aktarın' })).toBeInTheDocument();
  });

  it('masaüstünde özet ve ana düğme başlık satırındadır, soruyu yalnız ekran okuyucu okur', () => {
    ciz(1280, { ozet: { baslik: 'Adayların özeti', cumleler: ['11 açık aday var.'] } });
    const baslik = screen.getByRole('heading', { level: 1 }).closest('header') as HTMLElement;
    expect(within(baslik).getByText('11 açık aday var.')).toBeInTheDocument();
    expect(within(baslik).getByRole('button', { name: 'Yeni aday ekleyin' })).toBeInTheDocument();
    expect(within(baslik).getByText('Bugün hangi adayla ilgilenmeliyim?')).toHaveAttribute(
      'data-gorunmez',
    );
  });

  it('telefonda ana düğme araç satırındadır ve adını taşır', async () => {
    const tikla = vi.fn();
    ciz(320, { anaEylem: { etiket: 'Yeni aday ekleyin', tikla } });
    const dugme = screen.getByRole('button', { name: 'Yeni aday ekleyin' });
    // Telefondaki düğmeler ne yaptığını yazıyla da söyler.
    expect(dugme).toHaveTextContent('Ekleyin');
    expect(screen.getByRole('button', { name: 'Bulun' })).toHaveTextContent('Bulun');
    expect(screen.getByRole('button', { name: 'Listeyi ayarlayın' })).toHaveTextContent(
      'Ayarlayın',
    );
    expect(dugme.closest('[data-parca="liste-araclari"]')).not.toBeNull();
    await userEvent.click(dugme);
    expect(tikla).toHaveBeenCalledTimes(1);
  });

  it('telefonda araçların biçimini sayıları seçer', () => {
    const bicim = (kap: HTMLElement) =>
      kap.querySelector('[data-parca="liste-araclari"] > [data-bicim]')?.getAttribute('data-bicim');
    const { container, unmount } = ciz(320, { gorunum: null, anaEylem: null });
    expect(bicim(container)).toBe('dogal');
    unmount();
    const is = {
      kod: 'f',
      etiket: 'Filtre',
      simge: null,
      sayi: 0,
      sayiEtiketi: '',
      tikla: vi.fn(),
    };
    expect(bicim(ciz(320, { gorunum: null, isler: [is] }).container)).toBe('karo');
  });

  it('pencere açan araçlar telefonda ayar bölümündedir, etkin koşul sayısını düğmenin adı söyler', async () => {
    const tikla = vi.fn();
    const isler = [
      {
        kod: 'filtre',
        etiket: 'Filtre',
        simge: null,
        sayi: 2,
        sayiEtiketi: 'Filtre, 2 koşul etkin',
        tikla,
      },
      {
        kod: 'sirala',
        etiket: 'Sırala',
        simge: null,
        sayi: 0,
        sayiEtiketi: 'Sırala, 0 sütun',
        tikla: vi.fn(),
      },
    ];
    const { unmount } = ciz(320, { isler });
    await userEvent.click(screen.getByRole('button', { name: 'Filtre, 2 koşul etkin' }));
    expect(tikla).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: 'Sırala' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Listeyi ayarlayın' }));
    expect(screen.getByRole('button', { name: 'Sırala' })).toBeInTheDocument();
    unmount();
    ciz(1440, { isler });
    expect(screen.getByRole('button', { name: 'Filtre, 2 koşul etkin' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sırala' })).toBeInTheDocument();
  });

  it('önemli araç ayar bölümüne inerse sayısı “Ayarlayın” düğmesinde yazar', () => {
    const is = { etiket: 'x', simge: null, sayi: 0, sayiEtiketi: '', tikla: vi.fn() };
    const bolge = { ...is, kod: 'b', satirda: true, sayi: 2, sayiEtiketi: 'Bölge, 2 seçim etkin' };
    ciz(320, { suzgec: suzgec({ aramaYap: undefined }), isler: [{ ...is, kod: 'f' }, bolge] });
    expect(
      screen.getByRole('button', { name: 'Listeyi ayarlayın. Bölge, 2 seçim etkin' }),
    ).toHaveTextContent('2');
  });

  it('araması olmayan listede ilk seçim telefonda da araç satırındadır', () => {
    ciz(320, { suzgec: suzgec({ aramaYap: undefined }), gorunum: null });
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Adayın durumu' })).toBeInTheDocument();
  });

  it('ilk görünümde açıklama yazmaz, öteki görünümde neyin gösterildiğini yazar', () => {
    const { unmount } = ciz(1280);
    expect(screen.queryByText('Liste, adayları dizer.')).not.toBeInTheDocument();
    unmount();
    ciz(1280, { gorunum: { ...GORUNUM, secili: 'tablo' } });
    expect(screen.getByText('Tablo, adayları alt alta gösterir.')).toBeInTheDocument();
  });

  it('aramayı gönderir ve süzgeç seçiliyken temizleme düğmesini her zaman gösterir', async () => {
    const ayar = suzgec({ secili: true });
    ciz(320, { suzgec: ayar });
    await userEvent.type(screen.getByRole('searchbox'), 'Korkmaz');
    await userEvent.click(screen.getByRole('button', { name: 'Bulun' }));
    expect(ayar.aramaYap).toHaveBeenCalledWith('Korkmaz');
    await userEvent.click(screen.getByRole('button', { name: 'Süzgeci temizleyin' }));
    expect(ayar.temizle).toHaveBeenCalledTimes(1);
  });

  it.each([
    [1280, 'searchbox', 'Ad ya da kurum yazın'],
    [320, 'button', 'Listeyi ayarlayın'],
  ] as const)(
    'süzgeç temizlenince düğme kaybolur, odak araç satırında kalır (%i piksel)',
    async (genislik, rol, ad) => {
      matchMediaKur(genislik);
      function Sayfa() {
        const [secili, setSecili] = useState(true);
        return (
          <ListeDuzeni
            baslik="Adaylarım"
            soru="Bugün hangi adayla ilgilenmeliyim?"
            gorunum={GORUNUM}
            suzgec={suzgec({ secili, temizle: () => setSecili(false) })}
          >
            <p>Kayıtlar</p>
          </ListeDuzeni>
        );
      }
      render(<Sayfa />);
      await userEvent.click(screen.getByRole('button', { name: 'Süzgeci temizleyin' }));
      expect(screen.queryByRole('button', { name: 'Süzgeci temizleyin' })).not.toBeInTheDocument();
      expect(screen.getByRole(rol, { name: ad })).toHaveFocus();
    },
  );

  it('telefonda kapalı bölümdeki etkin seçimi yazar, bölüm açılınca tekrar etmez', async () => {
    ciz(320, { suzgec: suzgec({ secili: true, etkinSecimler: ['Adayın durumu: Kayıp'] }) });
    expect(screen.getByText('Adayın durumu: Kayıp')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Listeyi ayarlayın' }));
    expect(screen.queryByText('Adayın durumu: Kayıp')).not.toBeInTheDocument();
  });

  it('arama değişince form sökülmez, odak kutuda kalır ve kutu yeni aramayı yazar', async () => {
    const { rerender } = ciz(320);
    const kutu = screen.getByRole('searchbox');
    await userEvent.type(kutu, 'Korkmaz');
    rerender(
      <ListeDuzeni baslik="Adaylarım" soru="Soru" suzgec={suzgec({ ara: 'Korkmaz', secili: true })}>
        <p>Kayıtlar</p>
      </ListeDuzeni>,
    );
    expect(screen.getByRole('searchbox')).toBe(kutu);
    expect(kutu).toHaveFocus();
    rerender(
      <ListeDuzeni baslik="Adaylarım" soru="Soru" suzgec={suzgec()}>
        <p>Kayıtlar</p>
      </ListeDuzeni>,
    );
    expect(kutu).toHaveValue('');
  });

  it('ekran genişleyince açık ayar bölümü boş kutu bırakmaz, daralınca ilk dokunuş kapatır', async () => {
    ciz(320);
    await userEvent.click(screen.getByRole('button', { name: 'Listeyi ayarlayın' }));
    act(() => genislikAyarla(1280));
    const dosya = screen.getByRole('button', { name: 'Dosya aktarın' });
    expect(dosya).toHaveAttribute('aria-expanded', 'false');

    await userEvent.click(dosya);
    expect(dosya).toHaveAttribute('aria-expanded', 'true');
    act(() => genislikAyarla(320));
    const ayar = screen.getByRole('button', { name: 'Listeyi ayarlayın' });
    expect(ayar).toHaveAttribute('aria-expanded', 'true');
    await userEvent.click(ayar);
    await waitFor(() => expect(ayar).toHaveAttribute('aria-expanded', 'false'));
  });
});
