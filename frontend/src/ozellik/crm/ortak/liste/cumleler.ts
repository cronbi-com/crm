/** Filtre ve sıralamanın ekranda yazan sözleri. Her anahtar açık yazılır. Çeviri denetimi böyle ister. */
import dayjs from 'dayjs';
import type { TFunction } from 'i18next';
import {
  degersizMi,
  degerUygunMu,
  grupMu,
  type AlanTuru,
  type Donem,
  type Islem,
  type ListeAlani,
} from '@/baglanti/api/crmListeIslemleri';
import { sayi, tarih, tutar } from '@/uygulama/bicim';
import type { KosulOgesi } from './kosul';

export function donemAdi(t: TFunction, donem: Donem): string {
  switch (donem) {
    case 'bugun':
      return t('crm:filtre.donem.bugun');
    case 'dun':
      return t('crm:filtre.donem.dun');
    case 'yarin':
      return t('crm:filtre.donem.yarin');
    case 'bu-hafta':
      return t('crm:filtre.donem.buHafta');
    case 'gecen-hafta':
      return t('crm:filtre.donem.gecenHafta');
    case 'gelecek-hafta':
      return t('crm:filtre.donem.gelecekHafta');
    case 'bu-ay':
      return t('crm:filtre.donem.buAy');
    case 'gecen-ay':
      return t('crm:filtre.donem.gecenAy');
    case 'gelecek-ay':
      return t('crm:filtre.donem.gelecekAy');
  }
}

/** Koşulun seçim kutusunda yazan adı. Aynı koşul her türde kendi sözüyle yazar. */
export function islemAdi(t: TFunction, tur: AlanTuru, islem: Islem): string {
  switch (islem) {
    case 'icerir':
      return t('crm:filtre.islem.icerir');
    case 'icermez':
      return t('crm:filtre.islem.icermez');
    case 'esit':
      if (tur === 'metin') return t('crm:filtre.islem.tamOlarak');
      return tur === 'evet-hayir' ? t('crm:filtre.islem.cevap') : t('crm:filtre.islem.esit');
    case 'esit-degil':
      return tur === 'metin' ? t('crm:filtre.islem.degil') : t('crm:filtre.islem.esitDegil');
    case 'baslar':
      return t('crm:filtre.islem.baslar');
    case 'biter':
      return t('crm:filtre.islem.biter');
    case 'buyuk':
      return t('crm:filtre.islem.buyuk');
    case 'en-az':
      return t('crm:filtre.islem.enAz');
    case 'kucuk':
      return t('crm:filtre.islem.kucuk');
    case 'en-cok':
      return t('crm:filtre.islem.enCok');
    case 'arasinda':
      return tur === 'tarih'
        ? t('crm:filtre.islem.gunlerArasinda')
        : t('crm:filtre.islem.arasinda');
    case 'donem':
      return t('crm:filtre.islem.donem');
    case 'gunu':
      return t('crm:filtre.islem.gunu');
    case 'once':
      return t('crm:filtre.islem.once');
    case 'sonra':
      return t('crm:filtre.islem.sonra');
    case 'son-gun':
      return t('crm:filtre.islem.sonGun');
    case 'gelecek-gun':
      return t('crm:filtre.islem.gelecekGun');
    case 'biri':
      return t('crm:filtre.islem.biri');
    case 'hicbiri':
      return t('crm:filtre.islem.hicbiri');
    case 'bos':
      return t('crm:filtre.islem.bos');
    case 'dolu':
      return t('crm:filtre.islem.dolu');
  }
}

const gunMetni = (deger: unknown) =>
  typeof deger === 'string' && dayjs(deger).isValid() ? tarih(deger) : String(deger);

/** Seçilenlerin adları. Üçten çok seçenek varsa kalanların sayısı yazar. */
function secilenler(t: TFunction, alan: ListeAlani, deger: unknown): string {
  const adlar = (Array.isArray(deger) ? deger : []).map(
    (kod) => alan.secenekler.find((s) => s.kod === kod)?.ad ?? String(kod),
  );
  if (adlar.length > 3) {
    return t('crm:filtre.cumle.secenekDaha', {
      adlar: adlar.slice(0, 2).join(', '),
      sayi: sayi(adlar.length - 2),
    });
  }
  return adlar.join(', ');
}

/** Koşulun alan adı olmadan yazılışı. Örnek: "en az 50.000 TL". */
export function degerCumlesi(
  t: TFunction,
  alan: ListeAlani,
  { islem, deger }: { islem: Islem; deger?: unknown },
): string {
  if (islem === 'bos') return t('crm:filtre.cumle.bos');
  if (islem === 'dolu') return t('crm:filtre.cumle.dolu');
  // Adresten bozuk değer gelebilir. Ekran çökmez, sunucu hatayı söyler.
  if (!degerUygunMu(alan.tur, islem, deger)) return islemAdi(t, alan.tur, islem);
  const yaz = (x: unknown) => {
    if (alan.tur === 'tarih') return gunMetni(x);
    return alan.tur === 'tutar' ? tutar(Number(x)) : sayi(Number(x));
  };
  switch (islem) {
    case 'icerir':
      return t('crm:filtre.cumle.icerir', { deger });
    case 'icermez':
      return t('crm:filtre.cumle.icermez', { deger });
    case 'baslar':
      return t('crm:filtre.cumle.baslar', { deger });
    case 'biter':
      return t('crm:filtre.cumle.biter', { deger });
    case 'esit':
      if (alan.tur === 'evet-hayir')
        return deger === true ? t('crm:filtre.evet') : t('crm:filtre.hayir');
      return alan.tur === 'metin' ? String(deger) : yaz(deger);
    case 'esit-degil':
      return t('crm:filtre.cumle.degil', { deger: alan.tur === 'metin' ? deger : yaz(deger) });
    case 'buyuk':
      return t('crm:filtre.cumle.buyuk', { deger: yaz(deger) });
    case 'en-az':
      return t('crm:filtre.cumle.enAz', { deger: yaz(deger) });
    case 'kucuk':
      return t('crm:filtre.cumle.kucuk', { deger: yaz(deger) });
    case 'en-cok':
      return t('crm:filtre.cumle.enCok', { deger: yaz(deger) });
    case 'arasinda': {
      const [bas, bit] = deger as [unknown, unknown];
      return t('crm:filtre.cumle.arasinda', { bas: yaz(bas), bit: yaz(bit) });
    }
    case 'donem':
      return donemAdi(t, deger as Donem);
    case 'gunu':
      return yaz(deger);
    case 'once':
      return t('crm:filtre.cumle.once', { gun: yaz(deger) });
    case 'sonra':
      return t('crm:filtre.cumle.sonra', { gun: yaz(deger) });
    case 'son-gun':
      return t('crm:filtre.cumle.sonGun', { sayi: sayi(Number(deger)) });
    case 'gelecek-gun':
      return t('crm:filtre.cumle.gelecekGun', { sayi: sayi(Number(deger)) });
    case 'biri':
      return secilenler(t, alan, deger);
    case 'hicbiri':
      return t('crm:filtre.cumle.disinda', { deger: secilenler(t, alan, deger) });
  }
}

/** Filtre öğesinin kısa cümlesi. Örnek: "Tutar: 50.000 TL değerinden büyük". */
export function ogeCumlesi(t: TFunction, alanlar: readonly ListeAlani[], oge: KosulOgesi): string {
  if (grupMu(oge)) {
    const parcalar = oge.kurallar.map((kural) => ogeCumlesi(t, alanlar, kural));
    const bag = oge.bag === 've' ? t('crm:filtre.bag.ve') : t('crm:filtre.bag.veya');
    return parcalar.join(` ${bag} `);
  }
  const alan = alanlar.find((a) => a.alan === oge.alan);
  if (!alan) return t('crm:filtre.cumle.alanYok');
  return t('crm:filtre.cumle.kural', { alan: alan.ad, kosul: degerCumlesi(t, alan, oge) });
}

/** Çubukta yazan kısa söz. Aşama ve tutar kendini anlatır. Öteki alanlarda alan adı da yazar. */
export function kisaCumle(t: TFunction, alanlar: readonly ListeAlani[], oge: KosulOgesi): string {
  if (grupMu(oge)) {
    const bag = oge.bag === 've' ? t('crm:filtre.bag.ve') : t('crm:filtre.bag.veya');
    return oge.kurallar.map((kural) => kisaCumle(t, alanlar, kural)).join(` ${bag} `);
  }
  const alan = alanlar.find((a) => a.alan === oge.alan);
  const tekTutar = alan?.tur === 'tutar' && alanlar.filter((a) => a.tur === 'tutar').length === 1;
  const anlatir = !degersizMi(oge.islem) && (oge.islem === 'biri' || tekTutar);
  return alan && anlatir ? degerCumlesi(t, alan, oge) : ogeCumlesi(t, alanlar, oge);
}

/** Eksik ya da yanlış değerin cümlesi. Değer doğruysa `null` döner. */
export function kuralHatasi(
  t: TFunction,
  tur: AlanTuru,
  islem: Islem,
  deger: unknown,
): string | null {
  if (degersizMi(islem) || degerUygunMu(tur, islem, deger)) return null;
  switch (tur) {
    case 'metin':
      return t('crm:filtre.hata.metin');
    case 'sayi':
    case 'tutar':
      return islem === 'arasinda' ? t('crm:filtre.hata.sayiAraligi') : t('crm:filtre.hata.sayi');
    case 'tarih':
      if (islem === 'donem') return t('crm:filtre.hata.donem');
      if (islem === 'arasinda') return t('crm:filtre.hata.gunAraligi');
      return islem === 'son-gun' || islem === 'gelecek-gun'
        ? t('crm:filtre.hata.gunSayisi')
        : t('crm:filtre.hata.gun');
    case 'secim':
      return t('crm:filtre.hata.secim');
    case 'evet-hayir':
      return t('crm:filtre.hata.evetHayir');
  }
}

/** Sıralama yönünün alan türüne uygun adı. */
export function yonAdi(t: TFunction, tur: AlanTuru, ters: boolean): string {
  switch (tur) {
    case 'metin':
      return ters ? t('crm:sirala.yon.zA') : t('crm:sirala.yon.aZ');
    case 'sayi':
    case 'tutar':
      return ters ? t('crm:sirala.yon.buyukten') : t('crm:sirala.yon.kucukten');
    case 'tarih':
      return ters ? t('crm:sirala.yon.yeniden') : t('crm:sirala.yon.eskiden');
    case 'secim':
      return ters ? t('crm:sirala.yon.sondan') : t('crm:sirala.yon.bastan');
    case 'evet-hayir':
      return ters ? t('crm:sirala.yon.onceEvet') : t('crm:sirala.yon.onceHayir');
  }
}
