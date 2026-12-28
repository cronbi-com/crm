import { onlineManager, QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '@/uygulama/i18n';
import { CekinceYenile } from './CekinceYenile';

const oku = vi.fn<() => Promise<string>>();

function Sayfa() {
  const { data } = useQuery({ queryKey: ['deneme'], queryFn: oku, retry: false });
  return (
    <main>
      <p>{data ?? 'boş'}</p>
      <input aria-label="Not" />
    </main>
  );
}

function ac() {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <CekinceYenile />
      <Sayfa />
    </QueryClientProvider>,
  );
}

function dokun(tur: string, oge: Element, x: number, y: number) {
  const olay = new Event(tur, { bubbles: true, cancelable: true });
  const noktalar = tur === 'touchend' ? [] : [{ clientX: x, clientY: y }];
  Object.defineProperty(olay, 'touches', { value: noktalar });
  act(() => {
    oge.dispatchEvent(olay);
  });
}

function cek(oge: Element, dx: number, dy: number) {
  dokun('touchstart', oge, 100, 100);
  dokun('touchmove', oge, 100 + dx / 2, 100 + dy / 2);
  dokun('touchmove', oge, 100 + dx, 100 + dy);
}

function anaEkran(acik: boolean) {
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (sorgu) =>
      ({
        matches: acik && sorgu.includes('standalone'),
        media: sorgu,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      }) as unknown as MediaQueryList,
  );
}

describe('CekinceYenile', () => {
  beforeEach(() => {
    oku.mockReset();
    oku.mockResolvedValue('ilk');
    anaEkran(true);
  });
  afterEach(() => {
    onlineManager.setOnline(true);
    vi.restoreAllMocks();
  });

  it('yeterince çekilip bırakılınca ekrandaki veriyi yeniden okur', async () => {
    ac();
    const yazi = await screen.findByText('ilk');
    oku.mockResolvedValue('yeni');
    cek(yazi, 0, 80);
    expect(screen.getByRole('status')).toHaveTextContent('Yenilemek için biraz daha çekin');
    dokun('touchmove', yazi, 100, 260);
    expect(screen.getByRole('status')).toHaveTextContent('Parmağınızı kaldırın');
    dokun('touchend', yazi, 0, 0);
    expect(await screen.findByText('yeni')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('status')).toBeEmptyDOMElement());
    expect(oku).toHaveBeenCalledTimes(2);
  });

  it('az çekilince, yana kaydırınca ve yazı alanında yenilemez', async () => {
    ac();
    const yazi = await screen.findByText('ilk');
    cek(yazi, 0, 80);
    dokun('touchend', yazi, 0, 0);
    cek(yazi, 200, 150);
    dokun('touchend', yazi, 0, 0);
    cek(screen.getByRole('textbox'), 0, 200);
    dokun('touchend', screen.getByRole('textbox'), 0, 0);
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
    expect(oku).toHaveBeenCalledTimes(1);
  });

  it('sayfa aşağıdayken yenilemez', async () => {
    ac();
    const yazi = await screen.findByText('ilk');
    screen.getByRole('main').scrollTop = 40;
    cek(yazi, 0, 200);
    dokun('touchend', yazi, 0, 0);
    expect(oku).toHaveBeenCalledTimes(1);
  });

  it('bağlantı yoksa bunu söyler ve eski veriyi silmez', async () => {
    ac();
    const yazi = await screen.findByText('ilk');
    act(() => onlineManager.setOnline(false));
    cek(yazi, 0, 200);
    dokun('touchend', yazi, 0, 0);
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Sayfa yenilenemedi'));
    expect(screen.getByText('ilk')).toBeInTheDocument();
  });

  it('tarayıcı sekmesinde hiçbir şey eklemez', async () => {
    anaEkran(false);
    ac();
    const yazi = await screen.findByText('ilk');
    cek(yazi, 0, 200);
    dokun('touchend', yazi, 0, 0);
    expect(screen.queryByRole('status')).toBeNull();
    expect(oku).toHaveBeenCalledTimes(1);
  });
});
