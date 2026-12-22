import { MutationObserver } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import { ApiHatasi } from '@/baglanti/api/istemci';
import { OTURUM_SORGU_ANAHTARI } from '@/baglanti/oturum';
import { sorguIstemcisiOlustur } from './Saglayicilar';

function istemciVeCasus() {
  const istemci = sorguIstemcisiOlustur();
  istemci.setDefaultOptions({ queries: { retry: false } });
  const casus = vi.spyOn(istemci, 'invalidateQueries');
  return { istemci, casus };
}

describe('sorguIstemcisiOlustur', () => {
  it('bir sorgu 401 alınca oturum sorgusunu geçersiz kılar', async () => {
    const { istemci, casus } = istemciVeCasus();
    await expect(
      istemci.fetchQuery({
        queryKey: ['hakedis'],
        queryFn: () => Promise.reject(new ApiHatasi('oturum-yok', 'Oturum kapandı.', 401)),
      }),
    ).rejects.toThrow();
    expect(casus).toHaveBeenCalledWith({ queryKey: OTURUM_SORGU_ANAHTARI });
  });

  it('bir değişiklik 401 alınca oturum sorgusunu geçersiz kılar', async () => {
    const { istemci, casus } = istemciVeCasus();
    const gozlemci = new MutationObserver(istemci, {
      mutationFn: () => Promise.reject(new ApiHatasi('oturum-yok', 'Oturum kapandı.', 401)),
    });
    await expect(gozlemci.mutate()).rejects.toThrow();
    expect(casus).toHaveBeenCalledWith({ queryKey: OTURUM_SORGU_ANAHTARI });
  });

  it('401 dışındaki hatada oturum sorgusuna dokunmaz', async () => {
    const { istemci, casus } = istemciVeCasus();
    await expect(
      istemci.fetchQuery({
        queryKey: ['hakedis'],
        queryFn: () => Promise.reject(new ApiHatasi('sunucu', 'Sunucu hatası.', 500)),
      }),
    ).rejects.toThrow();
    expect(casus).not.toHaveBeenCalled();
  });

  it('oturum sorgusunun kendi 401 hatası döngü kurmaz', async () => {
    const { istemci, casus } = istemciVeCasus();
    await expect(
      istemci.fetchQuery({
        queryKey: OTURUM_SORGU_ANAHTARI,
        queryFn: () => Promise.reject(new ApiHatasi('oturum-yok', 'Oturum kapandı.', 401)),
      }),
    ).rejects.toThrow();
    expect(casus).not.toHaveBeenCalled();
  });
});
