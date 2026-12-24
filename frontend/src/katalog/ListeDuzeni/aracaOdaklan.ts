/**
 * Basılan düğme birazdan kaybolacaksa odağı liste sayfasının araç satırına taşır.
 * Böylece klavyenin yeri kaybolmaz.
 *
 * Bilgisayarda odak arama kutusuna gider. Telefonda önce ayar düğmesi denenir.
 * Arama kutusuna giden odak telefonda ekran klavyesini açardı.
 */
export function aracaOdaklan(masaustu: boolean): void {
  const araclar = document.querySelector('[data-parca="liste-araclari"]');
  const sira = masaustu
    ? ['input[type="search"]', 'input']
    : ['button[aria-expanded]', 'input[role="combobox"]', 'input'];
  for (const secici of sira) {
    const hedef = araclar?.querySelector<HTMLElement>(secici);
    if (hedef) {
      hedef.focus();
      return;
    }
  }
}
