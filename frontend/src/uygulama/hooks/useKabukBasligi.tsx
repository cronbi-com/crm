import { createContext, useContext, type ReactNode } from 'react';

/**
 * Kabuğun kendi satırında gösterdiği ekran adı.
 *
 * Telefon kabuğu ekran adını yapışık başlık satırında yazar. Sayfanın `h1` başlığı aynı adı
 * taşıyorsa ad ekranda iki kez görünür. Sayfa başlığı bu bağlamı okur ve aynı adı ikinci kez çizmez.
 * `h1` yine sayfadadır ve ekran okuyucu onu okur.
 *
 * Kabuk ad göstermiyorsa değer `null` olur. Masaüstü kabuğu ve panel modülü böyledir.
 */
const KabukBasligiBaglami = createContext<string | null>(null);

export function KabukBasligiSaglayici({
  baslik,
  children,
}: {
  baslik: string | null;
  children: ReactNode;
}) {
  return <KabukBasligiBaglami.Provider value={baslik}>{children}</KabukBasligiBaglami.Provider>;
}

/** Kabuğun gösterdiği ekran adı. Kabuk ad göstermiyorsa `null` döner. */
export function useKabukBasligi(): string | null {
  return useContext(KabukBasligiBaglami);
}
