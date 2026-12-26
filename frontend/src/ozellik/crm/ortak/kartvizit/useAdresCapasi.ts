import { useLocation, useNavigate, useRouter } from '@tanstack/react-router';
import { useEffect, useRef } from 'react';

/**
 * Tam ekran pencerenin açık olduğu bilgisi adresin sonunda durur. Örnek: `#kartvizit-ADY-0001`.
 * Telefonun geri hareketi bu yüzden pencereyi kapatır ve kişi aynı sayfada kalır.
 */
export function useAdresCapasi(capa: string) {
  const gezin = useNavigate();
  const { history } = useRouter();
  const acik = useLocation({ select: (konum) => konum.hash === capa });
  /** Geçmişe bu düğme yazdıysa kapatınca o kayıt geri alınır. */
  const ekledi = useRef(false);
  const kapaniyor = useRef(false);

  useEffect(() => {
    if (!acik) kapaniyor.current = false;
  }, [acik]);

  function git(hash: string, replace: boolean) {
    void gezin({
      to: '.',
      search: true,
      hash,
      replace,
      resetScroll: false,
      hashScrollIntoView: false,
    });
  }

  return {
    acik,
    ac() {
      ekledi.current = true;
      git(capa, false);
    },
    kapat() {
      if (!acik || kapaniyor.current) return;
      kapaniyor.current = true;
      if (ekledi.current) history.back();
      else git('', true);
      ekledi.current = false;
    },
  };
}
