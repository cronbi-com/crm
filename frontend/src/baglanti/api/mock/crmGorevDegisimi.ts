/**
 * Örnek API'de görevi değiştiren isteğin kuralları. Kural backend'deki `gorev_islemleri.py` ile aynıdır.
 * Bir istek tek değişiklik taşır: `durum`, `grup`, `ertele`, `bitis_tarihi` ya da `alanlar`.
 */

import type { GorevKaydi } from './crmVeri';
import { meta } from './veri';
import { hata, type OrnekYanit } from './yardimci';

const BUGUN = meta.bugun;
const ISTEK_ALANLARI = ['durum', 'grup', 'ertele', 'bitis_tarihi', 'alanlar'] as const;
const ERTELEMELER: Record<string, number> = { yarin: 1, haftaya: 7 };
const DURUMLAR: readonly unknown[] = ['acik', 'tamamlandi'];
/** Müşteriyle verilen demo ya da kurulum randevusunun görev adı. Backend görevin saatine bakar. */
const RANDEVU_BASLIGI = /^(Demoyu|Kurulum görüşmesini) yapın\. Saat \d\d:\d\d\.$/;

/** `crmGorunum.ts` bu dosyayı dolaylı olarak yükler. Döngü olmasın diye gün burada eklenir. */
const gunEkle = (gun: string, adet: number) =>
  new Date(Date.parse(`${gun}T00:00:00Z`) + adet * 86_400_000).toISOString().slice(0, 10);

export interface GorevDegisimi {
  durum: GorevKaydi['durum'];
  gun?: string;
  baslik?: string;
  hatirlatma?: boolean;
}

/** Görev müşteriyle verilen randevu mu? Randevunun günü görevden değişmez. */
export function randevuGoreviMi(g: GorevKaydi): boolean {
  return g.durum_gorevi === true && RANDEVU_BASLIGI.test(g.baslik);
}

function grupDegisimi(g: GorevKaydi, grup: unknown): GorevDegisimi | OrnekYanit {
  switch (grup) {
    case 'tamamlandi':
      return { durum: 'tamamlandi' };
    case 'bugun':
      return { durum: 'acik', gun: BUGUN };
    case 'sonra':
      // Günü zaten ileride olan görevin günü değişmez.
      return { durum: 'acik', gun: g.bitis_tarihi > BUGUN ? g.bitis_tarihi : gunEkle(BUGUN, 1) };
    case 'gecikti':
      if (g.durum === 'tamamlandi' || g.bitis_tarihi < BUGUN) return { durum: 'acik' };
      return hata(
        409,
        'gun-gecmis',
        'Görev geçmiş bir güne taşınamaz. Kartı “Bugün” ya da “Sonra” sütununa bırakın.',
      );
    default:
      return hata(400, 'grup-gecersiz', 'Sütun gecikti, bugun, sonra ya da tamamlandi olmalı.');
  }
}

/** Görevin yeni günü. Bugün ya da ileri bir gün olmalıdır. Geçersizse yanıtı döner. */
export function gunOku(gun: unknown): string | OrnekYanit {
  const okunan = typeof gun === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(gun) ? gun : null;
  if (okunan === null || Number.isNaN(Date.parse(okunan))) {
    return hata(400, 'gun-gecersiz', 'Görevin gününü seçin.');
  }
  return okunan < BUGUN ? hata(400, 'gun-gecmis', 'Bugünü ya da ileri bir günü seçin.') : okunan;
}

/** İstekteki değişikliği okur. `formuDogrula` görev formunun alanlarını denetler. */
export function gorevDegisimiOku(
  g: GorevKaydi,
  govde: Record<string, unknown> | null,
  formuDogrula: (
    alanlar: unknown,
  ) => { gecerli: true; alanlar: Record<string, unknown> } | { gecerli: false; mesaj: string },
): GorevDegisimi | OrnekYanit {
  const gelen = ISTEK_ALANLARI.filter(
    (alan) => govde?.[alan] !== undefined && govde[alan] !== null,
  );
  if (gelen.length > 1) {
    return hata(400, 'istek-gecersiz', 'Bir istekte tek değişiklik gönderin.');
  }
  switch (gelen[0]) {
    case 'grup':
      return grupDegisimi(g, govde?.grup);
    case 'ertele': {
      const gunSayisi = ERTELEMELER[String(govde?.ertele)];
      return gunSayisi === undefined
        ? hata(400, 'erteleme-gecersiz', 'Erteleme yarin ya da haftaya olmalı.')
        : { durum: g.durum, gun: gunEkle(BUGUN, gunSayisi) };
    }
    case 'bitis_tarihi': {
      const gun = gunOku(govde?.bitis_tarihi);
      return typeof gun === 'string' ? { durum: g.durum, gun } : gun;
    }
    case 'alanlar': {
      const sonuc = formuDogrula(govde?.alanlar);
      if (!sonuc.gecerli) return hata(400, 'alan-gecersiz', sonuc.mesaj);
      return {
        durum: g.durum,
        gun: String(sonuc.alanlar.bitis_tarihi),
        baslik: String(sonuc.alanlar.baslik),
        hatirlatma: sonuc.alanlar.hatirlatma !== false,
      };
    }
    default:
      return DURUMLAR.includes(govde?.durum)
        ? { durum: govde?.durum as GorevKaydi['durum'] }
        : hata(400, 'durum-gecersiz', 'Durum acik ya da tamamlandi olmalı.');
  }
}

/** İstekten sonra görevde ne değişecek? Kurala uymayan değişiklik hata döner. */
export function degisenler(
  g: GorevKaydi,
  istek: GorevDegisimi,
): { durum: boolean; gun: boolean; bilgi: boolean } | OrnekYanit {
  const gun = istek.gun !== undefined && istek.gun !== g.bitis_tarihi;
  const bilgi =
    (istek.baslik !== undefined && istek.baslik !== g.baslik) ||
    (istek.hatirlatma !== undefined && istek.hatirlatma !== g.hatirlatma);
  if ((gun || bilgi) && istek.durum === 'tamamlandi') {
    return hata(409, 'gorev-tamamlandi', 'Bu görev tamamlandı. Önce görevi yeniden açın.');
  }
  if (gun && randevuGoreviMi(g)) {
    return hata(
      409,
      'randevu-gunu',
      'Bu görev müşteriyle verilen randevudur. Randevunun gününü aday sayfasından değiştirin.',
    );
  }
  return { durum: istek.durum !== g.durum, gun, bilgi };
}
