/**
 * Örnek API'nin oturum durumu.
 *
 * Oturum açık başlar. Böylece geliştirici hemen ekranları görür.
 * `DELETE /oturum` oturumu kapatır, `POST /oturum` yeniden açar.
 * Durum bellekte tutulur. Sayfa yenilenince oturum yeniden açık başlar.
 */
import { frappeOturumu } from '../../frappe/oturumBilgisi';
import { CRM_KIPI } from '../../kip';
import { seciliOrnekOrtak } from './oturumOrtakSecimi';
import { ornekRolSec, seciliOrnekRol } from './oturumSecimi';
import { ornekSistemYoneticisiMi } from './oturumYoneticiSecimi';
import { PROJE_ADLARI } from './tipler';
import type { Proje, Rol, Sema } from './tipler';
import { ortakHaritasi } from './veri';

type OrnekKullanici = {
  ad: string;
  eposta: string;
  roller: Rol[];
  ortakKodu: Record<Proje, string | null>;
};

/**
 * Rol başına örnek kullanıcı.
 * Ağ lideri: simülasyonda ağ ağacı yoktur. Üretici her projede `cozum-03` altında küçük bir ağ kurar.
 * Ortak: Kasım 2026 ayında çok satırı olan `cozum-05` seçildi.
 */
const ORNEK_KULLANICILAR: Record<Rol, OrnekKullanici> = {
  sahip: {
    ad: 'Murat Bey',
    eposta: 'murat@ornek.test',
    roller: ['sahip'],
    ortakKodu: { istoc: null, segika: null, canli: null },
  },
  muhasebe: {
    ad: 'Elif Aksoy',
    eposta: 'muhasebe@ornek.test',
    roller: ['muhasebe'],
    ortakKodu: { istoc: null, segika: null, canli: null },
  },
  operasyon: {
    ad: 'Kerem Polat',
    eposta: 'operasyon@ornek.test',
    roller: ['operasyon'],
    ortakKodu: { istoc: null, segika: null, canli: null },
  },
  destek: {
    ad: 'Derya Acar',
    eposta: 'destek@ornek.test',
    roller: ['destek'],
    ortakKodu: { istoc: null, segika: null, canli: null },
  },
  'ag-lideri': {
    ad: '',
    eposta: '',
    roller: ['ag-lideri', 'ortak'],
    ortakKodu: { istoc: 'istoc-cozum-03', segika: 'segika-cozum-03', canli: null },
  },
  ortak: {
    ad: '',
    eposta: '',
    roller: ['ortak'],
    ortakKodu: { istoc: 'istoc-cozum-05', segika: 'segika-cozum-05', canli: null },
  },
};

let oturumAcik = true;

export function oturumAcikMi(): boolean {
  return CRM_KIPI ? frappeOturumu() !== null : oturumAcik;
}

export function oturumuAc(eposta?: string): void {
  oturumAcik = true;
  if (!eposta) return;
  const proje = ornekProje();
  for (const [rol, kullanici] of Object.entries(ORNEK_KULLANICILAR) as Array<
    [Rol, OrnekKullanici]
  >) {
    const kod = kullanici.ortakKodu[proje];
    const kayitliEposta = kod ? ortakHaritasi.get(kod)?.eposta : kullanici.eposta;
    if (kayitliEposta === eposta) {
      ornekRolSec(rol);
      return;
    }
  }
}

export function oturumuKapat(): void {
  oturumAcik = false;
}

/** Testler her testten sonra çağırır. */
export function oturumDurumunuSifirla(): void {
  oturumAcik = true;
}

/**
 * Proje alan adından seçilir. Adında `segika` geçen alan adı Segika'dır.
 * Adında `canli` geçen alan adı üçüncü örnek projedir. Bu projenin verisi boştur ve ortağı yoktur.
 * Öteki bütün alan adları İstoç'tur.
 */
export function ornekProje(): Proje {
  if (CRM_KIPI) return 'segika';
  const ad = typeof window !== 'undefined' ? window.location.hostname : '';
  if (ad.includes('segika')) return 'segika';
  return ad.includes('canli') ? 'canli' : 'istoc';
}

/**
 * Ortak rolü `sp-ornek-ortak` anahtarındaki ortağı kullanır.
 * Kod örnek veride yoksa ya da başka projeye aitse varsayılan ortak kullanılır.
 */
function ortakKoduSec(rol: Rol, proje: Proje): string | null {
  const varsayilan = ORNEK_KULLANICILAR[rol].ortakKodu[proje];
  if (rol !== 'ortak') return varsayilan;
  const secilen = seciliOrnekOrtak();
  if (secilen && secilen.startsWith(`${proje}-`) && ortakHaritasi.has(secilen)) return secilen;
  return varsayilan;
}

export function ornekOturum(): Sema<'Oturum'> {
  const gercek = CRM_KIPI ? frappeOturumu() : null;
  if (gercek) {
    return {
      kullanici: gercek.kullanici,
      roller: gercek.roller,
      aktif_rol: gercek.aktifRol,
      ortak_kodu: gercek.ortakKodu,
      proje: gercek.proje,
    };
  }
  const rol = seciliOrnekRol();
  const proje = ornekProje();
  const kullanici = ORNEK_KULLANICILAR[rol];
  const ortakKodu = ortakKoduSec(rol, proje);
  const ortak = ortakKodu ? ortakHaritasi.get(ortakKodu) : undefined;
  return {
    kullanici: {
      ad: ortak?.ad ?? kullanici.ad,
      eposta: ortak?.eposta ?? kullanici.eposta,
    },
    roller: kullanici.roller,
    aktif_rol: rol,
    ortak_kodu: ortakKodu,
    ortak_adi: ortak?.ad ?? null,
    proje,
    // Projenin ekranda yazan adını sunucu verir. Ön yüz adı proje kodundan türetmez.
    proje_adi: PROJE_ADLARI[proje],
    sistem_yoneticisi: ornekSistemYoneticisiMi(),
  };
}
