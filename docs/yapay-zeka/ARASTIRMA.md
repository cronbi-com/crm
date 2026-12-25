# Yapay zekâ katmanı: araştırma

Bu belge 23 Aralık 2026 Çarşamba günü yazıldı. Belge üç soruyu yanıtlar:

1. Frappe CRM'in yapay zekâ asistanı nerede durur ve nasıl çalışır?
2. Anthropic, OpenAI ve Gemini bir sınırı nasıl bildirir?
3. Bizim kodumuzda bugün hangi yerler asistan gibi çıktı üretir?

Her bilgi o gün okunan kaynaktan alındı. Kaynak okunamadıysa satırın sonunda “doğrulanmadı” yazar.
Tasarım [TASARIM.md](TASARIM.md) belgesindedir.

## 1. Frappe CRM'in yapay zekâ asistanı

### Özellik CRM'de değil, Frappe'nin kendisinde

Asistanın adı “Flow”dur. Flow, Frappe çatısının bir modülüdür. CRM yalnız bu modülü çağırır.

- Modül `frappe/frappe` deposundaki `frappe/flow/` klasörüdür.
- Modelle konuşan parça ayrı bir pakettir. Paketin adı `frappe-flow`, içe aktarma adı `flow_harness` olur.
- “Connect a provider to get started.” cümlesi Frappe'nin arayüzündedir: `ui/src/components/FlowSettings/SetupPanel.vue`, satır 109.
- Sağlayıcı listesi `ui/src/components/FlowSettings/services.ts` dosyasındadır.

Okunan sürümler şunlardır:

| Depo | Sürüm | Commit |
|---|---|---|
| `frappe/crm` | v16.10.0 (version-16 dalının ucu) | `3f710ff8` |
| `frappe/crm` | v15.1.3 (version-15 dalının ucu) | `08b7c75f` |
| `frappe/crm` | develop (2.0.0-dev) | `5249e2eb` |
| `frappe/frappe` | v16.68.0 (version-16 dalının ucu) | `1e59ebb8` |
| `frappe/frappe` | develop (17.0.0-dev) | `8da4f32e` |

### Hangi sürümde geldi

| Olay | Sürüm ve tarih |
|---|---|
| Flow modülü Frappe'ye girdi. | Frappe v16.60.0, 17 Kasım 2026. PR #44946, commit `24b50b4a`. |
| CRM'e “Ask Flow” geldi. | CRM v16.5.0, 26 Kasım 2026. PR #3188. Dosya: `crm/fcrm/doctype/crm_dashboard/ask_flow.py`. |
| Azure, özel sağlayıcı ve `api` alanı geldi. | Frappe v16.68.0. Commit `96d7cc7e` ve `5686231d`. |

- Frappe 15'te Flow yoktur. CRM v15.1.3 sürümünde de Flow kodu yoktur.
- Flow, Frappe 16.60.0 ve üstünü ister. O sürüm Python 3.14 ister.
- Ekranda “Azure by Microsoft” ve “Custom provider” görünüyorsa site Frappe 16.68.0 ya da üstüdür. Bu bir çıkarımdır.
- Yerel sitemiz Frappe 15.126.1 ve CRM 15.1.3 çalıştırır. Bu sitede Flow yoktur.

### Sağlayıcı ayarı nerede durur

Bilgiler Frappe v16.68.0 sürümündendir.

**`Flow Provider`** kaydı (`frappe/flow/doctype/flow_provider/flow_provider.json`). Her sağlayıcı bir kayıttır. Kaydın adı sağlayıcının kodudur.

| Alan | Tür | Anlamı |
|---|---|---|
| `provider` | Autocomplete, zorunlu, tekil | Sağlayıcının kodu. Örnek: `anthropic`. |
| `api` | Select | Yalnız özel sağlayıcıda doludur: `chat_completions`, `anthropic_messages`, `responses`, `gemini`. |
| `enabled` | Check | Açık mı? |
| `api_key` | Password | Anahtar. Şifreli saklanır. |
| `base_url` | Data | Azure'da ve özel sağlayıcıda zorunludur. |

Sağlayıcı kodları şunlardır: `openai`, `anthropic`, `gemini`, `openrouter`, `xai`, `groq`, `deepseek`, `mistral`, `cerebras`, `azure`. Ayrıca `grove` (Frappe Cloud geçidi), `ollama_chat` ve özel adlar vardır.

**`Flow Model`** kaydı. Alanları: `title`, `enabled`, `embedding`, `provider`, `model_id` (`sağlayıcı/model` biçiminde), `context_window`, `api_key` (modele özel anahtar), `base_url`, `extra_params`, `roles`.

**`Flow Settings`** tek kayıttır. Alanları: `small_model`, `search_provider`, `search_api_key`, `guest_messages_per_hour`. Geliştirme dalında `default_model` de vardır.

Önemli sonuçlar şunlardır:

- Anahtar `Password` alanıdır. Kod anahtarı `doc.get_password("api_key", raise_exception=False)` ile okur.
- Anahtar site düzeyindedir. Kullanıcıya özel anahtar yoktur.
- **Bir sağlayıcının tek anahtarı vardır.** İkinci anahtar yalnız modele özel anahtar olarak girilebilir.
- **Anahtarlar ve sağlayıcılar arasında otomatik geçiş yoktur.** Kodda böyle bir şey bulunmadı.
- Site düzeyinde “birincil sağlayıcı” ayarı yoktur. Her asistan kaydı kendi modelini yazar.

Proje sahibinin istediği üç şey Frappe'de yoktur: çok anahtar, birincil seçimi ve otomatik geçiş. Bu üçünü bizim katmanımız ekler.

### İstek nasıl gider

- İstek yalnız sunucudan gider. Tarayıcı anahtarı görmez.
- Yol şöyledir: `frappe.flow.api.run`, sonra `FlowSession.server_config()`, sonra `DaemonClient`, sonra ayrı çalışan Flow süreci.
- Flow süreci modeli `httpx` ile çağırır. Hazır SDK ve `litellm` kullanmaz (v16.68.0).
- Dört konuşma biçimi vardır. `openai` için `responses`, `anthropic` için `anthropic_messages`, `gemini` için `gemini`, ötekiler için `chat_completions` kullanılır.
- Cevap akış olarak gelir. Flow süreci olayları Redis'e yazar. Tarayıcı olayları socket.io ile alır.
- Araçlar `@tool` işaretiyle tanımlanır. Hazır araçlar arasında `read_records`, `run_report`, `create`, `update`, `delete` ve `execute` vardır.
- Yapılı çıktı desteği bulunmadı.
- Yeniden deneme: en çok 2 kez, 0,5 saniyeden başlayıp 8 saniyeye kadar. `retry-after` başlığı okunur. Bekleme 60 saniyeyi aşarsa vazgeçilir.
- 429 yanıtı “rate_limit” sayılır. İletide kota ya da ödeme sözü varsa yeniden denenmez. 401 ve 403 “auth” sayılır.

### Yetki ve veri kapsamı

- `Flow Provider`, `Flow Tool` ve `Flow Settings` kayıtlarını yalnız `System Manager` yönetir.
- Sağlayıcıyı yalnız `System Manager` bağlar. Denetim `frappe.flow.api.setup.connect` işlevindedir.
- Sohbeti `Flow User` rolü ve `System Manager` açar. CRM bu rolü kendi kullanıcılarına verir.
- Araçlar oturum sahibinin izniyle çalışır. `read_records` aracı `frappe.get_list` kullanır.
- `create`, `update` ve `delete` araçları onay ister. Oturumun onay kipi “Ask” olur.
- Konuşmanın tam metni `Flow Session` ve `Flow Run` kayıtlarında saklanır. Kullanım `Flow Run.usage` alanındadır.

Flow çok projeli siteyi bilmez. Araçları Frappe'nin kayıt izinleriyle çalışır. Bizim sitemizde proje yalıtımını `crm/proje_izni.py` dosyasındaki izin kancaları kurar. Flow'un araçları bu kancalardan geçer. Bu davranış gerçek bir Frappe 16 sitesinde denenmedi.

### Doğrulanamayanlar

- Ekrandaki cümlenin ilk çıktığı Frappe sürümü.
- CRM'in sohbet sayfasının kurulum panelini gösterdiği.
- Özel sağlayıcı ekranının akışı.
- `usage.cost` alanının hesabı.
- Hiçbir şey çalıştırılmadı. Yalnız kaynak kod okundu.

## 2. Sağlayıcıların sınır bildirimi

Kaynaklar 23 Aralık 2026 Çarşamba günü okundu. Üç belge sitesi taşınmıştı:

- Anthropic: `platform.claude.com/docs/en/`
- OpenAI: `developers.openai.com/api/` (eski adres `platform.openai.com/docs`)
- Gemini: `aistudio.google.com/docs/` (eski adres `ai.google.dev`)

### 2.1 Anthropic

Kaynak sayfalar: `api/overview`, `api/versioning`, `api/errors`, `api/rate-limits`, `api/messages/create`, `build-with-claude/structured-outputs`, `build-with-claude/handling-stop-reasons`, `build-with-claude/thinking/reference/tool-use`, `models/overview`.

**İstek.** Adres `POST https://api.anthropic.com/v1/messages` olur.

| Konu | Bilgi |
|---|---|
| Kimlik | `x-api-key` başlığı. Belgenin örnekleri bu başlığı kullanır. `Authorization: Bearer` da kabul edilir. |
| Sürüm | `anthropic-version: 2026-10-21`. |
| Örnekleme | Bu sürümde `temperature`, `top_p` ve `top_k` alanları 400 döndürür. Hiçbiri gönderilmez. |
| Düşünme | Opus 5.6, Sonnet 5.6 ve Fable 5.2 modellerinde kendiliğinden açıktır. `thinking` alanı gönderilmez. |
| Zorla araç seçimi | Güncel modeller `tool_choice` değeri `any` ve `tool` için 400 döndürür. Bu alan gönderilmez. |
| Yapılı çıktı | `output_config.format` alanı: `{"type": "json_schema", "schema": ...}`. Ek başlık gerekmez. |
| Araç | `tools: [{name, description, input_schema}]`. Sonuç `tool_result` bloğuyla döner. |
| Araç döngüsü | Asistan turu bütün `thinking` ve `redacted_thinking` bloklarıyla, sırası bozulmadan geri gider. |
| Başka sağlayıcıdan gelen geçmiş | Düşünme bloğu olmayan asistan turu geçerlidir. `tool_use.id` kalıbı `^[a-zA-Z0-9_-]+$` olur. |
| Kullanıcı izi | `metadata.user_id`. Ad, e-posta ve telefon yazılmaz. |

**Cevap.** `stop_reason` değerleri: `end_turn`, `max_tokens`, `stop_sequence`, `tool_use`, `pause_turn`, `refusal`, `model_context_window_exceeded`, `schema_enforcement_failed`. Toplam girdi üç alanın toplamıdır: `input_tokens`, `cache_creation_input_tokens` ve `cache_read_input_tokens`.

**Hata gövdesi.** `{"type": "error", "error": {"type": ..., "message": ..., "details": {"error_code": ...}}, "request_id": ...}`.

| Yanıt | Anlamı | Bekleme bilgisi |
|---|---|---|
| 429 `rate_limit_error`, `retry-after` var | Kısa sınır | `retry-after` saniyedir. Yoksa biten kovanın `anthropic-ratelimit-*-reset` başlığı okunur. |
| 429, `error_code: enforced_spend_limit_reached` | Aylık harcama sınırı doldu. `retry-after` yoktur. | Sonraki ayın ilk günü 00.00 (UTC). |
| 429, `error_code: contract_spend_limit_reached` | Sözleşme harcama sınırı doldu. | Bilinmiyor. |
| 429, `error_code: ramp_limit_exceeded` | Kısa sınır | `retry-after` |
| 400, ileti “You have reached your specified” ile başlar | Kendi koyduğunuz harcama sınırı doldu. | İletideki gün. Biçimi doğrulanmadı. |
| İleti “Your credit balance is too low” | Bakiye bitti. | Yok. Durum kodu belgede yazmıyor: doğrulanmadı. |
| 402 `billing_error` | Ödeme sorunu | Yok |
| 401 `authentication_error` | Anahtar geçersiz ya da iptal edilmiş. | Yok |
| 403 `permission_error`, 404 `not_found_error` | İzin yok ya da model yok. | Yok |
| 529 `overloaded_error` (503 de olabilir) | Aşırı yük | Bekleyip yeniden deneyin. |
| 500 `api_error` | Sunucu hatası | Bekleyip yeniden deneyin. |
| 504 ya da `timeout_error` | Zaman aşımı | Yok |
| 400, ileti “prompt is too long” içerir | Bağlam uzun | Yok |
| 413 `request_too_large` | İstek büyük. Gövde JSON olmayabilir. | Yok |
| `x-should-retry: false` başlığı | Aynı istek yeniden gönderilmez. | Yok |

**Modeller** (`models/overview`):

| Model | Kimlik | Yeri |
|---|---|---|
| Haiku 5.5 | `claude-haiku-5-5` | En hızlı |
| Sonnet 5.6 | `claude-sonnet-5-6` | Dengeli |
| Opus 5.6 | `claude-opus-5-6` | Belgenin çoğu iş için önerdiği model |
| Fable 5.2 | `claude-fable-5-2` | En güçlü ve en pahalı |

**İstem güvenliği** (`test-and-evaluate/strengthen-guardrails/mitigate-jailbreaks`). Belge üçüncü kişinin metnini `tool_result` bloğuna koymayı önerir. Belge ayrıca güvenilmeyen metni JSON olarak yazmayı ve en az yetkiyi önerir.

### 2.2 OpenAI

Kaynak sayfalar: `reference/overview`, `docs/guides/migrate-to-responses`, `reference/resources/responses/methods/create`, `docs/guides/function-calling`, `docs/guides/structured-outputs`, `docs/guides/reasoning`, `docs/guides/error-codes`, `docs/guides/rate-limits`, `docs/models`.

**İstek.** Belge yeni işler için Responses API'yi önerir: `POST /v1/responses`. Chat Completions hâlâ desteklenir.

| Konu | Bilgi |
|---|---|
| Kimlik | `Authorization: Bearer <anahtar>` |
| Saklama | `store` alanı varsayılan olarak `true` olur. Biz `false` göndeririz. |
| Çıktı sınırı | `max_output_tokens`, en az 16. Akıl yürütme belirteçlerini de içerir. |
| Araç | `tools: [{type: "function", name, description, parameters}]`. Çağrı `function_call`, sonuç `function_call_output` öğesidir. |
| Araç döngüsü | `store: false` iken bütün çıktı öğeleri sırasıyla geri gönderilir. Akıl yürütme öğeleri şifreli gelir. |
| Yapılı çıktı | `text.format: {type: "json_schema", name, strict, schema}` |
| Örnekleme | Akıl yürütme açıkken `temperature` ve `top_p` 400 döndürebilir. Gönderilmez. |
| Sınır | Bazı güncel modellerde araç çağrısı Chat Completions'ta çalışmaz. Bu yüzden Responses seçildi. |

**Hata gövdesi.** `error.type`, `error.code`, `error.param` ve `error.message` alanları. Belge durum koduna değil koda bakmayı söyler.

| Yanıt | Anlamı | Bekleme bilgisi |
|---|---|---|
| 429 `rate_limit_exceeded` | Kısa sınır | Önce `retry-after-ms`, sonra `Retry-After`. |
| 429 `slow_down` | Kısa sınır (artış sınırı) | `Retry-After` |
| 429, kod: `credit_balance_exhausted`, `billing_not_active`, `organization_spend_limit_exceeded`, `project_spend_limit_exceeded`, `api_key_spend_limit_exceeded`, `organization_usage_limit_exceeded` | Kota ya da bakiye bitti. Tür `insufficient_quota` olabilir. | Yok. Yeniden deneme işe yaramaz. |
| 401 | Anahtar geçersiz. Kod metni sayfada yok: doğrulanmadı. | Yok |
| 403, 404 `model_not_found` | İzin, bölge ya da model | Yok |
| 400 `context_length_exceeded` | Bağlam uzun | Yok |
| 400 `invalid_json_schema`, `unsupported_parameter` | Hatalı istek | Yok |
| 503 `server_is_overloaded` | Aşırı yük | `retry-after-ms`, sonra `Retry-After` |
| 500 | Sunucu hatası | Bekleyip yeniden deneyin. |
| `x-should-retry: false` | Aynı istek yeniden gönderilmez. | Yok |

Belge açıkça yazar: `x-ratelimit-reset-*` başlıklarıyla yeniden deneme planlanmaz. Bu başlıklar yalnız bilgidir.

**Modeller** (`docs/models`): hızlı `gpt-6-luna`, dengeli `gpt-6.2-sol`, güçlü `gpt-6.3-astra`.

### 2.3 Gemini

Kaynak sayfalar: `docs/interactions-overview.md`, `api-reference/interactions-api/create-interaction.md`, `docs/function-calling.md`, `docs/structured-output.md`, `docs/api-errors.md`, `docs/rate-limits.md`, `docs/billing.md`, `docs/models.md`.

**Hangi API.** Google Haziran 2026'dan beri yeni işler için Interactions API'yi önerir. Eski `generateContent` yolu desteklenir ama “eski” sayılır.

Biz Interactions API'yi seçtik. Neden: bu API dakikalık sınırı ve günlük kotayı ayrı kodlarla bildirir. Eski yol ikisini tek kodla (`RESOURCE_EXHAUSTED`) bildirir.

| Konu | Bilgi |
|---|---|
| Adres | `POST https://generativelanguage.googleapis.com/v1beta/interactions` |
| Kimlik | `x-goog-api-key` başlığı. Anahtar adrese yazılmaz. |
| Saklama | Varsayılan olarak saklar. Biz `store: false` göndeririz. |
| Konuşma | `input` bir adım listesidir: `user_input`, `model_output`, `thought`, `function_call`, `function_result`. |
| Sistem metni | `system_instruction` (düz metin) |
| Çıktı sınırı | `generation_config.max_output_tokens` |
| Araç | `tools: [{type: "function", name, description, parameters}]` |
| Araç döngüsü | Modelin bütün adımları “aldığınız gibi” geri gönderilir. Düşünme adımları da geri gider. |
| Yapılı çıktı | `response_format: {type: "text", mime_type: "application/json", schema}` |
| Kesilen cevap | `status: "incomplete"` |

**Hata gövdesi.** `{"error": {"code": "<ad>", "message": ...}}`.

| Yanıt | Anlamı | Bekleme bilgisi |
|---|---|---|
| 429 `rate_limit_exceeded`, `too_many_requests` | Kısa sınır | Belgede bekleme başlığı yok. Bekleme katlanarak artar. |
| 429 `quota_exceeded` | Günlük kota bitti. | Pasifik saatiyle gece yarısı yenilenir. |
| 402 `payment_required` | Ön ödeme bitti. | Yok |
| 401 `authentication` | Anahtar geçersiz. | Yok |
| 400, `reason: API_KEY_INVALID` (eski gövde) | Anahtar geçersiz. | Yok |
| 403 `permission_denied`, ileti “reported as leaked” | Sızan anahtar kapatıldı. İletinin bu API'deki metni doğrulanmadı. | Yok |
| 403 `permission_denied`, 404 `model_not_found`, 400 `failed_precondition` | İzin, model ya da ödeme ayarı | Yok |
| 400 `safety`, `prohibited_content`, `blocklist`, `jailbreak` ve benzeri | Güvenlik engeli | Yok |
| 500 `api_error` | Sunucu hatası | Bekleyip yeniden deneyin. |
| 503 `service_unavailable` | Aşırı yük | Bekleyip yeniden deneyin. |
| 504 `deadline_exceeded` | Zaman aşımı | Yok |

Bağlamın uzunluğu için ayrı bir kod belgede yok: doğrulanmadı. Sınırlar anahtara değil Google projesine bağlıdır. Aynı projenin iki anahtarı aynı sınırı paylaşır.

**Modeller** (`docs/models.md`): hızlı `gemini-helium`, dengeli `gemini-4-neon`, güçlü `gemini-4-carbon`. Son ikisi yalnız ücretli kademededir.

### 2.4 OpenAI uyumlu sağlayıcılar

Hepsi Chat Completions biçimiyle konuşur ve `Authorization: Bearer` kullanır. Azure `api-key` başlığını kullanır.

| Sağlayıcı | Taban adres | Not |
|---|---|---|
| OpenRouter | `https://openrouter.ai/api/v1` | Biten bakiye 402 döner. Model kapalıysa 502 döner. |
| Grok (xAI) | `https://api.grok.com/v1` | Yanlış anahtar 400 ile de gelebilir. Eski `api.x.ai` adresi doğrulanmadı. |
| Groq | `https://api.groq.com/openai/v1` | 429 yanıtında `retry-after` saniyedir. |
| DeepSeek | `https://api.deepseek.com` | Biten bakiye 402 döner. |
| Mistral | `https://api.mistral.ai/v1` | Hata gövdesi doğrulanmadı. |
| Cerebras | `https://api.cerebras.ai/v1` | Biten bakiye 402 döner. |
| Azure | `https://<kaynak>.openai.azure.com/openai/v1` | 429 yanıtında `retry-after-ms` gelir. Güvenlik süzgeci 400 `content_filter` döner. |

Bu sağlayıcıların model adları bu oturumda okunmadı. Modeli yönetici yazar.

### 2.5 Tek sınıflandırma tablosu

Kod her hatayı aşağıdaki sınıflardan birine çevirir. Çeviri `sales_partner_core/yapay_zeka/cekirdek/siniflandir.py` dosyasındadır.

| Sınıf | Havuz ne yapar? |
|---|---|
| `kisa-sinir` | O anahtar bildirilen süre kadar bekler. İstek sıradaki anahtara geçer. |
| `kota-bitti` | O anahtar “tükendi” olur. Yenilenme anı biliniyorsa o an açılır. Bilinmiyorsa yönetici açar. |
| `anahtar-gecersiz` | O anahtar “geçersiz” olur. Yönetici düzeltir. |
| `izin-ya-da-model` | Sıradaki sağlayıcı denenir. Anahtarın durumu değişmez. |
| `asiri-yuk` | Sıradaki sağlayıcı denenir. Anahtar suçlanmaz. |
| `sunucu-hatasi`, `zaman-asimi`, `baglanti`, `yanit-bozuk` | Sıradaki anahtar denenir. Art arda üç hata devreyi kısa süre açar. |
| `baglam-uzun`, `istek-buyuk`, `icerik-engellendi`, `istek-hatali` | Geçiş yapılmaz. Başka anahtar sonucu değiştirmez. |

## 3. Bizim kodumuzda asistan gibi çıktı üreten yerler

| Yer | Dosya | Bugünkü üretim | Ekrandaki etiket |
|---|---|---|---|
| Asistan cevabı (tek istek) | `rest.py`, `sor` | Kural | “Kurallı cevap” |
| Asistan çalışması (olay akışı) | `asistan/calisma.py`, `asistan/kurallar.py` | Kural | “Kurallı cevap” |
| Asistan önerileri | `asistan/kurallar.py`, `oneriler` | Sabit liste | Etiket yok |
| Hesap açıklaması | `hakedis/uclar_aciklama.py` | Kural | “Kurallar hesapladı” |
| Rapor | `hakedis/uclar_rapor.py` | Kural | “Kurallar hesapladı” |
| Akıllı süzgeç | `hakedis/uclar_suzgec.py` | Kural | Yalnız `ornek-kural` etiketlenir |
| Senaryo karşılaştırması | `hakedis/senaryo.py` | Hesap motoru | Kural |
| Taslak | `taslaklar.py` | Kural | “Yapay zekâ yazmadı” |
| Karar | `kararlar.py` | Örnek veri ve kural | Kural |
| CRM önerileri | `crm/kayitlar.py`, `aday_onerileri` ve `firsat_onerileri` | Kural | “Sistem bu adımları kaydın durumuna bakarak önerir.” |
| Hazır yanıtlar, e-posta ve teklif metni | `crm/destek.py`, `crm/eposta.py`, `crm/teklif_belgesi.py` | Hazır şablon | Yapay zekâ denmez |

### Gerçek model nereye bağlanır

Sözleşme (`sales-partner-web/api/schemas`) şunu söyler:

| Şema | `uretim` alanının izinli değerleri |
|---|---|
| `AsistanCevabi`, `AkisBitisi` | `kural`, `yapay_zeka` |
| `SuzgecCozumu` | `ornek-kural`, `kural`, `model` |
| Açıklama, rapor ve taslak | Yalnız `kural` |

- Bugün yalnız asistan cevabı baştan sona “yapay zekâ” diye etiketlenebilir. Bu yüzden ilk bağlanan özellik asistandır.
- Açıklama, rapor, taslak ve CRM önerisi sözleşmede yalnız `kural` taşır. Ekran da öyle yazar.
- Bu özelliklere model bağlamak için önce sözleşme ve frontend değişmelidir. Aksi hâlde model cevabı “Kurallar hesapladı” diye görünürdü. Ürün kuralı bunu yasaklar.
- Frontend'de iki tuzak vardır. `useRapor.ts` dosyası `yapay_zeka` değerini etikete çeviremez. `AkilliSuzgec.tsx` dosyası `model` değerini etiketlemez.

### Süper admin kimdir

iStoc panelinin kodu okundu: `tradehub_core` deposu.

- En katı denetim `listing_purge/preview.py` dosyasındaki `require_superadmin` işlevidir. İşlev yalnız `Administrator` hesabını ve `System Manager` rolünü kabul eder.
- `permissions.py` dosyası rolleri şöyle tanımlar: `System Manager` Frappe'nin süper adminidir. `Marketplace Admin` ve `Platform Admin` platform işletmecisidir.
- “Platform Super Admin” bir roldür sanılır ama değildir. O bir rol profilidir (`fixtures/role_profile.json`).
- Panelin `is_admin` bayrağı `Marketplace Admin` rolünü de kabul eder. Bu bayrak süper adminden geniştir.
- `Translation Settings` kaydındaki OpenAI anahtarını `Marketplace Admin` de değiştirebilir. Bu, bizim katmanımızdan gevşek bir kuraldır.

Sonuç: bu katmanda süper admin, `System Manager` rolü ve `Administrator` hesabıdır. `Marketplace Admin` ayarı göremez.

## 4. İkinci tur araştırması

Bu bölüm 24 Aralık 2026 Perşembe günü yazıldı. Kaynaklar 23 Aralık 2026 Çarşamba günü okundu.

### 4.1 Hazır altyapılar ve kararlar

Bu uygulamanın lisansı MIT'tir. Copyleft (AGPL, GPL) lisanslı uygulamadan kod kopyalanmaz. O uygulamalar yalnız ayrı kurulur ve çağrılır.

| Altyapı | Lisans | Frappe sürümü | Durum | Karar |
|---|---|---|---|---|
| `frappe.flow` (Frappe'nin içinde) | MIT | Yalnız 16.60 ve sonrası | Resmî, beta, çok hızlı değişiyor | **Olduğu gibi kullanılır.** Frappe 16'da ilk kaynak. Frappe 15'te yok. |
| Frappe'nin hazır MCP sunucusu (`/api/v2/mcp`) | MIT | Yalnız 16.53 ve sonrası | Resmî | **Olduğu gibi kullanılır.** Bizden kod istemez. Açık uçlarımızı çağırabilir. |
| `frappe/mcp` paketi | MIT | 15 | Arşivlendi (27 Ekim 2026) | Kullanılmaz. |
| Raven (`frappe/raven`) | AGPL-3.0 | 15.111 ve sonrası, 16 | Etkin, v3.3.0 | Yalnız ayrı kurulur. Kod kopyalanmaz. Raven'in yapay zekâsı Flow'dan ayrıdır. Anahtarını yalnız `Raven Settings` kaydından okur. Yerleşik sağlayıcıları OpenAI ve yerel modeldir. Bu turda bağ kurulmadı. |
| Frappe Assistant Core | AGPL-3.0 | 15 ve 16 | Etkin, v3.4.1 | Yalnız ayrı kurulur. Araç yazmak AGPL kodunu içe aktarmayı ister. Bu yüzden bağ kurulmadı. |
| Huf, Jarvis | AGPL-3.0 | 15 ve sonrası | Etkin, beta | Kullanılmaz. Ağır ve beta. |
| ChangAI | MIT (lisans dosyası eksik doldurulmuş) | 15 ve 16 | Tek sürüm: v0.0.1 | Güvenilmez. Kullanılmaz. |
| NextAI | Ticari olmayan özel lisans | 14 ve 15 | Durgun | Kullanılmaz. Açık kaynak değil. |
| Otto, flow_client, doppio_bot | AGPL ya da MIT | | Durmuş ya da arşivli | Kullanılmaz. |

Sonuç: Frappe 15 ve 16'yı birlikte kapsayan resmî bir yapay zekâ katmanı yoktur. Frappe 15'te kendi ince katmanımız gerekir. Frappe 16'da Flow'a bağlanırız.

Kaynaklar: `github.com/frappe/frappe`, `docs.frappe.io/framework/flow`, `github.com/frappe/raven`, `github.com/buildswithpaul/Frappe_Assistant_Core`, `github.com/tridz-dev/huf`, `github.com/aerele/jarvis`, `github.com/ERPGulf/changai`, `github.com/erpnextai/next_ai`, `github.com/frappe/mcp`, `docs.frappe.io/framework/guides-integration/mcp`.

### 4.2 Flow'un ayrıntıları (Frappe v16.68.0 kaynağından)

Kaynak kod `frappe/frappe` deposunun `v16.68.0` etiketinden okundu. Hiçbir şey çalıştırılmadı.

**`Flow Model` kaydı** (`frappe/flow/doctype/flow_model/flow_model.json`).

- Kaydın adı `title` alanıdır. Alanlar: `title`, `enabled`, `embedding`, `provider`, `model_id`, `context_window`, `api_key` (Password), `base_url`, `extra_params`, `roles`.
- `model_id` değeri `sağlayıcı/model` biçimindedir.
- Modelin kendi `api_key` ve `base_url` değeri sağlayıcınınkinin önüne geçer (`frappe/flow/lib/model.py`, `model_config`, satır 62-83).
- Kendi anahtarı olan model, sağlayıcı kaydı olmadan da çalışır.
- `Flow Provider` kaydının adı sağlayıcının kodudur. Aynı sağlayıcının ikinci kaydı açılamaz.
- Sonuç: Frappe 16'da bir sağlayıcının ek anahtarlarının yeri `Flow Model` kaydıdır.

**Araç kaydı** (`frappe/flow/lib/tool.py`, `frappe/flow/lib/agent.py`).

- İçe aktarma: `from frappe.flow import ToolContext, tool`.
- İşaretin seçenekleri: `name`, `description`, `requires_confirmation`, `confirm_prompt`, `background`, `needs_user`, `display_template`.
- İşlev `*, ctx: ToolContext` girdisini almak zorundadır.
- Kanca `flow_tools` listesidir. Her satır bir araç nesnesinin tam yoludur.
- Araç, oturum sahibinin adıyla çalışır (`frappe/flow/daemon/callback.py`, satır 63).
- Araç varsayılan asistana kendiliğinden takılmaz. Sistem yöneticisi aracı bir `Flow Agent` kaydına ekler.
- **Uyarı:** Flow'un varsayılan kipi "Auto"dur. Bu kipte onay isteyen çağrıyı yardımcı bir model değerlendirir. İnsan onayı garanti değildir.
- İnsan onayı için `needs_user=True` ya da "Ask" kipi gerekir.

**Metin çıkarma** (`frappe/flow/knowledge/extract.py`).

- `extract_file(file_doc, max_ocr_pages=None)` bir `File` kaydı alır ve tek bir metin döner.
- İşlev dosyanın tamamını belleğe alır. Sayfa numarası vermez. Parçalama harf sayısıyla yapılır (1000 harf, 200 harf bindirme).
- Paralel çalışma ve anahtarlara dağıtım yoktur.
- Okunan türler: pdf, xlsx, docx, html, metin ve görsel. Görselde yazı tanıma vardır.

**Çalışma koşulu.**

- Flow ayrı bir süreç ister: `bench flow-server serve`. Süreç `frappe-flow` paketinden gelir ve Python 3.14 ister.
- Flow iki zamanlanmış iş ekler: her 5 dakikada `dispatch_scheduled` ve günde bir `sync_due_sources`. Bunlar Frappe'nin kendi işleridir.
- Frappe'nin `flow_harness` paketi 16.62 ile 16.68 arasında temelden değişti. Bu uygulama o paketi içe aktarmaz.
- `grove` sağlayıcısı Frappe Cloud'un geçididir. Üçüncü taraf kod için açık bir arayüzü yoktur.

### 4.3 Belge ve istek sınırları

| Sınır | Anthropic Messages | OpenAI Responses | Gemini Interactions |
|---|---|---|---|
| İstek gövdesi | 128 MB | 512 MB | 100 MB |
| Bir istekte PDF sayfası | 600 | Belgede sayı yok | 1000 |
| PDF boyutu | İstek sınırı kadar | 50 MB | 50 MB |
| Bir istekte görsel | 600 | 1500 | 3600 |
| Dosya yükleme ucu | 500 MB | 512 MB | 2 GB, 48 saat sonra silinir |
| Bağlam penceresi | 1 milyon belirteç | 1,05 milyon belirteç | 1,05 milyon belirteç |
| Önbelleğin en küçük ön eki | 512 belirteç | 1024 belirteç | 4096 belirteç |
| Bir belirteç | Yaklaşık 2,5 harf | Yaklaşık 4 harf | Yaklaşık 4 harf |
| Fiyat basamağı | Haiku 5.5: 100.000 belirteçten sonra 5 kat | 272.000 belirteçten sonra 2 kat | Belgede yok |

- Üç sağlayıcı da taranmış PDF sayfasını görsel olarak okur. Anthropic'te bir sayfa 1500 ile 3000 belirteç arasındadır.
- Sınırlar kodda veridir: `cekirdek/saglayicilar.py`, `SINIRLAR`.
- 500 MB'lık bir belge hiçbir sağlayıcıya tek istekte sığmaz. Bu yüzden belge parçalanır.
- Parça en çok 50.000 belirteçtir. Böylece parça hiçbir sağlayıcıda pahalı basamağa girmez.

Kaynak sayfalar. Anthropic: `build-with-claude/pdf-support`, `build-with-claude/vision`, `api/overview`, `build-with-claude/files`, `about-claude/pricing`. OpenAI: `docs/guides/file-inputs`, `docs/guides/images-vision`, `docs/models`. Gemini: `document-processing`, `file-input-methods`, `files`.

### 4.4 İstem önbelleği

| Sağlayıcı | Nasıl açılır? | Yazma | Okuma |
|---|---|---|---|
| Anthropic | İstek gövdesine `cache_control: {"type": "ephemeral"}` yazılır. Ön ekin sırası: araçlar, sistem metni, mesajlar. | 1,25 kat | 0,1 kat (Opus ve Sonnet 5.6'da 0,05 kat) |
| OpenAI | Kendiliğinden. Ön ek birebir aynı olmalı. GPT-6.2 ve sonrası `instructions` alanını önbelleğe almaz. | 1,25 kat | 0,1 kat |
| Gemini | Kendiliğinden. Gemini 4'te açık önbellek nesnesi yok. | Bugün ücretsiz. 12 Ocak 2027'den sonra 1,25 kat. | Yüzde 95 indirim |

Kodda yapılanlar:

- Anthropic isteği otomatik önbellek işaretini taşır.
- OpenAI isteğinde sistem metni ilk `developer` mesajıdır. Böylece sistem metni önbelleğin ön ekine girer.
- Sabit kısım (kurallar, araçlar, görev) başta, değişen kısım (kayıt, belge parçası) sondadır.

Kaynak sayfalar: Anthropic `build-with-claude/prompt-caching`, OpenAI `docs/guides/prompt-caching`, Gemini `caching`.

### 4.5 Toplu işleme (batch) değerlendirmesi

| Sağlayıcı | Uç | İndirim | Süre | Engel |
|---|---|---|---|---|
| Anthropic | `POST /v1/messages/batches` | Yüzde 50 | Çoğu 1 saatte biter, 24 saatte süresi dolar | Sonuç sonradan çekilir. |
| OpenAI | `POST /v1/batches` | Yüzde 50 | 24 saat | Girdi dosya olarak yüklenir. Bir dosyada tek model olur. |
| Gemini | `batchGenerateContent` | Yüzde 50 | 24 saat hedef | Yalnız eski `generateContent` biçimiyle çalışır. |

Karar: toplu işleme bu turda yazılmadı.

- Kazanç açıktır: harita adımı yarı fiyata iner.
- Engel de açıktır: sonuç saatler sonra gelir ve birinin onu çekmesi gerekir.
- Zamanlanmış iş yasaktır. Sonucu ancak kullanıcı “sürdür” dediğinde ya da çalışan iş çekebilir.
- Toplu işte anahtarlar arası dağıtım ve anında geçiş yoktur. Proje sahibinin asıl isteği odur.
- Toplu işleme sonra eklenebilir: iş deposu ve parça anahtarları hazırdır. Gemini için ikinci bir istek biçimi gerekir.

### 4.6 Doğrulanamayanlar

- Hiçbir gerçek sağlayıcı çağrılmadı.
- Bu uygulamanın Frappe 16 yolu gerçek bir Frappe 16 sitesinde çalıştırılmadı. `Flow Provider` ve `Flow Model` okumaları taklit edilerek denendi.
- `flow_tools` kancasının Frappe 15'te zararsız olduğu bir çıkarımdır. Yerel Frappe 15 sitesinde göç ve testler sorunsuz geçti.
- `needs_user=True` seçeneğinin "Auto-approve" kipinde de durdurduğu doğrulanmadı. Bu yüzden yazan araç oturumun kipine ayrıca bakar.
- OpenAI'de PDF sayfa sınırı ve görsel boyutu belgede sayı olarak yok.
- Gemini'de bağlam uzunluğu hatasının kodu belgede yok.
