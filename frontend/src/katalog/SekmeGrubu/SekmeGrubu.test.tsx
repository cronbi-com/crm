import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { SekmeGrubu } from '@/katalog/SekmeGrubu';

describe('SekmeGrubu', () => {
  it('seçimi bildirir ve seçili seçeneği işaretler', async () => {
    const degisti = vi.fn();
    render(<SekmeGrubu options={['Bugün', 'Hepsi']} onChange={degisti} />);
    expect(screen.getByRole('radio', { name: 'Bugün' })).toBeChecked();
    await userEvent.click(screen.getByText('Hepsi'));
    expect(degisti).toHaveBeenCalledWith('Hepsi');
    expect(screen.getByRole('radio', { name: 'Hepsi' })).toBeChecked();
  });
});
