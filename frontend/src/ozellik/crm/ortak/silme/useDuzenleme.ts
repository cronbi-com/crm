import { useNavigate, useRouterState } from '@tanstack/react-router';
import { useEffect, useState } from 'react';

declare module '@tanstack/react-router' {
  interface HistoryState {
    /** Kayıt listeden "Düzenleyin" ile açıldı. Sayfa düzenleme formunu kendiliğinden açar. */
    duzenle?: boolean;
  }
}

/**
 * Kaydın düzenleme formunun açık olup olmadığı.
 * Kullanıcı listeden "Düzenleyin" dediyse form sayfayla birlikte açılır.
 * İstek bir kez kullanılır. Yenileme ve geri dönüş formu yeniden açmaz.
 */
export function useDuzenleme() {
  const gezin = useNavigate();
  const istendi = useRouterState({
    select: ({ location, resolvedLocation }) =>
      resolvedLocation?.pathname === location.pathname && location.state.duzenle === true,
  });
  const [acik, setAcik] = useState(false);
  const [oncekiIstek, setOncekiIstek] = useState(false);
  if (istendi !== oncekiIstek) {
    setOncekiIstek(istendi);
    if (istendi) setAcik(true);
  }
  useEffect(() => {
    if (!istendi) return;
    void gezin({ to: '.', search: true, replace: true, state: {}, resetScroll: false });
  }, [istendi, gezin]);
  return { acik, ac: () => setAcik(true), kapat: () => setAcik(false) };
}
