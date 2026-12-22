/**
 * Kayıt başına yapay zekâ eylem listesi (C6 sözleşmesi).
 *
 * Örnek API listeyi rolden kurar. Ekran yalnız izinli eylemleri açar.
 * İzinsiz eylem kapalı görünür ve nedenini söyler. Gerçek sunucu da yetkiyi
 * her istekte yeniden denetler. Bu liste yalnız ekranın ne göstereceğini söyler.
 */
import type { Sema } from './tipler';

type KayitEylemi = Sema<'KayitEylemi'>;
type Kimlik = Sema<'KayitEylemiKimligi'>;

/** İzinli eylem. Sonucu bir insanın onayını bekliyorsa `onay` doğrudur. */
export function izinli(kimlik: Kimlik, onay = false): KayitEylemi {
  return { kimlik, izinli: true, onay_gerekli: onay, neden_yok: null };
}

/** İzinsiz eylem. Neden yalın bir cümledir ve ekranda görünür. */
export function izinsiz(kimlik: Kimlik, neden: string): KayitEylemi {
  return { kimlik, izinli: false, onay_gerekli: false, neden_yok: neden };
}
