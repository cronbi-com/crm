/**
 * Bulunduğu parça kaldırılacak öğenin odağını sayfanın başlığına verir.
 * Başlık en yakın ortak atada aranır. Modül panelin içindeyken panelin başlığı seçilmez.
 */
export function sayfaBasliginaOdaklan(cikan: HTMLElement | null): void {
  for (let ata = cikan?.parentElement ?? null; ata; ata = ata.parentElement) {
    const baslik = ata.querySelector('h1');
    if (!baslik) continue;
    baslik.tabIndex = -1;
    baslik.focus({ preventScroll: true });
    return;
  }
}
