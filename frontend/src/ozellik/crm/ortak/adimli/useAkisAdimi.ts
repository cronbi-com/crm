/**
 * Çok adımlı kayıt sayfasının açık adımı. Adım adreste durur, geri tuşu önceki adıma döner.
 * İlk adım adrese yazılmaz. Tanınmayan değer ilk adımı açar.
 */
import { useNavigate, useSearch } from '@tanstack/react-router';
import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { adresAnahtari } from '../useSayfalama';
import { AKIS_SORGUSU, akissiz } from './akisSorgusu';

export function useAkisAdimi<A extends string>(
  adimlar: readonly [A, ...A[]],
  /** "Liste ve ayrıntı" görünümündeki kaydın kodu. Kayıt kendi sayfasındaysa boştur. */
  listedeki: string | null = null,
): { adim: A; git: (adim: A) => void } {
  const arama: Record<string, unknown> = useSearch({ strict: false });
  const gezin = useNavigate();
  const anahtar = adresAnahtari(arama);
  const adrestenGelen = adimlar.find((a) => a === arama[AKIS_SORGUSU]) ?? adimlar[0];
  const [son, setSon] = useState({ adim: adimlar[0], anahtar });

  let adim = adrestenGelen;
  if (listedeki !== null && arama.secili !== listedeki) {
    // Süzgeç değişince seçim adresten düşer. Kayıt ekranda kaldıysa kişinin adımı da kalır.
    adim = son.anahtar === anahtar ? adimlar[0] : son.adim;
  } else if (son.adim !== adim || son.anahtar !== anahtar) {
    setSon({ adim, anahtar });
  }

  // Kayıt bitince çağrılan `git`, kişinin o anki adımına ve adresine bakar.
  const [ilk] = adimlar;
  const guncel = useRef({ adim, arama });
  useLayoutEffect(() => {
    guncel.current = { adim, arama };
  });
  const git = useCallback(
    (yeni: A) => {
      if (yeni === guncel.current.adim) return;
      void gezin({
        to: '.',
        search: {
          ...akissiz(guncel.current.arama),
          ...(listedeki === null ? {} : { secili: listedeki }),
          ...(yeni === ilk ? {} : { [AKIS_SORGUSU]: yeni }),
        } as never,
        // Sayfa yerinde kalır. Adımın başını `AdimliAkis` gösterir.
        resetScroll: false,
      });
    },
    [gezin, ilk, listedeki],
  );
  return { adim, git };
}
