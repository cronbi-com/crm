/**
 * Kişinin bir kayıttaki kendi başarılı yazmaları: gönderdiği sürüm ve kaydın yeni sürümü.
 *
 * Kişi bir sürüme bakarak seçim yapar ya da form açar, sonra kaydı kendisi değiştirir.
 * O değişiklik seçimi ve formu eskitmez. Sunucu yazmayı yalnız gönderilen sürüm son sürümse kabul eder.
 * Araya başkası girdiyse zincir kopar, eski sürüm gider ve sunucu kaydı reddeder.
 */
import { useCallback, useRef } from 'react';
import type { SurumGecisi } from '../sorgular';

const YOK: readonly SurumGecisi[] = [];

/** `ek`: kaydı başka bir yoldan değiştiren geçişler. Kanca kaydın koduyla anahtarlanan parçada durur. */
export function useSurumGecisleri(ek: readonly SurumGecisi[] = YOK) {
  // Sırada bekleyen yazma önceki yazmanın geçişini aynı çizimde görmelidir.
  const yazmalar = useRef<readonly SurumGecisi[]>(YOK);

  const yazildi = useCallback((once: string, sonra: string) => {
    yazmalar.current = [...yazmalar.current, { once, sonra }];
  }, []);

  function guncelSurum(surum: string): string {
    const gecisler = new Map([...ek, ...yazmalar.current].map(({ once, sonra }) => [once, sonra]));
    let son = surum;
    for (let yeni = gecisler.get(son); yeni !== undefined; yeni = gecisler.get(son)) {
      gecisler.delete(son);
      son = yeni;
    }
    return son;
  }

  return { yazildi, guncelSurum };
}
