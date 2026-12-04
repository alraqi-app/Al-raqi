function handleWazifaCompletionSyncV45(data) {
  var records = Array.isArray(data && data.records) ? data.records : [];
  return updateDriveJsonAtomicV45(V140_MAHFOOZAT_FOLDER_ID, "wazifa_completions.json", { bySyncId: {} }, function(db) {
    db.bySyncId = db.bySyncId || {};
    for (var i = 0; i < records.length; i++) {
      var rec = records[i];
      if (rec && rec.syncId) db.bySyncId[rec.syncId] = rec;
    }
    return db;
  });
}

// ============================================================================
// AL-RAQI v45.0 SECURITY CORE & ATOMIC DRIVE ENGINE
// ============================================================================
var V45_OWNER_EMAILS = ["afzaltahir2020@gmail.com"];
var V45_ALLOWED_BACKUP_EMAILS = ["afzaltahir2020@gmail.com", "afzaltahir2026@gmail.com"];
var V45_SESSION_TTL_MS = {
  OWNER: 12 * 60 * 60 * 1000,
  DEPUTY: 12 * 60 * 60 * 1000,
  PRACTITIONER: 7 * 24 * 60 * 60 * 1000,
  PATIENT: 30 * 24 * 60 * 60 * 1000
};

function initializeSecuritySecretsV45(initialAdminPinPlain) {
  var props = PropertiesService.getScriptProperties();
  if (!props.getProperty("AR_HMAC_SECRET_V45")) {
    var rnd = Utilities.getUuid() + "_" + Utilities.getUuid() + "_" + new Date().getTime();
    var secretBytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, rnd, Utilities.Charset.UTF_8);
    props.setProperty("AR_HMAC_SECRET_V45", bytesToHexV45(secretBytes));
  }
  if (!props.getProperty("AR_AUTH_MODE_V45")) {
    props.setProperty("AR_AUTH_MODE_V45", "AUDIT");
  }
  if (initialAdminPinPlain && String(initialAdminPinPlain).trim().length >= 6) {
    props.setProperty("AL_RAQI_ADMIN_PIN_V45", hashPasswordSaltedV45(String(initialAdminPinPlain).trim()));
  }
  return {
    ok: true,
    hasSecret: !!props.getProperty("AR_HMAC_SECRET_V45"),
    hasAdminPinV45: !!props.getProperty("AL_RAQI_ADMIN_PIN_V45"),
    authMode: props.getProperty("AR_AUTH_MODE_V45")
  };
}

function setAuthEnforcementModeV45(mode) {
  var m = String(mode || "").toUpperCase();
  if (m !== "AUDIT" && m !== "STRICT") throw new Error("Mode must be AUDIT or STRICT");
  PropertiesService.getScriptProperties().setProperty("AR_AUTH_MODE_V45", m);
  return { ok: true, authMode: m };
}

function bytesToHexV45(bytes) {
  var out = [];
  for (var i = 0; i < bytes.length; i++) {
    var v = (bytes[i] < 0) ? (bytes[i] + 256) : bytes[i];
    out.push((v < 16 ? "0" : "") + v.toString(16));
  }
  return out.join("");
}

function timingSafeEqualV45(a, b) {
  var sa = String(a || ""), sb = String(b || "");
  var len = Math.max(sa.length, sb.length), diff = sa.length ^ sb.length;
  for (var i = 0; i < len; i++) diff |= (sa.charCodeAt(i) || 0) ^ (sb.charCodeAt(i) || 0);
  return diff === 0;
}

function hashPasswordSaltedV45(plainText, existingSaltHex, iterations) {
  var salt = existingSaltHex || bytesToHexV45(
    Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, Utilities.getUuid() + ":" + Math.random(), Utilities.Charset.UTF_8)
  ).slice(0, 32);
  var iters = iterations || 2500;
  var acc = salt + ":" + String(plainText || "");
  for (var i = 0; i < iters; i++) {
    acc = bytesToHexV45(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, acc + ":" + salt, Utilities.Charset.UTF_8));
  }
  return "S256$" + salt + "$" + iters + "$" + acc;
}

function legacySha256HexV45(plainText) {
  return bytesToHexV45(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(plainText || ""), Utilities.Charset.UTF_8));
}

function verifyPasswordWithMigrationV45(inputPlain, storedValue) {
  var st = String(storedValue || "").trim(), inp = String(inputPlain || "");
  if (!st || !inp) return { valid: false, needsUpgrade: false, wasPlaintext: false };
  if (st.indexOf("S256$") === 0) {
    var parts = st.split("$");
    if (parts.length !== 4) return { valid: false, needsUpgrade: false, wasPlaintext: false };
    var recomputed = hashPasswordSaltedV45(inp, parts[1], Number(parts[2]) || 2500);
    return { valid: timingSafeEqualV45(recomputed, st), needsUpgrade: false, wasPlaintext: false };
  }
  if (st.indexOf("SHA256:") === 0) {
    var savedHex = st.slice(7).trim().toLowerCase(), inpHex = legacySha256HexV45(inp).toLowerCase();
    var matchLegacy = timingSafeEqualV45(inpHex, savedHex) || timingSafeEqualV45(inp.toLowerCase(), savedHex);
    return { valid: matchLegacy, needsUpgrade: matchLegacy, wasPlaintext: false };
  }
  var matchPlain = timingSafeEqualV45(inp, st);
  return { valid: matchPlain, needsUpgrade: matchPlain, wasPlaintext: matchPlain };
}

function migrateLegacyPasswordsV45(dryRun) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) throw new Error("Lock busy, try again");
  try {
    var ss = SpreadsheetApp.openById("1ovKy0e9ew7M0Q18L7PuCxcJYLgSWqEjX6S3s5FW5Dts");
    var sh = ss.getSheetByName("Users");
    if (!sh) return { ok: false, error: "Users sheet not found" };
    var rows = sh.getDataRange().getValues();
    var migrated = [];
    for (var r = 1; r < rows.length; r++) {
      var uname = String(rows[r][0] || "").trim(), pwd = String(rows[r][1] || "").trim();
      if (!uname || !pwd || pwd.indexOf("S256$") === 0 || pwd.indexOf("SHA256:") === 0) continue;
      migrated.push(uname);
      if (!dryRun) sh.getRange(r + 1, 2).setValue(hashPasswordSaltedV45(pwd));
    }
    return { ok: true, dryRun: !!dryRun, count: migrated.length, users: migrated };
  } finally {
    lock.releaseLock();
  }
}

function checkRateLimitV45(bucketKey, maxAttempts, windowSeconds) {
  try {
    var cache = CacheService.getScriptCache();
    var key = "AR_RL_" + legacySha256HexV45(bucketKey).slice(0, 32);
    var cur = Number(cache.get(key) || "0");
    if (cur >= maxAttempts) return { allowed: false, attempts: cur };
    cache.put(key, String(cur + 1), windowSeconds);
    return { allowed: true, attempts: cur + 1 };
  } catch (e) { return { allowed: true, attempts: 0 }; }
}

function clearRateLimitV45(bucketKey) {
  try { CacheService.getScriptCache().remove("AR_RL_" + legacySha256HexV45(bucketKey).slice(0, 32)); } catch (e) {}
}

function getHmacSecretV45() {
  var secret = PropertiesService.getScriptProperties().getProperty("AR_HMAC_SECRET_V45");
  if (!secret) throw new Error("AR_HMAC_SECRET_V45 not initialized. Run initializeSecuritySecretsV45() first.");
  return secret;
}

function signSessionTokenV45(role, subject, extraMeta) {
  var secret = getHmacSecretV45(), now = new Date().getTime();
  var ttl = V45_SESSION_TTL_MS[role] || (12 * 60 * 60 * 1000);
  var payloadObj = {
    r: role, sub: String(subject || "").trim().toLowerCase(),
    iat: now, exp: now + ttl,
    jti: Utilities.getUuid().replace(/-/g, "").slice(0, 16),
    meta: extraMeta || {}
  };
  var payloadB64 = Utilities.base64EncodeWebSafe(JSON.stringify(payloadObj)).replace(/=+$/, "");
  var sigBytes = Utilities.computeHmacSha256Signature(payloadB64, secret, Utilities.Charset.UTF_8);
  var sigB64 = Utilities.base64EncodeWebSafe(sigBytes).replace(/=+$/, "");
  return "ART1." + payloadB64 + "." + sigB64;
}

function verifySessionTokenV45(token) {
  try {
    var tok = String(token || "").trim();
    if (!tok || tok.indexOf("ART1.") !== 0) return { valid: false, reason: "MISSING_OR_BAD_FORMAT" };
    var parts = tok.split(".");
    if (parts.length !== 3) return { valid: false, reason: "MALFORMED" };
    var secret = getHmacSecretV45();
    var expectedSigBytes = Utilities.computeHmacSha256Signature(parts[1], secret, Utilities.Charset.UTF_8);
    var expectedSig = Utilities.base64EncodeWebSafe(expectedSigBytes).replace(/=+$/, "");
    if (!timingSafeEqualV45(parts[2], expectedSig)) return { valid: false, reason: "BAD_SIGNATURE" };
    var jsonStr = Utilities.newBlob(Utilities.base64DecodeWebSafe(parts[1])).getDataAsString("UTF-8");
    var payload = JSON.parse(jsonStr);
    if (!payload || !payload.exp || new Date().getTime() > Number(payload.exp)) return { valid: false, reason: "EXPIRED" };
    if (CacheService.getScriptCache().get("AR_REVOKED_" + payload.jti)) return { valid: false, reason: "REVOKED" };
    return { valid: true, session: payload };
  } catch (e) { return { valid: false, reason: "VERIFY_ERROR" }; }
}

var V45_ACTION_ACL = {
  "admin_assign_patient_v154": [
    "OWNER"
  ],
  "admin_delete_text_override_v33": [
    "OWNER"
  ],
  "admin_fee_ledger_delete_v35": [
    "OWNER"
  ],
  "admin_fee_ledger_list_v35": [
    "OWNER"
  ],
  "admin_fee_ledger_save_v35": [
    "OWNER"
  ],
  "admin_fee_ledger_update_status_v35": [
    "OWNER"
  ],
  "admin_monthly_summary_v39": [
    "OWNER"
  ],
  "admin_reset_devices_v38": [
    "OWNER"
  ],
  "admin_save_content_override_v442": [
    "OWNER"
  ],
  "admin_save_payment_accounts_v36": [
    "OWNER"
  ],
  "admin_save_text_override_v33": [
    "OWNER"
  ],
  "admin_support_msg_v41": [
    "OWNER"
  ],
  "approve_user_notify_v143": [
    "OWNER"
  ],
  "check_register_device_v38": [
    "PUBLIC"
  ],
  "confirm_admin_pin_reset_v140": [
    "PUBLIC"
  ],
  "delete_user_all_rows_v143": [
    "OWNER"
  ],
  "export_full_backup_v147": [
    "OWNER"
  ],
  "get_admin_inbox_v41": [
    "OWNER"
  ],
  "get_admin_payment_accounts_v36": [
    "PUBLIC"
  ],
  "get_admin_pin_hash_v140": [
    "PUBLIC"
  ],
  "get_arabic_azkar_vault_v41": [
    "PUBLIC"
  ],
  "get_content_overrides_v442": [
    "PUBLIC"
  ],
  "get_patient_lite_html_v150": [
    "PUBLIC"
  ],
  "get_patient_thread_v154": [
    "PATIENT",
    "PRACTITIONER",
    "DEPUTY",
    "OWNER"
  ],
  "get_pro_app_html_v43": [
    "PUBLIC"
  ],
  "get_public_kpi_v143": [
    "PUBLIC"
  ],
  "get_text_overrides_v33": [
    "PUBLIC"
  ],
  "log_direct_patient_reg_v38": [
    "PUBLIC"
  ],
  "log_private_dream_v140": [
    "PRACTITIONER",
    "DEPUTY",
    "OWNER"
  ],
  "mahfoozat_add_v140": [
    "DEPUTY",
    "OWNER"
  ],
  "mahfoozat_delete_v140": [
    "OWNER"
  ],
  "mahfoozat_list_v140": [
    "DEPUTY",
    "OWNER"
  ],
  "messenger_list_v145": [
    "PRACTITIONER",
    "DEPUTY",
    "OWNER"
  ],
  "messenger_save_config_v145": [
    "OWNER"
  ],
  "messenger_send_v145": [
    "PRACTITIONER",
    "DEPUTY",
    "OWNER"
  ],
  "moderate_and_log_safety_v41": [
    "PUBLIC"
  ],
  "mualij_add_manual_block_v155": [
    "PRACTITIONER",
    "DEPUTY",
    "OWNER"
  ],
  "mualij_approve_patient_v432": [
    "PRACTITIONER",
    "DEPUTY",
    "OWNER"
  ],
  "mualij_assign_wazaif_v154": [
    "PRACTITIONER",
    "DEPUTY",
    "OWNER"
  ],
  "mualij_decide_appt_v154": [
    "PRACTITIONER",
    "DEPUTY",
    "OWNER"
  ],
  "mualij_delete_manual_block_v155": [
    "PRACTITIONER",
    "DEPUTY",
    "OWNER"
  ],
  "mualij_delete_template_v31": [
    "PRACTITIONER",
    "DEPUTY",
    "OWNER"
  ],
  "mualij_export_my_backup_v37": [
    "PRACTITIONER",
    "DEPUTY",
    "OWNER"
  ],
  "mualij_get_checkins_v39": [
    "PRACTITIONER",
    "DEPUTY",
    "OWNER"
  ],
  "mualij_get_dashboard_kpi_v31": [
    "PRACTITIONER",
    "DEPUTY",
    "OWNER"
  ],
  "mualij_get_diag_fees_v442": [
    "PRACTITIONER",
    "DEPUTY",
    "OWNER"
  ],
  "mualij_get_fee_packages_v34": [
    "PRACTITIONER",
    "DEPUTY",
    "OWNER"
  ],
  "mualij_get_patient_inbox_v154": [
    "PRACTITIONER",
    "DEPUTY",
    "OWNER"
  ],
  "mualij_get_schedule_v154": [
    "PRACTITIONER",
    "DEPUTY",
    "OWNER"
  ],
  "mualij_get_wird_counters_v36": [
    "PRACTITIONER",
    "DEPUTY",
    "OWNER"
  ],
  "mualij_list_appts_v154": [
    "PRACTITIONER",
    "DEPUTY",
    "OWNER"
  ],
  "mualij_list_templates_v31": [
    "PRACTITIONER",
    "DEPUTY",
    "OWNER"
  ],
  "mualij_live_home_feed_v431": [
    "PRACTITIONER",
    "DEPUTY",
    "OWNER"
  ],
  "mualij_live_home_feed_v432": [
    "PRACTITIONER",
    "DEPUTY",
    "OWNER"
  ],
  "mualij_logout_device_v38": [
    "PRACTITIONER",
    "DEPUTY",
    "OWNER"
  ],
  "mualij_my_fee_receipts_v35": [
    "PRACTITIONER",
    "DEPUTY",
    "OWNER"
  ],
  "mualij_restore_my_backup_v37": [
    "PRACTITIONER",
    "DEPUTY",
    "OWNER"
  ],
  "mualij_save_fee_packages_v34": [
    "PRACTITIONER",
    "DEPUTY",
    "OWNER"
  ],
  "mualij_save_schedule_v154": [
    "PRACTITIONER",
    "DEPUTY",
    "OWNER"
  ],
  "mualij_save_template_v31": [
    "PRACTITIONER",
    "DEPUTY",
    "OWNER"
  ],
  "mualij_save_wird_counters_v36": [
    "PRACTITIONER",
    "DEPUTY",
    "OWNER"
  ],
  "mualij_send_reply_v154": [
    "PRACTITIONER",
    "DEPUTY",
    "OWNER"
  ],
  "mualij_submit_fee_receipt_v35": [
    "PRACTITIONER",
    "DEPUTY",
    "OWNER"
  ],
  "ocr_dream_image_v143": [
    "PRACTITIONER",
    "DEPUTY",
    "OWNER"
  ],
  "patient_book_slot_v150": [
    "PATIENT",
    "PRACTITIONER",
    "DEPUTY",
    "OWNER"
  ],
  "patient_check_assigned_mualij_v154": [
    "PATIENT",
    "PRACTITIONER",
    "DEPUTY",
    "OWNER"
  ],
  "patient_check_device_v431": [
    "PUBLIC"
  ],
  "patient_confirm_pwd_reset_v431": [
    "PUBLIC"
  ],
  "patient_delete_my_data_v31": [
    "PATIENT",
    "PRACTITIONER",
    "DEPUTY",
    "OWNER"
  ],
  "patient_get_appts_v154": [
    "PATIENT",
    "PRACTITIONER",
    "DEPUTY",
    "OWNER"
  ],
  "patient_get_assigned_wazaif_v154": [
    "PATIENT",
    "PRACTITIONER",
    "DEPUTY",
    "OWNER"
  ],
  "patient_get_mualij_fee_packages_v34": [
    "PUBLIC"
  ],
  "patient_get_mualij_profile_v150": [
    "PUBLIC"
  ],
  "patient_get_slots_v150": [
    "PATIENT",
    "PRACTITIONER",
    "DEPUTY",
    "OWNER"
  ],
  "patient_list_approved_mualijeen_v154": [
    "PUBLIC"
  ],
  "patient_register_login_v431": [
    "PUBLIC"
  ],
  "patient_request_appt_v154": [
    "PATIENT",
    "PRACTITIONER",
    "DEPUTY",
    "OWNER"
  ],
  "patient_request_otp_v150": [
    "PUBLIC"
  ],
  "patient_request_pwd_reset_v431": [
    "PUBLIC"
  ],
  "patient_request_swap_v150": [
    "PATIENT",
    "PRACTITIONER",
    "DEPUTY",
    "OWNER"
  ],
  "patient_save_checkin_v39": [
    "PATIENT",
    "PRACTITIONER",
    "DEPUTY",
    "OWNER"
  ],
  "patient_send_msg_v154": [
    "PATIENT",
    "PRACTITIONER",
    "DEPUTY",
    "OWNER"
  ],
  "patient_submit_case_v150": [
    "PATIENT",
    "PRACTITIONER",
    "DEPUTY",
    "OWNER"
  ],
  "patient_submit_diag_fee_v442": [
    "PATIENT",
    "PRACTITIONER",
    "DEPUTY",
    "OWNER"
  ],
  "patient_toggle_dnd_v150": [
    "PATIENT",
    "PRACTITIONER",
    "DEPUTY",
    "OWNER"
  ],
  "patient_update_pwd_v431": [
    "PATIENT",
    "PRACTITIONER",
    "DEPUTY",
    "OWNER"
  ],
  "patient_verify_otp_v150": [
    "PUBLIC"
  ],
  "patient_whatsapp_verify_request_v431": [
    "PUBLIC"
  ],
  "practitioner_confirm_pwd_reset_v431": [
    "PUBLIC"
  ],
  "practitioner_request_pwd_reset_v431": [
    "PUBLIC"
  ],
  "practitioner_update_pwd_v431": [
    "PRACTITIONER",
    "DEPUTY",
    "OWNER"
  ],
  "rbac_list_v143": [
    "OWNER"
  ],
  "rbac_owner_decide_v143": [
    "OWNER"
  ],
  "rbac_queue_action_v143": [
    "DEPUTY",
    "OWNER"
  ],
  "rbac_remove_deputy_v143": [
    "OWNER"
  ],
  "rbac_save_deputy_v143": [
    "OWNER"
  ],
  "reply_admin_support_v41": [
    "OWNER"
  ],
  "request_admin_pin_reset_v140": [
    "PUBLIC"
  ],
  "send_full_backup_email_v147": [
    "OWNER"
  ],
  "submit_scholar_feedback_v42": [
    "PRACTITIONER",
    "DEPUTY",
    "OWNER"
  ],
  "tabeer_dream_classical_v44": [
    "PRACTITIONER",
    "DEPUTY",
    "OWNER"
  ],
  "translate_text_live_v29": [
    "PUBLIC"
  ],
  "update_admin_pin_v140": [
    "OWNER"
  ],
  "upload_practitioner_file_v140": [
    "PRACTITIONER",
    "DEPUTY",
    "OWNER"
  ],
  "admin_login_v45": [
    "PUBLIC"
  ],
  "practitioner_login_v45": [
    "PUBLIC"
  ],
  "patient_login_v45": [
    "PUBLIC"
  ],
  "wazifa_completion_sync": [
    "PATIENT",
    "PRACTITIONER",
    "DEPUTY",
    "OWNER"
  ],
  "logout_v45": [
    "PATIENT",
    "PRACTITIONER",
    "DEPUTY",
    "OWNER"
  ]
};

function authorizeRequestV45(action, data) {
  var allowedRoles = V45_ACTION_ACL[action];
  var mode = PropertiesService.getScriptProperties().getProperty("AR_AUTH_MODE_V45") || "AUDIT";
  if (!allowedRoles) {
    if (typeof logMaskedErrorV32 === "function") logMaskedErrorV32("ACL_UNMAPPED:" + action, "Action missing from V45_ACTION_ACL");
    if (mode === "AUDIT") return { ok: true, session: null, auditBypass: true };
    return { ok: false, code: "FORBIDDEN_ACTION", error: "یہ ایکشن غیر مجاز یا بند ہے۔" };
  }
  if (allowedRoles.indexOf("PUBLIC") !== -1) return { ok: true, session: null };
  var token = String((data && (data.authToken || data.sessionToken || data.patientToken)) || "").trim();
  var verified = verifySessionTokenV45(token);
  if (verified.valid && allowedRoles.indexOf(verified.session.r) !== -1) return { ok: true, session: verified.session };
  if (allowedRoles.indexOf("PATIENT") !== -1 && data && data.patientContact && verifyPatientSessionV31(data.patientContact, token)) {
    return { ok: true, session: { r: "PATIENT", sub: String(data.patientContact).trim().toLowerCase() } };
  }
  if (typeof logMaskedErrorV32 === "function") logMaskedErrorV32("AUTH_DENY:" + action, verified.reason || "ROLE_MISMATCH");
  if (mode === "AUDIT") return { ok: true, session: null, auditBypass: true };
  return { ok: false, code: "AUTH_REQUIRED", error: "سیشن کی میعاد ختم ہو گئی ہے یا رسائی غیر مجاز ہے؛ دوبارہ لاگ اِن کریں۔" };
}

function handleAuthActionsV45(action, data) {
  var props = PropertiesService.getScriptProperties();
  if (action === "admin_login_v45") {
    var email = String(data.email || "").trim().toLowerCase(), pinPlain = String(data.pin || "").trim();
    if (!email || !pinPlain) return { ok: false, error: "ای میل اور پن درج کریں۔" };
    var rl = checkRateLimitV45("ADMIN_LOGIN:" + email, 5, 900);
    if (!rl.allowed) return { ok: false, error: "متعدد غلط کوششیں! 15 منٹ بعد دوبارہ کوشش کریں۔" };
    var isOwner = V45_OWNER_EMAILS.indexOf(email) !== -1, deputyObj = null;
    if (!isOwner) {
      var rbac = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V143_RBAC_JSON_NAME, { deputies: [], queue: [] });
      deputyObj = (rbac.deputies || []).filter(function(d) { return String(d.email || "").trim().toLowerCase() === email; })[0] || null;
    }
    if (!isOwner && !deputyObj) return { ok: false, error: "یہ ای میل ایڈمن رسائی کے لیے مجاز نہیں۔" };
    var savedPinV45 = props.getProperty("AL_RAQI_ADMIN_PIN_V45") || "", savedLegacyHash = props.getProperty("AL_RAQI_ADMIN_PIN_HASH") || "", pinOk = false;
    if (savedPinV45) pinOk = verifyPasswordWithMigrationV45(pinPlain, savedPinV45).valid;
    else if (savedLegacyHash && data.legacyPinHash && timingSafeEqualV45(String(data.legacyPinHash), savedLegacyHash)) {
      pinOk = true;
      props.setProperty("AL_RAQI_ADMIN_PIN_V45", hashPasswordSaltedV45(pinPlain));
    }
    if (!pinOk) return { ok: false, error: "ایڈمن پن درست نہیں۔" };
    clearRateLimitV45("ADMIN_LOGIN:" + email);
    var role = isOwner ? "OWNER" : "DEPUTY";
    return { ok: true, authToken: signSessionTokenV45(role, email, { level: isOwner ? "OWNER" : (deputyObj.level || "LIMITED") }), role: role, email: email };
  }
  if (action === "practitioner_login_v45") {
    var uname = String(data.username || "").trim().toLowerCase(), pwd = String(data.password || "");
    if (!uname || !pwd) return { ok: false, error: "یوزر نیم اور پاسورڈ درکار ہیں۔" };
    var rlP = checkRateLimitV45("PRAC_LOGIN:" + uname, 7, 900);
    if (!rlP.allowed) return { ok: false, error: "کئی بار غلط پاسورڈ درج ہوا؛ 15 منٹ بعد کوشش کریں۔" };
    var ss = SpreadsheetApp.openById("1ovKy0e9ew7M0Q18L7PuCxcJYLgSWqEjX6S3s5FW5Dts"), sh = ss.getSheetByName("Users");
    var rows = sh ? sh.getDataRange().getValues() : [];
    for (var i = 1; i < rows.length; i++) {
      var rowUser = String(rows[i][0] || "").trim().toLowerCase(), rowMail = String(rows[i][4] || "").trim().toLowerCase();
      if (rowUser !== uname && rowMail !== uname) continue;
      var status = String(rows[i][5] || "PENDING").trim().toUpperCase();
      if (status !== "ACTIVE" && status !== "TRIAL") return { ok: false, error: "آپ کا اکاؤنٹ ابھی فعال نہیں (حیثیت: " + status + ")۔" };
      var expiryRaw = rows[i][6];
      if (expiryRaw) {
        var expDate = new Date(expiryRaw);
        if (!isNaN(expDate.getTime()) && expDate.getTime() < new Date().getTime()) return { ok: false, error: "آپ کے اکاؤنٹ کی میعاد مکمل ہو چکی ہے۔" };
      }
      var check = verifyPasswordWithMigrationV45(pwd, rows[i][1]);
      if (!check.valid) return { ok: false, error: "یوزر نیم یا پاسورڈ غلط ہے۔" };
      if (check.needsUpgrade) sh.getRange(i + 1, 2).setValue(hashPasswordSaltedV45(pwd));
      clearRateLimitV45("PRAC_LOGIN:" + uname);
      return {
        ok: true, authToken: signSessionTokenV45("PRACTITIONER", rowUser, { fullName: String(rows[i][2] || rowUser) }),
        role: "PRACTITIONER", username: rowUser, fullName: String(rows[i][2] || rowUser), mustChangePassword: !!check.wasPlaintext
      };
    }
    return { ok: false, error: "یوزر نیم یا پاسورڈ غلط ہے۔" };
  }
  if (action === "patient_login_v45") {
    var contact = String(data.patientContact || "").trim().toLowerCase();
    if (!contact || contact.length < 5) return { ok: false, error: "درست رابطہ درج کریں۔" };
    var pTok = signSessionTokenV45("PATIENT", contact, { name: String(data.patientName || "").slice(0, 80) });
    return { ok: true, patientToken: pTok, authToken: pTok };
  }
  if (action === "wazifa_completion_sync") {
    return { ok: true, data: handleWazifaCompletionSyncV45(data) };
  }
  if (action === "logout_v45") {
    if (data._authSession && data._authSession.jti) CacheService.getScriptCache().put("AR_REVOKED_" + data._authSession.jti, "1", 21600);
    return { ok: true };
  }
  return null;
}

// ============================================================================
// ATOMIC DRIVE JSON ENGINE + DEDUP (v45.0)
// ============================================================================
function getCanonicalDriveFileV45(folderId, fileName, createIfMissing, initialObj) {
  var props = PropertiesService.getScriptProperties(), cacheKey = "AR_DRV_FID_" + folderId + "_" + fileName;
  var savedId = props.getProperty(cacheKey);
  if (savedId) {
    try {
      var pinned = DriveApp.getFileById(savedId);
      if (!pinned.isTrashed() && pinned.getName() === fileName) return pinned;
    } catch (e) {}
  }
  var folder = DriveApp.getFolderById(folderId), it = folder.getFilesByName(fileName), matches = [];
  while (it.hasNext()) { var f = it.next(); if (!f.isTrashed()) matches.push(f); }
  if (matches.length > 0) {
    matches.sort(function(a, b) { return b.getLastUpdated().getTime() - a.getLastUpdated().getTime(); });
    props.setProperty(cacheKey, matches[0].getId());
    return matches[0];
  }
  if (createIfMissing) {
    var created = folder.createFile(fileName, JSON.stringify(initialObj || {}, null, 2), MimeType.PLAIN_TEXT);
    props.setProperty(cacheKey, created.getId());
    return created;
  }
  return null;
}

function updateDriveJsonAtomicV45(folderId, fileName, fallbackObj, mutatorFn) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) throw new Error("DRIVE_LOCK_BUSY: " + fileName);
  try {
    var file = getCanonicalDriveFileV45(folderId, fileName, true, fallbackObj), currentObj = fallbackObj;
    try { var raw = file.getBlob().getDataAsString("UTF-8"); if (raw && raw.trim()) currentObj = JSON.parse(raw); } catch (pe) {}
    var updatedObj = mutatorFn(currentObj) || currentObj;
    file.setContent(JSON.stringify(updatedObj, null, 2));
    return updatedObj;
  } finally { lock.releaseLock(); }
}

function runDedupDryRunV45() { return deduplicateMahfoozatDriveFilesV45(true); }
function runDedupExecuteV45() { return deduplicateMahfoozatDriveFilesV45(false); }
function mergeArrayByIdV45(arrays) {
  var seen = {}, merged = [];
  for (var i = 0; i < arrays.length; i++) {
    var arr = Array.isArray(arrays[i]) ? arrays[i] : [];
    for (var j = 0; j < arr.length; j++) {
      var rec = arr[j]; if (!rec) continue;
      var k = (rec.id !== undefined && rec.id !== null) ? ("ID:" + String(rec.id)) : ("RAW:" + JSON.stringify(rec));
      if (!seen[k]) { seen[k] = true; merged.push(rec); }
    }
  }
  return merged;
}
function mergeStringArrayV45(arrays) {
  var seen = {}, out = [];
  for (var i = 0; i < arrays.length; i++) {
    var arr = Array.isArray(arrays[i]) ? arrays[i] : [];
    for (var j = 0; j < arr.length; j++) { var s = String(arr[j] || "").trim(); if (s && !seen[s]) { seen[s] = true; out.push(s); } }
  }
  return out;
}
function deduplicateMahfoozatDriveFilesV45(dryRun) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) throw new Error("Lock busy");
  try {
    var folder = DriveApp.getFolderById(V140_MAHFOOZAT_FOLDER_ID), filesIt = folder.getFiles(), groups = {};
    while (filesIt.hasNext()) {
      var f = filesIt.next();
      if (f.isTrashed()) continue;
      var nm = f.getName();
      if (nm.slice(-5).toLowerCase() !== ".json") continue;
      groups[nm] = groups[nm] || []; groups[nm].push(f);
    }
    var summary = [], archiveFolder = dryRun ? null : folder.createFolder("_DUPLICATES_BACKUP_" + Utilities.formatDate(new Date(), "Asia/Karachi", "yyyy-MM-dd_HHmm"));
    Object.keys(groups).forEach(function(name) {
      var list = groups[name]; if (list.length <= 1) return;
      list.sort(function(a, b) { return b.getLastUpdated().getTime() - a.getLastUpdated().getTime(); });
      var parsedList = [];
      for (var i = 0; i < list.length; i++) { try { parsedList.push(JSON.parse(list[i].getBlob().getDataAsString("UTF-8"))); } catch (e) {} }
      var mergedObj = parsedList[0] ? JSON.parse(JSON.stringify(parsedList[0])) : {};
      if (name === V140_MAHFOOZAT_JSON_NAME || name.indexOf("threads") !== -1) mergedObj.items = mergeArrayByIdV45(parsedList.map(function(o) { return o && o.items; }));
      else if (name === V140_DREAM_ARCHIVE_JSON_NAME) {
        mergedObj.dreams = mergeArrayByIdV45(parsedList.map(function(o) { return o && o.dreams; }));
        mergedObj.vocabulary = mergeStringArrayV45(parsedList.map(function(o) { return o && o.vocabulary; }));
      } else if (name === V143_RBAC_JSON_NAME) {
        mergedObj.deputies = mergeArrayByIdV45(parsedList.map(function(o) { return o && o.deputies; }));
        mergedObj.queue = mergeArrayByIdV45(parsedList.map(function(o) { return o && o.queue; }));
      }
      var canonical = list[0];
      if (!dryRun) {
        canonical.setContent(JSON.stringify(mergedObj, null, 2));
        PropertiesService.getScriptProperties().setProperty("AR_DRV_FID_" + V140_MAHFOOZAT_FOLDER_ID + "_" + name, canonical.getId());
        for (var k = 1; k < list.length; k++) { list[k].setName("DUP_" + k + "_" + list[k].getName()); list[k].moveTo(archiveFolder); }
      }
      summary.push({ fileName: name, duplicateCopiesFound: list.length, canonicalFileId: canonical.getId() });
    });
    return { ok: true, dryRun: !!dryRun, processedGroups: summary };
  } finally { lock.releaseLock(); }
}

// === AL-RAQI v43.7 STANDALONE ENTRYPOINTS ===
function doGet(e) {
  return ContentService
    .createTextOutput(JSON.stringify({ ok: true, service: "Al-Raqi Cloud Backend v45.1", status: "LIVE", ts: new Date().toISOString() }))
    .setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  var actionName = "unknown";
  try {
    var rawBody = (e && e.postData && e.postData.contents) ? String(e.postData.contents) : "{}";
    if (rawBody.length > 8 * 1024 * 1024) {
      return ContentService.createTextOutput(JSON.stringify({ ok: false, error: "Payload too large" })).setMimeType(ContentService.MimeType.JSON);
    }
    var body = JSON.parse(rawBody || "{}");
    actionName = String(body.action || "").trim();
    var auth = authorizeRequestV45(actionName, body);
    if (!auth.ok) {
      return ContentService.createTextOutput(JSON.stringify({ ok: false, code: auth.code, error: auth.error })).setMimeType(ContentService.MimeType.JSON);
    }
    body._authSession = auth.session;
    var mutating = ["mahfoozat_add_v140", "messenger_send_v145", "log_private_dream_v140", "upload_practitioner_file_v140", "rbac_queue_action_v143", "delete_user_all_rows_v143"];
    if (mutating.indexOf(actionName) !== -1 && body.reqId && typeof isDuplicateReqV31 === "function" && isDuplicateReqV31(body.reqId)) {
      return ContentService.createTextOutput(JSON.stringify({ ok: true, deduplicated: true })).setMimeType(ContentService.MimeType.JSON);
    }
    var authRes = handleAuthActionsV45(actionName, body);
    if (authRes) return ContentService.createTextOutput(JSON.stringify(authRes)).setMimeType(ContentService.MimeType.JSON);
    var res = handleAlRaqiV140Actions(body);
    if (!res) res = { ok: false, error: "Action not handled: " + actionName };
    return ContentService.createTextOutput(JSON.stringify(res)).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    if (typeof logMaskedErrorV32 === "function") logMaskedErrorV32(actionName, err);
    return ContentService.createTextOutput(JSON.stringify({ ok: false, error: "سرور پر عارضی خرابی پیش آئی۔" })).setMimeType(ContentService.MimeType.JSON);
  }
}

function callGeminiSmartV438(apiKey, payload) {
  var tried = {};
  var lastErr = "No active model responded";
  function tryModel(mName) {
    if (!mName || tried[mName]) return null;
    tried[mName] = true;
    var mUrl = "https://generativelanguage.googleapis.com/v1beta/models/" + mName + ":generateContent?key=" + encodeURIComponent(apiKey);
    var resp = UrlFetchApp.fetch(mUrl, { method: "post", contentType: "application/json", payload: JSON.stringify(payload), muteHttpExceptions: true });
    var code = resp.getResponseCode();
    var parsed = JSON.parse(resp.getContentText() || "{}");
    if (code === 400 && payload && payload.generationConfig && payload.generationConfig.thinkingConfig) {
      var pNoThink = JSON.parse(JSON.stringify(payload));
      delete pNoThink.generationConfig.thinkingConfig;
      resp = UrlFetchApp.fetch(mUrl, { method: "post", contentType: "application/json", payload: JSON.stringify(pNoThink), muteHttpExceptions: true });
      code = resp.getResponseCode();
      parsed = JSON.parse(resp.getContentText() || "{}");
    }
    if (code >= 200 && code < 300) return { ok: true, parsed: parsed, model: mName };
    lastErr = mName + ": " + ((parsed.error && parsed.error.message) ? parsed.error.message : ("HTTP " + code));
    return null;
  }

  // 1. Try newest recommended Flash aliases first
  var fastList = ["gemini-2.5-flash", "gemini-2.0-flash", "gemini-flash-latest"];
  for (var i = 0; i < fastList.length; i++) {
    var hit = tryModel(fastList[i]);
    if (hit) return hit;
  }

  // 2. Discover ALL live models from /v1beta/models, sort newest-first, skip retired 1.x / 2.0 / 2.5
  var discovered = [];
  try {
    var listResp = UrlFetchApp.fetch("https://generativelanguage.googleapis.com/v1beta/models?key=" + encodeURIComponent(apiKey), { muteHttpExceptions: true });
    var listJson = JSON.parse(listResp.getContentText() || "{}");
    var models = listJson.models || [];
    for (var j = 0; j < models.length; j++) {
      var nm = String(models[j].name || "").replace(/^models\//, "");
      var meth = models[j].supportedGenerationMethods || [];
      if (meth.indexOf("generateContent") === -1) continue;
      if (/embedding|aqa|imagen|veo|tts|audio|robotics|computer-use/i.test(nm)) continue;
      if (/gemini/i.test(nm)) discovered.push(nm);
    }
    // Sort: flash models first, highest version number first (reverse lexicographical works for 3.8 > 3.5 > 3.0 > 2.5)
    discovered.sort(function(a, b) {
      var af = /flash/i.test(a) ? 1 : 0;
      var bf = /flash/i.test(b) ? 1 : 0;
      if (af !== bf) return bf - af;
      return b.localeCompare(a);
    });
    for (var k = 0; k < Math.min(discovered.length, 5); k++) {
      var hit2 = tryModel(discovered[k]);
      if (hit2) return hit2;
    }
  } catch (eAuto) {
    lastErr = lastErr + " | discovery: " + String(eAuto);
  }
  return { ok: false, error: lastErr + (discovered.length ? (" | Live models: " + discovered.slice(0, 6).join(", ")) : "") };
}

// === END v43.7 ENTRYPOINTS ===


// --- v43.4 SMART CHAT & LONG-AUDIO SUMMARY EXTRACTOR (Patient->Mualij & Mualij->Admin) ---
function extractSmartChatSummaryV434(rawText) {
  try {
    var t = String(rawText || "").replace(/\s+/g, " ").trim();
    if (!t || t.length < 40) return "";
    var topics = [];
    var rules = [
      { k: /خواب|تعبیر|سپنا|dream/i, l: "خواب کی تعبیر" },
      { k: /جادو|آسیب|جن|نظر|سحر|بندش|تعویذ/i, l: "روحانی علامات / جادو و آسیب" },
      { k: /نیند|ڈرا|بے چین|گھبراہٹ|ذہنی|ٹینشن|وسوس/i, l: "نیند / ذہنی بے چینی" },
      { k: /وظیفہ|ورد|تسبیح|پڑھنا|تلاوت|دعا/i, l: "وظائف و اوراد" },
      { k: /رزق|کاروبار|نوکری|قرض|مالی|آمدن/i, l: "رزق و کاروبار" },
      { k: /شادی|رشتہ|شوہر|بیوی|گھر|لڑائی|طلاق/i, l: "گھریلو و ازدواجی معاملہ" },
      { k: /فیس|پیکج|اکاؤنٹ|لاگ ان|پاس ورڈ|اپ ڈیٹ|بگ|مسئلہ|ایپ/i, l: "اکاؤنٹ / ایپ / فیس" }
    ];
    rules.forEach(function(r) { if (r.k.test(t)) topics.push(r.l); });

    var sents = t.split(/[۔.!؟?\n]+/).map(function(x) { return x.trim(); }).filter(function(x) { return x.length > 8; });
    var questions = sents.filter(function(s) {
      return /[؟?]|کیا |کیسے |بتائیں|پوچھنا|مشورہ|حل |چاہیے|کرنا ہے/i.test(s);
    }).slice(0, 2);

    var core = sents.slice(0, 2).join("۔ ");
    if (core.length > 210) core = core.slice(0, 207) + "...";

    var parts = [];
    if (topics.length) parts.push("موضوع: " + topics.slice(0, 3).join("، "));
    if (questions.length) parts.push("اہم سوال: " + questions.join(" | ").slice(0, 180));
    if (core) parts.push("لبِ لباب: " + core);
    return parts.join(" — ");
  } catch (e) { return ""; }
}


// --- v32.0 MASKED STRUCTURED ERROR LOGGING (Zero PII / Zero Passwords / Zero Message Text) ---
var V32_MASKED_LOGS_JSON = "al_raqi_v32_masked_error_logs.json";
function logMaskedErrorV32(actionName, errObj) {
  try {
    var lg = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V32_MASKED_LOGS_JSON, { entries: [] });
    lg.entries = Array.isArray(lg.entries) ? lg.entries : [];
    lg.entries.unshift({
      ts: Utilities.formatDate(new Date(), "Asia/Karachi", "yyyy-MM-dd HH:mm:ss"),
      action: String(actionName || "unknown").slice(0, 60),
      errorType: String((errObj && errObj.name) || "Error").slice(0, 40),
      summary: String(errObj || "").replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+/g, "[EMAIL]").replace(/\b\d{6,}\b/g, "[NUM]").slice(0, 140)
    });
    lg.entries = lg.entries.slice(0, 200);
    writeDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V32_MASKED_LOGS_JSON, lg);
  } catch (e) {}
}


// --- v31.0 SECURITY HELPERS: Idempotency Guard + Server-Side Session Tokens ---
var V31_TEMPLATES_JSON = "al_raqi_v31_treatment_templates.json";

function isDuplicateReqV31(reqId) {
  try {
    var rid = String(reqId || "").trim();
    if (!rid || rid.length < 6) return false;
    var cache = CacheService.getScriptCache();
    var k = "AR_IDEMP_" + rid.slice(0, 64);
    if (cache.get(k)) return true;
    cache.put(k, "1", 300);
    return false;
  } catch (e) { return false; }
}

function issuePatientSessionV31(contact) {
  try {
    var c = String(contact || "").trim().toLowerCase();
    var tok = "PTS_" + Utilities.getUuid().replace(/-/g, "");
    var props = PropertiesService.getScriptProperties();
    props.setProperty("PT_SES_" + c, tok);
    return tok;
  } catch (e) {
    return "PT_" + new Date().getTime() + "_" + Math.floor(1000 + Math.random() * 9000);
  }
}

function verifyPatientSessionV31(contact, token) {
  try {
    var c = String(contact || "").trim().toLowerCase(), t = String(token || "").trim();
    if (!c || !t) return false;
    if (t.indexOf("ART1.") === 0) {
      var v = verifySessionTokenV45(t);
      return !!(v.valid && v.session.r === "PATIENT" && v.session.sub === c);
    }
    var saved = PropertiesService.getScriptProperties().getProperty("PT_SES_" + c) || "";
    return saved ? timingSafeEqualV45(saved, t) : false;
  } catch (e) { return false; }
}


function normLangCodeV29(code) {
  var c = String(code || "ur").trim().toLowerCase();
  if (!c) return "ur";
  if (c.indexOf("zh") === 0) return "zh-CN";
  return c.split("-")[0] || "ur";
}

function safeTranslateV29(text, srcLang, tgtLang) {
  try {
    var clean = String(text || "").trim();
    if (!clean) return "";
    var tgt = normLangCodeV29(tgtLang || "ur");
    var src = srcLang ? normLangCodeV29(srcLang) : "";
    if (src && src === tgt) return clean;
    var out = LanguageApp.translate(clean, src, tgt);
    return String(out || clean);
  } catch (e) {
    return String(text || "");
  }
}

// ============================================================================
// الراقی (Al-Raqi v1.47 / Cloud Backend v28.0 (includes Phase-2 Emerald Green Patient Lite App v1.50)) — Complete Drop-In Bottom Module
// ============================================================================
// طریقہ: اپنے Apps Script میں پہلے والا v22.0 والا نیچے کا کوڈ ہٹا کر یہ نیا v23.0 کوڈ پیسٹ کر دیں
// (اوپر doPost والی دونوں لائنیں `var v140Res = handleAlRaqiV140Actions(body);` ویسی ہی رہیں گی!)
// پھر Save (Ctrl+S) -> Deploy -> Manage deployments -> Edit -> New version -> Deploy!
// ============================================================================

const V140_MAHFOOZAT_FOLDER_ID = "14ZLTUh1emuf8hD8ANf1Ih30FSsfXeTrX";     // Al_Raqi_Admin_Mahfoozat
const V140_SUBMISSIONS_FOLDER_ID = "1qlmD4c2A0lYIcpd3CiTP9-8Tm3wCRMzf";   // Al_Raqi_Practitioner_Submissions
const V140_ADMIN_ALERT_EMAIL = "afzaltahir2020@gmail.com";
const V140_MAHFOOZAT_JSON_NAME = "mahfoozat_vault.json";
const V140_DREAM_ARCHIVE_JSON_NAME = "dream_vocabulary_archive.json";
const V143_RBAC_JSON_NAME = "rbac_deputies_and_queue.json";

function jsonOutV140(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function readDriveJsonV140(folderId, fileName, fallbackObj) {
  try {
    var file = getCanonicalDriveFileV45(folderId, fileName, false, fallbackObj);
    if (!file) return fallbackObj;
    return JSON.parse(file.getBlob().getDataAsString("UTF-8"));
  } catch (e) { return fallbackObj; }
}

function writeDriveJsonV140(folderId, fileName, obj) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) throw new Error("DRIVE_LOCK_BUSY: " + fileName);
  try {
    var file = getCanonicalDriveFileV45(folderId, fileName, true, obj);
    file.setContent(JSON.stringify(obj, null, 2));
  } finally { lock.releaseLock(); }
}

function handleAlRaqiV140Actions(data) {
  var action = String((data && data.action) || "").trim();
  if (!action) return null;



  // --- v1.47 NEW: All Backup Export & Cold-Vault Weekly Email (afzaltahir2026@gmail.com) ---
  var VAULT_BACKUP_EMAIL_DEFAULT = "afzaltahir2026@gmail.com";
  function collectFullCloudBackupV147() {
    var ssB = SpreadsheetApp.openById("1ovKy0e9ew7M0Q18L7PuCxcJYLgSWqEjX6S3s5FW5Dts");
    var readSheet = function(name) {
      var sh = ssB.getSheetByName(name);
      return sh ? sh.getDataRange().getValues() : [];
    };
    return {
      exportedAt: new Date().toISOString(),
      usersSheet: readSheet("Users"),
      casesSheet: readSheet("All_Cases"),
      contactMessagesSheet: readSheet("Contact_Messages"),
      mahfoozatVault: readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V140_MAHFOOZAT_JSON_NAME, { items: [] }),
      dreamVocabArchive: readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V140_DREAM_ARCHIVE_JSON_NAME, { dreams: [], vocabulary: [] }),
      rbacConfig: readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V143_RBAC_JSON_NAME, { deputies: [], queue: [] }),
      messengerThreads: readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, "messenger_threads_v145.json", { group: [], support: {} })
    };
  }
  if (action === "export_full_backup_v147") {
    try { return { ok: true, cloudBackup: collectFullCloudBackupV147() }; }
    catch (e) { return { ok: false, error: String(e) }; }
  }
  if (action === "send_full_backup_email_v147") {
    try {
      var toEmail = String(data.vaultEmail || VAULT_BACKUP_EMAIL_DEFAULT).trim();
      var fullObj = collectFullCloudBackupV147();
      var dateTag = Utilities.formatDate(new Date(), "Asia/Karachi", "yyyy-MM-dd");
      var blob = Utilities.newBlob(JSON.stringify(fullObj, null, 2), "application/json", "Al_Raqi_Full_Backup_" + dateTag + ".json");
      MailApp.sendEmail({
        to: toEmail,
        subject: "💾 الراقی — مکمل کلاؤڈ بیک اپ (" + dateTag + ")",
        body: "السلام علیکم،\n\nالراقی سسٹم کا مکمل کلاؤڈ بیک اپ (معالجین، کیسز، محفوظات، خواب و وکیبلری، اور میسنجر) اس ای میل کے ساتھ منسلک ہے۔\nتاریخ: " + dateTag,
        attachments: [blob]
      });
      return { ok: true, sentTo: toEmail };
    } catch (e) { return { ok: false, error: String(e) }; }
  }

  // --- v1.45 NEW: Zero-Bloat In-App Messenger (Drive Storage + Auto-Reply + Config) ---
  var MSG_FILE = "messenger_threads_v145.json";
  var MSG_CFG_FILE = "messenger_config_v145.json";
  if (action === "messenger_list_v145") {
    var store = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, MSG_FILE, { group: [], support: {} });
    var room = String(data.room || "support");
    var tUser = String(data.targetUser || "guest").toLowerCase();
    var list = room === "group" ? (store.group || []) : ((store.support && store.support[tUser]) || []);
    return { ok: true, messages: list.slice(-80) };
  }
  if (action === "messenger_send_v145") {
    var storeS = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, MSG_FILE, { group: [], support: {} });
    var roomS = String(data.room || "support");
    var tUserS = String(data.targetUser || "guest").toLowerCase();
    var msg = data.message || {};
    if (roomS === "group") {
      storeS.group = storeS.group || [];
      storeS.group.push(msg);
      storeS.group = storeS.group.slice(-120);
    } else {
      storeS.support = storeS.support || {};
      storeS.support[tUserS] = storeS.support[tUserS] || [];
      storeS.support[tUserS].push(msg);
      storeS.support[tUserS] = storeS.support[tUserS].slice(-100);
    }
    writeDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, MSG_FILE, storeS);
    return { ok: true };
  }
  if (action === "messenger_save_config_v145") {
    writeDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, MSG_CFG_FILE, data.config || {});
    return { ok: true };
  }

  // --- v1.43 NEW: Live Public KPI Count (Deduplicated) ---
  if (action === "get_public_kpi_v143") {
    try {
      var ss = SpreadsheetApp.openById("1ovKy0e9ew7M0Q18L7PuCxcJYLgSWqEjX6S3s5FW5Dts");
      var uSheet = ss.getSheetByName("Users");
      var rSheet = ss.getSheetByName("All_Cases");
      var rows = uSheet ? uSheet.getDataRange().getValues() : [];
      var seen = {};
      var activeCnt = 0, pendingCnt = 0;
      for (var i = 1; i < rows.length; i++) {
        var u = String(rows[i][0] || "").trim().toLowerCase();
        var st = String(rows[i][5] || "PENDING").trim().toUpperCase();
        if (!u || st === "DELETED") continue;
        if (!seen[u] || st === "ACTIVE") seen[u] = st;
      }
      Object.keys(seen).forEach(function(k) {
        if (seen[k] === "ACTIVE" || seen[k] === "TRIAL") activeCnt++;
        else if (seen[k] === "PENDING") pendingCnt++;
      });
      var pCnt = rSheet ? Math.max(0, rSheet.getLastRow() - 1) : 0;
      return { ok: true, activeUsers: activeCnt, pendingUsers: pendingCnt, patients: pCnt };
    } catch (e) { return { ok: false, error: String(e) }; }
  }

  // --- v1.43 NEW: True Permanent Multi-Row Physical Sheet Delete ---
  if (action === "delete_user_all_rows_v143") {
    try {
      var target = String(data.username || "").trim().toLowerCase();
      if (!target) return { ok: false, error: "Username missing" };
      var ssD = SpreadsheetApp.openById("1ovKy0e9ew7M0Q18L7PuCxcJYLgSWqEjX6S3s5FW5Dts");
      var uSheetD = ssD.getSheetByName("Users");
      var rowsD = uSheetD.getDataRange().getValues();
      var deletedCount = 0;
      for (var r = rowsD.length; r >= 2; r--) {
        if (String(rowsD[r - 1][0] || "").trim().toLowerCase() === target) {
          uSheetD.deleteRow(r);
          deletedCount++;
        }
      }
      return { ok: true, deletedCount: deletedCount };
    } catch (e) { return { ok: false, error: String(e) }; }
  }

  // --- v1.43 NEW: Approve User (All Matching Rows) + Auto Email Notification ---
  if (action === "approve_user_notify_v143") {
    try {
      var uTarget = String(data.username || "").trim().toLowerCase();
      var ssA = SpreadsheetApp.openById("1ovKy0e9ew7M0Q18L7PuCxcJYLgSWqEjX6S3s5FW5Dts");
      var uSheetA = ssA.getSheetByName("Users");
      var rowsA = uSheetA.getDataRange().getValues();
      var matchedGmail = String(data.gmail || "").trim();
      var matchedName = String(data.fullName || data.username || "").trim();
      var keptOne = false;
      for (var r2 = rowsA.length; r2 >= 2; r2--) {
        if (String(rowsA[r2 - 1][0] || "").trim().toLowerCase() === uTarget) {
          if (!keptOne) {
            uSheetA.getRange(r2, 6).setValue("ACTIVE");
            if (!matchedGmail) matchedGmail = String(rowsA[r2 - 1][4] || "").trim();
            keptOne = true;
          } else {
            uSheetA.deleteRow(r2); // Clean duplicate rows automatically!
          }
        }
      }
      if (matchedGmail) {
        MailApp.sendEmail({
          to: matchedGmail,
          subject: "🎉 الراقی — آپ کا معالج اکاؤنٹ منظور (Approve) ہو گیا ہے!",
          body:
            "السلام علیکم " + matchedName + " صاحب،\n\n" +
            "مبارک ہو! ایڈمن کی جانب سے آپ کا الراقی معالج اکاؤنٹ (یوزر نیم: " + data.username + ") منظور (Approve) کر دیا گیا ہے۔\n" +
            "اب آپ ایپ کھول کر لاگ اِن کریں اور تمام سہولیات استعمال کریں:\nhttps://alraqi-app.github.io/Al-raqi/\n\nجزاک الله خیراً"
        });
      }
      return { ok: true };
    } catch (e) { return { ok: false, error: String(e) }; }
  }

  // --- v1.43 NEW: Written Dream Image OCR + Auto-Log to Admin Mahfoozat ---
    // --- v43.6 FLAGSHIP: Point-to-Point Context-Aware Classical Dream Tabeer ---
  if (action === "tabeer_dream_classical_v44") {
    try {
      var dreamTxt = String(data.dreamText || data.dream || "").trim();
      if (!dreamTxt) return { ok: false, error: "خواب کا متن خالی ہے۔" };
      var ctxGender = String(data.gender || "").trim();
      var ctxStatus = String(data.status || "").trim();
      var ctxTime = String(data.dreamTime || "").trim();
      var ctxLine = [ctxGender ? ("جنس: " + ctxGender) : "", ctxStatus ? ("احوال: " + ctxStatus) : "", ctxTime ? ("وقت: " + ctxTime) : ""].filter(Boolean).join(" | ");

      var apiKey = PropertiesService.getScriptProperties().getProperty("GEMINI_API_KEY") || "";
      if (!apiKey) return { ok: false, error: "API key not configured in Script Properties" };
      var url = "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent?key=" + encodeURIComponent(apiKey);
      var promptText =
        "آپ اسلامی علمِ تعبیر الرؤیا (امام محمد بن سیرینؒ، امام عبدالغنی نابلسیؒ اور مستند کلاسیکی کتبِ تعبیر) کے ماہر معبر ہیں۔\n" +
        "نیچے درج سائل کے خواب اور اس کے احوال کو بغور پڑھیں اور عین اسی خواب کے مطابق پوائنٹ ٹو پوائنٹ، گہری، متوازن اور صاف اردو میں تعبیر لکھیں:\n\n" +
        "لازمی اصول:\n" +
        "1. خواب کے ہر خاص واقعے، کردار، رقم/قیمت، قرآنی سورۃ/ربع/آیت، مکالمے اور انجام کو الگ الگ پوائنٹ میں بیان کریں — کوئی غیر متعلقہ یا کتابی رٹا ہرگز نہ لکھیں۔\n" +
        "2. سائل کے احوال (جنس، شادی/طالب علم/کاروبار، خواب کا وقت) کو تعبیر میں ضرور مدنظر رکھیں۔\n" +
        "3. خوف، وہم یا جادو/موت کے قطعی دعوے ہرگز نہ کریں؛ خیر خواہی، اصلاح اور شرعی حکمت کے ساتھ رہنمائی دیں۔\n" +
        "4. جواب ان 4 واضح عنوانات کے تحت مختصر اور جامع دیں:\n" +
        "**۱. خواب کا مرکزی پیغام (خلاصہ):**\n" +
        "**۲. علامات کی پوائنٹ ٹو پوائنٹ تعبیر:** (ہر اہم علامت کی الگ الگ سطر)\n" +
        "**۳. خیر و تنبیہ کا متوازن نتیجہ:**\n" +
        "**۴. عملی و روحانی مشورہ:**\n" +
        "5. کہیں بھی AI، جیمنائی یا کسی سافٹ ویئر کا نام ہرگز نہ لکھیں۔\n\n" +
        (ctxLine ? ("سائل کے احوال: " + ctxLine + "\n") : "") +
        "درج شدہ خواب:\n" + dreamTxt;

      var payload = {
        contents: [{ parts: [{ text: promptText }] }],
        generationConfig: { temperature: 0.3, maxOutputTokens: 4096, thinkingConfig: { thinkingBudget: 0 } }
      };
      var gmRes = callGeminiSmartV438(apiKey, payload);
      if (!gmRes.ok) return { ok: false, error: gmRes.error };
      var parsed = gmRes.parsed;
      var parts = (((parsed.candidates || [])[0] || {}).content || {}).parts;
      var tabeerOut = parts && parts[0] ? String(parts[0].text || "").trim() : "";
      if (!tabeerOut) return { ok: false, error: "تعبیر موصول نہیں ہو سکی۔" };
      return { ok: true, tabeer: tabeerOut, modelUsed: gmRes.model || "gemini-2.5-flash" };
    } catch (err) {
      return { ok: false, error: String(err) };
    }
  }

  if (action === "ocr_dream_image_v143") {
    try {
      var apiKey = PropertiesService.getScriptProperties().getProperty("GEMINI_API_KEY") || "";
      if (!apiKey) return { ok: false, error: "API key not configured in Script Properties" };
      var url = "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent?key=" + encodeURIComponent(apiKey);
      var payload = {
        contents: [{
          parts: [
            { text: "اس تصویر میں لکھا ہوا پورا خواب (اردو، عربی یا انگریزی) بالکل درست اور صاف اردو عبارت میں نکال کر لکھیں۔ صرف خواب کا متن لکھیں، کوئی اضافی تبصرہ نہ کریں۔" },
            { inline_data: { mime_type: data.mimeType || "image/jpeg", data: String(data.base64Data || "") } }
          ]
        }]
      };
      var resp = UrlFetchApp.fetch(url, {
        method: "post",
        contentType: "application/json",
        payload: JSON.stringify(payload),
        muteHttpExceptions: true
      });
      var parsed = JSON.parse(resp.getContentText());
      var extracted = (((parsed.candidates || [])[0] || {}).content || {}).parts;
      var textOut = extracted && extracted[0] ? String(extracted[0].text || "").trim() : "";
      if (!textOut) return { ok: false, error: "تصویر سے واضح متن نہیں پڑھا جا سکا۔" };

      // Automatically log extracted dream into Admin Mahfoozat on Google Drive
      var vaultOcr = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V140_MAHFOOZAT_JSON_NAME, { items: [] });
      vaultOcr.items = vaultOcr.items || [];
      vaultOcr.items.unshift({
        id: "ocr_" + new Date().getTime(),
        type: "dream",
        title: "تصویر سے پڑھا گیا خواب (" + (data.practitioner || "معالج") + ")",
        text: textOut.slice(0, 600),
        ts: Utilities.formatDate(new Date(), "Asia/Karachi", "yyyy-MM-dd HH:mm")
      });
      writeDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V140_MAHFOOZAT_JSON_NAME, vaultOcr);
      return { ok: true, extractedText: textOut };
    } catch (e) { return { ok: false, error: String(e) }; }
  }

  // --- v1.43 NEW: Email-Based Deputy Admin (RBAC) & Owner Approval Queue ---
  if (action === "rbac_list_v143") {
    var st = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V143_RBAC_JSON_NAME, { deputies: [], queue: [] });
    return { ok: true, deputies: st.deputies || [], queue: st.queue || [] };
  }
  if (action === "rbac_save_deputy_v143") {
    var st2 = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V143_RBAC_JSON_NAME, { deputies: [], queue: [] });
    var dep = data.deputy || {};
    st2.deputies = (st2.deputies || []).filter(function(d) { return d.email !== dep.email; });
    st2.deputies.unshift(dep);
    writeDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V143_RBAC_JSON_NAME, st2);
    return { ok: true };
  }
  if (action === "rbac_remove_deputy_v143") {
    var st3 = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V143_RBAC_JSON_NAME, { deputies: [], queue: [] });
    st3.deputies = (st3.deputies || []).filter(function(d) { return d.email !== data.email; });
    writeDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V143_RBAC_JSON_NAME, st3);
    return { ok: true };
  }
  if (action === "rbac_queue_action_v143") {
    var st4 = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V143_RBAC_JSON_NAME, { deputies: [], queue: [] });
    var reqObj = {
      id: "req_" + new Date().getTime(),
      deputyEmail: data.deputyEmail || "",
      reqType: data.reqType || "APPROVE_USER",
      targetUsername: data.targetUsername || "",
      targetName: data.targetName || "",
      targetGmail: data.targetGmail || "",
      ts: Utilities.formatDate(new Date(), "Asia/Karachi", "yyyy-MM-dd HH:mm")
    };
    st4.queue = st4.queue || [];
    st4.queue.unshift(reqObj);
    writeDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V143_RBAC_JSON_NAME, st4);
    MailApp.sendEmail({
      to: V140_ADMIN_ALERT_EMAIL,
      subject: "👑 الراقی — اونر اپروول درکار (ڈپٹی ایڈمن سفارش): " + reqObj.targetName,
      body: "السلام علیکم،\nڈپٹی ایڈمن (" + reqObj.deputyEmail + ") نے معالج " + reqObj.targetName + " (" + reqObj.targetUsername + ") کی منظوری کی سفارش بھیجی ہے۔ براہِ کرم ایڈمن پینل کے «👑 اونر اپروول» ٹیب سے حتمی فیصلہ فرمائیں۔"
    });
    return { ok: true };
  }
  if (action === "rbac_owner_decide_v143") {
    var st5 = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V143_RBAC_JSON_NAME, { deputies: [], queue: [] });
    var itemQ = (st5.queue || []).filter(function(x) { return x.id === data.id; })[0];
    st5.queue = (st5.queue || []).filter(function(x) { return x.id !== data.id; });
    writeDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V143_RBAC_JSON_NAME, st5);
    if (itemQ && data.decision === "APPROVE" && itemQ.reqType === "APPROVE_USER") {
      return handleAlRaqiV140Actions({
        action: "approve_user_notify_v143",
        username: itemQ.targetUsername,
        fullName: itemQ.targetName,
        gmail: itemQ.targetGmail
      });
    }
    return { ok: true };
  }

  // --- v1.40 EXISTING ACTIONS (Mahfoozat, Practitioner Drive Uploads, Private Dreams, Admin PIN OTP) ---
  if (action === "mahfoozat_list_v140") {
    var vault = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V140_MAHFOOZAT_JSON_NAME, { items: [] });
    return { ok: true, items: vault.items || [] };
  }
  if (action === "mahfoozat_add_v140") {
    var vaultAdd = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V140_MAHFOOZAT_JSON_NAME, { items: [] });
    var item = data.item || {};
    if (!item.id) item.id = "idea_" + new Date().getTime();
    vaultAdd.items = vaultAdd.items || [];
    vaultAdd.items.unshift(item);
    vaultAdd.items = vaultAdd.items.slice(0, 300);
    writeDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V140_MAHFOOZAT_JSON_NAME, vaultAdd);
    return { ok: true, id: item.id };
  }
  if (action === "mahfoozat_delete_v140") {
    var vaultDel = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V140_MAHFOOZAT_JSON_NAME, { items: [] });
    vaultDel.items = (vaultDel.items || []).filter(function(x) { return String(x.id) !== String(data.id || ""); });
    writeDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V140_MAHFOOZAT_JSON_NAME, vaultDel);
    return { ok: true };
  }
  if (action === "upload_practitioner_file_v140") {
    try {
      var folder = DriveApp.getFolderById(V140_SUBMISSIONS_FOLDER_ID);
      var bytes = Utilities.base64Decode(String(data.base64Data || ""));
      var safeName = (data.title ? data.title + "_" : "") + (data.fileName || ("upload_" + new Date().getTime()));
      var blob = Utilities.newBlob(bytes, data.mimeType || "application/octet-stream", safeName);
      var created = folder.createFile(blob);
      var fileUrl = created.getUrl();
      var vaultUp = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V140_MAHFOOZAT_JSON_NAME, { items: [] });
      vaultUp.items = vaultUp.items || [];
      vaultUp.items.unshift({
        id: "up_" + new Date().getTime(),
        type: "upload",
        title: (data.category || "فائل") + ": " + (data.title || safeName),
        text: "بھیجنے والا معالج: " + (data.practitioner || "معالج") + (data.note ? "\nنوٹ: " + data.note : ""),
        driveUrl: fileUrl,
        ts: Utilities.formatDate(new Date(), "Asia/Karachi", "yyyy-MM-dd HH:mm")
      });
      writeDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V140_MAHFOOZAT_JSON_NAME, vaultUp);
      MailApp.sendEmail({
        to: V140_ADMIN_ALERT_EMAIL,
        subject: "الراقی — نئی فائل موصول ہوئی (" + (data.category || "فائل") + "): " + (data.title || safeName),
        body: "السلام علیکم،\nعنوان: " + (data.title || safeName) + "\nمعالج: " + (data.practitioner || "معالج") + "\nڈرائیو لنک: " + fileUrl
      });
      return { ok: true, fileId: created.getId(), driveUrl: fileUrl };
    } catch (err) { return { ok: false, error: String(err) }; }
  }
  if (action === "log_private_dream_v140") {
    try {
      var arch = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V140_DREAM_ARCHIVE_JSON_NAME, { dreams: [], vocabulary: [] });
      arch.dreams = arch.dreams || [];
      arch.vocabulary = arch.vocabulary || [];
      var ts = Utilities.formatDate(new Date(), "Asia/Karachi", "yyyy-MM-dd HH:mm");
      var kws = Array.isArray(data.keywords) ? data.keywords : [];
      var newlyAdded = [];
      kws.forEach(function(w) { if (w && arch.vocabulary.indexOf(w) === -1) { arch.vocabulary.push(w); newlyAdded.push(w); } });
      arch.dreams.unshift({ id: "drm_" + new Date().getTime(), practitioner: data.practitioner || "معالج", conditions: data.conditions || "عام", dream: String(data.dream || "").slice(0, 1500), summary: String(data.summary || "").slice(0, 600), keywords: kws, newVocabAdded: newlyAdded, ts: ts });
      arch.dreams = arch.dreams.slice(0, 1000);
      writeDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V140_DREAM_ARCHIVE_JSON_NAME, arch);
      var vaultDrm = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V140_MAHFOOZAT_JSON_NAME, { items: [] });
      vaultDrm.items = vaultDrm.items || [];
      vaultDrm.items.unshift({ id: "drm_" + new Date().getTime(), type: "dream", title: "پرائیویٹ خواب (" + (data.practitioner || "معالج") + " — " + (data.conditions || "عام") + ")", text: String(data.dream || "").slice(0, 350) + (newlyAdded.length ? "\nنئے الفاظ: " + newlyAdded.join("، ") : ""), ts: ts });
      vaultDrm.items = vaultDrm.items.slice(0, 300);
      writeDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V140_MAHFOOZAT_JSON_NAME, vaultDrm);
      return { ok: true, vocabCount: arch.vocabulary.length };
    } catch (err) { return { ok: false, error: String(err) }; }
  }
  var props = PropertiesService.getScriptProperties();
  if (action === "get_admin_pin_hash_v140") return { ok: true, adminPinHash: props.getProperty("AL_RAQI_ADMIN_PIN_HASH") || "" };
  if (action === "update_admin_pin_v140") {
    var currentSaved = props.getProperty("AL_RAQI_ADMIN_PIN_HASH") || "AMH1_e885d996_fc29a362";
    if (String(data.oldPinHash || "") !== currentSaved) return { ok: false, error: "موجودہ ایڈمن پاسورڈ غلط ہے۔" };
    if (!data.newPinHash) return { ok: false, error: "نیا پاسورڈ خالی ہے۔" };
    props.setProperty("AL_RAQI_ADMIN_PIN_HASH", String(data.newPinHash));
    return { ok: true };
  }
  if (action === "request_admin_pin_reset_v140") {
    var otp = String(Math.floor(100000 + Math.random() * 900000));
    props.setProperty("AL_RAQI_ADMIN_RESET_OTP", otp);
    props.setProperty("AL_RAQI_ADMIN_RESET_EXP", String(new Date().getTime() + (15 * 60 * 1000)));
    MailApp.sendEmail({ to: V140_ADMIN_ALERT_EMAIL, subject: "الراقی — ایڈمن پاسورڈ ری سیٹ کوڈ (OTP): " + otp, body: "آپ کا 6 ہندسوں کا خفیہ تصدیقی کوڈ: " + otp + " (15 منٹ تک کارآمد)" });
    return { ok: true };
  }
  if (action === "confirm_admin_pin_reset_v140") {
    var storedOtp = props.getProperty("AL_RAQI_ADMIN_RESET_OTP") || "";
    var storedExp = Number(props.getProperty("AL_RAQI_ADMIN_RESET_EXP") || "0");
    if (!storedOtp || String(data.otp || "").trim() !== storedOtp) return { ok: false, error: "درج کیا گیا OTP کوڈ غلط ہے۔" };
    if (new Date().getTime() > storedExp) return { ok: false, error: "OTP کوڈ کی میعاد ختم ہو چکی ہے۔" };
    props.setProperty("AL_RAQI_ADMIN_PIN_HASH", String(data.newPinHash || ""));
    props.deleteProperty("AL_RAQI_ADMIN_RESET_OTP");
    props.deleteProperty("AL_RAQI_ADMIN_RESET_EXP");
    return { ok: true };
  }


  // ============================================================================
  // --- v1.50 Phase-2 NEW: Emerald Green Patient Lite App Cloud Endpoints ---
  // ============================================================================
  var V150_MASTER_FOLDER_ID = "1bsJV_gmnzFLZe3rFaNw_6tAc1o7smjTw";
  var V150_PATIENT_HTML_NAME = "Al_Raqi_Patient_Lite.html";
  var V150_SUBMISSIONS_JSON = "patient_submissions_v150.json";
  var V150_APPTS_JSON = "patient_appointments_v150.json";

  if (action === "get_patient_lite_html_v150") {
    try {
      var mFolder = DriveApp.getFolderById(V150_MASTER_FOLDER_ID);
      var pFiles = mFolder.getFilesByName(V150_PATIENT_HTML_NAME);
      if (!pFiles.hasNext()) {
        return { ok: false, error: "Patient Lite HTML not found in Drive." };
      }
      var pHtml = pFiles.next().getBlob().getDataAsString("UTF-8");
      return { ok: true, version: "1.50", html: pHtml };
    } catch (err) {
      return { ok: false, error: String(err) };
    }
  }

  if (action === "patient_get_mualij_profile_v150") {
    try {
      var reqM = String(data.mualij || "").trim().toLowerCase();
      var defaultProf = {
        username: "central",
        name: "مرکزی کلینک — الراقی",
        specialty: "روحانی علاج، مسنون دم و تعبیرِ خواب",
        timings: "روزانہ صبح ۱۰:۰۰ تا شام ۶:۰۰ بجے",
        phone: "+923447131605",
        city: "پاکستان (آن لائن و کلینک)"
      };
      if (!reqM || reqM === "central") return { ok: true, profile: defaultProf };
      var ssP = SpreadsheetApp.openById("1ovKy0e9ew7M0Q18L7PuCxcJYLgSWqEjX6S3s5FW5Dts");
      var uSh = ssP.getSheetByName("Users");
      if (uSh) {
        var rows = uSh.getDataRange().getValues();
        for (var r = 1; r < rows.length; r++) {
          var rowStr = rows[r].map(function(c) { return String(c || "").trim(); });
          var uname = (rowStr[0] || "").toLowerCase();
          var email = (rowStr[2] || "").toLowerCase();
          var status = (rowStr[4] || "").toUpperCase();
          if ((uname === reqM || email === reqM) && status !== "BLOCKED" && status !== "SUSPENDED") {
            return {
              ok: true,
              profile: {
                username: rowStr[0] || reqM,
                name: rowStr[1] || rowStr[0] || "معالج — الراقی",
                specialty: "روحانی علاج، مسنون دم و تعبیرِ خواب",
                timings: "روزانہ صبح ۱۰:۰۰ تا شام ۶:۰۰ بجے",
                phone: rowStr[3] || "+923447131605",
                city: "آن لائن و کلینک مشاورت"
              }
            };
          }
        }
      }
      return { ok: true, profile: defaultProf };
    } catch (err) {
      return { ok: false, error: String(err) };
    }
  }

  if (action === "patient_request_otp_v150") {
    try {
      var pName = String(data.name || "").trim();
      var pContact = String(data.contact || "").trim();
      if (!pName || !pContact) return { ok: false, error: "نام اور رابطہ درکار ہے۔" };
      var cLow = pContact.toLowerCase();
      var pProps = PropertiesService.getScriptProperties();
      var nowMs = new Date().getTime();
      if (pContact.indexOf("@") > 0) {
        var lastSent = Number(pProps.getProperty("PT_OTP_LAST_" + cLow) || "0");
        if (lastSent && (nowMs - lastSent) < 60 * 1000) {
          var waitSec = Math.ceil((60000 - (nowMs - lastSent)) / 1000);
          return { ok: false, error: "براہِ کرم نیا کوڈ منگوانے سے پہلے " + waitSec + " سیکنڈ انتظار کریں۔" };
        }
        var pOtp = String(Math.floor(100000 + Math.random() * 900000));
        pProps.setProperty("PT_OTP_" + cLow, pOtp);
        pProps.setProperty("PT_OTP_EXP_" + cLow, String(nowMs + 10 * 60 * 1000));
        pProps.setProperty("PT_OTP_LAST_" + cLow, String(nowMs));
        pProps.setProperty("PT_OTP_ATT_" + cLow, "0");
        MailApp.sendEmail({
          to: pContact,
          subject: "الراقی — تصدیقی کوڈ (OTP): " + pOtp,
          body: "السلام علیکم " + pName + "،\n\nالراقی (روحانی علاج و رہنمائی) کے لیے آپ کا ۶ ہندسوں کا تصدیقی کوڈ:\n" + pOtp + "\n\nیہ کوڈ صرف ۱۰ منٹ اور ایک مرتبہ استعمال کے لیے کارآمد ہے۔"
        });
        return { ok: true, instantVerified: false };
      }
      var sesTok = issuePatientSessionV31(cLow);
      return { ok: true, instantVerified: true, token: sesTok };
    } catch (err) {
      return { ok: false, error: String(err) };
    }
  }

  if (action === "patient_verify_otp_v150") {
    var vContact = String(data.contact || "").trim().toLowerCase();
    var vOtp = String(data.otp || "").trim();
    var vProps = PropertiesService.getScriptProperties();
    var saved = vProps.getProperty("PT_OTP_" + vContact) || "";
    var exp = Number(vProps.getProperty("PT_OTP_EXP_" + vContact) || "0");
    var att = Number(vProps.getProperty("PT_OTP_ATT_" + vContact) || "0");
    if (!saved) return { ok: false, error: "براہِ کرم پہلے نیا OTP کوڈ حاصل کریں۔" };
    if (new Date().getTime() > exp) {
      vProps.deleteProperty("PT_OTP_" + vContact);
      vProps.deleteProperty("PT_OTP_EXP_" + vContact);
      return { ok: false, error: "OTP کوڈ کی میعاد (۱۰ منٹ) ختم ہو چکی ہے۔ نیا کوڈ منگوائیں۔" };
    }
    if (att >= 5) {
      vProps.deleteProperty("PT_OTP_" + vContact);
      vProps.deleteProperty("PT_OTP_EXP_" + vContact);
      return { ok: false, error: "۵ غلط کوششوں کے بعد کوڈ منسوخ ہو گیا ہے۔ براہِ کرم نیا کوڈ منگوائیں۔" };
    }
    if (saved !== vOtp) {
      vProps.setProperty("PT_OTP_ATT_" + vContact, String(att + 1));
      return { ok: false, error: "درج کیا گیا OTP کوڈ غلط ہے (باقی کوششیں: " + (4 - att) + ")۔" };
    }
    vProps.deleteProperty("PT_OTP_" + vContact);
    vProps.deleteProperty("PT_OTP_EXP_" + vContact);
    vProps.deleteProperty("PT_OTP_ATT_" + vContact);
    return { ok: true, token: issuePatientSessionV31(vContact) };
  }

  if (action === "patient_submit_case_v150") {
    try {
      var subDb = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V150_SUBMISSIONS_JSON, { items: [] });
      subDb.items = subDb.items || [];
      var tsNow = Utilities.formatDate(new Date(), "Asia/Karachi", "yyyy-MM-dd HH:mm");
      subDb.items.unshift({
        id: "ptc_" + new Date().getTime(),
        mualij: String(data.mualij || "central"),
        patientName: String(data.patientName || "مہمان سائل"),
        patientContact: String(data.patientContact || ""),
        caseType: String(data.caseType || "خواب کی تعبیر"),
        details: String(data.details || "").slice(0, 2500),
        ts: tsNow
      });
      subDb.items = subDb.items.slice(0, 1000);
      writeDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V150_SUBMISSIONS_JSON, subDb);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: String(err) };
    }
  }

  function getDefaultDailySlotsV150() {
    return [
      { time: "10:00 AM", status: "free" },
      { time: "10:30 AM", status: "free" },
      { time: "11:00 AM", status: "free" },
      { time: "11:30 AM", status: "free" },
      { time: "12:00 PM", status: "free" },
      { time: "01:30 PM", status: "prayer" },
      { time: "02:30 PM", status: "free" },
      { time: "03:00 PM", status: "free" },
      { time: "03:30 PM", status: "free" },
      { time: "04:00 PM", status: "free" },
      { time: "05:00 PM", status: "prayer" },
      { time: "05:30 PM", status: "free" }
    ];
  }

  if (action === "patient_get_slots_v150") {
    try {
      var mKey = String(data.mualij || "central") + "__" + String(data.date || "");
      var pKey = String(data.patientContact || "").trim().toLowerCase();
      var apptDb = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V150_APPTS_JSON, { days: {}, swaps: {} });
      var dayRec = (apptDb.days && apptDb.days[mKey]) || {};
      var mySlot = null;
      var slots = getDefaultDailySlotsV150().map(function(base) {
        if (base.status === "prayer") return { time: base.time, status: "prayer", isMine: false, dnd: false };
        var b = dayRec[base.time];
        if (!b) return { time: base.time, status: "free", isMine: false, dnd: false };
        var mine = pKey && String(b.patientContact || "").toLowerCase() === pKey;
        if (mine) mySlot = { time: base.time, mode: b.mode || "کلینک ملاقات", token: b.token || 1, dnd: !!b.dnd };
        return { time: base.time, status: "booked", isMine: !!mine, dnd: !!b.dnd };
      });
      return { ok: true, slots: slots, mySlot: mySlot };
    } catch (err) {
      return { ok: false, error: String(err) };
    }
  }

  if (action === "patient_book_slot_v150") {
    try {
      var bMKey = String(data.mualij || "central") + "__" + String(data.date || "");
      var bTime = String(data.time || "").trim();
      var bContact = String(data.patientContact || "").trim().toLowerCase();
      if (!bTime || !bContact) return { ok: false, error: "وقت اور رابطہ درکار ہے۔" };
      var apptDbB = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V150_APPTS_JSON, { days: {}, swaps: {} });
      apptDbB.days = apptDbB.days || {};
      apptDbB.days[bMKey] = apptDbB.days[bMKey] || {};
      if (apptDbB.days[bMKey][bTime]) return { ok: false, error: "یہ وقت پہلے ہی بک ہو چکا ہے۔" };
      var existingKeys = Object.keys(apptDbB.days[bMKey]);
      for (var k = 0; k < existingKeys.length; k++) {
        if (String(apptDbB.days[bMKey][existingKeys[k]].patientContact || "").toLowerCase() === bContact) {
          return { ok: false, error: "اس تاریخ پر آپ کا ایک وقت پہلے سے بک ہے۔" };
        }
      }
      var tokenNum = existingKeys.length + 1;
      apptDbB.days[bMKey][bTime] = {
        patientName: String(data.patientName || "سائل"),
        patientContact: bContact,
        mode: String(data.mode || "کلینک ملاقات"),
        token: tokenNum,
        dnd: false,
        bookedAt: new Date().toISOString()
      };
      writeDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V150_APPTS_JSON, apptDbB);
      return { ok: true, token: tokenNum };
    } catch (err) {
      return { ok: false, error: String(err) };
    }
  }

  if (action === "patient_request_swap_v150") {
    try {
      var sDate = String(data.date || "");
      var sMKey = String(data.mualij || "central") + "__" + sDate;
      var sTarget = String(data.targetTime || "");
      var sContact = String(data.patientContact || "").trim().toLowerCase();
      var apptDbS = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V150_APPTS_JSON, { days: {}, swaps: {} });
      apptDbS.swaps = apptDbS.swaps || {};
      var dayRecS = (apptDbS.days && apptDbS.days[sMKey]) || {};
      var targetSlot = dayRecS[sTarget];
      if (!targetSlot) return { ok: false, error: "یہ وقت خالی ہے، آپ براہِ راست بک کر سکتے ہیں۔" };
      if (targetSlot.dnd) return { ok: false, error: "اس سائل نے ڈسٹرب نہ کریں آن کر رکھا ہے۔" };
      var hasOwn = false;
      Object.keys(dayRecS).forEach(function(t) {
        if (String(dayRecS[t].patientContact || "").toLowerCase() === sContact) hasOwn = true;
      });
      if (!hasOwn) return { ok: false, error: "تبدیلی کی درخواست کے لیے آپ کا اپنا وقت بک ہونا ضروری ہے۔" };
      var dailySwapKey = sDate + "__" + sContact;
      if (apptDbS.swaps[dailySwapKey]) {
        return { ok: false, error: "آپ آج کے دن کی ۱ گمنام تبدیلی کی درخواست پہلے ہی بھیج چکے ہیں۔" };
      }
      apptDbS.swaps[dailySwapKey] = { targetTime: sTarget, ts: new Date().toISOString(), status: "pending" };
      writeDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V150_APPTS_JSON, apptDbS);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: String(err) };
    }
  }

  if (action === "patient_toggle_dnd_v150") {
    try {
      var dMKey = String(data.mualij || "central") + "__" + String(data.date || "");
      var dContact = String(data.patientContact || "").trim().toLowerCase();
      var apptDbD = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V150_APPTS_JSON, { days: {}, swaps: {} });
      var dayRecD = (apptDbD.days && apptDbD.days[dMKey]) || {};
      var updated = false;
      Object.keys(dayRecD).forEach(function(t) {
        if (String(dayRecD[t].patientContact || "").toLowerCase() === dContact) {
          dayRecD[t].dnd = !dayRecD[t].dnd;
          updated = true;
        }
      });
      if (updated) writeDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V150_APPTS_JSON, apptDbD);
      return { ok: updated };
    } catch (err) {
      return { ok: false, error: String(err) };
    }
  }


  // ============================================================================
  // --- v1.54 / v1.49 Synchronized Dual-App Endpoints (Backend v27.0) ---
  // ============================================================================
  var V154_SCHEDULES_JSON = "mualij_schedules_v154.json";
  var V154_FLEX_APPTS_JSON = "patient_flex_appts_v154.json";
  var V154_ASSIGNED_WAZAIF_JSON = "patient_assigned_wazaif_v154.json";
  var V154_THREADS_JSON = "patient_mualij_threads_v154.json";
  var V154_PATIENT_LINKS_JSON = "patient_mualij_links_v154.json";

  function defaultScheduleV154() {
    return {
      openTime: "10:00",
      closeTime: "18:00",
      prayerBreaks: [
        { label: "وقفہ نمازِ ظہر", start: "13:15", end: "14:00" },
        { label: "وقفہ نمازِ عصر", start: "16:30", end: "17:00" }
      ],
      closedDates: {},
      timingsText: "روزانہ صبح ۱۰:۰۰ تا شام ۶:۰۰ بجے",
      city: "آن لائن و علاج گاہ مشاورت",
      specialty: "روحانی علاج، مسنون دم و تعبیرِ خواب"
    };
  }

  function normKeyV154(s) {
    return String(s || "").trim().toLowerCase();
  }

  // 1. Get & Save Practitioner Ilajgah Schedule + Prayer Breaks + Emergency Closure
  if (action === "mualij_get_schedule_v154") {
    try {
      var mId = normKeyV154(data.mualij || "central") || "central";
      var scDb = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V154_SCHEDULES_JSON, { byMualij: {} });
      var rec = (scDb.byMualij && scDb.byMualij[mId]) ? scDb.byMualij[mId] : defaultScheduleV154();
      var safeRec = Object.assign({}, rec);
      delete safeRec.feePackages;
      delete safeRec.feePaymentNote;
      return { ok: true, schedule: safeRec };
    } catch (err) { return { ok: false, error: String(err) }; }
  }

  if (action === "mualij_save_schedule_v154") {
    try {
      var mIdS = normKeyV154(data.mualij || "central") || "central";
      var scDbS = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V154_SCHEDULES_JSON, { byMualij: {} });
      scDbS.byMualij = scDbS.byMualij || {};
      var prev = scDbS.byMualij[mIdS] || defaultScheduleV154();
      var incoming = data.schedule || {};
      scDbS.byMualij[mIdS] = {
        openTime: String(incoming.openTime || prev.openTime || "10:00"),
        closeTime: String(incoming.closeTime || prev.closeTime || "18:00"),
        prayerBreaks: Array.isArray(incoming.prayerBreaks) ? incoming.prayerBreaks : (prev.prayerBreaks || []),
        closedDates: (incoming.closedDates && typeof incoming.closedDates === "object") ? incoming.closedDates : (prev.closedDates || {}),
        timingsText: String(incoming.timingsText || prev.timingsText || "روزانہ صبح ۱۰:۰۰ تا شام ۶:۰۰ بجے"),
        city: String(incoming.city || prev.city || "آن لائن و علاج گاہ مشاورت"),
        specialty: String(incoming.specialty || prev.specialty || "روحانی علاج، مسنون دم و تعبیرِ خواب"),
        feePackages: Array.isArray(incoming.feePackages) ? incoming.feePackages : (Array.isArray(prev.feePackages) ? prev.feePackages : []),
        feePaymentNote: (incoming.feePaymentNote !== undefined) ? String(incoming.feePaymentNote || "").trim().slice(0, 600) : String(prev.feePaymentNote || ""),
        updatedAt: new Date().toISOString()
      };
      writeDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V154_SCHEDULES_JSON, scDbS);
      return { ok: true, schedule: scDbS.byMualij[mIdS] };
    } catch (err) { return { ok: false, error: String(err) }; }
  }

  // 2. City-Wise Approved Practitioner Finder (For Unassigned Patients ONLY — Public Fields Only)
  if (action === "patient_list_approved_mualijeen_v154") {
    try {
      var ssL = SpreadsheetApp.openById("1ovKy0e9ew7M0Q18L7PuCxcJYLgSWqEjX6S3s5FW5Dts");
      var uShL = ssL.getSheetByName("Users");
      var scDbL = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V154_SCHEDULES_JSON, { byMualij: {} });
      var out = [];
      if (uShL) {
        var rowsL = uShL.getDataRange().getValues();
        for (var r = 1; r < rowsL.length; r++) {
          var cols = rowsL[r].map(function(c) { return String(c || "").trim(); });
          var uname = cols[0] || "";
          var fullName = cols[1] || uname;
          var status = (cols[4] || "").toUpperCase();
          if (uname && (status === "APPROVED" || status === "ACTIVE" || status === "VERIFIED")) {
            var sc = (scDbL.byMualij && scDbL.byMualij[uname.toLowerCase()]) || {};
            out.push({
              username: uname,
              name: fullName,
              city: sc.city || cols[5] || "پاکستان",
              specialty: sc.specialty || "روحانی علاج و رہنمائی"
            });
          }
        }
      }
      return { ok: true, practitioners: out };
    } catch (err) { return { ok: false, error: String(err) }; }
  }

  // 3. Central Admin 1-Click Assign Unassigned Patient -> Approved Practitioner
  if (action === "admin_assign_patient_v154") {
    try {
      var pKeyA = normKeyV154(data.patientContact || "");
      var targetM = normKeyV154(data.targetMualij || "");
      if (!pKeyA || !targetM) return { ok: false, error: "سائل اور معالج کا انتخاب ضروری ہے۔" };
      var lnkDb = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V154_PATIENT_LINKS_JSON, { map: {} });
      lnkDb.map = lnkDb.map || {};
      lnkDb.map[pKeyA] = { mualij: targetM, assignedAt: new Date().toISOString() };
      writeDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V154_PATIENT_LINKS_JSON, lnkDb);

      // Re-tag existing central threads & appointments for this patient
      var thDbA = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V154_THREADS_JSON, { items: [] });
      (thDbA.items || []).forEach(function(it) {
        if (normKeyV154(it.patientContact) === pKeyA && normKeyV154(it.mualij) === "central") {
          it.mualij = targetM;
        }
      });
      writeDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V154_THREADS_JSON, thDbA);
      return { ok: true, assignedTo: targetM };
    } catch (err) { return { ok: false, error: String(err) }; }
  }

  if (action === "patient_check_assigned_mualij_v154") {
    try {
      var pKeyC = normKeyV154(data.patientContact || "");
      var lnkDbC = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V154_PATIENT_LINKS_JSON, { map: {} });
      var recC = (lnkDbC.map && lnkDbC.map[pKeyC]) || null;
      return { ok: true, assignedMualij: recC ? recC.mualij : "" };
    } catch (err) { return { ok: false, error: String(err) }; }
  }

  // 4. Flexible Minute-Based Appointments + Practitioner Approval & Time/Minutes Adjustment
  if (action === "patient_request_appt_v154") {
    try {
      if (isDuplicateReqV31(data.reqId)) return { ok: true, deduplicated: true };
      var mKeyR = normKeyV154(data.mualij || "central") || "central";
      var dateR = String(data.date || "").trim();
      var startR = String(data.startTime || "").trim();
      var durR = Math.max(10, Math.min(180, Number(data.durationMinutes) || 30));
      var pNameR = String(data.patientName || "سائل").trim();
      var pContactR = String(data.patientContact || "").trim();
      if (!dateR || !startR || !pContactR) return { ok: false, error: "تاریخ، وقت اور رابطہ ضروری ہے۔" };

      var scDbR = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V154_SCHEDULES_JSON, { byMualij: {} });
      var scR = (scDbR.byMualij && scDbR.byMualij[mKeyR]) || defaultScheduleV154();
      if (scR.closedDates && scR.closedDates[dateR]) {
        return { ok: false, error: "اس تاریخ کو علاج گاہ بند ہے: " + (scR.closedDates[dateR].note || "معالج دستیاب نہیں") };
      }

      var apDbR = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V154_FLEX_APPTS_JSON, { requests: [] });
      apDbR.requests = apDbR.requests || [];
      var newReq = {
        id: "ap_" + new Date().getTime() + "_" + Math.floor(100 + Math.random() * 900),
        mualij: mKeyR,
        date: dateR,
        requestedStart: startR,
        requestedMinutes: durR,
        approvedStart: "",
        approvedMinutes: 0,
        mode: String(data.mode || "علاج گاہ میں بالمشافہ ملاقات"),
        note: String(data.note || "").slice(0, 400),
        mualijNote: "",
        patientName: pNameR,
        patientContact: pContactR,
        status: "PENDING",
        createdAt: Utilities.formatDate(new Date(), "Asia/Karachi", "yyyy-MM-dd HH:mm")
      };
      apDbR.requests.unshift(newReq);
      apDbR.requests = apDbR.requests.slice(0, 1000);
      writeDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V154_FLEX_APPTS_JSON, apDbR);
      return { ok: true, request: newReq };
    } catch (err) { return { ok: false, error: String(err) }; }
  }

  if (action === "patient_get_appts_v154") {
    try {
      var mKeyG = normKeyV154(data.mualij || "central") || "central";
      var dateG = String(data.date || "").trim();
      var pKeyG = normKeyV154(data.patientContact || "");
      var scDbG = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V154_SCHEDULES_JSON, { byMualij: {} });
      var scG = (scDbG.byMualij && scDbG.byMualij[mKeyG]) || defaultScheduleV154();
      var apDbG = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V154_FLEX_APPTS_JSON, { requests: [] });
      var allReqs = apDbG.requests || [];
      var myReqs = [];
      var approvedBusy = [];
      allReqs.forEach(function(r) {
        if (normKeyV154(r.mualij) !== mKeyG) return;
        if (pKeyG && normKeyV154(r.patientContact) === pKeyG) {
          myReqs.push(r);
        }
        if (r.date === dateG && r.status === "APPROVED") {
          approvedBusy.push({
            startTime: r.approvedStart || r.requestedStart,
            minutes: r.approvedMinutes || r.requestedMinutes
          });
        }
      });
      return {
        ok: true,
        schedule: scG,
        closure: (scG.closedDates && dateG && scG.closedDates[dateG]) ? scG.closedDates[dateG] : null,
        approvedBusy: approvedBusy,
        myRequests: myReqs.slice(0, 15)
      };
    } catch (err) { return { ok: false, error: String(err) }; }
  }

  if (action === "mualij_list_appts_v154") {
    try {
      var mKeyML = normKeyV154(data.mualij || "central") || "central";
      var isOwnerML = !!data.isOwner;
      var apDbML = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V154_FLEX_APPTS_JSON, { requests: [] });
      var listML = (apDbML.requests || []).filter(function(r) {
        if (isOwnerML && normKeyV154(r.mualij) === "central") return true;
        return normKeyV154(r.mualij) === mKeyML;
      });
      return { ok: true, requests: listML.slice(0, 100) };
    } catch (err) { return { ok: false, error: String(err) }; }
  }

  if (action === "mualij_decide_appt_v154") {
    try {
      var reqId = String(data.id || "").trim();
      var dec = String(data.status || "APPROVED").toUpperCase();
      var apDbD = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V154_FLEX_APPTS_JSON, { requests: [] });
      var found = null;
      (apDbD.requests || []).forEach(function(r) {
        if (r.id === reqId) {
          r.status = dec;
          if (dec === "APPROVED") {
            r.approvedStart = String(data.approvedStart || r.requestedStart);
            r.approvedMinutes = Math.max(5, Math.min(240, Number(data.approvedMinutes) || r.requestedMinutes));
          }
          r.mualijNote = String(data.mualijNote || "").slice(0, 400);
          r.decidedAt = Utilities.formatDate(new Date(), "Asia/Karachi", "yyyy-MM-dd HH:mm");
          found = r;
        }
      });
      if (!found) return { ok: false, error: "درخواست نہیں ملی۔" };
      writeDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V154_FLEX_APPTS_JSON, apDbD);
      return { ok: true, request: found };
    } catch (err) { return { ok: false, error: String(err) }; }
  }

  // 5. Practitioner -> Patient Assigned Wazaif Folders (Prayer-Based OR Time-of-Day Based)
  if (action === "mualij_assign_wazaif_v154") {
    try {
      var mKeyW = normKeyV154(data.mualij || "central") || "central";
      var pKeyW = normKeyV154(data.patientContact || "");
      if (!pKeyW) return { ok: false, error: "سائل کا رابطہ نمبر یا ای میل ضروری ہے۔" };
      var wDb = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V154_ASSIGNED_WAZAIF_JSON, { byPatient: {} });
      wDb.byPatient = wDb.byPatient || {};
      var recKey = mKeyW + "::" + pKeyW;
      var prevPlan = wDb.byPatient[recKey] || null;
      var prevHist = (prevPlan && Array.isArray(prevPlan.history)) ? prevPlan.history.slice(0, 14) : [];
      if (prevPlan && prevPlan.folders && prevPlan.folders.length) {
        prevHist.unshift({ updatedAt: prevPlan.updatedAt || "", groupingMode: prevPlan.groupingMode || "time", generalNote: prevPlan.generalNote || "", folderCount: prevPlan.folders.length });
      }
      wDb.byPatient[recKey] = {
        mualij: mKeyW,
        patientContact: pKeyW,
        patientName: String(data.patientName || "سائل"),
        groupingMode: String(data.groupingMode || "time"),
        folders: Array.isArray(data.folders) ? data.folders : [],
        generalNote: String(data.generalNote || "").slice(0, 800),
        updatedAt: Utilities.formatDate(new Date(), "Asia/Karachi", "yyyy-MM-dd HH:mm"),
        history: prevHist
      };
      writeDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V154_ASSIGNED_WAZAIF_JSON, wDb);
      return { ok: true, plan: wDb.byPatient[recKey] };
    } catch (err) { return { ok: false, error: String(err) }; }
  }

  if (action === "patient_get_assigned_wazaif_v154") {
    try {
      var mKeyWG = normKeyV154(data.mualij || "central") || "central";
      var pKeyWG = normKeyV154(data.patientContact || "");
      if (!pKeyWG) return { ok: true, plan: null };
      var wDbG = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V154_ASSIGNED_WAZAIF_JSON, { byPatient: {} });
      var recKeyG = mKeyWG + "::" + pKeyWG;
      var plan = (wDbG.byPatient && wDbG.byPatient[recKeyG]) || null;
      return { ok: true, plan: plan };
    } catch (err) { return { ok: false, error: String(err) }; }
  }

  // 6. Private 1-on-1 In-App Messaging + Voice Notes + Auto-Tick Intake -> Practitioner-Verified Replies
  if (action === "patient_send_msg_v154") {
    try {
      if (isDuplicateReqV31(data.reqId)) return { ok: true, deduplicated: true };
      var mKeyM = normKeyV154(data.mualij || "central") || "central";
      var pContactM = String(data.patientContact || "").trim();
      var pNameM = String(data.patientName || "سائل").trim();
      var msgType = String(data.msgType || "پیغام"); // پیغام | خواب کی تعبیر | روحانی علامات | وائس میسج
      var textM = String(data.text || "").slice(0, 3000);
      var audioB64 = String(data.audioBase64 || "");
      var audioUrl = "";
      if (audioB64 && audioB64.length > 50) {
        var subFolder = DriveApp.getFolderById(V140_SUBMISSIONS_FOLDER_ID);
        var cleanB64 = audioB64.indexOf(",") !== -1 ? audioB64.split(",")[1] : audioB64;
        var aBytes = Utilities.base64Decode(cleanB64);
        var aBlob = Utilities.newBlob(aBytes, data.audioMime || "audio/webm", "voice_" + new Date().getTime() + ".webm");
        var aFile = subFolder.createFile(aBlob);
        try { aFile.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (e) {}
        audioUrl = "https://drive.google.com/uc?export=download&id=" + aFile.getId();
      }
      var thDb = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V154_THREADS_JSON, { items: [] });
      thDb.items = thDb.items || [];
      var pLangM = String(data.patientLang || "ur").trim() || "ur";
      var mTargetLang = normLangCodeV29(data.mualijLang || "ur");
      var trForMualij = textM ? safeTranslateV29(textM, "", mTargetLang) : "";
      var entry = {
        id: "msg_" + new Date().getTime() + "_" + Math.floor(100 + Math.random() * 900),
        mualij: mKeyM,
        patientName: pNameM,
        patientContact: pContactM,
        patientLang: pLangM,
        sender: "patient",
        msgType: msgType,
        text: textM,
        translatedForMualij: trForMualij || textM,
        audioUrl: audioUrl,
        voiceTranscript: String(data.voiceTranscript || "").slice(0, 5000),
        autoSummary: extractSmartChatSummaryV434(String(data.voiceTranscript || "") + " " + textM),
        autoTickedSymptoms: Array.isArray(data.autoTickedSymptoms) ? data.autoTickedSymptoms : [],
        replyText: "",
        translatedForPatient: "",
        replyCategory: "", // تعبیرِ خواب | تشخیص | جواب
        repliedAt: "",
        ts: Utilities.formatDate(new Date(), "Asia/Karachi", "yyyy-MM-dd HH:mm")
      };
      thDb.items.unshift(entry);
      thDb.items = thDb.items.slice(0, 1200);
      writeDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V154_THREADS_JSON, thDb);
      return { ok: true, item: entry };
    } catch (err) { return { ok: false, error: String(err) }; }
  }

  if (action === "get_patient_thread_v154") {
    try {
      var mKeyT = normKeyV154(data.mualij || "central") || "central";
      var pKeyT = normKeyV154(data.patientContact || "");
      if (!pKeyT) return { ok: true, items: [] };
      var thDbT = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V154_THREADS_JSON, { items: [] });
      var listT = (thDbT.items || []).filter(function(it) {
        return normKeyV154(it.mualij) === mKeyT && normKeyV154(it.patientContact) === pKeyT;
      }).map(function(it) {
        // NEVER expose autoTickedSymptoms as diagnosis back to patient!
        return {
          id: it.id,
          msgType: it.msgType,
          text: it.text,
          patientLang: it.patientLang || "ur",
          audioUrl: it.audioUrl || "",
          replyText: it.replyText || "",
          translatedForPatient: it.translatedForPatient || it.replyText || "",
          isHumanVerifiedTranslation: it.isHumanVerifiedTranslation !== false,
          replyCategory: it.replyCategory || "",
          repliedAt: it.repliedAt || "",
          ts: it.ts
        };
      });
      return { ok: true, items: listT.slice(0, 60) };
    } catch (err) { return { ok: false, error: String(err) }; }
  }

  if (action === "mualij_get_patient_inbox_v154") {
    try {
      var rawKeys = [data.mualij, data.mualijCode, data.username].filter(function(x){ return x && String(x).trim(); });
      var keySet = {};
      rawKeys.forEach(function(k){
        var nk = normKeyV154(k);
        if (nk) {
          keySet[nk] = true;
          var base = nk.replace(/[-_]?20\d\d$/, "");
          if (base) keySet[base] = true;
        }
      });
      if (!Object.keys(keySet).length) keySet["central"] = true;
      var isOwnerI = !!(data.isOwner || data.isAdmin);
      var allForAdmin = !!data.allPatients;
      var thDbI = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V154_THREADS_JSON, { items: [] });
      var listI = (thDbI.items || []).filter(function(it) {
        if (isOwnerI && allForAdmin) return true;
        var itK = normKeyV154(it.mualij || "central");
        var itBase = itK.replace(/[-_]?20\d\d$/, "");
        if (isOwnerI && itK === "central") return true;
        return !!(keySet[itK] || (itBase && keySet[itBase]));
      });
      return { ok: true, items: listI.slice(0, 150) };
    } catch (err) { return { ok: false, error: String(err) }; }
  }

  // --- v44.2 NEW: Separate Green App Diagnosis Fee Receipt Submission (P9) ---
  if (action === "patient_submit_diag_fee_v442") {
    try {
      var feeDb = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, "al_raqi_diag_fees_v442.json", { items: [] });
      feeDb.items = feeDb.items || [];
      var entryF = {
        id: "dfee_" + new Date().getTime(),
        mualij: normKeyV154(data.mualij || data.mualijCode || "central") || "central",
        patientName: String(data.patientName || "سائل").trim().slice(0, 120),
        patientContact: String(data.patientContact || "").trim().slice(0, 120),
        amount: String(data.amount || "").trim().slice(0, 40),
        method: String(data.method || "").trim().slice(0, 80),
        trxId: String(data.trxId || "").trim().slice(0, 120),
        note: String(data.note || "").trim().slice(0, 600),
        createdAt: Utilities.formatDate(new Date(), "Asia/Karachi", "yyyy-MM-dd HH:mm")
      };
      feeDb.items.unshift(entryF);
      if (feeDb.items.length > 500) feeDb.items = feeDb.items.slice(0, 500);
      writeDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, "al_raqi_diag_fees_v442.json", feeDb);
      return { ok: true, entry: entryF };
    } catch (err) { return { ok: false, error: String(err) }; }
  }

  if (action === "mualij_get_diag_fees_v442") {
    try {
      var feeDbG = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, "al_raqi_diag_fees_v442.json", { items: [] });
      var isOwnF = !!(data.isOwner || data.isAdmin);
      var mKeyF2 = normKeyV154(data.mualij || data.mualijCode || "central") || "central";
      var outF = (feeDbG.items || []).filter(function(it){
        return isOwnF || normKeyV154(it.mualij) === mKeyF2;
      });
      return { ok: true, items: outF.slice(0, 100) };
    } catch (err) { return { ok: false, error: String(err) }; }
  }

  // --- v44.2 NEW: Admin Live Content Hide/Delete/Quick-Edit Overrides (P18) ---
  if (action === "get_content_overrides_v442") {
    try {
      var coDb = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, "al_raqi_content_overrides_v442.json", { hidden: {}, edits: {} });
      return { ok: true, hidden: coDb.hidden || {}, edits: coDb.edits || {} };
    } catch (err) { return { ok: false, error: String(err) }; }
  }

  if (action === "admin_save_content_override_v442") {
    try {
      var coDbS = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, "al_raqi_content_overrides_v442.json", { hidden: {}, edits: {} });
      coDbS.hidden = coDbS.hidden || {};
      coDbS.edits = coDbS.edits || {};
      var itemKey = String(data.itemKey || "").trim();
      var mode = String(data.mode || "hide").trim(); // hide | delete | unhide | edit
      if (!itemKey) return { ok: false, error: "Item key required" };
      if (mode === "hide" || mode === "delete") {
        coDbS.hidden[itemKey] = {
          mode: mode,
          title: String(data.title || itemKey).slice(0, 180),
          section: String(data.section || "مواد").slice(0, 60),
          ts: Utilities.formatDate(new Date(), "Asia/Karachi", "yyyy-MM-dd HH:mm")
        };
      } else if (mode === "unhide") {
        delete coDbS.hidden[itemKey];
      } else if (mode === "edit") {
        coDbS.edits[itemKey] = {
          title: String(data.title || "").slice(0, 240),
          text: String(data.text || "").slice(0, 6000),
          ts: Utilities.formatDate(new Date(), "Asia/Karachi", "yyyy-MM-dd HH:mm")
        };
      }
      writeDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, "al_raqi_content_overrides_v442.json", coDbS);
      return { ok: true, hidden: coDbS.hidden, edits: coDbS.edits };
    } catch (err) { return { ok: false, error: String(err) }; }
  }


  if (action === "mualij_send_reply_v154") {
    try {
      var msgIdR = String(data.id || "").trim();
      var repText = String(data.replyText || "").trim();
      var repCat = String(data.replyCategory || "معالج کا جواب").trim();
      if (!msgIdR || !repText) return { ok: false, error: "جواب خالی نہیں ہو سکتا۔" };
      var thDbR = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V154_THREADS_JSON, { items: [] });
      var hit = null;
      (thDbR.items || []).forEach(function(it) {
        if (it.id === msgIdR) {
          var cleanRep = repText.slice(0, 4000);
          var pTarget = normLangCodeV29(it.patientLang || "ur");
          var customTr = String(data.customTranslatedReply || "").trim().slice(0, 4000);
          it.replyAuditLog = Array.isArray(it.replyAuditLog) ? it.replyAuditLog : [];
          if (it.replyText) {
            it.replyAuditLog.unshift({ prevReply: it.replyText, prevAt: it.repliedAt || "" });
            it.replyAuditLog = it.replyAuditLog.slice(0, 10);
          }
          it.replyText = cleanRep;
          it.translatedForPatient = customTr || ((pTarget && pTarget !== "ur") ? safeTranslateV29(cleanRep, "", pTarget) : cleanRep);
          it.isHumanVerifiedTranslation = !!(customTr || !pTarget || pTarget === "ur");
          it.replyCategory = repCat;
          it.repliedAt = Utilities.formatDate(new Date(), "Asia/Karachi", "yyyy-MM-dd HH:mm");
          hit = it;
        }
      });
      if (!hit) return { ok: false, error: "پیغام نہیں ملا۔" };
      writeDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V154_THREADS_JSON, thDbR);
      return { ok: true, item: hit };
    } catch (err) { return { ok: false, error: String(err) }; }
  }


  // ============================================================================
  // --- v1.55 / v1.50 NEW: Practitioner Manual / Phone Booking Red-Blocker ---
  // ============================================================================
  if (action === "mualij_add_manual_block_v155") {
    try {
      if (isDuplicateReqV31(data.reqId)) return { ok: true, deduplicated: true };
      var mKeyMB = normKeyV154(data.mualij || "central") || "central";
      var dtMB = String(data.date || "").trim();
      var stMB = String(data.startTime || "").trim();
      var minsMB = Math.max(5, Math.min(240, Number(data.minutes) || 30));
      if (!dtMB || !stMB) return { ok: false, error: "تاریخ اور وقت ضروری ہے۔" };
      var apDbMB = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V154_FLEX_APPTS_JSON, { requests: [] });
      apDbMB.requests = apDbMB.requests || [];
      var blockRec = {
        id: "ph_" + new Date().getTime() + "_" + Math.floor(100 + Math.random() * 900),
        mualij: mKeyMB,
        date: dtMB,
        requestedStart: stMB,
        requestedMinutes: minsMB,
        approvedStart: stMB,
        approvedMinutes: minsMB,
        mode: "فون / دستی بکنگ",
        note: String(data.note || "فون پر بک شدہ").slice(0, 300),
        mualijNote: "",
        patientName: String(data.patientName || "فون بکنگ").trim(),
        patientContact: "phone_manual",
        status: "APPROVED",
        isManualBlock: true,
        createdAt: Utilities.formatDate(new Date(), "Asia/Karachi", "yyyy-MM-dd HH:mm")
      };
      apDbMB.requests.unshift(blockRec);
      apDbMB.requests = apDbMB.requests.slice(0, 1200);
      writeDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V154_FLEX_APPTS_JSON, apDbMB);
      return { ok: true, block: blockRec };
    } catch (err) { return { ok: false, error: String(err) }; }
  }

  if (action === "mualij_delete_manual_block_v155") {
    try {
      var delId = String(data.id || "").trim();
      var apDbDel = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V154_FLEX_APPTS_JSON, { requests: [] });
      apDbDel.requests = (apDbDel.requests || []).filter(function(r) { return r.id !== delId; });
      writeDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V154_FLEX_APPTS_JSON, apDbDel);
      return { ok: true };
    } catch (err) { return { ok: false, error: String(err) }; }
  }

  if (action === "translate_text_live_v29") {
    try {
      var txtTr = String(data.text || "").slice(0, 3500);
      var tgtTr = normLangCodeV29(data.targetLang || "ur");
      return { ok: true, translated: safeTranslateV29(txtTr, "", tgtTr), targetLang: tgtTr };
    } catch (err) { return { ok: false, error: String(err) }; }
  }


  // ============================================================================
  // --- v31.0 NEW: Play Store Data Deletion + Treatment Templates + Dashboard KPI ---
  // ============================================================================
  if (action === "patient_delete_my_data_v31") {
    try {
      var pKeyD = normKeyV154(data.patientContact || "");
      if (!pKeyD) return { ok: false, error: "رابطہ نمبر یا ای میل درکار ہے۔" };
      if (!verifyPatientSessionV31(data.patientContact, data.sessionToken)) {
        return { ok: false, error: "سیشن کی تصدیق ناکام ہو گئی۔ دوبارہ لاگ اِن کریں۔" };
      }
      // 1. Remove patient's messages/dreams
      var thD = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V154_THREADS_JSON, { items: [] });
      thD.items = (thD.items || []).filter(function(it) { return normKeyV154(it.patientContact) !== pKeyD; });
      writeDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V154_THREADS_JSON, thD);
      // 2. Remove patient's appointments
      var apD = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V154_FLEX_APPTS_JSON, { requests: [] });
      apD.requests = (apD.requests || []).filter(function(r) { return normKeyV154(r.patientContact) !== pKeyD; });
      writeDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V154_FLEX_APPTS_JSON, apD);
      // 3. Remove patient's assigned wazaif
      var wD = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V154_ASSIGNED_WAZAIF_JSON, { byPatient: {} });
      Object.keys(wD.byPatient || {}).forEach(function(k) {
        if (k.indexOf("::" + pKeyD) !== -1) delete wD.byPatient[k];
      });
      writeDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V154_ASSIGNED_WAZAIF_JSON, wD);
      try { PropertiesService.getScriptProperties().deleteProperty("PT_SES_" + String(data.patientContact || "").trim().toLowerCase()); } catch (e) {}
      return { ok: true, message: "آپ کا تمام ذاتی ڈیٹا کامیابی سے حذف کر دیا گیا ہے۔" };
    } catch (err) { return { ok: false, error: String(err) }; }
  }

  if (action === "mualij_list_templates_v31") {
    try {
      var mKeyTpl = normKeyV154(data.mualij || "central") || "central";
      var tDb = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V31_TEMPLATES_JSON, { byMualij: {} });
      var listTpl = (tDb.byMualij && tDb.byMualij[mKeyTpl]) ? tDb.byMualij[mKeyTpl] : [];
      return { ok: true, templates: listTpl };
    } catch (err) { return { ok: false, error: String(err) }; }
  }

  if (action === "mualij_save_template_v31") {
    try {
      var mKeyTS = normKeyV154(data.mualij || "central") || "central";
      var tName = String(data.name || "").trim().slice(0, 120);
      if (!tName) return { ok: false, error: "سانچے کا نام درج کریں۔" };
      var tDbS = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V31_TEMPLATES_JSON, { byMualij: {} });
      tDbS.byMualij = tDbS.byMualij || {};
      var arr = tDbS.byMualij[mKeyTS] || [];
      var tplObj = {
        id: "tpl_" + new Date().getTime(),
        name: tName,
        groupingMode: String(data.groupingMode || "time"),
        folders: Array.isArray(data.folders) ? data.folders : [],
        generalNote: String(data.generalNote || "").slice(0, 800),
        updatedAt: Utilities.formatDate(new Date(), "Asia/Karachi", "yyyy-MM-dd HH:mm")
      };
      arr.unshift(tplObj);
      tDbS.byMualij[mKeyTS] = arr.slice(0, 40);
      writeDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V31_TEMPLATES_JSON, tDbS);
      return { ok: true, template: tplObj };
    } catch (err) { return { ok: false, error: String(err) }; }
  }

  if (action === "mualij_delete_template_v31") {
    try {
      var mKeyTD = normKeyV154(data.mualij || "central") || "central";
      var delT = String(data.id || "").trim();
      var tDbD = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V31_TEMPLATES_JSON, { byMualij: {} });
      if (tDbD.byMualij && tDbD.byMualij[mKeyTD]) {
        tDbD.byMualij[mKeyTD] = tDbD.byMualij[mKeyTD].filter(function(x) { return x.id !== delT; });
        writeDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V31_TEMPLATES_JSON, tDbD);
      }
      return { ok: true };
    } catch (err) { return { ok: false, error: String(err) }; }
  }

  if (action === "mualij_get_dashboard_kpi_v31") {
    try {
      var mKeyK = normKeyV154(data.mualij || "central") || "central";
      var isOwnK = !!data.isOwner;
      var todayStr = Utilities.formatDate(new Date(), "Asia/Karachi", "yyyy-MM-dd");
      var apK = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V154_FLEX_APPTS_JSON, { requests: [] }).requests || [];
      var thK = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V154_THREADS_JSON, { items: [] }).items || [];
      var myAp = apK.filter(function(r) { return (isOwnK && normKeyV154(r.mualij) === "central") || normKeyV154(r.mualij) === mKeyK; });
      var myTh = thK.filter(function(m) { return (isOwnK && normKeyV154(m.mualij) === "central") || normKeyV154(m.mualij) === mKeyK; });
      var uniqPats = {};
      myAp.forEach(function(r) { if (r.patientContact && r.patientContact !== "phone_manual") uniqPats[normKeyV154(r.patientContact)] = 1; });
      myTh.forEach(function(m) { if (m.patientContact) uniqPats[normKeyV154(m.patientContact)] = 1; });
      return {
        ok: true,
        kpi: {
          totalPatients: Object.keys(uniqPats).length,
          todayAppts: myAp.filter(function(r) { return r.date === todayStr && r.status === "APPROVED"; }).length,
          pendingAppts: myAp.filter(function(r) { return r.status === "PENDING"; }).length,
          unrepliedMsgs: myTh.filter(function(m) { return !m.replyText; }).length,
          manualBlocks: myAp.filter(function(r) { return !!r.isManualBlock; }).length
        }
      };
    } catch (err) { return { ok: false, error: String(err) }; }
  }


  // ============================================================================
  // --- v40.0 NEW: Live Admin Text & Spelling Overrides (Auto 4-Language Sync) ---
  // ============================================================================
  var V33_OVERRIDES_JSON = "al_raqi_v33_text_overrides.json";

  if (action === "get_text_overrides_v33") {
    try {
      var ovDb = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V33_OVERRIDES_JSON, { rules: [] });
      return { ok: true, rules: Array.isArray(ovDb.rules) ? ovDb.rules : [] };
    } catch (err) { return { ok: false, rules: [], error: String(err) }; }
  }

  if (action === "admin_save_text_override_v33") {
    try {
      var findTxt = String(data.find || "").trim().slice(0, 600);
      var repUr = String(data.replaceUr || "").trim().slice(0, 600);
      if (!findTxt || !repUr) return { ok: false, error: "پرانا لفظ اور نیا درست متن دونوں درج کریں۔" };
      var repAr = String(data.replaceAr || "").trim().slice(0, 600) || safeTranslateV29(repUr, "ur", "ar");
      var repGb = String(data.replaceEnGb || "").trim().slice(0, 600) || safeTranslateV29(repUr, "ur", "en");
      var repUs = String(data.replaceEnUs || "").trim().slice(0, 600) || repGb;
      var ovDbS = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V33_OVERRIDES_JSON, { rules: [] });
      ovDbS.rules = Array.isArray(ovDbS.rules) ? ovDbS.rules : [];
      // Replace if same findTxt already exists
      ovDbS.rules = ovDbS.rules.filter(function(r) { return r.find !== findTxt; });
      var ruleObj = {
        id: "ov_" + new Date().getTime(),
        find: findTxt,
        replaceUr: repUr,
        replaceAr: repAr,
        replaceEnGb: repGb,
        replaceEnUs: repUs,
        updatedAt: Utilities.formatDate(new Date(), "Asia/Karachi", "yyyy-MM-dd HH:mm")
      };
      ovDbS.rules.unshift(ruleObj);
      ovDbS.rules = ovDbS.rules.slice(0, 150);
      writeDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V33_OVERRIDES_JSON, ovDbS);
      return { ok: true, rule: ruleObj, rules: ovDbS.rules };
    } catch (err) { logMaskedErrorV32("admin_save_text_override_v33", err); return { ok: false, error: String(err) }; }
  }

  if (action === "admin_delete_text_override_v33") {
    try {
      var delOvId = String(data.id || "").trim();
      var ovDbD = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V33_OVERRIDES_JSON, { rules: [] });
      ovDbD.rules = (ovDbD.rules || []).filter(function(r) { return r.id !== delOvId; });
      writeDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V33_OVERRIDES_JSON, ovDbD);
      return { ok: true, rules: ovDbD.rules };
    } catch (err) { return { ok: false, error: String(err) }; }
  }

  
  // ============================================================================
  // v34.0 PRIVATE PRACTITIONER FEE & PACKAGE CATEGORIES (STRICT PRIVACY ISOLATION)
  // Visible ONLY to that practitioner (in Blue App) and THEIR OWN registered patients (in Green App).
  // Never exposed to other practitioners or unregistered visitors. Zero Admin involvement.
  // ============================================================================
  if (action === "mualij_get_fee_packages_v34") {
    try {
      var mIdF = normKeyV154(data.mualij || "") || "";
      if (!mIdF || mIdF === "central") return { ok: true, feePackages: [], feePaymentNote: "" };
      var scDbF = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V154_SCHEDULES_JSON, { byMualij: {} });
      var recF = (scDbF.byMualij && scDbF.byMualij[mIdF]) ? scDbF.byMualij[mIdF] : {};
      return {
        ok: true,
        feePackages: Array.isArray(recF.feePackages) ? recF.feePackages : [],
        feePaymentNote: String(recF.feePaymentNote || "")
      };
    } catch (err) { logMaskedErrorV32("mualij_get_fee_packages_v34", err); return { ok: false, feePackages: [], feePaymentNote: "", error: String(err) }; }
  }

  if (action === "mualij_save_fee_packages_v34") {
    try {
      var mIdFS = normKeyV154(data.mualij || "") || "";
      if (!mIdFS || mIdFS === "central") return { ok: false, error: "درست معالج شناخت موجود نہیں۔" };
      var rawPkgs = Array.isArray(data.feePackages) ? data.feePackages : [];
      var cleanPkgs = [];
      for (var fi = 0; fi < rawPkgs.length && cleanPkgs.length < 40; fi++) {
        var it = rawPkgs[fi] || {};
        var cat = String(it.category || "").trim().slice(0, 120);
        var fee = String(it.fee || "").trim().slice(0, 80);
        var note = String(it.note || "").trim().slice(0, 260);
        if (cat && fee) {
          cleanPkgs.push({
            id: String(it.id || ("pkg_" + new Date().getTime() + "_" + fi)).slice(0, 48),
            category: cat,
            fee: fee,
            note: note
          });
        }
      }
      var cleanPayNote = String(data.feePaymentNote || "").trim().slice(0, 600);
      var scDbFS = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V154_SCHEDULES_JSON, { byMualij: {} });
      scDbFS.byMualij = scDbFS.byMualij || {};
      var prevFS = scDbFS.byMualij[mIdFS] || defaultScheduleV154();
      prevFS.feePackages = cleanPkgs;
      prevFS.feePaymentNote = cleanPayNote;
      prevFS.feeUpdatedAt = new Date().toISOString();
      scDbFS.byMualij[mIdFS] = prevFS;
      writeDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V154_SCHEDULES_JSON, scDbFS);
      return { ok: true, feePackages: cleanPkgs, feePaymentNote: cleanPayNote };
    } catch (err) { logMaskedErrorV32("mualij_save_fee_packages_v34", err); return { ok: false, error: String(err) }; }
  }

  if (action === "patient_get_mualij_fee_packages_v34") {
    try {
      var mIdP = normKeyV154(data.mualij || "") || "";
      var ptContact = String(data.patientContact || "").trim();
      if (!mIdP || mIdP === "central" || !ptContact) {
        return { ok: true, feePackages: [], feePaymentNote: "", restricted: true };
      }
      var scDbP = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V154_SCHEDULES_JSON, { byMualij: {} });
      var recP = (scDbP.byMualij && scDbP.byMualij[mIdP]) ? scDbP.byMualij[mIdP] : {};
      return {
        ok: true,
        feePackages: Array.isArray(recP.feePackages) ? recP.feePackages : [],
        feePaymentNote: String(recP.feePaymentNote || "")
      };
    } catch (err) { logMaskedErrorV32("patient_get_mualij_fee_packages_v34", err); return { ok: false, feePackages: [], feePaymentNote: "", error: String(err) }; }
  }

  
  // ============================================================================
  // v35.0 ADMIN ACCOUNT RECORD & FEE COLLECTION LEDGER + PRACTITIONER RECEIPT UPLOAD
  // Stored in Al_Raqi_Admin_Mahfoozat (JSON ledger) + Al_Raqi_Practitioner_Submissions (receipt images)
  // ============================================================================
  var V35_LEDGER_JSON = "al_raqi_admin_fee_ledger_v35.json";
  var V35_SUBMISSIONS_FOLDER_ID = "1qlmD4c2A0lYIcpd3CiTP9-8Tm3wCRMzf";

  if (action === "mualij_submit_fee_receipt_v35") {
    try {
      var mUser = normKeyV154(data.mualij || "") || "unknown";
      var mName = String(data.mualijName || mUser).trim().slice(0, 120);
      var amt = Number(data.amount || 0);
      if (!amt || amt <= 0) return { ok: false, error: "براہِ کرم جمع شدہ رقم درست درج کریں۔" };
      var curr = String(data.currency || "PKR").trim().slice(0, 12);
      var plan = String(data.plan || "ماہانہ فیس").trim().slice(0, 80);
      var payDate = String(data.payDate || Utilities.formatDate(new Date(), "Asia/Karachi", "yyyy-MM-dd")).trim().slice(0, 20);
      var payMethod = String(data.payMethod || "JazzCash / Easypaisa").trim().slice(0, 60);
      var tid = String(data.tid || "").trim().slice(0, 80);
      var note = String(data.note || "").trim().slice(0, 350);
      var receiptUrl = "";
      var receiptFileName = "";
      if (data.receiptBase64 && String(data.receiptBase64).length > 30) {
        try {
          var b64Clean = String(data.receiptBase64).replace(/^data:[^;]+;base64,/, "");
          var mime = String(data.receiptMime || "image/jpeg").trim();
          var ext = mime.indexOf("png") !== -1 ? "png" : (mime.indexOf("pdf") !== -1 ? "pdf" : "jpg");
          var fName = "FeeReceipt_" + mUser + "_" + Utilities.formatDate(new Date(), "Asia/Karachi", "yyyyMMdd_HHmmss") + "." + ext;
          var blob = Utilities.newBlob(Utilities.base64Decode(b64Clean), mime, fName);
          var subFolder = DriveApp.getFolderById(V35_SUBMISSIONS_FOLDER_ID);
          var savedFile = subFolder.createFile(blob);
          receiptUrl = savedFile.getUrl();
          receiptFileName = fName;
        } catch (upErr) {
          logMaskedErrorV32("mualij_submit_fee_receipt_upload", upErr);
        }
      }
      var lDb = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V35_LEDGER_JSON, { entries: [] });
      lDb.entries = Array.isArray(lDb.entries) ? lDb.entries : [];
      var rec = {
        id: "fee_" + new Date().getTime() + "_" + Math.floor(Math.random() * 1000),
        mualij: mUser,
        mualijName: mName,
        amount: amt,
        currency: curr,
        plan: plan,
        payDate: payDate,
        payMethod: payMethod,
        tid: tid,
        note: note,
        receiptUrl: receiptUrl,
        receiptFileName: receiptFileName,
        status: "PENDING",
        source: "MUALIJ_UPLOAD",
        createdAt: Utilities.formatDate(new Date(), "Asia/Karachi", "yyyy-MM-dd HH:mm")
      };
      lDb.entries.unshift(rec);
      lDb.entries = lDb.entries.slice(0, 1500);
      writeDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V35_LEDGER_JSON, lDb);
      return { ok: true, entry: rec };
    } catch (err) { logMaskedErrorV32("mualij_submit_fee_receipt_v35", err); return { ok: false, error: String(err) }; }
  }

  if (action === "mualij_my_fee_receipts_v35") {
    try {
      var mSelf = normKeyV154(data.mualij || "") || "";
      if (!mSelf) return { ok: true, entries: [] };
      var lDbM = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V35_LEDGER_JSON, { entries: [] });
      var mine = (lDbM.entries || []).filter(function(e) { return normKeyV154(e.mualij || "") === mSelf; });
      return { ok: true, entries: mine.slice(0, 100) };
    } catch (err) { return { ok: false, entries: [], error: String(err) }; }
  }

  if (action === "admin_fee_ledger_list_v35") {
    try {
      var lDbA = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V35_LEDGER_JSON, { entries: [] });
      var list = Array.isArray(lDbA.entries) ? lDbA.entries : [];
      var curYm = Utilities.formatDate(new Date(), "Asia/Karachi", "yyyy-MM");
      var totalPaid = 0, monthPaid = 0, totalPending = 0, countPending = 0;
      list.forEach(function(e) {
        var a = Number(e.amount || 0);
        if (e.status === "PAID") {
          totalPaid += a;
          if (String(e.payDate || "").indexOf(curYm) === 0) monthPaid += a;
        } else if (e.status === "PENDING" || e.status === "PARTIAL") {
          totalPending += a;
          countPending++;
        }
      });
      return {
        ok: true,
        entries: list,
        summary: { totalPaid: totalPaid, monthPaid: monthPaid, totalPending: totalPending, countPending: countPending, totalEntries: list.length }
      };
    } catch (err) { return { ok: false, entries: [], error: String(err) }; }
  }

  if (action === "admin_fee_ledger_save_v35") {
    try {
      var mNameA = String(data.mualijName || "").trim().slice(0, 120);
      var mUserA = normKeyV154(data.mualij || mNameA) || "manual";
      var amtA = Number(data.amount || 0);
      if (!mNameA || !amtA || amtA <= 0) return { ok: false, error: "معالج کا نام اور درست رقم درج کریں۔" };
      var lDbS = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V35_LEDGER_JSON, { entries: [] });
      lDbS.entries = Array.isArray(lDbS.entries) ? lDbS.entries : [];
      var recA = {
        id: "fee_" + new Date().getTime() + "_" + Math.floor(Math.random() * 1000),
        mualij: mUserA,
        mualijName: mNameA,
        amount: amtA,
        currency: String(data.currency || "PKR").trim().slice(0, 12),
        plan: String(data.plan || "ماہانہ فیس").trim().slice(0, 80),
        payDate: String(data.payDate || Utilities.formatDate(new Date(), "Asia/Karachi", "yyyy-MM-dd")).trim().slice(0, 20),
        payMethod: String(data.payMethod || "نقد / بینک").trim().slice(0, 60),
        tid: String(data.tid || "").trim().slice(0, 80),
        note: String(data.note || "").trim().slice(0, 350),
        receiptUrl: "",
        receiptFileName: "",
        status: String(data.status || "PAID").toUpperCase(),
        source: "ADMIN_MANUAL",
        createdAt: Utilities.formatDate(new Date(), "Asia/Karachi", "yyyy-MM-dd HH:mm")
      };
      lDbS.entries.unshift(recA);
      lDbS.entries = lDbS.entries.slice(0, 1500);
      writeDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V35_LEDGER_JSON, lDbS);
      return { ok: true, entry: recA };
    } catch (err) { logMaskedErrorV32("admin_fee_ledger_save_v35", err); return { ok: false, error: String(err) }; }
  }

  if (action === "admin_fee_ledger_update_status_v35") {
    try {
      var targetId = String(data.id || "").trim();
      var newStatus = String(data.status || "PAID").toUpperCase();
      var adminNote = String(data.adminNote || "").trim().slice(0, 200);
      var lDbU = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V35_LEDGER_JSON, { entries: [] });
      var found = false;
      lDbU.entries = (lDbU.entries || []).map(function(e) {
        if (e.id === targetId) {
          e.status = newStatus;
          if (adminNote) e.adminNote = adminNote;
          e.verifiedAt = Utilities.formatDate(new Date(), "Asia/Karachi", "yyyy-MM-dd HH:mm");
          found = true;
        }
        return e;
      });
      if (!found) return { ok: false, error: "اندراج نہیں ملا۔" };
      writeDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V35_LEDGER_JSON, lDbU);
      return { ok: true };
    } catch (err) { return { ok: false, error: String(err) }; }
  }

  if (action === "admin_fee_ledger_delete_v35") {
    try {
      var delId = String(data.id || "").trim();
      var lDbD = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V35_LEDGER_JSON, { entries: [] });
      lDbD.entries = (lDbD.entries || []).filter(function(e) { return e.id !== delId; });
      writeDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V35_LEDGER_JSON, lDbD);
      return { ok: true };
    } catch (err) { return { ok: false, error: String(err) }; }
  }

  
  // ============================================================================
  // v36.0 ADMIN PAYMENT ACCOUNTS SETTINGS + PRACTITIONER MULTI-CRORE WIRD COUNTER CLOUD SYNC
  // ============================================================================
  var V36_PAY_ACCOUNTS_JSON = "al_raqi_admin_payment_accounts_v36.json";
  var V36_WIRD_COUNTERS_JSON = "al_raqi_mualij_wird_counters_v36.json";

  if (action === "get_admin_payment_accounts_v36") {
    try {
      var pDb = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V36_PAY_ACCOUNTS_JSON, {
        accountTitle: "",
        jazzCash: "",
        easypaisa: "",
        bankName: "",
        bankAccount: "",
        bankIban: "",
        intlDetails: "",
        plansText: "ماہانہ، سہ ماہی یا سالانہ فیس کی تفصیل ایڈمن سیٹنگز سے اپ ڈیٹ کی جائے گی۔",
        extraNote: ""
      });
      return { ok: true, config: pDb };
    } catch (err) { return { ok: false, config: {}, error: String(err) }; }
  }

  if (action === "admin_save_payment_accounts_v36") {
    try {
      var cfg = data.config || {};
      var cleanCfg = {
        accountTitle: String(cfg.accountTitle || "").trim().slice(0, 120),
        jazzCash: String(cfg.jazzCash || "").trim().slice(0, 80),
        easypaisa: String(cfg.easypaisa || "").trim().slice(0, 80),
        bankName: String(cfg.bankName || "").trim().slice(0, 100),
        bankAccount: String(cfg.bankAccount || "").trim().slice(0, 80),
        bankIban: String(cfg.bankIban || "").trim().slice(0, 80),
        intlDetails: String(cfg.intlDetails || "").trim().slice(0, 300),
        plansText: String(cfg.plansText || "").trim().slice(0, 500),
        extraNote: String(cfg.extraNote || "").trim().slice(0, 350),
        updatedAt: Utilities.formatDate(new Date(), "Asia/Karachi", "yyyy-MM-dd HH:mm")
      };
      writeDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V36_PAY_ACCOUNTS_JSON, cleanCfg);
      return { ok: true, config: cleanCfg };
    } catch (err) { logMaskedErrorV32("admin_save_payment_accounts_v36", err); return { ok: false, error: String(err) }; }
  }

  if (action === "mualij_get_wird_counters_v36") {
    try {
      var mW = normKeyV154(data.mualij || "") || "";
      if (!mW) return { ok: true, wirds: [] };
      var wDb = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V36_WIRD_COUNTERS_JSON, { byMualij: {} });
      var listW = (wDb.byMualij && Array.isArray(wDb.byMualij[mW])) ? wDb.byMualij[mW] : [];
      return { ok: true, wirds: listW };
    } catch (err) { return { ok: false, wirds: [], error: String(err) }; }
  }

  if (action === "mualij_save_wird_counters_v36") {
    try {
      var mWS = normKeyV154(data.mualij || "") || "";
      if (!mWS) return { ok: false, error: "معالج کی شناخت موجود نہیں۔" };
      var rawW = Array.isArray(data.wirds) ? data.wirds.slice(0, 250) : [];
      var cleanW = rawW.map(function(w) {
        return {
          id: String(w.id || ("w_" + new Date().getTime())).slice(0, 48),
          title: String(w.title || "ورد").trim().slice(0, 140),
          target: Math.max(0, Math.min(9999999999, Math.floor(Number(w.target || 0)))),
          total: Math.max(0, Math.min(9999999999, Math.floor(Number(w.total || 0)))),
          logs: Array.isArray(w.logs) ? w.logs.slice(0, 120).map(function(lg) {
            return { date: String(lg.date || "").slice(0, 16), count: Math.max(0, Math.floor(Number(lg.count || 0))) };
          }) : [],
          updatedAt: String(w.updatedAt || "").slice(0, 32)
        };
      });
      var wDbS = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V36_WIRD_COUNTERS_JSON, { byMualij: {} });
      wDbS.byMualij = wDbS.byMualij || {};
      wDbS.byMualij[mWS] = cleanW;
      writeDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V36_WIRD_COUNTERS_JSON, wDbS);
      return { ok: true, wirds: cleanW };
    } catch (err) { logMaskedErrorV32("mualij_save_wird_counters_v36", err); return { ok: false, error: String(err) }; }
  }

  
  // ============================================================================
  // v37.0 PRACTITIONER SELF-SERVICE PORTABLE BACKUP & 1-CLICK RESTORE
  // Strictly isolated per practitioner (exports & restores ONLY that practitioner's own data).
  // ============================================================================
  if (action === "mualij_export_my_backup_v37") {
    try {
      var mExp = normKeyV154(data.mualij || "") || "";
      if (!mExp) return { ok: false, error: "معالج کی شناخت موجود نہیں۔" };
      var scDbE = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V154_SCHEDULES_JSON, { byMualij: {} });
      var mySched = (scDbE.byMualij && scDbE.byMualij[mExp]) ? scDbE.byMualij[mExp] : null;
      var wDbE = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V36_WIRD_COUNTERS_JSON, { byMualij: {} });
      var myWirds = (wDbE.byMualij && Array.isArray(wDbE.byMualij[mExp])) ? wDbE.byMualij[mExp] : [];
      var tDbE = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V31_TEMPLATES_JSON, { byMualij: {} });
      var myTemplates = (tDbE.byMualij && Array.isArray(tDbE.byMualij[mExp])) ? tDbE.byMualij[mExp] : [];
      var lDbE = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V35_LEDGER_JSON, { entries: [] });
      var myReceipts = (lDbE.entries || []).filter(function(e) { return normKeyV154(e.mualij || "") === mExp; });
      return {
        ok: true,
        backup: {
          schema: "AL_RAQI_MUALIJ_BACKUP_V1",
          exportedAt: new Date().toISOString(),
          mualij: mExp,
          schedule: mySched,
          wirds: myWirds,
          templates: myTemplates,
          feeReceipts: myReceipts
        }
      };
    } catch (err) { logMaskedErrorV32("mualij_export_my_backup_v37", err); return { ok: false, error: String(err) }; }
  }

  if (action === "mualij_restore_my_backup_v37") {
    try {
      var mRes = normKeyV154(data.mualij || "") || "";
      if (!mRes) return { ok: false, error: "معالج کی شناخت موجود نہیں۔" };
      var pkg = data.backup || {};
      if (pkg.schema !== "AL_RAQI_MUALIJ_BACKUP_V1") {
        return { ok: false, error: "یہ درست الراقی معالج بیک اپ فائل نہیں ہے۔" };
      }
      var restored = { schedule: false, wirds: 0, templates: 0 };
      if (pkg.schedule && typeof pkg.schedule === "object") {
        var scDbR = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V154_SCHEDULES_JSON, { byMualij: {} });
        scDbR.byMualij = scDbR.byMualij || {};
        scDbR.byMualij[mRes] = Object.assign({}, pkg.schedule, { restoredAt: new Date().toISOString() });
        writeDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V154_SCHEDULES_JSON, scDbR);
        restored.schedule = true;
      }
      if (Array.isArray(pkg.wirds) && pkg.wirds.length) {
        var wDbR = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V36_WIRD_COUNTERS_JSON, { byMualij: {} });
        wDbR.byMualij = wDbR.byMualij || {};
        wDbR.byMualij[mRes] = pkg.wirds.slice(0, 250);
        writeDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V36_WIRD_COUNTERS_JSON, wDbR);
        restored.wirds = wDbR.byMualij[mRes].length;
      }
      if (Array.isArray(pkg.templates) && pkg.templates.length) {
        var tDbR = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V31_TEMPLATES_JSON, { byMualij: {} });
        tDbR.byMualij = tDbR.byMualij || {};
        tDbR.byMualij[mRes] = pkg.templates.slice(0, 50);
        writeDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V31_TEMPLATES_JSON, tDbR);
        restored.templates = tDbR.byMualij[mRes].length;
      }
      return { ok: true, restored: restored };
    } catch (err) { logMaskedErrorV32("mualij_restore_my_backup_v37", err); return { ok: false, error: String(err) }; }
  }

  
  // ============================================================================
  // v38.0 MAX-3 ACTIVE DEVICES PER PRACTITIONER + DIRECT PATIENT REGISTRATION ADMIN ALERT
  // ============================================================================
  var V38_DEVICES_JSON = "al_raqi_device_limits_v38.json";
  var V38_ADMIN_ALERT_EMAIL = "afzaltahir2020@gmail.com";

  if (action === "check_register_device_v38") {
    try {
      var uKey = normKeyV154(data.username || "") || "";
      var devId = String(data.deviceId || "").trim().slice(0, 80);
      var devLabel = String(data.deviceLabel || "Device").trim().slice(0, 80);
      var isOwnerFlag = !!data.isOwner;
      if (isOwnerFlag || !uKey || uKey === "admin" || uKey === "central") {
        return { ok: true, unrestricted: true, limit: 3 };
      }
      if (!devId) return { ok: true, limit: 3 };
      var dDb = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V38_DEVICES_JSON, { byUser: {} });
      dDb.byUser = dDb.byUser || {};
      var list = Array.isArray(dDb.byUser[uKey]) ? dDb.byUser[uKey] : [];
      var nowStr = Utilities.formatDate(new Date(), "Asia/Karachi", "yyyy-MM-dd HH:mm");
      var found = false;
      for (var i = 0; i < list.length; i++) {
        if (list[i].deviceId === devId) {
          list[i].lastSeen = nowStr;
          list[i].label = devLabel;
          found = true;
          break;
        }
      }
      if (!found) {
        if (list.length >= 3) {
          return {
            ok: false,
            limitExceeded: true,
            limit: 3,
            count: list.length,
            devices: list,
            error: "اس معالج اکاؤنٹ پر پہلے ہی زیادہ سے زیادہ ۳ ڈیوائسز (لیپ ٹاپ/موبائل) فعال ہیں۔ نئی ڈیوائس پر لاگ اِن کرنے کے لیے پرانی کسی ایک ڈیوائس سے لاگ آؤٹ کریں یا ایڈمن سے ڈیوائس لسٹ ری سیٹ کروائیں۔"
          };
        }
        list.push({ deviceId: devId, label: devLabel, firstSeen: nowStr, lastSeen: nowStr });
      }
      dDb.byUser[uKey] = list;
      writeDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V38_DEVICES_JSON, dDb);
      return { ok: true, count: list.length, limit: 3, devices: list };
    } catch (err) { logMaskedErrorV32("check_register_device_v38", err); return { ok: true, limit: 3 }; }
  }

  if (action === "mualij_logout_device_v38") {
    try {
      var uKeyL = normKeyV154(data.username || "") || "";
      var devIdL = String(data.deviceId || "").trim();
      if (!uKeyL || !devIdL) return { ok: true };
      var dDbL = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V38_DEVICES_JSON, { byUser: {} });
      if (dDbL.byUser && Array.isArray(dDbL.byUser[uKeyL])) {
        dDbL.byUser[uKeyL] = dDbL.byUser[uKeyL].filter(function(d) { return d.deviceId !== devIdL; });
        writeDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V38_DEVICES_JSON, dDbL);
      }
      return { ok: true };
    } catch (err) { return { ok: false, error: String(err) }; }
  }

  if (action === "admin_reset_devices_v38") {
    try {
      var uKeyR = normKeyV154(data.username || "") || "";
      if (!uKeyR) return { ok: false, error: "معالج کا یوزر نیم درج کریں۔" };
      var dDbR = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V38_DEVICES_JSON, { byUser: {} });
      dDbR.byUser = dDbR.byUser || {};
      dDbR.byUser[uKeyR] = [];
      writeDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V38_DEVICES_JSON, dDbR);
      return { ok: true, resetUser: uKeyR };
    } catch (err) { return { ok: false, error: String(err) }; }
  }

  if (action === "log_direct_patient_reg_v38") {
    try {
      var ptN = String(data.name || "").trim().slice(0, 120);
      var ptC = String(data.contact || "").trim().slice(0, 120);
      var ptM = normKeyV154(data.mualij || "central") || "central";
      if (!ptN || !ptC) return { ok: false };
      var targetMualijV432 = (ptM === "alraqi" || !ptM) ? "central" : ptM;
      var tsNow = Utilities.formatDate(new Date(), "Asia/Karachi", "yyyy-MM-dd HH:mm");
      // 1. Add visible entry into central unassigned threads so Admin sees them immediately in Assign/Inbox!
      var thDbR = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V154_THREADS_JSON, { items: [] });
      thDbR.items = Array.isArray(thDbR.items) ? thDbR.items : [];
      var alreadyLogged = thDbR.items.some(function(it) {
        return normKeyV154(it.patientContact) === normKeyV154(ptC) && it.msgType === "نیا سائل رجسٹریشن";
      });
      if (!alreadyLogged) {
        thDbR.items.unshift({
          id: "reg_" + new Date().getTime(),
          mualij: targetMualijV432,
          patientName: ptN,
          patientContact: ptC,
          msgType: "نیا سائل رجسٹریشن",
          text: "🆕 نیا براہِ راست سائل بغیر معالج کوڈ کے رجسٹر ہوا ہے — معالج تفویض کا منتظر۔",
          replyText: "",
          createdAt: tsNow
        });
        thDbR.items = thDbR.items.slice(0, 1200);
        writeDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V154_THREADS_JSON, thDbR);
        // 2. Send instant Admin email alert
        try {
          MailApp.sendEmail({
            to: V38_ADMIN_ALERT_EMAIL,
            subject: "🆕 نیا براہِ راست سائل رجسٹر ہوا — الراقی (" + ptN + ")",
            body: "السلام علیکم،\n\nالراقی سبز مریض ایپ پر ایک نیا سائل بغیر معالج کوڈ کے براہِ راست رجسٹر ہوا ہے:\n\n• نام: " + ptN + "\n• رابطہ / ای میل: " + ptC + "\n• وقت: " + tsNow + "\n\nیہ سائل آپ کی نیلی معالج ایپ کے «🟢 علاج گاہ و اوقات ← تفویضِ مریض» ٹیب میں شامل کر دیا گیا ہے تاکہ آپ اسے مناسب معالج ریفر کر سکیں۔"
          });
        } catch (mailErr) { logMaskedErrorV32("log_direct_patient_reg_mail", mailErr); }
      }
      return { ok: true, notified: !alreadyLogged };
    } catch (err) { logMaskedErrorV32("log_direct_patient_reg_v38", err); return { ok: false, error: String(err) }; }
  }

  
  // ============================================================================
  // v39.0 MONTHLY ADMIN EXECUTIVE SUMMARY + WEEKLY PATIENT PROGRESS CHECK-IN
  // ============================================================================
  var V39_CHECKINS_JSON = "al_raqi_patient_checkins_v39.json";

  if (action === "patient_save_checkin_v39") {
    try {
      var mIdC = normKeyV154(data.mualij || "central") || "central";
      var pNameC = String(data.patientName || "سائل").trim().slice(0, 120);
      var pContC = String(data.patientContact || "").trim().slice(0, 120);
      var mood = String(data.status || "").trim().slice(0, 100);
      var note = String(data.note || "").trim().slice(0, 300);
      if (!pContC || !mood) return { ok: false, error: "مریض کی شناخت اور کیفیت درکار ہے۔" };
      var cDb = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V39_CHECKINS_JSON, { items: [] });
      cDb.items = Array.isArray(cDb.items) ? cDb.items : [];
      var item = {
        id: "chk_" + new Date().getTime(),
        mualij: mIdC,
        patientName: pNameC,
        patientContact: pContC,
        status: mood,
        note: note,
        createdAt: Utilities.formatDate(new Date(), "Asia/Karachi", "yyyy-MM-dd HH:mm")
      };
      cDb.items.unshift(item);
      cDb.items = cDb.items.slice(0, 1200);
      writeDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V39_CHECKINS_JSON, cDb);
      return { ok: true, item: item };
    } catch (err) { logMaskedErrorV32("patient_save_checkin_v39", err); return { ok: false, error: String(err) }; }
  }

  if (action === "mualij_get_checkins_v39") {
    try {
      var mIdG = normKeyV154(data.mualij || "central") || "central";
      var isOwnG = !!data.isOwner;
      var cDbG = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V39_CHECKINS_JSON, { items: [] });
      var listG = (cDbG.items || []).filter(function(it) {
        return isOwnG || normKeyV154(it.mualij) === mIdG;
      });
      return { ok: true, items: listG.slice(0, 150) };
    } catch (err) { return { ok: false, items: [], error: String(err) }; }
  }

  if (action === "admin_monthly_summary_v39") {
    try {
      var ym = String(data.yearMonth || Utilities.formatDate(new Date(), "Asia/Karachi", "yyyy-MM")).trim();
      var lDb = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, "al_raqi_admin_fee_ledger_v35.json", { entries: [] });
      var thDb = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V154_THREADS_JSON, { items: [] });
      var lnkDb = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V154_PATIENT_LINKS_JSON, { map: {} });
      var monthPaid = 0, monthPending = 0, monthReceipts = 0;
      (lDb.entries || []).forEach(function(e) {
        if (String(e.payDate || e.createdAt || "").indexOf(ym) === 0) {
          monthReceipts++;
          if (e.status === "PAID") monthPaid += Number(e.amount || 0);
          else monthPending += Number(e.amount || 0);
        }
      });
      var directRegs = (thDb.items || []).filter(function(it) {
        return it.msgType === "نیا سائل رجسٹریشن" && String(it.createdAt || "").indexOf(ym) === 0;
      }).length;
      var assignedTotal = Object.keys(lnkDb.map || {}).length;
      var activePractitioners = 0, expiringSoon = [];
      try {
        var ssU = SpreadsheetApp.openById("1ovKy0e9ew7M0Q18L7PuCxcJYLgSWqEjX6S3s5FW5Dts");
        var uSh = ssU.getSheetByName("Users");
        if (uSh) {
          var rows = uSh.getDataRange().getValues();
          var nowMs = new Date().getTime();
          for (var r = 1; r < rows.length; r++) {
            var st = String(rows[r][4] || "").toUpperCase();
            if (st === "APPROVED" || st === "ACTIVE") {
              activePractitioners++;
              var expStr = String(rows[r][5] || "").trim();
              if (expStr) {
                var expMs = new Date(expStr).getTime();
                var dLeft = Math.ceil((expMs - nowMs) / 86400000);
                if (!isNaN(dLeft) && dLeft >= -3 && dLeft <= 3) {
                  expiringSoon.push({ username: String(rows[r][0] || ""), name: String(rows[r][1] || rows[r][0] || ""), daysLeft: dLeft, expiry: expStr });
                }
              }
            }
          }
        }
      } catch (ue) {}
      return {
        ok: true,
        summary: {
          yearMonth: ym,
          activePractitioners: activePractitioners,
          monthPaid: monthPaid,
          monthPending: monthPending,
          monthReceipts: monthReceipts,
          directRegs: directRegs,
          assignedTotal: assignedTotal,
          expiringSoon: expiringSoon
        }
      };
    } catch (err) { logMaskedErrorV32("admin_monthly_summary_v39", err); return { ok: false, error: String(err) }; }
  }

  
  // =========================================================================
  // v41.0: PURE-ARABIC AZKAR VAULT (ZERO BOOK/AUTHOR NAME, ZERO FIXED COUNT)
  // =========================================================================
  if (action === "get_arabic_azkar_vault_v41") {
    var vaultV41 = [
      { id: "az01", cat: "تسبیح و تحمید", ar: "سُبْحَانَ اللَّهِ وَبِحَمْدِهِ، سُبْحَانَ اللَّهِ الْعَظِيمِ" },
      { id: "az02", cat: "تسبیح و تحمید", ar: "سُبْحَانَ اللَّهِ، وَالْحَمْدُ لِلَّهِ، وَلَا إِلَهَ إِلَّا اللَّهُ، وَاللَّهُ أَكْبَرُ" },
      { id: "az03", cat: "تسبیح و تحمید", ar: "لَا إِلَهَ إِلَّا اللَّهُ وَحْدَهُ لَا شَرِيكَ لَهُ، لَهُ الْمُلْكُ وَلَهُ الْحَمْدُ وَهُوَ عَلَى كُلِّ شَيْءٍ قَدِيرٌ" },
      { id: "az04", cat: "تسبیح و تحمید", ar: "لَا حَوْلَ وَلَا قُوَّةَ إِلَّا بِاللَّهِ الْعَلِيِّ الْعَظِيمِ" },
      { id: "az05", cat: "تسبیح و تحمید", ar: "سُبْحَانَ اللَّهِ وَبِحَمْدِهِ عَدَدَ خَلْقِهِ، وَرِضَا نَفْسِهِ، وَزِنَةَ عَرْشِهِ، وَمِدَادَ كَلِمَاتِهِ" },
      { id: "az06", cat: "تسبیح و تحمید", ar: "الْحَمْدُ لِلَّهِ رَبِّ الْعَالَمِينَ" },
      { id: "az07", cat: "تسبیح و تحمید", ar: "لَا إِلَهَ إِلَّا اللَّهُ الْمَلِكُ الْحَقُّ الْمُبِينُ" },
      { id: "az08", cat: "تسبیح و تحمید", ar: "يَا حَيُّ يَا قَيُّومُ بِرَحْمَتِكَ أَسْتَغِيثُ" },
      { id: "az09", cat: "استغفار و توبہ", ar: "أَسْتَغْفِرُ اللَّهَ الْعَظِيمَ الَّذِي لَا إِلَهَ إِلَّا هُوَ الْحَيَّ الْقَيُّومَ وَأَتُوبُ إِلَيْهِ" },
      { id: "az10", cat: "استغفار و توبہ", ar: "أَسْتَغْفِرُ اللَّهَ رَبِّي مِنْ كُلِّ ذَنْبٍ وَأَتُوبُ إِلَيْهِ" },
      { id: "az11", cat: "استغفار و توبہ", ar: "رَبِّ اغْفِرْ لِي وَتُبْ عَلَيَّ إِنَّكَ أَنْتَ التَّوَّابُ الرَّحِيمُ" },
      { id: "az12", cat: "استغفار و توبہ", ar: "اللَّهُمَّ أَنْتَ رَبِّي لَا إِلَهَ إِلَّا أَنْتَ، خَلَقْتَنِي وَأَنَا عَبْدُكَ، وَأَنَا عَلَى عَهْدِكَ وَوَعْدِكَ مَا اسْتَطَعْتُ، أَعُوذُ بِكَ مِنْ شَرِّ مَا صَنَعْتُ، أَبُوءُ لَكَ بِنِعْمَتِكَ عَلَيَّ، وَأَبُوءُ بِذَنْبِي فَاغْفِرْ لِي فَإِنَّهُ لَا يَغْفِرُ الذُّنُوبَ إِلَّا أَنْتَ" },
      { id: "az13", cat: "استغفار و توبہ", ar: "لَا إِلَهَ إِلَّا أَنْتَ سُبْحَانَكَ إِنِّي كُنْتُ مِنَ الظَّالِمِينَ" },
      { id: "az14", cat: "درود شریف", ar: "اللَّهُمَّ صَلِّ عَلَى مُحَمَّدٍ وَعَلَى آلِ مُحَمَّدٍ كَمَا صَلَّيْتَ عَلَى إِبْرَاهِيمَ وَعَلَى آلِ إِبْرَاهِيمَ إِنَّكَ حَمِيدٌ مَجِيدٌ، اللَّهُمَّ بَارِكْ عَلَى مُحَمَّدٍ وَعَلَى آلِ مُحَمَّدٍ كَمَا بَارَكْتَ عَلَى إِبْرَاهِيمَ وَعَلَى آلِ إِبْرَاهِيمَ إِنَّكَ حَمِيدٌ مَجِيدٌ" },
      { id: "az15", cat: "درود شریف", ar: "صَلَّى اللَّهُ عَلَى النَّبِيِّ الْأُمِّيِّ وَآلِهِ وَسَلَّمَ" },
      { id: "az16", cat: "درود شریف", ar: "اللَّهُمَّ صَلِّ وَسَلِّمْ عَلَى نَبِيِّنَا مُحَمَّدٍ" },
      { id: "az17", cat: "درود شریف", ar: "اللَّهُمَّ صَلِّ عَلَى سَيِّدِنَا مُحَمَّدٍ طِبِّ الْقُلُوبِ وَدَوَائِهَا، وَعَافِيَةِ الْأَبْدَانِ وَشِفَائِهَا، وَنُورِ الْأَبْصَارِ وَضِيَائِهَا، وَعَلَى آلِهِ وَصَحْبِهِ وَسَلِّمْ" },
      { id: "az18", cat: "تحفظ و حصار", ar: "بِسْمِ اللَّهِ الَّذِي لَا يَضُرُّ مَعَ اسْمِهِ شَيْءٌ فِي الْأَرْضِ وَلَا فِي السَّمَاءِ وَهُوَ السَّمِيعُ الْعَلِيمُ" },
      { id: "az19", cat: "تحفظ و حصار", ar: "أَعُوذُ بِكَلِمَاتِ اللَّهِ التَّامَّاتِ مِنْ شَرِّ مَا خَلَقَ" },
      { id: "az20", cat: "تحفظ و حصار", ar: "أَعُوذُ بِكَلِمَاتِ اللَّهِ التَّامَّةِ مِنْ كُلِّ شَيْطَانٍ وَهَامَّةٍ، وَمِنْ كُلِّ عَيْنٍ لَامَّةٍ" },
      { id: "az21", cat: "تحفظ و حصار", ar: "حَسْبِيَ اللَّهُ لَا إِلَهَ إِلَّا هُوَ عَلَيْهِ تَوَكَّلْتُ وَهُوَ رَبُّ الْعَرْشِ الْعَظِيمِ" },
      { id: "az22", cat: "تحفظ و حصار", ar: "حَسْبُنَا اللَّهُ وَنِعْمَ الْوَكِيلُ، نِعْمَ الْمَوْلَى وَنِعْمَ النَّصِيرُ" },
      { id: "az23", cat: "تحفظ و حصار", ar: "فَاللَّهُ خَيْرٌ حَافِظًا وَهُوَ أَرْحَمُ الرَّاحِمِينَ" },
      { id: "az24", cat: "تحفظ و حصار", ar: "وَلَا يَئُودُهُ حِفْظُهُمَا وَهُوَ الْعَلِيُّ الْعَظِيمُ" },
      { id: "az25", cat: "تحفظ و حصار", ar: "سَلَامٌ قَوْلًا مِنْ رَبٍّ رَحِيمٍ" },
      { id: "az26", cat: "تحفظ و حصار", ar: "اللَّهُمَّ احْفَظْنِي مِنْ بَيْنِ يَدَيَّ وَمِنْ خَلْفِي وَعَنْ يَمِينِي وَعَنْ شِمَالِي وَمِنْ فَوْقِي وَأَعُوذُ بِعَظَمَتِكَ أَنْ أُغْتَالَ مِنْ تَحْتِي" },
      { id: "az27", cat: "تحفظ و حصار", ar: "رَبِّ أَعُوذُ بِكَ مِنْ هَمَزَاتِ الشَّيَاطِينِ وَأَعُوذُ بِكَ رَبِّ أَنْ يَحْضُرُونِ" },
      { id: "az28", cat: "تحفظ و حصار", ar: "قُلْ هُوَ اللَّهُ أَحَدٌ ۞ اللَّهُ الصَّمَدُ ۞ لَمْ يَلِدْ وَلَمْ يُولَدْ ۞ وَلَمْ يَكُنْ لَهُ كُفُوًا أَحَدٌ" },
      { id: "az29", cat: "تحفظ و حصار", ar: "قُلْ أَعُوذُ بِرَبِّ الْفَلَقِ ۞ مِنْ شَرِّ مَا خَلَقَ ۞ وَمِنْ شَرِّ غَاسِقٍ إِذَا وَقَبَ ۞ وَمِنْ شَرِّ النَّفَّاثَاتِ فِي الْعُقَدِ ۞ وَمِنْ شَرِّ حَاسِدٍ إِذَا حَسَدَ" },
      { id: "az30", cat: "تحفظ و حصار", ar: "قُلْ أَعُوذُ بِرَبِّ النَّاسِ ۞ مَلِكِ النَّاسِ ۞ إِلَهِ النَّاسِ ۞ مِنْ شَرِّ الْوَسْوَاسِ الْخَنَّاسِ ۞ الَّذِي يُوَسْوِسُ فِي صُدُورِ النَّاسِ ۞ مِنَ الْجِنَّةِ وَالنَّاسِ" },
      { id: "az31", cat: "شفاء و عافیت", ar: "اللَّهُمَّ رَبَّ النَّاسِ أَذْهِبِ الْبَاسَ، اشْفِهِ وَأَنْتَ الشَّافِي، لَا شِفَاءَ إِلَّا شِفَاؤُكَ، شِفَاءً لَا يُغَادِرُ سَقَمًا" },
      { id: "az32", cat: "شفاء و عافیت", ar: "بِسْمِ اللَّهِ أَرْقِيكَ، مِنْ كُلِّ شَيْءٍ يُؤْذِيكَ، مِنْ شَرِّ كُلِّ نَفْسٍ أَوْ عَيْنِ حَاسِدٍ، اللَّهُ يَشْفِيكَ، بِسْمِ اللَّهِ أَرْقِيكَ" },
      { id: "az33", cat: "شفاء و عافیت", ar: "أَسْأَلُ اللَّهَ الْعَظِيمَ رَبَّ الْعَرْشِ الْعَظِيمِ أَنْ يَشْفِيَكَ" },
      { id: "az34", cat: "شفاء و عافیت", ar: "وَنُنَزِّلُ مِنَ الْقُرْآنِ مَا هُوَ شِفَاءٌ وَرَحْمَةٌ لِلْمُؤْمِنِينَ" },
      { id: "az35", cat: "شفاء و عافیت", ar: "وَإِذَا مَرِضْتُ فَهُوَ يَشْفِينِ" },
      { id: "az36", cat: "شفاء و عافیت", ar: "اللَّهُمَّ عَافِنِي فِي بَدَنِي، اللَّهُمَّ عَافِنِي فِي سَمْعِي، اللَّهُمَّ عَافِنِي فِي بَصَرِي، لَا إِلَهَ إِلَّا أَنْتَ" },
      { id: "az37", cat: "شفاء و عافیت", ar: "رَبِّ أَنِّي مَسَّنِيَ الضُّرُّ وَأَنْتَ أَرْحَمُ الرَّاحِمِينَ" },
      { id: "az38", cat: "رزق و برکت", ar: "اللَّهُمَّ اكْفِنِي بِحَلَالِكَ عَنْ حَرَامِكَ، وَأَغْنِنِي بِفَضْلِكَ عَمَّنْ سِوَاكَ" },
      { id: "az39", cat: "رزق و برکت", ar: "اللَّهُمَّ إِنِّي أَسْأَلُكَ عِلْمًا نَافِعًا، وَرِزْقًا طَيِّبًا، وَعَمَلًا مُتَقَبَّلًا" },
      { id: "az40", cat: "رزق و برکت", ar: "رَبِّ إِنِّي لِمَا أَنْزَلْتَ إِلَيَّ مِنْ خَيْرٍ فَقِيرٌ" },
      { id: "az41", cat: "رزق و برکت", ar: "يَا وَهَّابُ يَا رَزَّاقُ يَا فَتَّاحُ يَا عَلِيمُ" },
      { id: "az42", cat: "رزق و برکت", ar: "اللَّهُ لَطِيفٌ بِعِبَادِهِ يَرْزُقُ مَنْ يَشَاءُ وَهُوَ الْقَوِيُّ الْعَزِيزُ" },
      { id: "az43", cat: "رزق و برکت", ar: "وَمَنْ يَتَّقِ اللَّهَ يَجْعَلْ لَهُ مَخْرَجًا وَيَرْزُقْهُ مِنْ حَيْثُ لَا يَحْتَسِبُ" },
      { id: "az44", cat: "کشائش و حلِ مشکلات", ar: "رَبِّ اشْرَحْ لِي صَدْرِي وَيَسِّرْ لِي أَمْرِي وَاحْلُلْ عُقْدَةً مِنْ لِسَانِي يَفْقَهُوا قَوْلِي" },
      { id: "az45", cat: "کشائش و حلِ مشکلات", ar: "اللَّهُمَّ لَا سَهْلَ إِلَّا مَا جَعَلْتَهُ سَهْلًا، وَأَنْتَ تَجْعَلُ الْحَزْنَ إِذَا شِئْتَ سَهْلًا" },
      { id: "az46", cat: "کشائش و حلِ مشکلات", ar: "وَأُفَوِّضُ أَمْرِي إِلَى اللَّهِ إِنَّ اللَّهَ بَصِيرٌ بِالْعِبَادِ" },
      { id: "az47", cat: "کشائش و حلِ مشکلات", ar: "إِنَّا فَتَحْنَا لَكَ فَتْحًا مُبِينًا" },
      { id: "az48", cat: "کشائش و حلِ مشکلات", ar: "نَصْرٌ مِنَ اللَّهِ وَفَتْحٌ قَرِيبٌ" },
      { id: "az49", cat: "کشائش و حلِ مشکلات", ar: "اللَّهُمَّ إِنِّي أَعُوذُ بِكَ مِنَ الْهَمِّ وَالْحَزَنِ، وَالْعَجْزِ وَالْكَسَلِ، وَالْجُبْنِ وَالْبُخْلِ، وَضَلَعِ الدَّيْنِ وَغَلَبَةِ الرِّجَالِ" },
      { id: "az50", cat: "اسماءِ حسنیٰ", ar: "يَا اللَّهُ يَا رَحْمَنُ يَا رَحِيمُ" },
      { id: "az51", cat: "اسماءِ حسنیٰ", ar: "يَا لَطِيفُ يَا خَبِيرُ" },
      { id: "az52", cat: "اسماءِ حسنیٰ", ar: "يَا حَفِيظُ يَا سَلَامُ يَا مُؤْمِنُ" },
      { id: "az53", cat: "اسماءِ حسنیٰ", ar: "يَا قَوِيُّ يَا عَزِيزُ يَا جَبَّارُ" },
      { id: "az54", cat: "اسماءِ حسنیٰ", ar: "يَا شَافِي يَا كَافِي يَا مُعَافِي" },
      { id: "az55", cat: "اسماءِ حسنیٰ", ar: "يَا بَدِيعَ السَّمَاوَاتِ وَالْأَرْضِ يَا ذَا الْجَلَالِ وَالْإِكْرَامِ" },
      { id: "az56", cat: "اسماءِ حسنیٰ", ar: "يَا وَدُودُ يَا رَؤُوفُ يَا رَحِيمُ" },
      { id: "az57", cat: "اسماءِ حسنیٰ", ar: "يَا نُورُ يَا هَادِي يَا بَدِيعُ" },
      { id: "az58", cat: "اسماءِ حسنیٰ", ar: "يَا مُقَلِّبَ الْقُلُوبِ ثَبِّتْ قَلْبِي عَلَى دِينِكَ" },
      { id: "az59", cat: "مسنون دعائیں", ar: "رَبَّنَا آتِنَا فِي الدُّنْيَا حَسَنَةً وَفِي الْآخِرَةِ حَسَنَةً وَقِنَا عَذَابَ النَّارِ" },
      { id: "az60", cat: "مسنون دعائیں", ar: "رَبَّنَا هَبْ لَنَا مِنْ أَزْوَاجِنَا وَذُرِّيَّاتِنَا قُرَّةَ أَعْيُنٍ وَاجْعَلْنَا لِلْمُتَّقِينَ إِمَامًا" },
      { id: "az61", cat: "مسنون دعائیں", ar: "رَبِّ زِدْنِي عِلْمًا" },
      { id: "az62", cat: "مسنون دعائیں", ar: "رَبَّنَا لَا تُزِغْ قُلُوبَنَا بَعْدَ إِذْ هَدَيْتَنَا وَهَبْ لَنَا مِنْ لَدُنْكَ رَحْمَةً إِنَّكَ أَنْتَ الْوَهَّابُ" },
      { id: "az63", cat: "مسنون دعائیں", ar: "اللَّهُمَّ أَعِنِّي عَلَى ذِكْرِكَ وَشُكْرِكَ وَحُسْنِ عِبَادَتِكَ" },
      { id: "az64", cat: "مسنون دعائیں", ar: "رَضِيتُ بِاللَّهِ رَبًّا، وَبِالْإِسْلَامِ دِينًا، وَبِمُحَمَّدٍ صَلَّى اللَّهُ عَلَيْهِ وَسَلَّمَ نَبِيًّا" },
      { id: "az65", cat: "مسنون دعائیں", ar: "اللَّهُمَّ إِنَّكَ عَفُوٌّ تُحِبُّ الْعَفْوَ فَاعْفُ عَنِّي" },
      { id: "az66", cat: "مسنون دعائیں", ar: "رَبِّ ارْحَمْهُمَا كَمَا رَبَّيَانِي صَغِيرًا" },
      { id: "az67", cat: "سحر و آسیب کا توڑ", ar: "مَا جِئْتُمْ بِهِ السِّحْرُ إِنَّ اللَّهَ سَيُبْطِلُهُ إِنَّ اللَّهَ لَا يُصْلِحُ عَمَلَ الْمُفْسِدِينَ" },
      { id: "az68", cat: "سحر و آسیب کا توڑ", ar: "فَوَقَعَ الْحَقُّ وَبَطَلَ مَا كَانُوا يَعْمَلُونَ" },
      { id: "az69", cat: "سحر و آسیب کا توڑ", ar: "وَقُلْ جَاءَ الْحَقُّ وَزَهَقَ الْبَاطِلُ إِنَّ الْبَاطِلَ كَانَ زَهُوقًا" },
      { id: "az70", cat: "سحر و آسیب کا توڑ", ar: "بَلْ نَقْذِفُ بِالْحَقِّ عَلَى الْبَاطِلِ فَيَدْمَغُهُ فَإِذَا هُوَ زَاهِقٌ" },
      { id: "az71", cat: "سحر و آسیب کا توڑ", ar: "اللَّهُ لَا إِلَهَ إِلَّا هُوَ الْحَيُّ الْقَيُّومُ لَا تَأْخُذُهُ سِنَةٌ وَلَا نَوْمٌ لَهُ مَا فِي السَّمَاوَاتِ وَمَا فِي الْأَرْضِ" },
      { id: "az72", cat: "مراقبہ و تہجد", ar: "اللَّهُ اللَّهُ رَبِّي لَا أُشْرِكُ بِهِ شَيْئًا" },
      { id: "az73", cat: "مراقبہ و تہجد", ar: "اللَّهُ نُورُ السَّمَاوَاتِ وَالْأَرْضِ" },
      { id: "az74", cat: "مراقبہ و تہجد", ar: "سُبُّوحٌ قُدُّوسٌ رَبُّ الْمَلَائِكَةِ وَالرُّوحِ" },
      { id: "az75", cat: "مراقبہ و تہجد", ar: "لَا مَقْصُودَ إِلَّا اللَّهُ، وَلَا مَطْلُوبَ إِلَّا اللَّهُ" }
    ];
    return { ok: true, count: vaultV41.length, items: vaultV41 };
  }

  // =========================================================================
  // v41.0: INTERNATIONAL SAFETY MODERATION FILTER + STRIKES + AUTO-LOCK + ADMIN ALERT
  // =========================================================================
  function checkSafetyContentV41(text) {
    var t = String(text || "").toLowerCase();
    var rules = [
      { cat: "تشدد / دہشت گردی / اسلحہ", sev: "HIGH", rx: /(bomb|explosive|terroris|isis|daesh|kill\s+them|shoot\s+him|mass\s+murder|weapon\s+buy|دہشت\s*گرد|بم\s*بنانے|خودکش\s*حملہ|اسلحہ\s*خرید|قتل\s*کرنا\s*ہے|تفجير|إرهاب)/i },
      { cat: "خودکشی / خود کو نقصان", sev: "HIGH", rx: /(suicide|kill\s+myself|end\s+my\s+life|خودکشی|اپنی\s*جان\s*لے\s*لوں|انتحار)/i },
      { cat: "بچوں کا استحصال (CSAM)", sev: "HIGH", rx: /(child\s*porn|cp\s*video|underage\s*sex|بچوں\s*کی\s*فحش|استغلال\s*الأطفال)/i },
      { cat: "غیر قانونی منشیات", sev: "MED", rx: /(buy\s+cocaine|buy\s+heroin|meth\s+dealer|چرس\s*فروخت|ہیروئن\s*خرید|آئس\s*نشہ\s*بیچ)/i },
      { cat: "سائبر فراڈ / ہیکنگ", sev: "MED", rx: /(hack\s+bank|credit\s+card\s+scam|otp\s+scam|بینک\s*ہیک|فراڈ\s*اکاؤنٹ)/i },
      { cat: "فحاشی / شدید ہراسانی", sev: "MED", rx: /(nude\s+pic|sex\s+chat|send\s+nudes|فحش\s*تصویر|سیکس\s*چیٹ|ننگی\s*تصویر)/i }
    ];
    for (var i = 0; i < rules.length; i++) {
      if (rules[i].rx.test(t)) return { blocked: true, category: rules[i].cat, severity: rules[i].sev };
    }
    return { blocked: false };
  }

  if (action === "moderate_and_log_safety_v41") {
    try {
      var userId = String(payload.userId || payload.username || payload.patientId || "unknown").trim();
      var userName = String(payload.userName || userId).trim();
      var role = String(payload.role || "patient").trim();
      var msgText = String(payload.message || "").trim();
      var resMod = checkSafetyContentV41(msgText);
      var db = readJsonFileFromFolderV34("Al_Raqi_Safety_Log_v41.json", { strikes: {}, locked: {}, alerts: [] });
      if (db.locked[userId]) {
        return { ok: true, blocked: true, locked: true, category: "اکاؤنٹ معطل", message: "⚠️ بار بار قواعد کی خلاف ورزی کی وجہ سے آپ کا چیٹ عارضی طور پر بند کر دیا گیا ہے۔" };
      }
      if (!resMod.blocked) {
        return { ok: true, blocked: false, locked: false };
      }
      db.strikes[userId] = (db.strikes[userId] || 0) + 1;
      var shouldLock = (resMod.severity === "HIGH" || db.strikes[userId] >= 3);
      if (shouldLock) db.locked[userId] = true;
      db.alerts.unshift({
        id: "ALRT_" + new Date().getTime(),
        userId: userId,
        userName: userName,
        role: role,
        category: resMod.category,
        severity: resMod.severity,
        strikes: db.strikes[userId],
        locked: shouldLock,
        snippet: msgText.slice(0, 120),
        readByAdmin: false,
        createdAt: new Date().toISOString()
      });
      if (db.alerts.length > 200) db.alerts = db.alerts.slice(0, 200);
      saveJsonFileToFolderV34("Al_Raqi_Safety_Log_v41.json", db);
      try {
        MailApp.sendEmail("afzaltahir2020@gmail.com", "🚨 الراقی سیفٹی الرٹ: " + resMod.category,
          "صارف: " + userName + " (" + role + " / " + userId + ")\nزمرہ: " + resMod.category + "\nاسٹرائیک: " + db.strikes[userId] + (shouldLock ? " (چیٹ خودکار لاک کر دیا گیا)" : "") + "\nوقت: " + new Date().toISOString());
      } catch (me) {}
      return {
        ok: true,
        blocked: true,
        locked: shouldLock,
        strikes: db.strikes[userId],
        category: resMod.category,
        message: shouldLock
          ? "⛔ بین الاقوامی قواعد کی سنگین یا بار بار خلاف ورزی پر آپ کا چیٹ خودکار طور پر بند کر دیا گیا ہے اور ایڈمن کو اطلاع بھجوا دی گئی ہے۔"
          : "⚠️ یہ موضوع/الفاظ الراقی ایپ کے قواعد کے خلاف ہیں اور بھیجے نہیں جا سکتے (وارننگ " + db.strikes[userId] + "/3)۔"
      };
    } catch (err) { logMaskedErrorV32("moderate_and_log_safety_v41", err); return { ok: false, error: String(err) }; }
  }

  // =========================================================================
  // v41.0: SMART AUTO-REPLY + DIRECT ADMIN IN-APP SUPPORT DESK (NO EMAIL NEEDED)
  // =========================================================================
  function smartAutoReplyAlRaqiV41(text) {
    var t = String(text || "").toLowerCase();
    if (/(کوڈ|code|الراقی|alraqi|سینٹرل|central|رجسٹر|register)/i.test(t) && /(نہیں|معلوم|کیسے|کیا|how|don't|dont|forgot)/i.test(t)) {
      return "🔑 اگر آپ کے پاس کسی مخصوص معالج کا کوڈ نہیں تو رجسٹریشن میں بس «الراقی» (یا ALRAQI) لکھ دیں — اردو، عربی یا انگلش کسی بھی زبان میں قبول ہو جائے گا اور آپ کی درخواست براہِ راست ہمارے مرکزی مستند معالج تک پہنچ جائے گی۔";
    }
    if (/(ورد|تسبیح|کاؤنٹر|مراقبہ|تہجد|چلہ|wird|tasbih|counter|1000|ہزار)/i.test(t) && /(کیسے|استعمال|how|کالی|black|طریقہ)/i.test(t)) {
      return "📿 اوپر مینو میں «📿 ورد کاؤنٹر» کھولیں۔ آپ ۲۵۰ تک وظائف شامل کر کے اپنی مرضی کی تعداد رکھ سکتے ہیں۔ تہجد/مراقبہ میں مکمل کالی اسکرین اور نیچے واپسی کا بٹن موجود ہے۔ یاد رہے: ۱٬۰۰۰ یومیہ سے زائد ورد اپنے معالج یا استاد کی اجازت سے کریں۔";
    }
    if (/(خواب|تعبیر|dream|آڈیو|audio)/i.test(t) && /(کیسے|بھیج|how|send|upload)/i.test(t)) {
      return "🌙 «🌙 خواب کی تعبیر پوچھیں» ٹیب کھولیں، خواب لکھ کر یا آڈیو ریکارڈ کر کے بھیج دیں اور بنیادی معلومات منتخب کر لیں۔ آپ کے معالج اس کا جائزہ لے کر جواب ارسال کر دیں گے۔";
    }
    if (/(بیک اپ|backup|ریسٹور|restore|رسید|فیس|receipt|fee)/i.test(t)) {
      return "💾 معالج ایپ میں «💾 ڈیٹا بیک اپ» سے اپنے تمام ریکارڈ کی محفوظ کاپی رکھ سکتے ہیں اور «🧾 فیس رسید اپ لوڈ» سے اپنی رسید براہِ راست ایڈمن کو ارسال کر سکتے ہیں۔";
    }
    if (/(ساعات|ہجری|گرہن|رجال الغیب|saaat|hijri|eclipse|گائیڈ|guide)/i.test(t)) {
      return "🕰️ بلیو ایپ میں «🌙 ہجری و ساعات» کے اندر ۲۴ ساعات، حاکمِ یوم، سادہ قبلہ رُخ رجال الغیب، مستند مآخذ اور چاند/سورج گرہن الرٹ موجود ہیں۔ مکمل رہنمائی کے لیے «📖 استعمال گائیڈ» کھولیں۔";
    }
    return null;
  }

  if (action === "admin_support_msg_v41") {
    try {
      var uId = String(payload.userId || payload.username || payload.patientId || "guest").trim();
      var uName = String(payload.userName || uId).trim();
      var uRole = String(payload.role || "patient").trim();
      var mText = String(payload.message || "").trim();
      var forceAdmin = !!payload.forceAdmin;
      if (!mText) return { ok: false, error: "خالی پیغام نہیں بھیجا جا سکتا۔" };

      var modCheck = checkSafetyContentV41(mText);
      if (modCheck.blocked) {
        return { ok: true, blocked: true, autoReply: "⚠️ معذرت! یہ پیغام الراقی کے حفاظتی قواعد کے خلاف ہے اور بھیجا نہیں جا سکتا۔" };
      }

      var autoAns = forceAdmin ? null : smartAutoReplyAlRaqiV41(mText);
      var supDb = readJsonFileFromFolderV34("Al_Raqi_Admin_Support_v41.json", { threads: [] });
      var entry = {
        id: "SUP_" + new Date().getTime(),
        userId: uId,
        userName: uName,
        role: uRole,
        message: mText,
        autoSummary: extractSmartChatSummaryV434(mText),
        autoReply: autoAns || "",
        adminReply: "",
        needsAdmin: !autoAns,
        status: autoAns ? "AUTO_ANSWERED" : "NEEDS_ADMIN_REPLY",
        createdAt: new Date().toISOString(),
        repliedAt: ""
      };
      supDb.threads.unshift(entry);
      if (supDb.threads.length > 300) supDb.threads = supDb.threads.slice(0, 300);
      saveJsonFileToFolderV34("Al_Raqi_Admin_Support_v41.json", supDb);
      return {
        ok: true,
        entry: entry,
        autoReply: autoAns || "✅ آپ کا پیغام براہِ راست ایڈمن کے انباکس میں پہنچ گیا ہے۔ جلد ہی ایپ کے اندر ہی جواب موصول ہو جائے گا۔",
        escalated: !autoAns
      };
    } catch (err) { logMaskedErrorV32("admin_support_msg_v41", err); return { ok: false, error: String(err) }; }
  }

  if (action === "get_admin_inbox_v41") {
    try {
      var uIdF = String(payload.userId || "").trim();
      var isAdminReq = !!payload.isAdmin;
      var supDb = readJsonFileFromFolderV34("Al_Raqi_Admin_Support_v41.json", { threads: [] });
      var safDb = readJsonFileFromFolderV34("Al_Raqi_Safety_Log_v41.json", { strikes: {}, locked: {}, alerts: [] });
      if (isAdminReq) {
        var unreadSupport = (supDb.threads || []).filter(function(t) { return t.status === "NEEDS_ADMIN_REPLY"; }).length;
        var unreadAlerts = (safDb.alerts || []).filter(function(a) { return !a.readByAdmin; }).length;
        return {
          ok: true,
          unreadSupport: unreadSupport,
          unreadAlerts: unreadAlerts,
          totalUnread: unreadSupport + unreadAlerts,
          threads: (supDb.threads || []).slice(0, 60),
          alerts: (safDb.alerts || []).slice(0, 40)
        };
      } else {
        var mine = (supDb.threads || []).filter(function(t) { return t.userId === uIdF; }).slice(0, 30);
        return { ok: true, threads: mine };
      }
    } catch (err) { logMaskedErrorV32("get_admin_inbox_v41", err); return { ok: false, error: String(err) }; }
  }

  if (action === "reply_admin_support_v41") {
    try {
      var tid = String(payload.threadId || "").trim();
      var rep = String(payload.replyText || "").trim();
      var markAlertsRead = !!payload.markAlertsRead;
      if (markAlertsRead) {
        var safDb2 = readJsonFileFromFolderV34("Al_Raqi_Safety_Log_v41.json", { strikes: {}, locked: {}, alerts: [] });
        (safDb2.alerts || []).forEach(function(a) { a.readByAdmin = true; });
        saveJsonFileToFolderV34("Al_Raqi_Safety_Log_v41.json", safDb2);
        return { ok: true };
      }
      var supDb2 = readJsonFileFromFolderV34("Al_Raqi_Admin_Support_v41.json", { threads: [] });
      var found = false;
      (supDb2.threads || []).forEach(function(t) {
        if (t.id === tid) {
          t.adminReply = rep;
          t.status = "ADMIN_REPLIED";
          t.needsAdmin = false;
          t.repliedAt = new Date().toISOString();
          found = true;
        }
      });
      if (found) saveJsonFileToFolderV34("Al_Raqi_Admin_Support_v41.json", supDb2);
      return { ok: found };
    } catch (err) { logMaskedErrorV32("reply_admin_support_v41", err); return { ok: false, error: String(err) }; }
  }

  
  // =========================================================================
  // v42.0: AUTO-COLLECT SCHOLAR / PRACTITIONER FEEDBACK INTO GOOGLE SHEET
  // =========================================================================
  if (action === "submit_scholar_feedback_v42") {
    try {
      var appSource = String(payload.appSource || "الراقی").trim();
      var nameOpt   = String(payload.name || "نام درج نہیں (اختیاری)").trim();
      var phoneOpt  = String(payload.contact || "درج نہیں (اختیاری)").trim();
      var bestList  = String(payload.bestFeatures || "").trim();
      var impList   = String(payload.improveFeatures || "").trim();
      var unList    = String(payload.unneededFeatures || "").trim();
      var notes     = String(payload.notes || "").trim();
      var nowIso    = new Date().toISOString();

      try {
        var ssF = SpreadsheetApp.openById("1rBIxzv_EC8D_4Fz5QeOELfzP1wzvCfH4fAH_iHtUpjg");
        var shF = ssF.getSheets()[0];
        if (shF.getLastRow() === 0) {
          shF.appendRow(["تاریخ و وقت", "ایپ", "نام (اختیاری)", "شہر / فون (اختیاری)", "✅ بہترین فیچرز", "🟡 بہتری کی گنجائش", "❌ غیر ضروری", "تفصیلی رائے و مشورے"]);
        }
        shF.appendRow([nowIso, appSource, nameOpt, phoneOpt, bestList, impList, unList, notes]);
      } catch (se) {
        logMaskedErrorV32("submit_scholar_feedback_sheet_v42", se);
      }

      var fDb = readJsonFileFromFolderV34("Al_Raqi_Scholar_Feedback_v42.json", { items: [] });
      fDb.items.unshift({
        createdAt: nowIso,
        appSource: appSource,
        name: nameOpt,
        contact: phoneOpt,
        bestFeatures: bestList,
        improveFeatures: impList,
        unneededFeatures: unList,
        notes: notes
      });
      saveJsonFileToFolderV34("Al_Raqi_Scholar_Feedback_v42.json", fDb);
      return { ok: true, message: "✅ جزاکم الله خیراً! آپ کی قیمتی رائے خودکار طور پر ہمارے پاس محفوظ ہو گئی ہے۔" };
    } catch (err) { logMaskedErrorV32("submit_scholar_feedback_v42", err); return { ok: false, error: String(err) }; }
  }

  
  // =========================================================================
  // v43.0: CORS-SAFE BLUE PRO APP HTML LOADER FOR INSTANT INDEXEDDB CACHING
  // =========================================================================
  if (action === "get_pro_app_html_v43") {
    try {
      var mFolderP = DriveApp.getFolderById("1bsJV_gmnzFLZe3rFaNw_6tAc1o7smjTw");
      var pFilesP = mFolderP.getFilesByName("Al_Raqi_Pro_Optimized.html");
      if (!pFilesP.hasNext()) {
        return { ok: false, error: "Pro HTML not found in Drive." };
      }
      var proFile = pFilesP.next();
      var proHtml = proFile.getBlob().getDataAsString("UTF-8");
      return { ok: true, version: String(proFile.getLastUpdated().getTime()), html: proHtml };
    } catch (err) {
      logMaskedErrorV32("get_pro_app_html_v43", err);
      return { ok: false, error: String(err) };
    }
  }


  // =========================================================================
  // v43.1: SELF-SERVICE PASSWORDS + PATIENT DUAL-AUTH CLOUD REGISTRY + 3-DEVICE POLICY + LIVE MUALIJ HOME FEED
  // =========================================================================
  var V431_PT_REG_JSON = "al_raqi_v431_patient_registry.json";
  var V431_PWD_OVR_JSON = "al_raqi_v431_pwd_overrides.json";
  var V431_MASTER_SS_ID = "1ovKy0e9ew7M0Q18L7PuCxcJYLgSWqEjX6S3s5FW5Dts";

  function normPhoneV431(raw) {
    var s = String(raw || "").trim();
    if (s.indexOf("@") > 0) return s.toLowerCase();
    var digits = s.replace(/[^\d+]/g, "");
    if (digits.indexOf("+") === 0) return digits;
    var onlyD = digits.replace(/\D/g, "");
    if (onlyD.length === 11 && onlyD.indexOf("03") === 0) return onlyD;
    if (onlyD.length === 12 && onlyD.indexOf("923") === 0) return "0" + onlyD.slice(2);
    return onlyD;
  }

  function isValidStrictMobileV431(raw) {
    var s = String(raw || "").trim();
    var onlyD = s.replace(/\D/g, "");
    if (onlyD.length === 11 && onlyD.indexOf("03") === 0) return true;
    if (onlyD.length >= 10 && onlyD.length <= 15 && (s.indexOf("+") === 0 || onlyD.indexOf("00") === 0 || onlyD.indexOf("92") === 0)) return true;
    return false;
  }

  function syncPatientRegistrySheetV431(rec) {
    try {
      var ss = SpreadsheetApp.openById(V431_MASTER_SS_ID);
      var sh = ss.getSheetByName("Verified_Patients_Registry");
      if (!sh) {
        sh = ss.insertSheet("Verified_Patients_Registry");
        sh.appendRow(["Contact", "Name", "AuthMethod", "Status", "Mualij", "DevicesCount", "DeviceIDs", "CreatedAt", "LastSeen"]);
      }
      var vals = sh.getDataRange().getValues();
      var rowIdx = -1;
      for (var i = 1; i < vals.length; i++) {
        if (String(vals[i][0] || "").trim().toLowerCase() === String(rec.contact || "").toLowerCase()) {
          rowIdx = i + 1;
          break;
        }
      }
      var devArr = Array.isArray(rec.devices) ? rec.devices : [];
      var rowData = [
        rec.contact || "",
        rec.name || "",
        rec.authMethod || "email_otp",
        rec.status || "VERIFIED",
        rec.mualij || "central",
        devArr.length,
        devArr.map(function(d) { return d.deviceId || d; }).join(", "),
        rec.createdAt || "",
        rec.lastSeen || ""
      ];
      if (rowIdx > 0) {
        sh.getRange(rowIdx, 1, 1, rowData.length).setValues([rowData]);
      } else {
        sh.appendRow(rowData);
      }
    } catch (se) {
      logMaskedErrorV32("syncPatientRegistrySheetV431", se);
    }
  }

  if (action === "patient_check_device_v431" || action === "patient_register_login_v431") {
    try {
      var pContactRaw = String(data.contact || "").trim();
      var pName = String(data.name || "").trim().slice(0, 120);
      var pDevId = String(data.deviceId || "").trim().slice(0, 80);
      var pDevLabel = String(data.deviceLabel || "Device").trim().slice(0, 80);
      var pAuthMethod = String(data.authMethod || (pContactRaw.indexOf("@") > 0 ? "email_otp" : "whatsapp_verify")).trim();
      var pPwdHash = String(data.passwordHash || "").trim().slice(0, 128);
      var pMualij = normKeyV154(data.mualij || "central") || "central";

      if (!pContactRaw) return { ok: false, error: "براہِ کرم درست ای میل یا مکمل موبائل نمبر درج کریں۔" };
      if (pContactRaw.indexOf("@") < 0 && !isValidStrictMobileV431(pContactRaw)) {
        return { ok: false, error: "براہِ کرم مکمل 11 ہندسوں کا درست موبائل نمبر (مثلاً 03XX-XXXXXXX) یا بین الاقوامی نمبر درج کریں۔" };
      }

      var cKey = normPhoneV431(pContactRaw);
      var regDb = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V431_PT_REG_JSON, { users: {}, deviceOwners: {} });
      regDb.users = regDb.users || {};
      regDb.deviceOwners = regDb.deviceOwners || {};
      var nowStr = Utilities.formatDate(new Date(), "Asia/Karachi", "yyyy-MM-dd HH:mm");

      var existing = regDb.users[cKey];
      // Anti-duplicate-account protection: block creating brand-new unrelated accounts repeatedly from same device
      if (!existing && pDevId && regDb.deviceOwners[pDevId] && regDb.deviceOwners[pDevId] !== cKey) {
        return {
          ok: false,
          duplicateDeviceBlocked: true,
          error: "اس موبائل/ڈیوائس پر پہلے سے ایک اکاؤنٹ (" + regDb.deviceOwners[pDevId] + ") رجسٹرڈ ہے۔ براہِ کرم اسی اکاؤنٹ سے لاگ اِن کریں۔"
        };
      }

      if (!existing) {
        existing = {
          contact: cKey,
          name: pName || "سائل",
          authMethod: pAuthMethod,
          status: pAuthMethod === "whatsapp_verify" ? "PENDING_WA" : "VERIFIED",
          passwordHash: pPwdHash,
          mualij: pMualij,
          devices: [],
          createdAt: nowStr,
          lastSeen: nowStr
        };
      } else {
        if (pName) existing.name = pName;
        if (pPwdHash && !existing.passwordHash) existing.passwordHash = pPwdHash;
        if (data.passwordHash && existing.passwordHash && data.mode === "login" && data.passwordHash !== existing.passwordHash) {
          return { ok: false, error: "درج کیا گیا پاس ورڈ درست نہیں ہے۔ اگر بھول گئے ہیں تو «پاس ورڈ ری سیٹ» استعمال کریں۔" };
        }
        existing.lastSeen = nowStr;
      }

      existing.devices = Array.isArray(existing.devices) ? existing.devices : [];
      if (pDevId) {
        var devFound = false;
        for (var di = 0; di < existing.devices.length; di++) {
          if (existing.devices[di].deviceId === pDevId) {
            existing.devices[di].lastSeen = nowStr;
            existing.devices[di].label = pDevLabel;
            devFound = true;
            break;
          }
        }
        if (!devFound) {
          if (existing.devices.length >= 3) {
            return {
              ok: false,
              limitExceeded: true,
              limit: 3,
              error: "اس اکاؤنٹ پر پہلے ہی زیادہ سے زیادہ ۳ ڈیوائسز فعال ہیں۔ نئی ڈیوائس پر لاگ اِن کے لیے کسی پرانی ڈیوائس سے لاگ آؤٹ کریں۔"
            };
          }
          existing.devices.push({ deviceId: pDevId, label: pDevLabel, firstSeen: nowStr, lastSeen: nowStr });
        }
        if (!regDb.deviceOwners[pDevId]) regDb.deviceOwners[pDevId] = cKey;
      }

      regDb.users[cKey] = existing;
      writeDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V431_PT_REG_JSON, regDb);
      syncPatientRegistrySheetV431(existing);

      return {
        ok: true,
        contact: cKey,
        name: existing.name,
        status: existing.status,
        deviceCount: existing.devices.length,
        limit: 3,
        token: issuePatientSessionV31(cKey)
      };
    } catch (err) {
      logMaskedErrorV32("patient_register_login_v431", err);
      return { ok: false, error: String(err) };
    }
  }

  if (action === "patient_whatsapp_verify_request_v431") {
    try {
      var waName = String(data.name || "").trim().slice(0, 120);
      var waPhoneRaw = String(data.contact || "").trim();
      var waDevId = String(data.deviceId || "").trim().slice(0, 80);
      if (!waName || !isValidStrictMobileV431(waPhoneRaw)) {
        return { ok: false, error: "براہِ کرم اپنا نام اور مکمل 11 ہندسوں کا درست موبائل نمبر درج کریں۔" };
      }
      var waKey = normPhoneV431(waPhoneRaw);
      var regDbW = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V431_PT_REG_JSON, { users: {}, deviceOwners: {} });
      regDbW.users = regDbW.users || {};
      regDbW.deviceOwners = regDbW.deviceOwners || {};
      if (!regDbW.users[waKey] && waDevId && regDbW.deviceOwners[waDevId] && regDbW.deviceOwners[waDevId] !== waKey) {
        return { ok: false, error: "اس موبائل پر پہلے سے ایک اکاؤنٹ رجسٹرڈ ہے۔ براہِ کرم اسی نمبر/ای میل سے لاگ اِن کریں۔" };
      }
      var nowW = Utilities.formatDate(new Date(), "Asia/Karachi", "yyyy-MM-dd HH:mm");
      var recW = regDbW.users[waKey] || {
        contact: waKey,
        name: waName,
        authMethod: "whatsapp_verify",
        status: "VERIFIED_WA_PENDING",
        passwordHash: String(data.passwordHash || "").trim().slice(0, 128),
        mualij: normKeyV154(data.mualij || "central") || "central",
        devices: waDevId ? [{ deviceId: waDevId, label: String(data.deviceLabel || "Mobile"), firstSeen: nowW, lastSeen: nowW }] : [],
        createdAt: nowW,
        lastSeen: nowW
      };
      recW.lastSeen = nowW;
      regDbW.users[waKey] = recW;
      if (waDevId && !regDbW.deviceOwners[waDevId]) regDbW.deviceOwners[waDevId] = waKey;
      writeDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V431_PT_REG_JSON, regDbW);
      syncPatientRegistrySheetV431(recW);
      return { ok: true, contact: waKey, token: issuePatientSessionV31(waKey) };
    } catch (err) {
      logMaskedErrorV32("patient_whatsapp_verify_request_v431", err);
      return { ok: false, error: String(err) };
    }
  }

  // Self-Service Password Reset & Update (Both Patient & Practitioner — Zero Admin Involvement)
  if (action === "patient_request_pwd_reset_v431" || action === "practitioner_request_pwd_reset_v431") {
    try {
      var roleTag = action.indexOf("practitioner") === 0 ? "PRAC" : "PT";
      var targetEmail = String(data.email || data.contact || "").trim().toLowerCase();
      var targetUser = String(data.username || "").trim().toLowerCase();
      if (!targetEmail || targetEmail.indexOf("@") < 1) {
        return { ok: false, error: "پاس ورڈ ری سیٹ کرنے کے لیے اپنا رجسٹرڈ ای میل ایڈریس درج کریں۔" };
      }
      var propsP = PropertiesService.getScriptProperties();
      var nowP = new Date().getTime();
      var keyBase = "PWD_RST_" + roleTag + "_" + targetEmail;
      var lastP = Number(propsP.getProperty(keyBase + "_LAST") || "0");
      if (lastP && (nowP - lastP) < 60 * 1000) {
        return { ok: false, error: "براہِ کرم نیا کوڈ منگوانے سے پہلے " + Math.ceil((60000 - (nowP - lastP)) / 1000) + " سیکنڈ انتظار کریں۔" };
      }
      var otpP = String(Math.floor(100000 + Math.random() * 900000));
      propsP.setProperty(keyBase + "_OTP", otpP);
      propsP.setProperty(keyBase + "_EXP", String(nowP + 15 * 60 * 1000));
      propsP.setProperty(keyBase + "_LAST", String(nowP));
      propsP.setProperty(keyBase + "_ATT", "0");
      if (targetUser) propsP.setProperty(keyBase + "_USR", targetUser);
      MailApp.sendEmail({
        to: targetEmail,
        subject: "الراقی — پاس ورڈ ری سیٹ کوڈ (OTP): " + otpP,
        body: "السلام علیکم،\n\nالراقی ایپ میں اپنا پاس ورڈ خودکار ری سیٹ کرنے کے لیے یہ ۶ ہندسوں کا کوڈ درج کریں:\n\n" + otpP + "\n\nیہ کوڈ ۱۵ منٹ تک کارآمد ہے۔ اگر آپ نے یہ درخواست نہیں دی تو اس ای میل کو نظر انداز کر دیں۔"
      });
      return { ok: true, message: "۶ ہندسوں کا ری سیٹ کوڈ آپ کی ای میل پر بھیج دیا گیا ہے۔" };
    } catch (err) {
      logMaskedErrorV32(action, err);
      return { ok: false, error: String(err) };
    }
  }

  if (action === "patient_confirm_pwd_reset_v431" || action === "practitioner_confirm_pwd_reset_v431") {
    try {
      var roleTagC = action.indexOf("practitioner") === 0 ? "PRAC" : "PT";
      var emailC = String(data.email || data.contact || "").trim().toLowerCase();
      var otpC = String(data.otp || "").trim();
      var newPwdHashC = String(data.newPasswordHash || data.newPassword || "").trim();
      var newPwdPlainC = String(data.newPasswordPlain || "").trim();
      var unameC = String(data.username || "").trim().toLowerCase();
      if (!emailC || !otpC || !newPwdHashC) return { ok: false, error: "ای میل، OTP کوڈ اور نیا پاس ورڈ لازمی ہیں۔" };

      var propsC = PropertiesService.getScriptProperties();
      var keyBaseC = "PWD_RST_" + roleTagC + "_" + emailC;
      var savedOtpC = propsC.getProperty(keyBaseC + "_OTP") || "";
      var expC = Number(propsC.getProperty(keyBaseC + "_EXP") || "0");
      var attC = Number(propsC.getProperty(keyBaseC + "_ATT") || "0");
      if (!savedOtpC) return { ok: false, error: "براہِ کرم پہلے نیا ری سیٹ کوڈ منگوائیں۔" };
      if (new Date().getTime() > expC) {
        propsC.deleteProperty(keyBaseC + "_OTP");
        return { ok: false, error: "کوڈ کی میعاد ختم ہو چکی ہے۔ نیا کوڈ منگوائیں۔" };
      }
      if (attC >= 5) {
        propsC.deleteProperty(keyBaseC + "_OTP");
        return { ok: false, error: "۵ غلط کوششوں کے بعد کوڈ منسوخ ہو گیا۔ نیا کوڈ منگوائیں۔" };
      }
      if (savedOtpC !== otpC) {
        propsC.setProperty(keyBaseC + "_ATT", String(attC + 1));
        return { ok: false, error: "درج کیا گیا OTP کوڈ غلط ہے۔" };
      }
      propsC.deleteProperty(keyBaseC + "_OTP");
      propsC.deleteProperty(keyBaseC + "_EXP");

      if (roleTagC === "PT") {
        var rDbC = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V431_PT_REG_JSON, { users: {}, deviceOwners: {} });
        rDbC.users = rDbC.users || {};
        if (!rDbC.users[emailC]) rDbC.users[emailC] = { contact: emailC, name: "سائل", authMethod: "email_otp", status: "VERIFIED", devices: [] };
        rDbC.users[emailC].passwordHash = newPwdHashC;
        writeDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V431_PT_REG_JSON, rDbC);
      } else {
        var ovDb = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V431_PWD_OVR_JSON, { byUser: {}, byEmail: {} });
        ovDb.byUser = ovDb.byUser || {};
        ovDb.byEmail = ovDb.byEmail || {};
        ovDb.byEmail[emailC] = { passwordHash: newPwdHashC, updatedAt: new Date().toISOString() };
        if (unameC) ovDb.byUser[unameC] = { passwordHash: newPwdHashC, email: emailC, updatedAt: new Date().toISOString() };
        writeDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V431_PWD_OVR_JSON, ovDb);
        // Also update Master Database sheet if matching practitioner row exists
        try {
          var ssU = SpreadsheetApp.openById(V431_MASTER_SS_ID);
          var shU = ssU.getSheets()[0];
          var uVals = shU.getDataRange().getValues();
          if (uVals.length > 1) {
            var hdr = uVals[0].map(function(h) { return String(h || "").toLowerCase(); });
            var iEm = hdr.findIndex(function(h) { return h.indexOf("email") !== -1 || h.indexOf("gmail") !== -1; });
            var iUs = hdr.findIndex(function(h) { return h.indexOf("user") !== -1; });
            var iPw = hdr.findIndex(function(h) { return h.indexOf("pass") !== -1; });
            if (iPw !== -1) {
              for (var ri = 1; ri < uVals.length; ri++) {
                var rowEm = iEm !== -1 ? String(uVals[ri][iEm] || "").trim().toLowerCase() : "";
                var rowUs = iUs !== -1 ? String(uVals[ri][iUs] || "").trim().toLowerCase() : "";
                if ((rowEm && rowEm === emailC) || (unameC && rowUs === unameC)) {
                  shU.getRange(ri + 1, iPw + 1).setValue(newPwdPlainC || newPwdHashC);
                }
              }
            }
          }
        } catch (seU) { logMaskedErrorV32("practitioner_sheet_pwd_sync_v431", seU); }
      }
      return { ok: true, message: "✅ نیا پاس ورڈ کامیابی سے محفوظ ہو گیا ہے!" };
    } catch (err) {
      logMaskedErrorV32(action, err);
      return { ok: false, error: String(err) };
    }
  }

  if (action === "patient_update_pwd_v431" || action === "practitioner_update_pwd_v431") {
    try {
      var isPracU = action.indexOf("practitioner") === 0;
      var idKeyU = normPhoneV431(data.contact || data.email || data.username || "");
      var newHashU = String(data.newPasswordHash || "").trim();
      var newPlainU = String(data.newPasswordPlain || "").trim();
      if (!idKeyU || !newHashU) return { ok: false, error: "نیا پاس ورڈ درکار ہے۔" };
      if (!isPracU) {
        var rDbU = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V431_PT_REG_JSON, { users: {}, deviceOwners: {} });
        rDbU.users = rDbU.users || {};
        if (!rDbU.users[idKeyU]) rDbU.users[idKeyU] = { contact: idKeyU, name: String(data.name || "سائل"), status: "VERIFIED", devices: [] };
        rDbU.users[idKeyU].passwordHash = newHashU;
        writeDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V431_PT_REG_JSON, rDbU);
      } else {
        var ovDbU = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V431_PWD_OVR_JSON, { byUser: {}, byEmail: {} });
        ovDbU.byUser = ovDbU.byUser || {};
        ovDbU.byUser[idKeyU] = { passwordHash: newHashU, updatedAt: new Date().toISOString() };
        writeDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V431_PWD_OVR_JSON, ovDbU);
        try {
          var ssP = SpreadsheetApp.openById(V431_MASTER_SS_ID);
          var shP = ssP.getSheets()[0];
          var pVals = shP.getDataRange().getValues();
          if (pVals.length > 1) {
            var hdrP = pVals[0].map(function(h) { return String(h || "").toLowerCase(); });
            var iUsP = hdrP.findIndex(function(h) { return h.indexOf("user") !== -1; });
            var iPwP = hdrP.findIndex(function(h) { return h.indexOf("pass") !== -1; });
            if (iUsP !== -1 && iPwP !== -1) {
              for (var rp = 1; rp < pVals.length; rp++) {
                if (String(pVals[rp][iUsP] || "").trim().toLowerCase() === idKeyU) {
                  shP.getRange(rp + 1, iPwP + 1).setValue(newPlainU || newHashU);
                }
              }
            }
          }
        } catch (seP) {}
      }
      return { ok: true, message: "✅ پاس ورڈ کامیابی سے تبدیل کر دیا گیا ہے۔" };
    } catch (err) {
      logMaskedErrorV32(action, err);
      return { ok: false, error: String(err) };
    }
  }

  if (action === "mualij_live_home_feed_v431") {
    try {
      var mKeyF = normKeyV154(data.mualij || "central") || "central";
      var isOwnerF = !!data.isOwner;
      var thDbF = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V154_THREADS_JSON, { items: [] });
      var listF = (thDbF.items || []).filter(function(it) {
        var mk = normKeyV154(it.mualij || "central");
        if (mKeyF === "central" || mKeyF === "alraqi") return (mk === "central" || mk === "alraqi" || !mk);
        return mk === mKeyF;
      });
      var unreadCountF = listF.filter(function(it) { return !it.replyText; }).length;
      return {
        ok: true,
        unreadCount: unreadCountF,
        totalCount: listF.length,
        items: listF.slice(0, 25),
        serverTime: Utilities.formatDate(new Date(), "Asia/Karachi", "HH:mm:ss")
      };
    } catch (err) {
      logMaskedErrorV32("mualij_live_home_feed_v431", err);
      return { ok: false, error: String(err) };
    }
  }


  // =========================================================================
  // v43.2: UNIVERSAL NEW-PATIENT FEED (REGISTRATIONS + MESSAGES) & 1-CLICK APPROVE
  // =========================================================================
  if (action === "mualij_live_home_feed_v432") {
    try {
      var mKey2 = normKeyV154(data.mualij || "central") || "central";
      var isOwner2 = !!data.isOwner;
      var thDb2 = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V154_THREADS_JSON, { items: [] });
      var regDb2 = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V431_PT_REG_JSON, { users: {} });
      var combined = [];
      var seenContacts = {};

      (thDb2.items || []).forEach(function(it) {
        var mk = normKeyV154(it.mualij || "central");
        var match = (mKey2 === "central" || mKey2 === "alraqi") ? (mk === "central" || mk === "alraqi" || !mk) : (mk === mKey2);
        if (match) {
          combined.push(it);
          if (it.patientContact) seenContacts[normPhoneV431(it.patientContact)] = true;
        }
      });

      // Also include any newly registered patient from Verified_Patients_Registry who hasn't messaged yet!
      var uMap = (regDb2 && regDb2.users) ? regDb2.users : {};
      Object.keys(uMap).forEach(function(k) {
        var u = uMap[k];
        if (!u) return;
        var umk = normKeyV154(u.mualij || "central");
        var matchU = (mKey2 === "central" || mKey2 === "alraqi") ? (umk === "central" || umk === "alraqi" || !umk) : (umk === mKey2);
        if (matchU && !seenContacts[k]) {
          combined.unshift({
            id: "regu_" + k,
            mualij: u.mualij || "central",
            patientName: u.name || "نیا سائل",
            patientContact: u.contact || k,
            msgType: "نیا سائل رجسٹریشن",
            text: "نیا سائل رجسٹر ہوا ہے — منظوری یا رہنمائی کا منتظر۔",
            replyText: (u.status === "APPROVED") ? "✅ منظور شدہ" : "",
            approved: u.status === "APPROVED",
            createdAt: u.createdAt || u.lastSeen || ""
          });
        }
      });

      var unreadCount2 = combined.filter(function(it) { return !it.replyText && !it.approved; }).length;
      return {
        ok: true,
        unreadCount: unreadCount2,
        totalCount: combined.length,
        items: combined.slice(0, 30),
        serverTime: Utilities.formatDate(new Date(), "Asia/Karachi", "HH:mm:ss")
      };
    } catch (err) {
      logMaskedErrorV32("mualij_live_home_feed_v432", err);
      return { ok: false, error: String(err) };
    }
  }

  if (action === "mualij_approve_patient_v432") {
    try {
      var apContact = normPhoneV431(data.contact || "");
      var apId = String(data.id || "").trim();
      var apName = String(data.name || "").trim();
      var nowAp = Utilities.formatDate(new Date(), "Asia/Karachi", "yyyy-MM-dd HH:mm");

      if (apContact) {
        var rDbA = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V431_PT_REG_JSON, { users: {}, deviceOwners: {} });
        rDbA.users = rDbA.users || {};
        if (!rDbA.users[apContact]) {
          rDbA.users[apContact] = { contact: apContact, name: apName || "سائل", authMethod: "verified", status: "APPROVED", mualij: normKeyV154(data.mualij || "central") || "central", devices: [], createdAt: nowAp, lastSeen: nowAp };
        } else {
          rDbA.users[apContact].status = "APPROVED";
          rDbA.users[apContact].lastSeen = nowAp;
        }
        writeDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V431_PT_REG_JSON, rDbA);
        syncPatientRegistrySheetV431(rDbA.users[apContact]);
      }

      var thDbA = readDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V154_THREADS_JSON, { items: [] });
      var changed = false;
      (thDbA.items || []).forEach(function(it) {
        if ((apId && it.id === apId) || (apContact && normPhoneV431(it.patientContact) === apContact && it.msgType === "نیا سائل رجسٹریشن")) {
          it.approved = true;
          if (!it.replyText) it.replyText = "✅ منظور شدہ (" + nowAp + ")";
          it.repliedAt = nowAp;
          changed = true;
        }
      });
      if (changed) writeDriveJsonV140(V140_MAHFOOZAT_FOLDER_ID, V154_THREADS_JSON, thDbA);
      return { ok: true, message: "✅ سائل کامیابی سے منظور (Approve) ہو گیا ہے!" };
    } catch (err) {
      logMaskedErrorV32("mualij_approve_patient_v432", err);
      return { ok: false, error: String(err) };
    }
  }

  return null;
}