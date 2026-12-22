const REPO = "FyLexe123/Battlegrounds-Chess";
const WORKFLOW = "blender-assets.yml";
const API = "https://api.github.com";
const DEFAULT_SCOPE = "blender:read blender:run offline_access";
const ALLOWED_SCOPES = new Set(["blender:read", "blender:run", "offline_access"]);

function json(data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...extra },
  });
}
function rpc(id, result) { return json({ jsonrpc: "2.0", id, result }); }
function rpcError(id, code, message) {
  return json({ jsonrpc: "2.0", id, error: { code, message } }, 400);
}
function safeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
function b64url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}
function fromB64url(value) {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - normalized.length % 4) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, (c) => c.charCodeAt(0));
}
function randomToken(bytes = 32) {
  return b64url(crypto.getRandomValues(new Uint8Array(bytes)));
}
async function sha256(value) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return b64url(new Uint8Array(digest));
}
async function consentReplayKey(secret) {
  const material = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({name:"HKDF",hash:"SHA-256",salt:new TextEncoder().encode("battlegrounds-blender-mcp/oauth-consent-replay/v1"),info:new TextEncoder().encode("redirect-result-encryption")},material,{name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
}
async function sealConsentRedirect(url, sessionId, secret) {
  const iv=crypto.getRandomValues(new Uint8Array(12)), key=await consentReplayKey(secret);
  const cipher=await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:new TextEncoder().encode(sessionId)},key,new TextEncoder().encode(url));
  const out=new Uint8Array(12+cipher.byteLength);out.set(iv);out.set(new Uint8Array(cipher),12);return b64url(out);
}
async function openConsentRedirect(value, sessionId, secret) {
  const data=fromB64url(value);if(data.length<=28)throw new Error("Invalid replay record");
  const key=await consentReplayKey(secret);
  const plain=await crypto.subtle.decrypt({name:"AES-GCM",iv:data.slice(0,12),additionalData:new TextEncoder().encode(sessionId)},key,data.slice(12));
  return new TextDecoder().decode(plain);
}
async function findConsentReplay(env, sessionId, csrfValues, secret) {
  const row=await env.OAUTH_DB.prepare("SELECT redirect_ciphertext,csrf_hash,expires_at FROM oauth_consent_results WHERE session_id=?").bind(sessionId).first();
  if(!row)return null;if(row.expires_at<=Math.floor(Date.now()/1000))return {expired:true};
  const csrfMatches=await Promise.all(csrfValues.map(async value=>safeEqual(await sha256(value),row.csrf_hash)));
  if(!csrfMatches.some(Boolean))return {unavailable:true};
  try{const url=new URL(await openConsentRedirect(row.redirect_ciphertext,sessionId,secret));if(url.protocol!=="https:"||!url.searchParams.has("code")||!url.searchParams.has("state"))throw new Error("Invalid redirect");return {redirectUrl:url.toString()};}catch{return {unavailable:true};}
}
async function consentContinue(request, env) {
  const ticket = new URL(request.url).searchParams.get("ticket") || "";
  if (!/^[A-Za-z0-9_-]{32,128}$/.test(ticket)) {
    return html("<!doctype html><html lang=\"tr\"><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>Bağlantı doğrulanamadı</title><body style=\"font:16px system-ui;background:#0b1020;color:#edf2ff;padding:32px\"><h1>Bağlantı doğrulanamadı</h1><p>ChatGPT üzerinden yeniden bağlanmayı başlat.</p></body></html>", 400);
  }
  const row = await env.OAUTH_DB.prepare("SELECT redirect_ciphertext,expires_at FROM oauth_consent_results WHERE session_id=?").bind(ticket).first();
  if (!row || row.expires_at <= Math.floor(Date.now() / 1000)) {
    oauthDiagnostic("consent_continue_unavailable", { reason: row ? "expired" : "not_found" });
    return html("<!doctype html><html lang=\"tr\"><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>Bağlantı süresi doldu</title><body style=\"font:16px system-ui;background:#0b1020;color:#edf2ff;padding:32px\"><h1>Bağlantı süresi doldu</h1><p>ChatGPT üzerinden yeniden bağlanmayı başlat.</p></body></html>", 410);
  }
  let target;
  try {
    const url = new URL(await openConsentRedirect(row.redirect_ciphertext, ticket, env.MCP_SHARED_SECRET || ""));
    if (url.protocol !== "https:" || url.hostname !== "chatgpt.com" ||
        url.pathname !== "/connector_platform_oauth_redirect" ||
        !url.searchParams.has("code") || !url.searchParams.has("state")) throw new Error("Invalid callback");
    target = url.toString();
  } catch {
    oauthDiagnostic("consent_continue_unavailable", { reason: "invalid_redirect" });
    return html("<!doctype html><html lang=\"tr\"><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>Yönlendirme doğrulanamadı</title><body style=\"font:16px system-ui;background:#0b1020;color:#edf2ff;padding:32px\"><h1>Yönlendirme doğrulanamadı</h1><p>Güvenlik kontrolü nedeniyle geçiş durduruldu. ChatGPT üzerinden yeniden bağlanmayı başlat.</p></body></html>", 500);
  }
  const safeTarget = escapeHtml(target);
  const scriptTarget = JSON.stringify(target).replace(/</g, "\\u003c");
  oauthDiagnostic("consent_continue_ready", { result: "callback_validated" });
  return html("<!doctype html><html lang=\"tr\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><meta name=\"referrer\" content=\"no-referrer\"><meta http-equiv=\"refresh\" content=\"0;url=" + safeTarget + "\"><title>ChatGPT'ye dönülüyor</title><style>:root{color-scheme:dark}body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px;background:#0b1020;color:#edf2ff;font:16px system-ui,sans-serif}.panel{width:min(100%,440px);padding:28px;border:1px solid #34415f;border-radius:20px;background:#151d32;text-align:center}p{color:#b8c4dc;line-height:1.55}a{display:inline-block;margin-top:14px;padding:13px 20px;border-radius:11px;background:#8da6ff;color:#081127;text-decoration:none;font-weight:750}</style></head><body><main class=\"panel\"><h1>ChatGPT'ye dönülüyor…</h1><p>Bağlantı onaylandı. Otomatik geçiş başlamazsa aşağıdaki bağlantıya dokun.</p><a href=\"" + safeTarget + "\">ChatGPT'ye dön</a></main><script>window.setTimeout(()=>window.location.replace(" + scriptTarget + "),80);</script></body></html>");
}

function escapeHtml(value) {
  return String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
function html(body, status = 200) {
  const nonce = randomToken(16);
  const securedBody = body.replace(/<script>/g, '<script nonce="' + nonce + '">');
  return new Response(securedBody, {
    status,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      "referrer-policy": "no-referrer",
      "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-" + nonce + "'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
    },
  });
}

function consentJsonError(error, errorCode, description, status = 400, details = {}) {
  return json({
    error,
    error_code: errorCode,
    error_description: description,
    http_status: status,
    stage: "authorize_consent",
    timestamp: new Date().toISOString(),
    details,
  }, status, { pragma: "no-cache" });
}

function oauthError(error, description, status = 400) {
  return json({ error, error_description: description }, status, { "cache-control": "no-store", pragma: "no-cache" });
}
async function github(env, path, options = {}) {
  const response = await fetch(API + path, {
    ...options,
    headers: {
      accept: "application/vnd.github+json",
      "user-agent": "Battlegrounds-Chess-Blender-Gateway/1.0",
      authorization: "Bearer " + env.GITHUB_TOKEN,
      "x-github-api-version": "2022-11-28",
      "content-type": "application/json",
      ...(options.headers || {}),
    },
  });
  const body = await response.text();
  let data;
  try { data = body ? JSON.parse(body) : {}; } catch { data = { message: body }; }
  if (!response.ok) throw new Error("GitHub API " + response.status + ": " + (data.message || "request failed"));
  return data;
}

const TOOLS = [
  {
    name: "blender_start_job",
    description: "Starts the approved Blender starter-board generation workflow in GitHub Actions. It does not accept arbitrary shell commands or scripts.",
    inputSchema: {
      type: "object",
      properties: {
        task: { type: "string", enum: ["generate_starter_board"], description: "The approved Blender task." },
        request_id: { type: "string", maxLength: 80, description: "Optional label to identify this run." },
      },
      required: ["task"],
      additionalProperties: false,
    },
    securitySchemes: [{ type: "oauth2", scopes: ["blender:run"] }],
  },
  {
    name: "blender_get_recent_jobs",
    description: "Returns the five most recent Blender cloud workflow runs and their status.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    securitySchemes: [{ type: "oauth2", scopes: ["blender:read"] }],
  },
  {
    name: "blender_get_outputs",
    description: "Lists files currently saved in the repository's blender-output folder.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    securitySchemes: [{ type: "oauth2", scopes: ["blender:read"] }],
  },
];

async function callTool(name, args, env) {
  if (name === "blender_start_job") {
    if (args.task !== "generate_starter_board") throw new Error("Unsupported Blender task.");
    const requestId = typeof args.request_id === "string" && args.request_id.trim()
      ? args.request_id.trim().slice(0, 80)
      : crypto.randomUUID();
    await github(env, "/repos/" + REPO + "/actions/workflows/" + WORKFLOW + "/dispatches", {
      method: "POST",
      body: JSON.stringify({
        ref: "main",
        inputs: { task: "generate_starter_board", request_id: requestId },
      }),
    });
    return { content: [{ type: "text", text: "Blender job queued. Request ID: " + requestId + ". Check blender_get_recent_jobs for its status." }] };
  }
  if (name === "blender_get_recent_jobs") {
    const data = await github(env, "/repos/" + REPO + "/actions/workflows/" + WORKFLOW + "/runs?per_page=5");
    const runs = (data.workflow_runs || []).map((run) => ({
      id: run.id, status: run.status, conclusion: run.conclusion,
      created_at: run.created_at, url: run.html_url, commit: run.head_sha,
    }));
    return { content: [{ type: "text", text: JSON.stringify(runs, null, 2) }] };
  }
  if (name === "blender_get_outputs") {
    try {
      const items = await github(env, "/repos/" + REPO + "/contents/blender-output?ref=main");
      const files = (Array.isArray(items) ? items : []).map((item) => ({
        name: item.name, type: item.type, size: item.size, url: item.html_url, download_url: item.download_url,
      }));
      return { content: [{ type: "text", text: JSON.stringify(files, null, 2) }] };
    } catch (error) {
      if (String(error.message).includes("404")) {
        return { content: [{ type: "text", text: "Henüz blender-output klasöründe kayıtlı çıktı yok. Önce blender_start_job çağır." }] };
      }
      throw error;
    }
  }
  throw new Error("Unknown tool: " + name);
}

async function loadChatGPTClient(clientId) {
  let clientUrl;
  try { clientUrl = new URL(clientId); } catch { throw new Error("Unsupported OAuth client."); }
  if (clientUrl.protocol !== "https:" || clientUrl.hostname !== "chatgpt.com" ||
      !/^\/oauth\/(?:[A-Za-z0-9_-]+\/)?client\.json$/.test(clientUrl.pathname) ||
      clientUrl.search || clientUrl.hash) {
    throw new Error("Only the official ChatGPT OAuth client is allowed.");
  }
  const response = await fetch(clientId, { headers: { accept: "application/json" } });
  if (!response.ok) throw new Error("Could not load ChatGPT client metadata.");
  const metadata = await response.json();
  if (metadata.client_id !== clientId || !Array.isArray(metadata.redirect_uris) ||
      !metadata.redirect_uris.length || !Array.isArray(metadata.token_endpoint_auth_methods_supported)) {
    throw new Error("Invalid ChatGPT client metadata.");
  }
  if (metadata.jwks_uri !== "https://chatgpt.com/oauth/jwks.json") {
    throw new Error("Unexpected ChatGPT signing-key location.");
  }
  return metadata;
}

function allowedResource(value, origin) {
  return !value || value === origin;
}
function scopeString(value) {
  const requested = (value || DEFAULT_SCOPE).split(/\s+/).filter(Boolean);
  const unique = [...new Set(requested)];
  if (!unique.length || unique.some((scope) => !ALLOWED_SCOPES.has(scope))) throw new Error("Unsupported OAuth scope.");
  return unique.join(" ");
}
function hasScope(scope, required) {
  return new Set((scope || "").split(/\s+/)).has(required);
}
function oauthDiagnostic(event, details = {}) {
  // Never include session IDs, CSRF values, secrets, OAuth codes, tokens, or raw URLs.
  console.log(JSON.stringify({ component: "oauth", event, ...details }));
}

function authPage(sessionId, csrf, scope, errorText = "") {
  const scopeLabels = scope.split(/\s+/).map((s) => ({
    "blender:read": "Blender işlerinin durumunu ve üretilen dosyaları görüntüleme",
    "blender:run": "Onaylı Blender üretim görevini başlatma",
    "offline_access": "Bağlantının yeniden giriş yapmadan sürdürülmesi",
  }[s] || s));
  const items = scopeLabels.map((label) => "<li>" + escapeHtml(label) + "</li>").join("");
  return html("<!doctype html><html lang=\"tr\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>Battlegrounds Blender bağlantısı</title><style>:root{color-scheme:dark}*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;padding:20px;background:#0b1020;color:#edf2ff;font:16px system-ui,sans-serif}.panel{width:min(100%,480px);padding:26px;border:1px solid #34415f;border-radius:20px;background:#151d32;box-shadow:0 20px 70px #0007}h1{font-size:23px;margin:0 0 8px}p,li{color:#b8c4dc;line-height:1.55}ul{padding-left:22px}label{display:block;margin:20px 0 8px;font-weight:650}input{width:100%;padding:14px;border-radius:11px;border:1px solid #52617f;background:#0b1326;color:white;font:inherit}button{width:100%;margin-top:14px;padding:14px;border:0;border-radius:11px;background:#8da6ff;color:#081127;font-weight:750;font-size:15px}.error{color:#ffb4b4}.note{font-size:13px;color:#92a2c1}</style></head><body><main class=\"panel\"><h1>Battlegrounds Blender</h1><p>ChatGPT, Battlegrounds Chess için aşağıdaki izinleri istiyor:</p><ul>" + items + "</ul>" + (errorText ? "<p class=\"error\">" + escapeHtml(errorText) + "</p>" : "") + "<form method=\"post\" action=\"/authorize/consent?session=" + encodeURIComponent(sessionId) + "&amp;csrf=" + encodeURIComponent(csrf) + "\"><input type=\"hidden\" name=\"session\" value=\"" + escapeHtml(sessionId) + "\"><input type=\"hidden\" name=\"csrf\" value=\"" + escapeHtml(csrf) + "\"><label for=\"secret\">MCP_SHARED_SECRET</label><input id=\"secret\" name=\"secret\" type=\"password\" autocomplete=\"current-password\" required><button type=\"submit\">ChatGPT'ye izin ver</button></form><script>const consentForm=document.querySelector('form');consentForm?.addEventListener('submit',()=>{const b=consentForm.querySelector('button[type=submit]');if(b){b.disabled=true;b.textContent='İşleniyor…';}});</script><p class=\"note\">Gizli anahtar yalnızca bu bağlantı isteğini doğrulamak için kullanılır; sayfada veya tarayıcı depolamasında saklanmaz.</p></main></body></html>");
}

async function authorizeStart(request, env, origin) {
  const url = new URL(request.url);
  const clientId = url.searchParams.get("client_id") || "";
  const redirectUri = url.searchParams.get("redirect_uri") || "";
  const state = url.searchParams.get("state") || "";
  const challenge = url.searchParams.get("code_challenge") || "";
  const method = url.searchParams.get("code_challenge_method") || "";
  const resource = url.searchParams.get("resource") || "";
  if (url.searchParams.get("response_type") !== "code" || !clientId || !redirectUri || !state ||
      !/^[A-Za-z0-9._~-]{43,128}$/.test(challenge) || method !== "S256" || !allowedResource(resource, origin)) {
    return oauthError("invalid_request", "Eksik veya geçersiz OAuth parametresi.");
  }
  let metadata;
  try { metadata = await loadChatGPTClient(clientId); }
  catch (error) { return oauthError("invalid_client", error.message); }
  if (!metadata.redirect_uris.includes(redirectUri)) return oauthError("invalid_request", "Redirect URI izinli değil.");
  const scope = scopeString(url.searchParams.get("scope"));
  const sessionId = randomToken();
  const csrf = randomToken();
  const expiresAt = Math.floor(Date.now() / 1000) + 600;
  // Opportunistically remove short-lived replay records and abandoned login sessions.
  await env.OAUTH_DB.prepare("DELETE FROM oauth_consent_results WHERE expires_at<=?").bind(Math.floor(Date.now() / 1000)).run();
  await env.OAUTH_DB.prepare("DELETE FROM oauth_login_sessions WHERE expires_at<=?").bind(Math.floor(Date.now() / 1000)).run();
  await env.OAUTH_DB.prepare(
    "INSERT INTO oauth_login_sessions (id,client_id,redirect_uri,state,code_challenge,resource,scope,csrf,expires_at) VALUES (?,?,?,?,?,?,?,?,?)"
  ).bind(sessionId, clientId, redirectUri, state, challenge, origin, scope, csrf, expiresAt).run();
  return authPage(sessionId, csrf, scope);
}

async function authorizeConsent(request, env, origin) {
  const form = await request.formData();
  const consentUrl = new URL(request.url);
  const formSessionId = String(form.get("session") || "");
  const querySessionId = String(consentUrl.searchParams.get("session") || "");
  const formCsrf = String(form.get("csrf") || "");
  const queryCsrf = String(consentUrl.searchParams.get("csrf") || "");
  const secret = String(form.get("secret") || "");

  if ((!formSessionId && !querySessionId) || (!formCsrf && !queryCsrf) || !secret) {
    oauthDiagnostic("consent_rejected", {
      reason: "missing_required_fields",
      form_session_present: Boolean(formSessionId),
      query_session_present: Boolean(querySessionId),
      form_csrf_present: Boolean(formCsrf),
      query_csrf_present: Boolean(queryCsrf),
      secret_present: Boolean(secret),
    });
    return consentJsonError("invalid_request", "OAUTH_REQUIRED_FIELDS_MISSING", "Consent formunda gerekli doğrulama alanları eksik.", 400, { form_session_present: Boolean(formSessionId), query_session_present: Boolean(querySessionId), form_csrf_present: Boolean(formCsrf), query_csrf_present: Boolean(queryCsrf), secret_present: Boolean(secret) });
  }

  // Form alanları ve action URL'si farklı taşınırsa iki kaynağı da kontrol et.
  // Yalnızca veritabanındaki CSRF değeriyle eşleşen oturum kabul edilir.
  const sessionCandidates = [];
  if (formSessionId) sessionCandidates.push({ id: formSessionId, source: "form" });
  if (querySessionId && querySessionId !== formSessionId) sessionCandidates.push({ id: querySessionId, source: "query" });
  else if (querySessionId && formSessionId) sessionCandidates[0].source = "form_and_query";
  const csrfValues = [...new Set([formCsrf, queryCsrf].filter(Boolean))];
  const now = Math.floor(Date.now() / 1000);
  const foundSessions = [];

  for (const candidate of sessionCandidates) {
    const row = await env.OAUTH_DB.prepare(
      "SELECT * FROM oauth_login_sessions WHERE id=?"
    ).bind(candidate.id).first();
    if (row) foundSessions.push({ session: row, source: candidate.source });
  }

  const candidateSource = sessionCandidates.length === 0
    ? "none"
    : sessionCandidates.length > 1
      ? "form_and_query"
      : sessionCandidates[0].source;

  if (!foundSessions.length) {
    const replay=sessionCandidates.length===1?await findConsentReplay(env,sessionCandidates[0].id,csrfValues,env.MCP_SHARED_SECRET||""):null;
    if(replay?.redirectUrl){oauthDiagnostic("consent_replayed",{result:"existing_redirect_reused",redirect_status:303});return Response.redirect(new URL("/authorize/continue?ticket="+encodeURIComponent(sessionCandidates[0].id),origin).toString(),303);}
    if(replay?.expired)return consentJsonError("invalid_request","OAUTH_CONSENT_RESULT_EXPIRED","Önceki onay sonucu zaman aşımına uğramış. Bağlantıyı yeniden başlat.",410,{replay_available:false});
    if(replay?.unavailable)return consentJsonError("server_error","OAUTH_CONSENT_REPLAY_UNAVAILABLE","Önceki onay sonucu güvenli biçimde doğrulanamadı. Bağlantıyı yeniden başlat.",503,{replay_available:false});
    const details = {session_found:false,session_expired:null,csrf_match:null,candidate_source:candidateSource,db_lookup_count:sessionCandidates.length,candidate_id_count:sessionCandidates.length};
    oauthDiagnostic("consent_rejected",{reason:"session_not_found",...details});
    return consentJsonError("invalid_request","OAUTH_SESSION_NOT_FOUND","Bu istek için geçerli bir OAuth oturumu bulunamadı.",404,details);
  }

  const unexpiredSessions = foundSessions.filter(({ session }) => session.expires_at > now);
  if (!unexpiredSessions.length) {
    const details = {
      session_found: true,
      session_expired: true,
      csrf_match: null,
      candidate_source: foundSessions.length > 1 ? "multiple" : foundSessions[0].source,
      db_lookup_count: sessionCandidates.length,
      found_count: foundSessions.length,
    };
    oauthDiagnostic("consent_rejected", { reason: "session_expired", ...details });
    return consentJsonError("invalid_request", "OAUTH_SESSION_EXPIRED", "OAuth oturumunun süresi dolmuş.", 410, details);
  }

  const matched = unexpiredSessions.find(({ session }) =>
    csrfValues.some((value) => safeEqual(value, session.csrf))
  );
  if (!matched) {
    const details = {
      session_found: true,
      session_expired: false,
      csrf_match: false,
      candidate_source: unexpiredSessions.length > 1 ? "multiple" : unexpiredSessions[0].source,
      db_lookup_count: sessionCandidates.length,
      found_count: foundSessions.length,
      unexpired_count: unexpiredSessions.length,
      csrf_candidate_count: csrfValues.length,
    };
    oauthDiagnostic("consent_rejected", { reason: "csrf_mismatch", ...details });
    return consentJsonError("invalid_request", "OAUTH_CSRF_MISMATCH", "CSRF doğrulaması eşleşmedi.", 403, details);
  }
  const session = matched.session;

  const sessionId = session.id;
  const csrf = session.csrf;
  if (!safeEqual(secret, env.MCP_SHARED_SECRET || "")) {
    oauthDiagnostic("consent_rejected", { reason: "shared_secret_mismatch" });
    return authPage(sessionId, csrf, session.scope, "Gizli anahtar doğrulanamadı. Tekrar dene.");
  }
  // Store the replayable redirect encrypted before consuming the login session.
  const code=randomToken(32), expiresAt=Math.floor(Date.now()/1000)+120;
  const redirect=new URL(session.redirect_uri);
  redirect.searchParams.set("code",code);redirect.searchParams.set("state",session.state);redirect.searchParams.set("iss",origin);
  const redirectCiphertext=await sealConsentRedirect(redirect.toString(),sessionId,env.MCP_SHARED_SECRET);
  await env.OAUTH_DB.prepare("INSERT INTO oauth_authorization_codes (code_hash,client_id,redirect_uri,code_challenge,resource,scope,expires_at) VALUES (?,?,?,?,?,?,?)")
    .bind(await sha256(code),session.client_id,session.redirect_uri,session.code_challenge,session.resource,session.scope,expiresAt).run();
  await env.OAUTH_DB.prepare("INSERT INTO oauth_consent_results (session_id,redirect_ciphertext,csrf_hash,expires_at) VALUES (?,?,?,?) ON CONFLICT(session_id) DO NOTHING")
    .bind(sessionId,redirectCiphertext,await sha256(session.csrf),expiresAt).run();
  const replay=await findConsentReplay(env,sessionId,[session.csrf],env.MCP_SHARED_SECRET);
  if(!replay?.redirectUrl){oauthDiagnostic("consent_result_unavailable",{result:"safe_replay_failed"});return consentJsonError("server_error","OAUTH_CONSENT_RESULT_UNAVAILABLE","Onay sonucu güvenli biçimde kaydedilemedi. Bağlantıyı yeniden başlat.",503,{replay_available:false});}
  await env.OAUTH_DB.prepare("DELETE FROM oauth_login_sessions WHERE id=?").bind(sessionId).run();
  oauthDiagnostic("consent_approved",{result:"authorization_code_created",redirect_status:303,scope_count:session.scope.split(/\s+/).filter(Boolean).length});
  return Response.redirect(new URL("/authorize/continue?ticket="+encodeURIComponent(sessionId),origin).toString(),303);
}

async function verifyClientAssertion(form, clientId, metadata, origin, env) {
  const assertionType = form.get("client_assertion_type");
  const assertion = form.get("client_assertion");
  if (!assertion) {
    if (!metadata.token_endpoint_auth_methods_supported.includes("none")) throw new Error("Client authentication is required.");
    return true;
  }
  if (assertionType !== "urn:ietf:params:oauth:client-assertion-type:jwt-bearer" ||
      !metadata.token_endpoint_auth_methods_supported.includes("private_key_jwt")) {
    throw new Error("Unsupported client authentication method.");
  }
  const parts = String(assertion).split(".");
  if (parts.length !== 3) throw new Error("Invalid client assertion.");
  let header, claims;
  try {
    header = JSON.parse(new TextDecoder().decode(fromB64url(parts[0])));
    claims = JSON.parse(new TextDecoder().decode(fromB64url(parts[1])));
  } catch { throw new Error("Invalid client assertion."); }
  if (header.alg !== "RS256" || !header.kid || claims.iss !== clientId || claims.sub !== clientId ||
      !(claims.aud === origin + "/token" || (Array.isArray(claims.aud) && claims.aud.includes(origin + "/token"))) ||
      typeof claims.exp !== "number" || claims.exp <= Date.now() / 1000 ||
      claims.exp > Date.now() / 1000 + 300 || typeof claims.iat !== "number" ||
      Math.abs(Date.now() / 1000 - claims.iat) > 300 || typeof claims.jti !== "string" || claims.jti.length < 8) {
    throw new Error("Client assertion claims are invalid.");
  }
  let jwksResponse;
  try { jwksResponse = await fetch(metadata.jwks_uri, { headers: { accept: "application/json" }, redirect: "manual" }); }
  catch (fetchError) {
    const safeName = (value) => typeof value === "string" && /^[A-Za-z][A-Za-z0-9]{0,39}$/.test(value) ? value : "Unknown";
    const wrapped = new Error("JWKS_FETCH_EXCEPTION");
    wrapped.fetchErrorName = safeName(fetchError?.name);
    wrapped.fetchCauseName = safeName(fetchError?.cause?.name);
    throw wrapped;
  }
  if (jwksResponse.status >= 300 && jwksResponse.status < 400) {
    let redirectHost = "Unknown", redirectPath = "Unknown";
    try {
      const location = new URL(jwksResponse.headers.get("location") || "", metadata.jwks_uri);
      redirectHost = location.hostname;
      redirectPath = location.pathname.slice(0, 120);
    } catch {}
    const error = new Error("JWKS_REDIRECT_BLOCKED");
    error.jwksStatus = jwksResponse.status;
    error.redirectHost = redirectHost;
    error.redirectPath = redirectPath;
    throw error;
  }
  if (!jwksResponse.ok) {
    const error = new Error("Could not load ChatGPT signing keys.");
    error.jwksStatus = jwksResponse.status;
    throw error;
  }
  let jwks;
  try { jwks = await jwksResponse.json(); } catch { throw new Error("JWKS_INVALID_JSON"); }
  const jwk = (jwks.keys || []).find((key) => key.kid === header.kid && key.kty === "RSA" && (!key.alg || key.alg === "RS256"));
  if (!jwk) throw new Error("Unknown ChatGPT signing key.");
  let publicKey;
  try { publicKey = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]); }
  catch { throw new Error("JWKS_KEY_IMPORT_FAILED"); }
  let valid;
  try { valid = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", publicKey, fromB64url(parts[2]), new TextEncoder().encode(parts[0] + "." + parts[1])); }
  catch { throw new Error("ASSERTION_SIGNATURE_VERIFY_EXCEPTION"); }
  if (!valid) throw new Error("Client assertion signature is invalid.");
  try {
    await env.OAUTH_DB.prepare("INSERT INTO oauth_client_assertions (jti,client_id,expires_at) VALUES (?,?,?)")
      .bind(claims.jti, clientId, claims.exp).run();
  } catch { throw new Error("ASSERTION_REPLAY_STORE_FAILED"); }
  return true;
}

async function issueTokens(env, clientId, subject, resource, scope) {
  const accessToken = randomToken(32);
  const refreshToken = randomToken(48);
  const now = Math.floor(Date.now() / 1000);
  const accessExpiry = now + 3600;
  const refreshExpiry = now + 30 * 24 * 3600;
  await env.OAUTH_DB.prepare(
    "INSERT INTO oauth_access_tokens (token_hash,client_id,subject,resource,scope,expires_at) VALUES (?,?,?,?,?,?)"
  ).bind(await sha256(accessToken), clientId, subject, resource, scope, accessExpiry).run();
  if (scope.split(/\s+/).includes("offline_access")) {
    await env.OAUTH_DB.prepare(
      "INSERT INTO oauth_refresh_tokens (token_hash,client_id,subject,resource,scope,expires_at) VALUES (?,?,?,?,?,?)"
    ).bind(await sha256(refreshToken), clientId, subject, resource, scope, refreshExpiry).run();
  }
  const response = { access_token: accessToken, token_type: "Bearer", expires_in: 3600, scope };
  if (scope.split(/\s+/).includes("offline_access")) response.refresh_token = refreshToken;
  return json(response, 200, { pragma: "no-cache" });
}

async function tokenEndpoint(request, env, origin) {
  const form = await request.formData();
  const grantType = String(form.get("grant_type") || "");
  let clientId = String(form.get("client_id") || "");
  const assertion = String(form.get("client_assertion") || "");
  if (!clientId && assertion) {
    try { clientId = JSON.parse(new TextDecoder().decode(fromB64url(assertion.split(".")[1]))).iss || ""; } catch {}
  }
  if (!clientId) {
    oauthDiagnostic("token_rejected", { stage: "client_identification", reason: "client_id_missing", grant_type: grantType || "missing", assertion_present: Boolean(assertion) });
    return oauthError("invalid_client", "client_id gerekli.", 401);
  }
  let metadata;
  try {
    metadata = await loadChatGPTClient(clientId);
  } catch (error) {
    const message = String(error?.message || "");
    const reason = message.includes("Unsupported OAuth client") ? "unsupported_client"
      : message.includes("Could not load ChatGPT client metadata") ? "metadata_fetch_failed"
      : message.includes("Invalid ChatGPT client metadata") ? "metadata_invalid"
      : message.includes("Unexpected ChatGPT signing-key location") ? "unexpected_jwks_location"
      : "metadata_validation_failed";
    oauthDiagnostic("token_rejected", { stage: "client_metadata", reason, grant_type: grantType || "missing", assertion_present: Boolean(assertion) });
    return oauthError("invalid_client", "ChatGPT client metadata doğrulanamadı.", 401);
  }
  try {
    await verifyClientAssertion(form, clientId, metadata, origin, env);
  } catch (error) {
    const message = String(error?.message || "");
    const reason = message.includes("Client authentication is required") ? "assertion_required"
      : message.includes("Unsupported client authentication method") ? "assertion_method_unsupported"
      : message.includes("Invalid client assertion") ? "assertion_malformed"
      : message.includes("Client assertion claims are invalid") ? "assertion_claims_invalid"
      : message.includes("Could not load ChatGPT signing keys") ? "jwks_fetch_failed"
      : message.includes("Unknown ChatGPT signing key") ? "signing_key_unknown"
      : message.includes("Client assertion signature is invalid") ? "signature_invalid"
      : message.includes("already been used") ? "assertion_replayed"
      : message === "JWKS_FETCH_EXCEPTION" ? "jwks_fetch_exception"
      : message === "JWKS_REDIRECT_BLOCKED" ? "jwks_redirect_blocked"
      : message === "JWKS_INVALID_JSON" ? "jwks_invalid_json"
      : message === "JWKS_KEY_IMPORT_FAILED" ? "jwks_key_import_failed"
      : message === "ASSERTION_SIGNATURE_VERIFY_EXCEPTION" ? "signature_verify_exception"
      : message === "ASSERTION_REPLAY_STORE_FAILED" ? "assertion_replay_store_failed"
      : "assertion_validation_failed";
    oauthDiagnostic("token_rejected", { stage: "client_assertion", reason, grant_type: grantType || "missing", assertion_present: Boolean(assertion), assertion_type_present: Boolean(form.get("client_assertion_type")), ...(["jwks_fetch_exception","jwks_redirect_blocked","jwks_fetch_failed"].includes(reason) ? { fetch_error_name: error?.fetchErrorName || "Unknown", fetch_cause_name: error?.fetchCauseName || "Unknown", jwks_status: error?.jwksStatus || null, redirect_host: error?.redirectHost || null, redirect_path: error?.redirectPath || null, redirect_mode: "manual" } : {}) });
    return oauthError("invalid_client", "ChatGPT istemci doğrulaması başarısız.", 401);
  }
  const resource = String(form.get("resource") || "");
  if (!allowedResource(resource, origin) || resource !== origin) return oauthError("invalid_target", "Resource eşleşmiyor.");
  const now = Math.floor(Date.now() / 1000);

  if (grantType === "authorization_code") {
    const code = String(form.get("code") || "");
    const redirectUri = String(form.get("redirect_uri") || "");
    const verifier = String(form.get("code_verifier") || "");
    if (!code || !redirectUri || !/^[A-Za-z0-9._~-]{43,128}$/.test(verifier)) return oauthError("invalid_request", "Authorization code veya PKCE verifier eksik.");
    const row = await env.OAUTH_DB.prepare("DELETE FROM oauth_authorization_codes WHERE code_hash=? RETURNING *")
      .bind(await sha256(code)).first();
    if (!row || row.expires_at <= now || row.client_id !== clientId || row.redirect_uri !== redirectUri || row.resource !== resource) {
      return oauthError("invalid_grant", "Authorization code geçersiz veya süresi dolmuş.");
    }
    const expected = await sha256(verifier);
    if (!safeEqual(expected, row.code_challenge)) return oauthError("invalid_grant", "PKCE doğrulaması başarısız.");
    return issueTokens(env, clientId, "battlegrounds-owner", resource, row.scope);
  }

  if (grantType === "refresh_token") {
    const refreshToken = String(form.get("refresh_token") || "");
    if (!refreshToken) return oauthError("invalid_request", "Refresh token gerekli.");
    const row = await env.OAUTH_DB.prepare("DELETE FROM oauth_refresh_tokens WHERE token_hash=? RETURNING *")
      .bind(await sha256(refreshToken)).first();
    if (!row || row.expires_at <= now || row.client_id !== clientId || row.resource !== resource) {
      return oauthError("invalid_grant", "Refresh token geçersiz veya süresi dolmuş.");
    }
    return issueTokens(env, clientId, row.subject, row.resource, row.scope);
  }
  return oauthError("unsupported_grant_type", "Grant type desteklenmiyor.");
}

async function authenticateBearer(token, env, origin) {
  if (safeEqual(token, env.MCP_SHARED_SECRET || "")) return { subject: "legacy-owner", scope: DEFAULT_SCOPE, legacy: true };
  const tokenHash = await sha256(token);
  const row = await env.OAUTH_DB.prepare(
    "SELECT subject,resource,scope,expires_at FROM oauth_access_tokens WHERE token_hash=? AND expires_at>?"
  ).bind(tokenHash, Math.floor(Date.now() / 1000)).first();
  if (!row || row.resource !== origin) return null;
  return row;
}

const TEST_PAGE = "<!doctype html><html lang=\"tr\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>Battlegrounds MCP Test</title><style>:root{color-scheme:dark}*{box-sizing:border-box}body{margin:0;background:#0b1020;color:#e8edff;font:16px system-ui,sans-serif;min-height:100vh;display:grid;place-items:center;padding:20px}main{width:min(100%,560px);background:#151d32;border:1px solid #33415f;border-radius:18px;padding:22px;box-shadow:0 18px 60px #0006}h1{font-size:22px;margin:0 0 8px}p{color:#aab7d3;line-height:1.5}label{display:block;margin:18px 0 8px;font-weight:600}input{width:100%;padding:13px;border-radius:10px;border:1px solid #465777;background:#0b1326;color:white;font:inherit}.actions{display:flex;gap:9px;flex-wrap:wrap;margin-top:14px}button{border:0;border-radius:10px;padding:12px 15px;background:#6d8cff;color:#081127;font-weight:700;font-size:14px}button:disabled{opacity:.5}pre{white-space:pre-wrap;overflow-wrap:anywhere;background:#080e1d;padding:14px;border-radius:10px;min-height:90px;color:#c9d7ff}small{color:#91a0bf}</style></head><body><main><h1>Battlegrounds Chess · MCP Test</h1><p>Bu sayfa yalnızca initialize, ping ve araç listesini test eder. Blender işi başlatmaz. Secret tarayıcıda geçici kullanılır; kaydedilmez.</p><label for=\"secret\">MCP_SHARED_SECRET</label><input id=\"secret\" type=\"password\" autocomplete=\"off\" placeholder=\"Secret değerini buraya gir\"><div class=\"actions\"><button data-method=\"initialize\">Initialize</button><button data-method=\"ping\">Ping</button><button data-method=\"tools/list\">Araçları listele</button></div><h3 id=\"status\">Hazır</h3><pre id=\"output\">Henüz test yapılmadı.</pre><small>İşlem bitince secret alanını temizleyebilirsin. Bu sayfayı yalnızca kendi Worker adresinde kullan.</small></main><script>const secret=document.getElementById('secret'),out=document.getElementById('output'),status=document.getElementById('status');let id=0;document.querySelectorAll('button[data-method]').forEach(btn=>btn.addEventListener('click',async()=>{const key=secret.value;if(!key){status.textContent='Secret gerekli';return}const method=btn.dataset.method;const body={jsonrpc:'2.0',id:++id,method};if(method==='initialize')body.params={protocolVersion:'2025-03-26',capabilities:{},clientInfo:{name:'battlegrounds-mcp-test',version:'1.0.0'}};document.querySelectorAll('button').forEach(b=>b.disabled=true);status.textContent='İstek gönderiliyor…';out.textContent='';try{const res=await fetch('/mcp',{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+key},body:JSON.stringify(body)});const text=await res.text();let data;try{data=JSON.parse(text)}catch{data=text}status.textContent='HTTP '+res.status+(res.ok?' · Başarılı':' · Hata');out.textContent=typeof data==='string'?data:JSON.stringify(data,null,2)}catch(e){status.textContent='Bağlantı hatası';out.textContent=String(e)}finally{document.querySelectorAll('button').forEach(b=>b.disabled=false)}}));</script></body></html>";

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = url.origin;

    if (url.pathname === "/" && request.method === "GET") return html(TEST_PAGE);
    if (url.pathname === "/health" && request.method === "GET") {
      return json({ ok: true, service: "battlegrounds-blender-mcp", oauth: true });
    }
    if (url.pathname === "/.well-known/oauth-protected-resource" && request.method === "GET") {
      return json({
        resource: origin,
        authorization_servers: [origin],
        scopes_supported: ["blender:read", "blender:run", "offline_access"],
      });
    }
    if (url.pathname === "/.well-known/oauth-authorization-server" && request.method === "GET") {
      return json({
        issuer: origin,
        authorization_response_iss_parameter_supported: true,
        authorization_endpoint: origin + "/authorize",
        token_endpoint: origin + "/token",
        response_types_supported: ["code"],
        grant_types_supported: ["authorization_code", "refresh_token"],
        token_endpoint_auth_methods_supported: ["none", "private_key_jwt"],
        client_id_metadata_document_supported: true,
        code_challenge_methods_supported: ["S256"],
        scopes_supported: ["blender:read", "blender:run", "offline_access"],
      });
    }
    if (url.pathname === "/authorize" && request.method === "GET") {
      if (!env.OAUTH_DB || !env.MCP_SHARED_SECRET) return oauthError("server_error", "OAuth storage or login secret is not configured.", 503);
      try { return await authorizeStart(request, env, origin); }
      catch { return oauthError("server_error", "OAuth authorization could not be started.", 500); }
    }
    if (url.pathname === "/authorize/continue" && request.method === "GET") {
      if (!env.OAUTH_DB || !env.MCP_SHARED_SECRET) return oauthError("server_error", "OAuth storage or login secret is not configured.", 503);
      try { return await consentContinue(request, env); }
      catch (error) {
        oauthDiagnostic("consent_continue_failed", { error_type: error?.name || "unknown" });
        return html("<!doctype html><html lang=\"tr\"><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>Bağlantı hatası</title><body style=\"font:16px system-ui;background:#0b1020;color:#edf2ff;padding:32px\"><h1>Yönlendirme tamamlanamadı</h1><p>ChatGPT üzerinden yeniden bağlanmayı başlat.</p></body></html>", 500);
      }
    }
    if (url.pathname === "/authorize/consent" && request.method === "POST") {
      if (!env.OAUTH_DB || !env.MCP_SHARED_SECRET) return consentJsonError("server_error", "OAUTH_CONFIGURATION_MISSING", "OAuth depolama veya sunucu yapılandırması eksik.", 503);
      try { return await authorizeConsent(request, env, origin); }
      catch (error) {
        oauthDiagnostic("consent_failed", {
          reason: "unhandled_error",
          error_type: error?.name || "unknown",
        });
        return consentJsonError("server_error", "OAUTH_CONSENT_INTERNAL_ERROR", "Yetkilendirme sırasında beklenmeyen bir sunucu hatası oluştu.", 500, { error_type: error?.name || "unknown" });
      }
    }
    if (url.pathname === "/token" && request.method === "POST") {
      if (!env.OAUTH_DB) return oauthError("server_error", "OAuth storage is not configured.", 503);
      try { return await tokenEndpoint(request, env, origin); }
      catch { return oauthError("server_error", "Token exchange failed.", 500); }
    }

    if (url.pathname !== "/mcp") return json({ error: "Not found" }, 404);
    if (request.method !== "POST") return new Response("Method not allowed", { status: 405 });
    if (!env.MCP_SHARED_SECRET || !env.GITHUB_TOKEN || !env.OAUTH_DB) {
      return json({ error: "Server configuration is incomplete." }, 503);
    }

    const auth = request.headers.get("authorization") || "";
    const supplied = auth.startsWith("Bearer ") ? auth.slice(7) : "";
    let identity = null;
    try { if (supplied) identity = await authenticateBearer(supplied, env, origin); }
    catch { return json({ error: "Authentication service unavailable." }, 503); }
    if (!identity) {
      return json({ error: "Unauthorized" }, 401, {
        "www-authenticate": 'Bearer resource_metadata="' + origin + '/.well-known/oauth-protected-resource"',
      });
    }

    let message;
    try {
      const length = Number(request.headers.get("content-length") || 0);
      if (length > 65536) return json({ error: "Request too large" }, 413);
      message = await request.json();
    } catch { return json({ error: "Invalid JSON body" }, 400); }

    if (!message || message.jsonrpc !== "2.0" || typeof message.method !== "string") {
      return rpcError(message?.id ?? null, -32600, "Invalid JSON-RPC request");
    }
    if (message.method === "notifications/initialized" || message.method === "notifications/cancelled") {
      return new Response(null, { status: 202 });
    }
    if (message.method === "initialize") {
      return rpc(message.id, {
        protocolVersion: message.params?.protocolVersion || "2025-03-26",
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "battlegrounds-blender-mcp", version: "0.2.0" },
        instructions: "This server queues a fixed Blender task on GitHub Actions. It never executes arbitrary user-supplied code.",
      });
    }
    if (message.method === "ping") return rpc(message.id, {});
    if (message.method === "tools/list") return rpc(message.id, { tools: TOOLS });
    if (message.method === "tools/call") {
      const name = message.params?.name;
      const requiredScope = name === "blender_start_job" ? "blender:run" : "blender:read";
      if (!hasScope(identity.scope, requiredScope)) {
        return rpc(message.id, { content: [{ type: "text", text: "Bu işlem için gerekli OAuth izni verilmemiş." }], isError: true });
      }
      const args = message.params?.arguments || {};
      try {
        const result = await callTool(name, args, env);
        return rpc(message.id, result);
      } catch (error) {
        return rpc(message.id, { content: [{ type: "text", text: error.message || "Tool failed." }], isError: true });
      }
    }
    if (message.id === undefined) return new Response(null, { status: 202 });
    return rpcError(message.id, -32601, "Method not found");
  },
};