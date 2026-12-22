import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ornekler } from './TaslakInceleme.ornek';
import { taslakKartAlanlariMi } from './xKart';
import { TaslakInceleme, type TaslakIncelemeOzellikleri } from './TaslakInceleme';

describe('TaslakInceleme', () => {
  it('taslak yokken meşgul iskelet gösterir', () => {
    render(<TaslakInceleme taslak={null} onayla={vi.fn()} reddet={vi.fn()} />);
    expect(screen.getByRole('status')).toHaveAttribute('aria-busy', 'true');
  });

  it('değişen alanı "Değişti" sözüyle işaretler', () => {
    render(ornekler.KuralTaslagi?.() ?? <></>);
    expect(screen.getByText('Değişti')).toBeInTheDocument();
  });

  it('onay önce açık bir onay adımı ister ve para etkisini söyler', async () => {
    const onayla = vi.fn();
    const kullanici = userEvent.setup();
    const ornek = ornekler.ParaEtkiliKarar?.();
    if (!ornek) throw new Error('Örnek yok.');
    render(<TaslakInceleme {...(ornek.props as TaslakIncelemeOzellikleri)} onayla={onayla} />);
    await kullanici.click(screen.getByRole('button', { name: 'Onaylayın' }));
    expect(onayla).not.toHaveBeenCalled();
    expect(screen.getByText('Bu onay ödemeyi etkiler.')).toBeInTheDocument();
    expect(screen.getByText('Bu onay geri alınamaz.')).toBeInTheDocument();
    await kullanici.click(screen.getByRole('button', { name: 'Evet, onaylayın' }));
    expect(onayla).toHaveBeenCalledTimes(1);
  });

  it('kart verisini doğrular ve dış adresi reddeder', () => {
    const veri = {
      taslak_kimligi: 'T-0001',
      surum: 1,
      ozet: 'Örnek',
      farklar: [{ etiket: 'Prim oranı', once: '%5', sonra: '%10' }],
      onay_turu: 'kural',
      adres: '/yonetim/turler/kadrolu-uzman/kurallar/2',
      eylem_metni: 'İnceleyin',
    };
    expect(taslakKartAlanlariMi(veri)).toBe(true);
    expect(taslakKartAlanlariMi({ ...veri, adres: '//kotu.example' })).toBe(false);
  });
});
