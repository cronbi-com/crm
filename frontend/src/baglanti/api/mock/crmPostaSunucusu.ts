/**
 * Yöneticinin izin verdiği posta sunucuları. Her satır bir eşlemedir: `ornek.com = mail.ornek.com`.
 *
 * Kural sunucudaki kuralın aynısıdır. Kaynak: `sales_partner_core/crm/posta_sunucusu.py`.
 * Örnek API sunucunun adını internette aramaz. O denetimi yalnız gerçek sunucu yapar.
 */
const SATIR_SINIRI = 10;
const PARCA = '[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?';
const ALAN_ADI = new RegExp(`^(?=.{4,253}$)(?:${PARCA}\\.)+(?:[a-z]{2,63}|xn--[a-z0-9-]{2,59})$`);
const IC_AG = /\.(?:local|internal|intranet|lan|corp|home|localhost|localdomain|home\.arpa)$/;

const adGecerli = (ad: string) => ALAN_ADI.test(ad) && !IC_AG.test(ad);

function satirHatasi(alan: string, sunucu: string, esleme: Map<string, string>): string | null {
  if (!alan || !sunucu) return 'Alan adını, eşittir işaretini ve posta sunucusunu yazın.';
  if (!adGecerli(alan)) return 'Alan adı geçerli değil. Örneğin: ornek.com';
  if (!adGecerli(sunucu)) return 'Posta sunucusunun adı geçerli değil. Örneğin: mail.ornek.com';
  return esleme.has(alan) ? 'Bu alan adını iki kez yazdınız.' : null;
}

/** Ayar metnini `alan adı -> sunucu` eşlemesine çevirir. Hata varsa ilk hatanın cümlesini de verir. */
export function postaListesiniCoz(metin: string | undefined): {
  esleme: Map<string, string>;
  hata: string | null;
} {
  const esleme = new Map<string, string>();
  const satirlar = (metin ?? '')
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean);
  let hata =
    satirlar.length > SATIR_SINIRI ? `En çok ${SATIR_SINIRI} posta sunucusu yazabilirsiniz.` : null;
  satirlar.slice(0, SATIR_SINIRI).forEach((satir, sira) => {
    const ayrac = satir.indexOf('=');
    const alan = ayrac < 0 ? '' : satir.slice(0, ayrac).trim().toLowerCase();
    const sunucu =
      ayrac < 0
        ? ''
        : satir
            .slice(ayrac + 1)
            .trim()
            .toLowerCase();
    const cumle = satirHatasi(alan, sunucu, esleme);
    if (cumle === null) esleme.set(alan, sunucu);
    else hata ??= `Şirket posta sunucuları, ${sira + 1}. satır: ${cumle}`;
  });
  return { esleme, hata };
}
