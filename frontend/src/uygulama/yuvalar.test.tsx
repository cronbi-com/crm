import { act, render, screen } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { useYuva, yuvaKaydet, yuvalariSifirla } from './yuvalar';

function Ornek() {
  return <p>Yuva içeriği</p>;
}

function YuvaGosterici() {
  const Bilesen = useYuva('niyet-yuzeyi');
  return Bilesen ? createElement(Bilesen) : <p>Boş yuva</p>;
}

afterEach(() => {
  yuvalariSifirla();
});

describe('yuvalar', () => {
  it('kayıt yoksa null döner', () => {
    render(<YuvaGosterici />);
    expect(screen.getByText('Boş yuva')).toBeInTheDocument();
  });

  it('kayıtlı bileşeni döner', () => {
    yuvaKaydet('niyet-yuzeyi', Ornek);
    render(<YuvaGosterici />);
    expect(screen.getByText('Yuva içeriği')).toBeInTheDocument();
  });

  it('sonradan yapılan kaydı ekrana yansıtır', () => {
    render(<YuvaGosterici />);
    expect(screen.getByText('Boş yuva')).toBeInTheDocument();
    act(() => {
      yuvaKaydet('niyet-yuzeyi', Ornek);
    });
    expect(screen.getByText('Yuva içeriği')).toBeInTheDocument();
  });

  it('yuvalar birbirinden ayrıdır', () => {
    yuvaKaydet('denetci', Ornek);
    render(<YuvaGosterici />);
    expect(screen.getByText('Boş yuva')).toBeInTheDocument();
  });
});
