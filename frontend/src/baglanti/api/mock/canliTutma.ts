/**
 * Örnek API'nin servis çalışanını açık sayfaya bağlı tutar.
 *
 * Tarayıcı, arka planda bekleyen sekmenin servis çalışanını durdurur. Çalışan, tanıdığı
 * sayfaların listesini yalnız bellekte tutar. Çalışan yeniden başlayınca liste boştur.
 * O zaman istekler örnek API'ye uğramadan geliştirme sunucusuna gider.
 * Geliştirme sunucusu HTML döner ve uygulama "Bir sorun oldu" ekranını açar.
 *
 * Bu dosya sayfayı çalışana yeniden tanıtır. Sayfa üç olayda tanıtılır:
 * sekme yeniden görününce, pencere öne gelince ve sayfa önbellekten geri gelince.
 *
 * İleti MSW'nin kendi iletisidir (`public/mockServiceWorker.js`). MSW sürümü değişince
 * ileti adı değişebilir. `testler/e2e/ornek-veri-canli.spec.ts` bu durumu yakalar.
 */
const TANITMA_ILETISI = 'MOCK_ACTIVATE';

function sayfayiTanit(): void {
  // Sayfayı yöneten çalışan yoksa yapılacak iş yoktur.
  navigator.serviceWorker?.controller?.postMessage(TANITMA_ILETISI);
}

function gorununceTanit(): void {
  if (document.visibilityState === 'visible') sayfayiTanit();
}

/** Olayları dinlemeye başlar. Dönen işlev dinlemeyi bırakır. */
export function ornekVeriyiCanliTut(): () => void {
  const denetim = new AbortController();
  const secenek = { signal: denetim.signal };
  document.addEventListener('visibilitychange', gorununceTanit, secenek);
  window.addEventListener('focus', sayfayiTanit, secenek);
  window.addEventListener('pageshow', sayfayiTanit, secenek);
  return () => denetim.abort();
}
