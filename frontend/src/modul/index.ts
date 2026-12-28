/**
 * Satış takibi (CRM) modülünün dış girişi.
 *
 * Bu modül başka bir uygulamanın (ev sahibi) içine takılır. Ev sahibi React kullanmak zorunda değildir.
 * Derleme: `npm run build:modul`. Çıktı `dist-modul/` klasörüdür.
 * Önizleme derlemesi örnek veriyi de içerir: `npm run build:modul:onizleme`.
 */
export { crmModulunuBagla } from './bagla';
export { crmCihazKayitlari } from './oturum';
export type {
  ApiSecenegi,
  CrmCihazKayitlari,
  CrmModuluBaglantisi,
  CrmModuluSecenekleri,
  EvSahibiGezinmesi,
  OturumKaynagi,
} from './secenekler';
