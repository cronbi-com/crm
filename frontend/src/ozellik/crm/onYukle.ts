import type { QueryClient } from '@tanstack/react-query';
import { SAYFA_YUKLEYICILERI } from './sayfalar';
import { gecerliKodMu } from './ortak/model';
import { izinlerSorgusu, kisiSorgusu } from './sorgular';

/**
 * CRM ekranı açılırken gerekenleri aynı anda ister: ekranın kodu, izinler ve kişi sayfasında kişinin verisi.
 * Bu işlev olmazsa her istek öncekinin yanıtını bekler ve ekran geç açılır.
 *
 * Hata burada gösterilmez. Ekran açılınca aynı sorguyu kullanır ve hatayı kendisi yazar.
 * Yetkiyi sunucu denetler. Oturum yoksa sunucu veri vermez.
 */
export function crmOnYukle(
  istemci: QueryClient,
  adresKimligi: string,
  parametreler: Readonly<Record<string, string | undefined>>,
): void {
  const sayfa = SAYFA_YUKLEYICILERI[adresKimligi];
  // Listede olmayan ekran oturum istemez. O ekran izin de sormaz.
  if (!sayfa) return;
  void sayfa().catch(() => undefined);
  void istemci.prefetchQuery(izinlerSorgusu());
  const kisiKodu = adresKimligi === 'crm-kisi' ? parametreler.kisiKodu : undefined;
  if (kisiKodu && gecerliKodMu(kisiKodu)) void istemci.prefetchQuery(kisiSorgusu(kisiKodu));
}
