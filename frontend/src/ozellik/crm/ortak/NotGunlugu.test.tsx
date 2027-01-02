import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { Not } from '../sorgular';
import { NotGunlugu } from './NotGunlugu';
import type { NotIslemi } from './useGorevIslemi';

function not(no: number, ek: Partial<Not> = {}): Not {
  return {
    kod: `NOT-000${no}`,
    metin: `Not ${no}.`,
    yazan_adi: 'Seda Özdemir',
    yazan_resmi: null,
    siz: false,
    tarih: '2026-11-10',
    zaman: `2026-11-10T09:0${no}:00+03:00`,
    ...ek,
  };
}

/** Backend notları eskiden yeniye verir. */
const NOTLAR: Not[] = [
  not(1, { metin: 'Teklifi e-postayla gönderdim.' }),
  not(2, {
    metin: 'Müşteri aradı.',
    yazan_adi: 'Deniz Kaya',
    yazan_resmi: '/files/deniz.jpg',
    siz: true,
    tarih: '2026-11-11',
    zaman: '2026-11-11T14:05:00+03:00',
  }),
];

function islem(ek: Partial<NotIslemi> = {}): NotIslemi {
  return {
    yazabilir: true,
    silmeAcik: true,
    ben: { ad: 'Deniz Kaya', resim: '/files/deniz.jpg' },
    taslak: '',
    taslakDegistir: vi.fn(),
    kaydet: vi.fn(),
    kaydediyor: false,
    bekleyenler: [],
    yenidenGonder: vi.fn(),
    sil: vi.fn(),
    sonuc: null,
    hata: null,
    ...ek,
  };
}

const liste = () => screen.getByRole('list', { name: 'Notlar' });

describe('NotGunlugu', () => {
  it('en yeni notu en üstte çizer', () => {
    render(<NotGunlugu notlar={NOTLAR} islem={islem()} />);
    const ogeler = within(liste()).getAllByRole('listitem');
    expect(ogeler).toHaveLength(2);
    expect(within(ogeler[0]).getByText('Müşteri aradı.')).toBeInTheDocument();
    expect(within(ogeler[1]).getByText('Teklifi e-postayla gönderdim.')).toBeInTheDocument();
  });

  it('yazma alanı notların üstündedir', () => {
    render(<NotGunlugu notlar={NOTLAR} islem={islem()} />);
    const alan = screen.getByRole('textbox', { name: 'Yeni not' });
    expect(alan.compareDocumentPosition(liste()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('her notta yazanın adını ve saatini gösterir, günü bir kez yazar', () => {
    const ayniGun = [
      ...NOTLAR,
      not(3, { tarih: '2026-11-11', zaman: '2026-11-11T15:30:00+03:00' }),
    ];
    render(<NotGunlugu notlar={ayniGun} islem={islem()} />);
    const [yeni, onceki, eski] = within(liste()).getAllByRole('listitem');
    expect(within(yeni).getByText('Seda Özdemir')).toBeInTheDocument();
    expect(within(yeni).getByText('15:30')).toBeInTheDocument();
    expect(within(yeni).getByText('11 Kasım 2026 Çarşamba')).toBeInTheDocument();
    expect(within(onceki).getByText('Deniz Kaya')).toBeInTheDocument();
    expect(within(onceki).getByText('14:05')).toBeInTheDocument();
    // Gün yalnız günün ilk satırında yazar. Böylece ekrana daha çok not sığar.
    expect(within(onceki).queryByText('11 Kasım 2026 Çarşamba')).not.toBeInTheDocument();
    expect(within(eski).getByText('10 Kasım 2026 Salı')).toBeInTheDocument();
  });

  it('bugünü ve dünü adıyla yazar', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 10, 11, 18, 0));
    try {
      render(<NotGunlugu notlar={NOTLAR} islem={islem()} />);
      expect(screen.getByText('Bugün')).toBeInTheDocument();
      expect(screen.getByText('Dün')).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('gönderilen notlar beklemeden bugünün başında görünür', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 10, 11, 18, 0));
    try {
      const bekleyenler = [
        { kimlik: 1, metin: 'Rafta stok yok.', hata: null, cevapsiz: false },
        { kimlik: 2, metin: 'Sahibi geldi.', hata: null, cevapsiz: false },
      ];
      render(<NotGunlugu notlar={NOTLAR} islem={islem({ kaydediyor: true, bekleyenler })} />);
      const [ilk, ikinci, ucuncu] = within(liste()).getAllByRole('listitem');
      expect(within(ilk).getByText('Sahibi geldi.')).toBeInTheDocument();
      expect(within(ilk).getByText('Kaydediliyor')).toBeInTheDocument();
      expect(within(ikinci).getByText('Rafta stok yok.')).toBeInTheDocument();
      // Gün adı bir kez ve en üstte yazar. Not kaydedilince satırlar yer değiştirmez.
      expect(screen.getAllByText('Bugün')).toHaveLength(1);
      expect(within(ilk).getByText('Bugün')).toBeInTheDocument();
      expect(within(ucuncu).getByText('Müşteri aradı.')).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('kaydedilemeyen notun nedenini, yeniden gönderme ve silme düğmesini gösterir', async () => {
    const bekleyenler = [
      { kimlik: 7, metin: 'Rafta stok yok.', hata: 'Bağlantı kurulamadı.', cevapsiz: false },
    ];
    const i = islem({ bekleyenler });
    render(<NotGunlugu notlar={NOTLAR} islem={i} />);
    const [ilk] = within(liste()).getAllByRole('listitem');
    expect(within(ilk).getByText('Kaydedilemedi')).toBeInTheDocument();
    expect(within(ilk).getByRole('alert')).toHaveTextContent('Bağlantı kurulamadı.');
    await userEvent.click(within(ilk).getByRole('button', { name: 'Yeniden gönderin' }));
    expect(i.yenidenGonder).toHaveBeenCalledWith(7);
    await userEvent.click(within(ilk).getByRole('button', { name: 'Silin' }));
    expect(i.sil).toHaveBeenCalledWith(7);
  });

  it('resmi olanın resmini, olmayanın baş harflerini süs olarak çizer', () => {
    render(<NotGunlugu notlar={NOTLAR} islem={islem()} />);
    const [yeni, eski] = within(liste()).getAllByRole('listitem');
    const resim = yeni.querySelector('img');
    expect(resim).toHaveAttribute('src', '/files/deniz.jpg');
    // Ad resmin yanında yazar. Ekran okuyucu aynı adı iki kez okumaz.
    expect(resim).toHaveAttribute('alt', '');
    expect(within(eski).getByText('SÖ')).toHaveAttribute('aria-hidden', 'true');
  });

  it('resim açılmazsa yerine baş harfleri çizer', () => {
    render(<NotGunlugu notlar={NOTLAR} islem={islem()} />);
    const [yeni] = within(liste()).getAllByRole('listitem');
    fireEvent.error(yeni.querySelector('img') as HTMLImageElement);
    expect(yeni.querySelector('img')).toBeNull();
    expect(within(yeni).getByText('DK')).toBeInTheDocument();
  });

  it('eski backend saat göndermezse yalnız günü yazar', () => {
    const eski = { ...not(1), zaman: undefined } as unknown as Not;
    render(<NotGunlugu notlar={[eski]} islem={islem()} />);
    expect(screen.getByText('10 Kasım 2026 Salı')).toBeInTheDocument();
  });

  it('kayıt sürerken yazı alanı kilitlenmez', () => {
    render(<NotGunlugu notlar={NOTLAR} islem={islem({ kaydediyor: true })} />);
    expect(screen.getByRole('textbox', { name: 'Yeni not' })).not.toHaveAttribute('readonly');
  });

  it('yazma alanının solunda yazan kişinin kendi resmi durur', () => {
    const { container } = render(<NotGunlugu notlar={[]} islem={islem()} />);
    expect(container.querySelector('img')).toHaveAttribute('src', '/files/deniz.jpg');
  });

  it('düğme notu kaydeder ve yazı alanındaki odağı almaz', async () => {
    const kaydet = vi.fn();
    render(<NotGunlugu notlar={NOTLAR} islem={islem({ taslak: 'Yarın arayacağım.', kaydet })} />);
    const alan = screen.getByRole('textbox', { name: 'Yeni not' });
    await userEvent.click(alan);
    await userEvent.click(screen.getByRole('button', { name: 'Notu kaydedin' }));
    expect(kaydet).toHaveBeenCalledTimes(1);
    // Telefonda klavye açık kalır. Kişi sıradaki notu hemen yazar.
    expect(alan).toHaveFocus();
  });

  it('Enter notu kaydeder, Shift ile Enter kaydetmez', async () => {
    const kaydet = vi.fn();
    render(<NotGunlugu notlar={NOTLAR} islem={islem({ taslak: 'Yarın arayacağım.', kaydet })} />);
    await userEvent.click(screen.getByRole('textbox', { name: 'Yeni not' }));
    await userEvent.keyboard('{Shift>}{Enter}{/Shift}');
    expect(kaydet).not.toHaveBeenCalled();
    await userEvent.keyboard('{Enter}');
    expect(kaydet).toHaveBeenCalledTimes(1);
  });

  it('önce son beş notu gösterir, kalan notları düğme aşağı doğru açar', async () => {
    const cok = [1, 2, 3, 4, 5, 6, 7].map((no) => not(no));
    render(<NotGunlugu notlar={cok} islem={islem()} />);
    const metinler = () =>
      within(liste())
        .getAllByRole('listitem')
        .map((oge) => /Not \d\./.exec(oge.textContent ?? '')?.[0]);
    expect(metinler()).toEqual(['Not 7.', 'Not 6.', 'Not 5.', 'Not 4.', 'Not 3.']);
    const dugme = screen.getByRole('button', { name: '2 eski not daha' });
    expect(dugme).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(dugme);
    expect(metinler()).toHaveLength(7);
    expect(metinler().at(-1)).toBe('Not 1.');
    // Altta not kalmadı. Akış çizgisi son notta biter.
    expect(liste()).not.toHaveAttribute('data-devami');
    await userEvent.click(screen.getByRole('button', { name: 'Eski notları gizleyin' }));
    expect(metinler()).toHaveLength(5);
  });

  it('not yokken bunu söyler, yazamayan kullanıcıya yazma alanını çizmez', () => {
    render(<NotGunlugu notlar={[]} islem={islem({ yazabilir: false })} />);
    expect(screen.getByText('Bu kayıtta not yok.')).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
