import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { AnaDugme } from '@/katalog/AnaDugme';
import { matchMediaKur } from '@/test/matchMediaTaklidi';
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
    secimler: [<span key="durum">Adayın durumu</span>],
    ...ek,
  };
}

function ciz(genislik: number, ek: Partial<ListeDuzeniOzellikleri> = {}) {
  matchMediaKur(genislik);
  const ozellikler: ListeDuzeniOzellikleri = {
    baslik: 'Adaylarım',
    soru: 'Bugün hangi adayla ilgilenmeliyim?',
    anaEylem: <AnaDugme>Yeni aday ekleyin</AnaDugme>,
    suzgec: suzgec(),
    gorunum: GORUNUM,
    dosya: <button type="button">Listeyi dışa aktarın</button>,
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
    expect(screen.queryByText('Adayın durumu')).not.toBeInTheDocument();

    await userEvent.click(dugme);

    expect(dugme).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('Adayın durumu')).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: GORUNUM.etiket })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Listeyi dışa aktarın' })).toBeInTheDocument();
  });

  it('masaüstünde seçimler aramanın yanındadır, dosya işleri kapalı başlar', async () => {
    ciz(1280);
    expect(screen.getByText('Adayın durumu')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Tablo' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Listeyi dışa aktarın' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Dosya aktarın' }));
    expect(screen.getByRole('button', { name: 'Listeyi dışa aktarın' })).toBeInTheDocument();
  });

  it('araması olmayan listede dosya düğmesi başlıkta, ana düğmenin yanında durur', () => {
    ciz(1280, { suzgec: null });
    const baslik = screen.getByRole('heading', { level: 1 }).closest('header') as HTMLElement;
    expect(within(baslik).getByRole('button', { name: 'Dosya aktarın' })).toBeInTheDocument();
    expect(within(baslik).getByRole('button', { name: 'Yeni aday ekleyin' })).toBeInTheDocument();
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
});
