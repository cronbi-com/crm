import {
  BookOpenTextIcon,
  MapPinIcon,
  MonitorIcon,
  NoteIcon,
  PhoneCallIcon,
  PhoneIcon,
  TagIcon,
  ThumbsDownIcon,
  ThumbsUpIcon,
  UserMinusIcon,
  WrenchIcon,
  type Simge,
} from '@/tasarim/simge';

/** Hazır notun simgesi not kodundan bulunur. Kodlar `veri/hazir_notlar.json` dosyasındadır. */
const NOT_SIMGELERI: Partial<Record<string, Simge>> = {
  'fiyat-sordu': TagIcon,
  'brosur-verdim': BookOpenTextIcon,
  'yetkili-yoktu': UserMinusIcon,
  'yeniden-aranacak': PhoneCallIcon,
  ilgilendi: ThumbsUpIcon,
  'demo-istiyor': MonitorIcon,
  'kurulum-istiyor': WrenchIcon,
  'simdilik-istemiyor': ThumbsDownIcon,
};

/** Tanınmayan kod genel not simgesini alır. */
export const notSimgesi = (kod: string): Simge => NOT_SIMGELERI[kod] ?? NoteIcon;

/** Randevunun simgesi. Tanışma, Segika'da demo, öteki şirketlerde kurulumdur. Adı sunucu verir. */
export function randevuSimgesi({ kod, ad }: { kod: string; ad: string }): Simge {
  if (kod === 'arama') return PhoneIcon;
  if (kod === 'ziyaret') return MapPinIcon;
  return ad === 'Demo' ? MonitorIcon : WrenchIcon;
}
