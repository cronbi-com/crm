import { useRouter } from '@tanstack/react-router';

/**
 * CRM'in tarayıcıdaki kök yolu. Uygulamada `/crm`, panelin içinde `/panel/crm` olur.
 * Bildirime basınca servis çalışanı kaydı bu kökün altında açar.
 */
export function useCrmKoku(): string {
  const yonlendirici = useRouter();
  const adres = yonlendirici.buildLocation({ to: '/crm/bildirimler' });
  const tam = yonlendirici.history.createHref(adres.publicHref ?? adres.href);
  return new URL(tam, globalThis.location.origin).pathname.replace(/\/bildirimler\/?$/, '');
}
