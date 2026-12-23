import { frappeAyari } from './ayar';

/**
 * Frappe erişim belirteci.
 *
 * Belirteç yalnız bu sekmenin oturum deposunda durur. Sekme kapanınca silinir.
 * Süresi dolmadan yenileme belirteciyle yenilenir.
 */
type Belirtec = { erisim: string; yenileme: string | null; bitis: number };

const ANAHTAR = 'sp-frappe-belirtec';
/** Süre dolmadan bu kadar önce yenilenir. */
const PAY_MS = 60_000;
const OAUTH = '/api/method/frappe.integrations.oauth2';

let bellek: Belirtec | null | undefined;
let yenileniyor: Promise<string | null> | null = null;

/** Belirteç ucuna ulaşılamadı. Oturum kapalı demek değildir. */
export class BelirtecAgHatasi extends Error {}

function depo(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.sessionStorage : null;
  } catch {
    return null;
  }
}

function belirtecMi(deger: unknown): deger is Belirtec {
  if (typeof deger !== 'object' || deger === null) return false;
  const b = deger as Record<string, unknown>;
  return typeof b.erisim === 'string' && typeof b.bitis === 'number';
}

function oku(): Belirtec | null {
  if (bellek !== undefined) return bellek;
  try {
    const ham: unknown = JSON.parse(depo()?.getItem(ANAHTAR) ?? 'null');
    bellek = belirtecMi(ham) ? ham : null;
  } catch {
    bellek = null;
  }
  return bellek;
}

function yaz(yeni: Belirtec | null): void {
  bellek = yeni;
  if (yeni) depo()?.setItem(ANAHTAR, JSON.stringify(yeni));
  else depo()?.removeItem(ANAHTAR);
}

export function belirteciSil(): void {
  yaz(null);
}

async function belirtecIste(alanlar: Record<string, string>): Promise<boolean> {
  const { adres, istemciKimligi } = frappeAyari();
  let yanit: Response;
  try {
    yanit = await fetch(`${adres}${OAUTH}.get_token`, {
      method: 'POST',
      credentials: 'omit',
      body: new URLSearchParams({ ...alanlar, client_id: istemciKimligi }),
    });
  } catch {
    throw new BelirtecAgHatasi();
  }
  if (yanit.status >= 500) throw new BelirtecAgHatasi();
  const govde: unknown = await yanit.json().catch(() => null);
  const g = (govde ?? {}) as Record<string, unknown>;
  if (!yanit.ok || typeof g.access_token !== 'string') return false;
  const sure = typeof g.expires_in === 'number' ? g.expires_in : 3600;
  yaz({
    erisim: g.access_token,
    yenileme: typeof g.refresh_token === 'string' ? g.refresh_token : null,
    bitis: Date.now() + sure * 1000,
  });
  return true;
}

/** Giriş dönüşündeki tek kullanımlık kodu belirteçle değiştirir. */
export function koduTakasEt(kod: string, dogrulayici: string, donus: string): Promise<boolean> {
  return belirtecIste({
    grant_type: 'authorization_code',
    code: kod,
    code_verifier: dogrulayici,
    redirect_uri: donus,
  });
}

async function yenile(): Promise<string | null> {
  const yenileme = oku()?.yenileme;
  const oldu = yenileme
    ? await belirtecIste({ grant_type: 'refresh_token', refresh_token: yenileme })
    : false;
  if (!oldu) yaz(null);
  return oku()?.erisim ?? null;
}

/** Geçerli erişim belirteci. Oturum yoksa `null`. `zorla` süreye bakmadan yeniler. */
export async function erisimBelirteci(zorla = false): Promise<string | null> {
  const simdiki = oku();
  if (!simdiki) return null;
  if (!zorla && simdiki.bitis - PAY_MS > Date.now()) return simdiki.erisim;
  yenileniyor ??= yenile().finally(() => {
    yenileniyor = null;
  });
  return yenileniyor;
}

/** Belirteci sunucuda iptal eder ve cihazdan siler. */
export async function belirteciIptalEt(): Promise<void> {
  const simdiki = oku();
  yaz(null);
  if (!simdiki) return;
  await fetch(`${frappeAyari().adres}${OAUTH}.revoke_token`, {
    method: 'POST',
    credentials: 'omit',
    body: new URLSearchParams({
      token: simdiki.erisim,
      client_id: frappeAyari().istemciKimligi,
    }),
  }).catch(() => undefined);
}
