import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { ornekler } from './Sekmeler.ornek';

describe('Sekmeler', () => {
  it('sekmeye basınca o sekmenin içeriğini gösterir', async () => {
    render(<>{ornekler.ikiSekme?.()}</>);
    expect(screen.getByRole('tab', { name: 'Grafik' })).toHaveAttribute('aria-selected', 'true');
    await userEvent.click(screen.getByRole('tab', { name: 'Tablo' }));
    expect(screen.getByRole('tab', { name: 'Tablo' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tabpanel')).toHaveTextContent('Tablo burada durur.');
  });
});
