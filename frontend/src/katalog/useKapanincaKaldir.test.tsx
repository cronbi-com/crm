import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ConfigProvider, Drawer } from 'antd';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { useKapanincaKaldir } from './useKapanincaKaldir';

/**
 * Kabul cümlesi: Çekmece açılırken kapatılırsa da kapanış hareketi oynar.
 * Sonra odak çekmeceyi açan düğmeye döner ve içerik ekrandan kalkar.
 */
function Ekran({ degisti, hareket = true }: { degisti: (a: boolean) => void; hareket?: boolean }) {
  const [acik, setAcik] = useState(false);
  const yasam = useKapanincaKaldir(acik, degisti);
  return (
    <ConfigProvider theme={{ token: { motion: hareket } }}>
      <button type="button" onClick={() => setAcik(true)}>
        Açın
      </button>
      <button type="button" onClick={() => setAcik(false)}>
        Kapatın
      </button>
      <Drawer open={acik} onClose={() => setAcik(false)} title="Not" {...yasam}>
        <input aria-label="Not metni" />
      </Drawer>
    </ConfigProvider>
  );
}

function dugme(ad: string): HTMLElement {
  return screen.getByText(ad);
}

function ac(): void {
  dugme('Açın').focus();
  fireEvent.click(dugme('Açın'));
}

const sarmal = () => document.querySelector('.ant-drawer-content-wrapper');

describe('useKapanincaKaldir', () => {
  it('açılış hareketi bitmeden kapanırsa odağı geri verir ve içeriği kaldırır', async () => {
    const degisti = vi.fn();
    render(<Ekran degisti={degisti} />);
    ac();
    // Açılış hareketi sürüyor. Çekmece henüz "açıldı" demedi.
    expect(sarmal()?.className).toContain('panel-motion');
    expect(degisti).not.toHaveBeenCalled();

    fireEvent.click(dugme('Kapatın'));
    // Çekmece birden silinmez. Kapanış hareketi oynar.
    expect(sarmal()).not.toBeNull();
    await waitFor(() => expect(degisti.mock.calls).toEqual([[false]]));
    expect(dugme('Açın')).toHaveFocus();
    expect(document.querySelector('.ant-drawer')).toBeNull();
  });

  it('tam açılan çekmece kapanınca içeriği kaldırır, yeni açılış boş başlar', async () => {
    const degisti = vi.fn();
    render(<Ekran degisti={degisti} />);
    ac();
    await waitFor(() => expect(degisti).toHaveBeenLastCalledWith(true));
    fireEvent.change(screen.getByLabelText('Not metni'), { target: { value: 'Yarın arayın' } });
    fireEvent.click(dugme('Kapatın'));
    await waitFor(() => expect(degisti).toHaveBeenLastCalledWith(false));
    expect(document.querySelector('.ant-drawer')).toBeNull();
    expect(dugme('Açın')).toHaveFocus();
    ac();
    expect(screen.getByLabelText('Not metni')).toHaveValue('');
  });

  it('kapanış hareketi bitmeden yeniden açılırsa içerik korunur ve çekmece açık kalır', async () => {
    const degisti = vi.fn();
    render(<Ekran degisti={degisti} />);
    ac();
    await waitFor(() => expect(degisti).toHaveBeenLastCalledWith(true));
    const metin = screen.getByLabelText('Not metni');
    fireEvent.change(metin, { target: { value: 'Yarın arayın' } });
    fireEvent.click(dugme('Kapatın'));
    fireEvent.click(dugme('Açın'));
    await waitFor(() => expect(degisti).toHaveBeenCalledTimes(2));
    expect(degisti).toHaveBeenLastCalledWith(true);
    expect(screen.getByLabelText('Not metni')).toBe(metin);
    expect(metin).toHaveValue('Yarın arayın');
  });

  it('hareket kapalıyken de odağı geri verir ve içeriği kaldırır', async () => {
    const degisti = vi.fn();
    render(<Ekran degisti={degisti} hareket={false} />);
    ac();
    fireEvent.click(dugme('Kapatın'));
    await waitFor(() => expect(document.querySelector('.ant-drawer')).toBeNull());
    expect(degisti).toHaveBeenLastCalledWith(false);
    expect(dugme('Açın')).toHaveFocus();
  });
});
