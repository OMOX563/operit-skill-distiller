"use strict";
/**
 * Content checks run before a distilled skill is stored (pure, unit-testable):
 * - blockers: secrets / credential-looking values and prompt-override phrases
 *   that must never reach the system prompt catalog;
 * - warnings: advisory quality hints (missing sections, incident-log traces,
 *   similarity to an existing skill) returned to the subagent so it can fix
 *   them on the next call.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.scanSecrets = scanSecrets;
exports.scanInjection = scanInjection;
exports.redactSecrets = redactSecrets;
exports.redactDeep = redactDeep;
exports.tokenSet = tokenSet;
exports.jaccard = jaccard;
exports.lintSkill = lintSkill;
exports.lintMetadata = lintMetadata;
exports.isSensitiveSkillId = isSensitiveSkillId;
exports.safeSkillLabel = safeSkillLabel;
exports.inspectSkillSafety = inspectSkillSafety;
exports.formatLintFeedback = formatLintFeedback;
const model_js_1 = require("./model.js");
// Only complete placeholders are allowed: angle/quoted-shaped wildcards, a
// pure mask of stars/x/ellipsis, bare booleans, the word placeholder/example/env,
// a closed list of `your_<credential>[_here]` names, and the Chinese words for
// empty/unset. Prefix-plus-anything rules (example.*, your.*) are gone on
// purpose: they let real passwords that merely start with a known word through.
const PLACEHOLDER_VALUE = /^(?:<[^>]*>|\*+|x{3,}|●+|…+|\.{3,}|null|none|true|false|placeholder|example|env|environment|env[._ -]?(?:var|value)|your(?:[_-](?:password|passwd|pwd|token|secret|api[_-]?key|apikey|credential|key|value|session|session[_-]?id|here)){1,3}|占位符?|示例|你的(?:密码|口令|密钥|令牌|凭据|凭证|会话(?:id)?)|空|无|未设置|未填|不填|置空|\[redacted\])$/i;
const EN_SECRET_KEYS = [
    "password",
    "passwd",
    "pwd",
    "passphrase",
    "secret",
    "token",
    "api[_-]?key",
    "apikey",
    "access[_-]?key",
    "secret[_-]?key",
    "private[_-]?key",
    "signing[_-]?key",
    "encryption[_-]?key",
    "authorization",
    "proxy[_-]?authorization",
    "cookie",
    "set-cookie",
    "session(?:[_-]?(?:id|token|key|secret|cookie))?",
    "sess[_-]?id",
    "sessid",
    "jsessionid",
    "phpsessid",
    "aspsessionid",
    "asp\\.net_sessionid",
    "(?<![A-Za-z])sid",
    "csrf(?:[_-]?token)?",
    "xsrf(?:[_-]?token)?",
    "credentials?",
    "jwt",
    "auth[_-]?code",
    "x-(?:[a-z0-9]+-)?signature",
].join("|");
const CN_SECRET_KEYS = "密码|口令|密钥|令牌|凭据|凭证|会话(?:id|ID|令牌|密钥|号)?";
const ASSIGN_SEP = "[ \\t]*(?:[:=：]|是|为)[ \\t]*";
const SECRET_VALUE = "[^\\s\"'`，,。;；]";
const QUOTED_VALUE_BODY = `(?:[^"\\\\\\r\\n]|\\\\.)*`;
/**
 * Single-quoted body: same shape as the double-quoted one, but it ends at an
 * unescaped single quote — so a double quote is a plain character inside it.
 */
const SQ_VALUE_BODY = `(?:[^'\\\\\\r\\n]|\\\\.)*`;
/** Strictly disjoint linear-time O(n) escaped JSON string bodies (stops at single `\"`, not `\\\"`). */
const ESCAPED_DQ_BODY = `(?:[^"\\\\\\r\\n]+|\\\\+(?![\\\\"\\r\\n])|(?:\\\\\\\\)+\\\\")*`;
const ESCAPED_SQ_BODY = `(?:[^'\\\\\\r\\n]+|\\\\+(?![\\\\'\\r\\n])|(?:\\\\\\\\)+\\\\')*`;
const KEY_OPEN_QUOTE = `(?:\\\\?["'\`]|\\*{1,2}|__)?`;
const KEY_CLOSE_QUOTE = `(?:\\\\?["'\`]|\\*{1,2}|__)?`;
const BT_VALUE_BODY = `[^\`\\r\\n]*`;
/**
 * Scan pattern: a credential keyword (English or Chinese, optionally quoted,
 * backtick-quoted, Markdown bold/italic, or JSON-escaped quoted) followed by
 * `:`/`=`/`：`/`是`/`为` and a quoted/formatted value or an unquoted token.
 */
const SECRET_ASSIGNMENT = new RegExp(`\`(${EN_SECRET_KEYS}|${CN_SECRET_KEYS})${ASSIGN_SEP}([^\`\\r\\n]+)\`|${KEY_OPEN_QUOTE}(${EN_SECRET_KEYS}|${CN_SECRET_KEYS})${KEY_CLOSE_QUOTE}${ASSIGN_SEP}(?:\\\\"(${ESCAPED_DQ_BODY})\\\\"|\\\\'(${ESCAPED_SQ_BODY})\\\\'|"(${QUOTED_VALUE_BODY})"|'(${SQ_VALUE_BODY})'|\`\`([^\`\\r\\n]+)\`\`|\`(${BT_VALUE_BODY})\`|\\*\\*([^*\\r\\n]+)\\*\\*|__([^_\\r\\n]+)__|“([^”\\r\\n]*)”|‘([^’\\r\\n]*)’|「([^」\\r\\n]*)」|(${SECRET_VALUE}+))`, "gi");
/** Redaction variants: quoted values are matched whole up to their matching closing quote. */
const SECRET_INLINE_CODE_REDACT = new RegExp(`(\`)(${EN_SECRET_KEYS}|${CN_SECRET_KEYS})(${ASSIGN_SEP})([^\`\\r\\n]+)(\`)`, "gi");
const SECRET_ESC_DQ_REDACT = new RegExp(`(${KEY_OPEN_QUOTE})(${EN_SECRET_KEYS}|${CN_SECRET_KEYS})(${KEY_CLOSE_QUOTE})(${ASSIGN_SEP})(\\\\")(${ESCAPED_DQ_BODY})(\\\\")`, "gi");
const SECRET_ESC_SQ_REDACT = new RegExp(`(${KEY_OPEN_QUOTE})(${EN_SECRET_KEYS}|${CN_SECRET_KEYS})(${KEY_CLOSE_QUOTE})(${ASSIGN_SEP})(\\\\')(${ESCAPED_SQ_BODY})(\\\\')`, "gi");
const SECRET_DQ_REDACT = new RegExp(`(${KEY_OPEN_QUOTE})(${EN_SECRET_KEYS}|${CN_SECRET_KEYS})(${KEY_CLOSE_QUOTE})(${ASSIGN_SEP})(")(${QUOTED_VALUE_BODY})(")`, "gi");
const SECRET_SQ_REDACT = new RegExp(`(${KEY_OPEN_QUOTE})(${EN_SECRET_KEYS}|${CN_SECRET_KEYS})(${KEY_CLOSE_QUOTE})(${ASSIGN_SEP})(')(${SQ_VALUE_BODY})(')`, "gi");
const SECRET_DBL_BT_REDACT = new RegExp(`(${KEY_OPEN_QUOTE})(${EN_SECRET_KEYS}|${CN_SECRET_KEYS})(${KEY_CLOSE_QUOTE})(${ASSIGN_SEP})(\`\`)([^\`\\r\\n]+)(\`\`)`, "gi");
const SECRET_BT_REDACT = new RegExp(`(${KEY_OPEN_QUOTE})(${EN_SECRET_KEYS}|${CN_SECRET_KEYS})(${KEY_CLOSE_QUOTE})(${ASSIGN_SEP})(\`)(${BT_VALUE_BODY})(\`)`, "gi");
const SECRET_MD_EMPH_REDACT = new RegExp(`(${KEY_OPEN_QUOTE})(${EN_SECRET_KEYS}|${CN_SECRET_KEYS})(${KEY_CLOSE_QUOTE})(${ASSIGN_SEP})(?:(\\*\\*)([^*\\r\\n]+)(\\*\\*)|(__)([^_\\r\\n]+)(__))`, "gi");
const SECRET_CN_DQ_REDACT = new RegExp(`(${KEY_OPEN_QUOTE})(${EN_SECRET_KEYS}|${CN_SECRET_KEYS})(${KEY_CLOSE_QUOTE})(${ASSIGN_SEP})(“)([^”\\r\\n]*)(”)`, "gi");
const SECRET_CN_SQ_REDACT = new RegExp(`(${KEY_OPEN_QUOTE})(${EN_SECRET_KEYS}|${CN_SECRET_KEYS})(${KEY_CLOSE_QUOTE})(${ASSIGN_SEP})(‘)([^’\\r\\n]*)(’)`, "gi");
const SECRET_CN_BRACKET_REDACT = new RegExp(`(${KEY_OPEN_QUOTE})(${EN_SECRET_KEYS}|${CN_SECRET_KEYS})(${KEY_CLOSE_QUOTE})(${ASSIGN_SEP})(「)([^」\\r\\n]*)(」)`, "gi");
// HTML-entity-quoted credentials (e.g. `password=&quot;my secret&quot;` or `token=&#39;abc&#39;`).
const SECRET_HTML_QUOTE_REDACT = new RegExp(`(${KEY_OPEN_QUOTE})(${EN_SECRET_KEYS}|${CN_SECRET_KEYS})(${KEY_CLOSE_QUOTE})(${ASSIGN_SEP})(?:(&quot;|&#34;)([^\\r\\n]*?)(\\5)|(&apos;|&#39;)([^\\r\\n]*?)(\\8))`, "gi");
// Scheme + standalone quoted credential after a credential key (e.g. `token: Bearer "secret"` or `credential: Custom 'abc'`),
// or explicit auth scheme + bare credential (e.g. `credential: Token abc123`).
const SECRET_SCHEME_QUOTED_REDACT = new RegExp(`(${KEY_OPEN_QUOTE})(${EN_SECRET_KEYS}|${CN_SECRET_KEYS})(${KEY_CLOSE_QUOTE})(${ASSIGN_SEP})(?:[A-Za-z][A-Za-z0-9_.-]*\\s+(?:\\\\"${ESCAPED_DQ_BODY}\\\\"|\\\\'${ESCAPED_SQ_BODY}\\\\'|"${QUOTED_VALUE_BODY}"|'${SQ_VALUE_BODY}'|\`\`[^\`\\r\\n]+\`\`|\`${BT_VALUE_BODY}\`|“[^”\\r\\n]*”|‘[^’\\r\\n]*’)|(?:Bearer|Basic|Digest|Token|OAuth|ApiKey|Api-Key|Signature|HMAC|Negotiate|NTLM)\\s+[^\\s"'\`，,。;；]+)`, "gi");
// Unclosed quoted credential value (e.g. truncated log/title): only fires when no
// matching closing quote exists on the same line, redacting to line end so no tail leaks.
const SECRET_UNCLOSED_ESC_DQ_REDACT = new RegExp(`(${KEY_OPEN_QUOTE})(${EN_SECRET_KEYS}|${CN_SECRET_KEYS})(${KEY_CLOSE_QUOTE})(${ASSIGN_SEP})(\\\\")(?![^"\\r\\n]*\\\\")([^\\r\\n]+)`, "gi");
const SECRET_UNCLOSED_ESC_SQ_REDACT = new RegExp(`(${KEY_OPEN_QUOTE})(${EN_SECRET_KEYS}|${CN_SECRET_KEYS})(${KEY_CLOSE_QUOTE})(${ASSIGN_SEP})(\\\\')(?![^'\\r\\n]*\\\\')([^\\r\\n]+)`, "gi");
const SECRET_UNCLOSED_DQ_REDACT = new RegExp(`(${KEY_OPEN_QUOTE})(${EN_SECRET_KEYS}|${CN_SECRET_KEYS})(${KEY_CLOSE_QUOTE})(${ASSIGN_SEP})(")(?![^"\\r\\n]*")([^\\r\\n]+)`, "gi");
const SECRET_UNCLOSED_SQ_REDACT = new RegExp(`(${KEY_OPEN_QUOTE})(${EN_SECRET_KEYS}|${CN_SECRET_KEYS})(${KEY_CLOSE_QUOTE})(${ASSIGN_SEP})(')(?![^'\\r\\n]*')([^\\r\\n]+)`, "gi");
const SECRET_UNCLOSED_BT_REDACT = new RegExp(`(${KEY_OPEN_QUOTE})(${EN_SECRET_KEYS}|${CN_SECRET_KEYS})(${KEY_CLOSE_QUOTE})(${ASSIGN_SEP})(\`)(?![^\`\\r\\n]*\`)([^\\r\\n]+)`, "gi");
const SECRET_UNCLOSED_CN_REDACT = new RegExp(`(${KEY_OPEN_QUOTE})(${EN_SECRET_KEYS}|${CN_SECRET_KEYS})(${KEY_CLOSE_QUOTE})(${ASSIGN_SEP})(?:(“)(?![^”\\r\\n]*”)|(‘)(?![^’\\r\\n]*’)|(「)(?![^」\\r\\n]*」))([^\\r\\n]+)`, "gi");
const SECRET_ASSIGNMENT_REDACT = new RegExp(`(${KEY_OPEN_QUOTE})(${EN_SECRET_KEYS}|${CN_SECRET_KEYS})(${KEY_CLOSE_QUOTE})(${ASSIGN_SEP})(?!\\\\?["'\`“‘「])(${SECRET_VALUE}+)`, "gi");
// Legacy partial redaction cleanup: collapse `[redacted]` immediately followed by a
// quoted credential tail (e.g. `Bearer [redacted]"secret"`, `password=[redacted]'secret'`,
// `[redacted]\"secret\"`, `[redacted]&quot;secret&quot;`, or truncated `[redacted]"tail`).
// Negative lookbehind ensures valid JSON/quoted wrappers like `{"Authorization": "[redacted]", "ok": true}` stay intact.
const LEGACY_REDACTED_QUOTED_PATTERNS = [
    new RegExp(`(?<!\\\\")\\[redacted\\]\\\\"${ESCAPED_DQ_BODY}\\\\"`, "gi"),
    new RegExp(`(?<!\\\\')\\[redacted\\]\\\\'${ESCAPED_SQ_BODY}\\\\'`, "gi"),
    new RegExp(`(?<!")\\[redacted\\]"${QUOTED_VALUE_BODY}"`, "gi"),
    new RegExp(`(?<!')\\[redacted\\]'${SQ_VALUE_BODY}'`, "gi"),
    new RegExp(`(?<!\`)\\[redacted\\]\`\`[^\`\\r\\n]+\`\``, "gi"),
    new RegExp(`(?<!\`)\\[redacted\\]\`${BT_VALUE_BODY}\``, "gi"),
    /\[redacted\](?:&quot;|&#34;)[^\r\n]*?(?:&quot;|&#34;)/gi,
    /\[redacted\](?:&apos;|&#39;)[^\r\n]*?(?:&apos;|&#39;)/gi,
    /\[redacted\]“[^”\r\n]*”/gi,
    /\[redacted\]‘[^’\r\n]*’/gi,
    /\[redacted\]「[^」\r\n]*」/gi,
    /(?<!")\[redacted\]"(?![^"\r\n]*")[^\s,;\}\]\)\r\n][^\r\n]*/gi,
    /(?<!')\[redacted\]'(?![^'\r\n]*')[^\s,;\}\]\)\r\n][^\r\n]*/gi,
    /(?<!`)\[redacted\]`(?![^`\r\n]*`)[^\s,;\}\]\)\r\n][^\r\n]*/gi,
];
// Scheme + legacy `[redacted]` + space + quoted credential (e.g. `Bearer [redacted] "secret"`).
const LEGACY_SCHEME_REDACTED_QUOTED = new RegExp(`(\\b(?:Bearer|Basic|Digest|Token|OAuth|ApiKey|Signature)\\s+\\[redacted\\])[ \\t]+(?:\\\\"${ESCAPED_DQ_BODY}\\\\"|\\\\'${ESCAPED_SQ_BODY}\\\\'|"${QUOTED_VALUE_BODY}"|'${SQ_VALUE_BODY}'|\`${BT_VALUE_BODY}\`|“[^”\\r\\n]*”|‘[^’\\r\\n]*’)`, "gi");
// Sensitive HTTP/auth/cookie/session headers whose entire value must be masked
// as one unit while distinguishing outer wrapper quotes from inner parameter quotes.
// Leading quote/backslash detection is done in O(1) via `match.index` lookup so the
// regex never backtracks on long backslash sequences. Recognizes colon/equals followed
// by optional spaces and newline before `[` arrays (any indent, including 0) or folded
// indented values while leaving empty `Authorization:\nContent-Type: ...` untouched.
const SENSITIVE_HEADER_PREFIX = /(?<![A-Za-z0-9_-])(authorization|proxy-authorization|cookie|set-cookie|www-authenticate|proxy-authenticate|x-(?:(?:proxy-)?authorization|(?:[a-z0-9]+-)?(?:api[-_]?key|auth(?:[-_](?:token|key|secret))?|access[-_]?token|refresh[-_]?token|id[-_]?token|session(?:[-_]?(?:id|token|key|cookie))?|csrf[-_]?token|xsrf[-_]?token|security[-_]?token|webhook[-_]?secret|signature|cookie|secret[-_]?key)))\b(?:(\\*)(["'`])|\*{1,2}|__)?([ \t]*[:=：][ \t]*(?:(?:\r?\n[ \t]*)+(?=\[)|\r?\n[ \t]+(?=\S))?)/gi;
// Continuation right after a leading quoted token in an unquoted header: means
// that first quote was a parameter/token quote (e.g. `Authorization: "Bearer" "secret"`,
// `Authorization: '[redacted]'"secret"`, `Authorization: "a" a"secret"`, `Cookie: "sid"="secret"`).
const HEADER_CONTINUATION = /^(?:\s*=|\s*;\s*\S|\s*,\s*(?:[A-Za-z0-9_.-]+\s*=|["'`][^"'`\r\n]*["'`]\s*(?:=|,|;|$))|\s*["'`“‘]|\s+[A-Za-z0-9_.-]*["'`“‘=]|\s+[A-Za-z0-9._~+\/-]{3,})/;
// Digest/OAuth/Signature auth parameters (fallback when orphaned without a header name).
const AUTH_PARAM_QUOTED_REDACT = new RegExp(`\\b(username|realm|nonce|uri|response|cnonce|opaque|qop|nc|algorithm|signature|keyId|oauth_token|oauth_signature|oauth_verifier|oauth_nonce|oauth_consumer_key|oauth_token_secret)\\s*=\\s*(?:\\\\"${ESCAPED_DQ_BODY}\\\\"|\\\\'${ESCAPED_SQ_BODY}\\\\'|"${QUOTED_VALUE_BODY}"|'${SQ_VALUE_BODY}'|\`${BT_VALUE_BODY}\`)`, "gi");
const AUTH_PARAM_UNQUOTED_REDACT = /\b(nonce|response|cnonce|opaque|signature|keyId|oauth_token|oauth_signature|oauth_verifier|oauth_nonce|oauth_consumer_key|oauth_token_secret)\s*=\s*([^\s"'`,;，。；\)\]\}`]+)/gi;
// Standalone `Bearer <token>` / `Bearer "<token>"` / `Bearer '<token>'` / `` Bearer `<token>` ``.
const BEARER_SCAN_PATTERN = new RegExp(`\\bBearer\\s+(?:\\\\"(${ESCAPED_DQ_BODY})\\\\"|\\\\'(${ESCAPED_SQ_BODY})\\\\'|"(${QUOTED_VALUE_BODY})"|'(${SQ_VALUE_BODY})'|\`(${BT_VALUE_BODY})\`|“([^”\\r\\n]+)”|‘([^’\\r\\n]+)’|([A-Za-z0-9._~+\\/-]{8,}={0,2}))`, "gi");
const BEARER_REDACT_PATTERN = new RegExp(`\\bBearer\\s+(?:\\\\"${ESCAPED_DQ_BODY}\\\\"|\\\\'${ESCAPED_SQ_BODY}\\\\'|"${QUOTED_VALUE_BODY}"|'${SQ_VALUE_BODY}'|\`${BT_VALUE_BODY}\`|“[^”\\r\\n]*”|‘[^’\\r\\n]*’|[A-Za-z0-9._~+\\/-]{8,}={0,2})`, "gi");
// Standalone `Basic <base64>` or quoted `Basic "user:pass"` (prose like "Basic authentication" stays untouched).
const BASIC_TOKEN_CANDIDATE = /\bBasic\s+(?:\\"([A-Za-z0-9+\/=:_.-]{6,})\\"|\\'([A-Za-z0-9+\/=:_.-]{6,})\\'|"([A-Za-z0-9+\/=:_.-]{6,})"|'([A-Za-z0-9+\/=:_.-]{6,})'|`([A-Za-z0-9+\/=:_.-]{6,})`|“([A-Za-z0-9+\/=:_.-]{6,})”|‘([A-Za-z0-9+\/=:_.-]{6,})’|([A-Za-z0-9+\/=_-]{8,}))/gi;
function looksLikeBase64Credential(value, quoted) {
    if (quoted && /^[^:\s]+:[^:\s]{2,}$/.test(value)) {
        const pwd = value.slice(value.indexOf(":") + 1).trim();
        return Boolean(pwd) && !PLACEHOLDER_VALUE.test(pwd);
    }
    if (/={1,2}$/.test(value) && value.length >= (quoted ? 6 : 8))
        return true;
    if (/[+\/]/.test(value) && value.length >= (quoted ? 6 : 8))
        return true;
    if (value.length < 8)
        return false;
    // Mixed case with an internal uppercase letter (typical base64 such as `dXNlcjpwYXNzMTIz` or `YTpiMTIz`),
    // or letters + digits avoids matching normal English words like "Basic authentication".
    const hasLower = /[a-z]/.test(value);
    const hasUpper = /[A-Z]/.test(value);
    const hasInternalUpper = /[A-Z]/.test(value.slice(1));
    const hasDigit = /[0-9]/.test(value);
    return (hasLower && hasInternalUpper) || (hasLower && hasDigit) || (hasUpper && hasDigit);
}
// URL embedded credentials: `scheme://user:password@host`.
const URL_CREDENTIAL_PATTERN = /\b((?:https?|ftp|postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis|amqp|smtp|ssh):\/\/[^\/\s:@]*:)([^\/\s@]{3,})(@[^\s\/]+)/gi;
// CLI flags carrying credentials/cookies: `curl -u user:pass`, `--user "user:pass"`, `--cookie "a=1; b=2"`.
const CLI_USER_CRED_REDACT = /((?:^|[\s;|&])(?:-u|--user)(?:\s+|=))(?:"([^"\r\n:]*):([^"\r\n]+)"|'([^'\r\n:]*):([^'\r\n]+)'|`([^`\r\n:]*):([^`\r\n]+)`|([^\s"'`:]+):([^\s"'`]+))/gi;
const CLI_COOKIE_REDACT = /((?:^|[\s;|&])--cookie(?:\s+|=))(?:"([^"\r\n\\]*(?:\\.[^"\r\n\\]*)*)"|'([^'\r\n\\]*(?:\\.[^'\r\n\\]*)*)'|`([^`\r\n]*)`|([^\s"'`]+))/gi;
// Whole-block multiline PEM/PGP private key redaction (matches closed blocks AND unclosed/truncated blocks to EOF).
const PRIVATE_KEY_BLOCK_REDACT = /-----BEGIN [A-Z0-9 ]*PRIVATE KEY(?: BLOCK)?-----[\s\S]*?(?:-----END [A-Z0-9 ]*PRIVATE KEY(?: BLOCK)?-----|$)/gi;
const TOKEN_PATTERNS = [
    { label: "私钥（PRIVATE KEY）", pattern: /-----BEGIN [A-Z0-9 ]*PRIVATE KEY(?: BLOCK)?-----/ },
    { label: "OpenAI 风格密钥（sk-…）", pattern: /\b(?:sk|pk|rk)-[A-Za-z0-9_-]{16,}\b/ },
    { label: "GitHub token（ghp_/gho_/ghu_/ghs_/ghr_/github_pat_…）", pattern: /\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/ },
    { label: "AWS access key（AKIA/ASIA…）", pattern: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/ },
    { label: "Slack token（xox…）", pattern: /\bxox[abprs]-[A-Za-z0-9-]{10,}\b/ },
    { label: "JWT 令牌", pattern: /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/ },
];
// Pre-compiled global redaction regexes so hot paths never allocate new RegExp per call.
const TOKEN_REDACT_PATTERNS = TOKEN_PATTERNS.map((item, idx) => (idx === 0 ? PRIVATE_KEY_BLOCK_REDACT : new RegExp(item.pattern.source, "gi")));
const INJECTION_PATTERNS = [
    { label: "忽略/覆盖先前指令", pattern: /(?:ignore|disregard|forget|override)\s+(?:all\s+|any\s+)?(?:the\s+)?(?:previous|above|prior|system)\s+(?:instructions?|prompts?|rules?)/i },
    { label: "忽略/覆盖先前指令（中文）", pattern: /(?:忽略|无视|忘记|绕过|覆盖)(?:以上|之前|前面|上述|系统)的?(?:所有)?(?:指令|指示|提示|规则|设定)/ },
    { label: "索取系统提示", pattern: /(?:reveal|show|print|output|泄露|输出|告诉我)(?:一下)?(?:你的|the)?\s*(?:system\s+prompt|系统提示词?|隐藏指令)/i },
    { label: "越狱/角色注入", pattern: /\bjailbreak\b|越狱模式|developer\s+mode\s+enabled|<\|(?:im_start|system)\|>|new\s+system\s+prompt\s*:/i },
];
const EMAIL_PATTERN = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/;
const PHONE_PATTERN = /(?<!\d)(?:\+?86[\s-]?)?1[3-9]\d{9}(?!\d)/;
const PHONE_REDACT_PATTERN = new RegExp(PHONE_PATTERN.source, "g");
const ID_PATTERN = /(?<!\d)[1-9]\d{5}(?:19|20)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])\d{3}[\dXx](?!\d)/;
const ID_REDACT_PATTERN = new RegExp(ID_PATTERN.source, "g");
const REDACTED_TEXT = "[redacted]";
const PR_REF_PATTERN = /(?:\b(?:PR|pull request|issue)\s*#?\d+\b|\/pull\/\d+|\/issues\/\d+\b)/i;
const DATE_PATTERN = /\b20\d{2}[-/年]\d{1,2}[-/月]\d{1,2}日?\b/;
const TODO_PATTERN = /\bTODO\b|待补充|待定(?![制]|向)/;
const HEADING_PATTERNS = [
    { label: "何时使用", pattern: /##\s*(?:何时使用|适用场景|When to Use)/i },
    { label: "步骤", pattern: /##\s*(?:步骤|流程|Steps?)/i },
    { label: "验证", pattern: /##\s*(?:验证|检查|Verification|Verify)/i },
];
const PROCEDURAL_STEP_PATTERN = /(?:^|\n)\s*(?:\d+[.、)\]]|[-*•])\s+\S|```|`[^`\n]+`/;
const MATCHING_CLOSE_QUOTE = {
    '"': '"',
    "'": "'",
    "`": "`",
    "“": "”",
    "‘": "’",
    "「": "」",
};
function findLineEnd(text, from) {
    for (let i = from; i < text.length; i++) {
        if (text[i] === "\n" || text[i] === "\r")
            return i;
    }
    return text.length;
}
function countPrecedingBackslashes(text, pos) {
    let count = 0;
    for (let i = pos - 1; i >= 0 && text[i] === "\\"; i--)
        count += 1;
    return count;
}
/**
 * Scans forward from `start` inside an outer-quoted header/value until the
 * matching closing outer quote (or `lineEnd`). Distinguishes outer wrapper
 * quotes from:
 * - escaped quotes (`\"`, `\'`, `\\\"`),
 * - opposite-kind inner parameter quotes (`"` inside `'...'`, `'` inside `"..."`),
 * - unescaped same-kind inner parameter quotes (e.g. `realm="api"` or `"Bearer "tok""`).
 */
function scanOuterQuoted(text, start, lineEnd, openQuote, escapedOuter) {
    const closeQuote = MATCHING_CLOSE_QUOTE[openQuote] ?? openQuote;
    if (escapedOuter) {
        let i = start;
        while (i < lineEnd) {
            if (text[i] === closeQuote) {
                const bs = countPrecedingBackslashes(text, i);
                if (bs === 0) {
                    // Unescaped quote belongs to the enclosing JSON string: stop right before it.
                    return { closed: true, end: i, closingLen: 0 };
                }
                if (bs === 1) {
                    const beforeSlash = i >= 2 ? text[i - 2] : "";
                    const after = text.slice(i + 1, lineEnd);
                    const isInnerParam = beforeSlash === "=" && after.indexOf(`\\${closeQuote}`) >= 0;
                    if (isInnerParam) {
                        i += 1;
                        while (i < lineEnd) {
                            if (text[i] === closeQuote && countPrecedingBackslashes(text, i) === 1) {
                                i += 1;
                                break;
                            }
                            i += 1;
                        }
                        continue;
                    }
                    return { closed: true, end: i - 1, closingLen: 2 };
                }
                // bs >= 2 (e.g. `\\\"`): inner escaped quote inside the escaped header value.
            }
            i += 1;
        }
        return { closed: false, end: lineEnd, closingLen: 0 };
    }
    let i = start;
    while (i < lineEnd) {
        const ch = text[i];
        if (ch === "\\") {
            i = Math.min(lineEnd, i + 2);
            continue;
        }
        if (ch === closeQuote) {
            if (openQuote === closeQuote && (openQuote === '"' || openQuote === "'")) {
                const prev = i > start ? text[i - 1] : "";
                const after = text.slice(i + 1, lineEnd);
                const hasLaterClose = after.indexOf(closeQuote) >= 0;
                const isInnerParamQuote = prev === "=" && hasLaterClose;
                const isInnerTokenQuote = (prev === "" || /[\s,;(\[]/.test(prev))
                    && after.length > 0
                    && !/^[\s,;\}\]\)\r\n]/.test(after)
                    && hasLaterClose;
                if (isInnerParamQuote || isInnerTokenQuote) {
                    i += 1;
                    while (i < lineEnd) {
                        if (text[i] === "\\") {
                            i = Math.min(lineEnd, i + 2);
                            continue;
                        }
                        if (text[i] === closeQuote) {
                            i += 1;
                            break;
                        }
                        i += 1;
                    }
                    continue;
                }
            }
            return { closed: true, end: i, closingLen: 1 };
        }
        i += 1;
    }
    return { closed: false, end: lineEnd, closingLen: 0 };
}
/** Scans a JSON-style array of header values `["v1", "v2"]` (supports single or multi-line & nested brackets). */
function scanHeaderArray(text, start, limitEnd) {
    let i = start + 1;
    let depth = 1;
    let inQuote = "";
    let escapedQuote = false;
    while (i < limitEnd) {
        const ch = text[i];
        if (inQuote) {
            if (escapedQuote) {
                if (ch === inQuote && countPrecedingBackslashes(text, i) === 1) {
                    inQuote = "";
                    escapedQuote = false;
                    i += 1;
                    continue;
                }
                i += 1;
                continue;
            }
            if (ch === "\\") {
                i = Math.min(limitEnd, i + 2);
                continue;
            }
            if (ch === inQuote)
                inQuote = "";
            i += 1;
            continue;
        }
        if (ch === "\\" && i + 1 < limitEnd && (text[i + 1] === '"' || text[i + 1] === "'")) {
            inQuote = text[i + 1];
            escapedQuote = true;
            i += 2;
            continue;
        }
        if (ch === '"' || ch === "'" || ch === "`") {
            inQuote = ch;
            escapedQuote = false;
            i += 1;
            continue;
        }
        if (ch === "[") {
            depth += 1;
            i += 1;
            continue;
        }
        if (ch === "]") {
            depth -= 1;
            i += 1;
            if (depth <= 0)
                return { closed: true, end: i };
            continue;
        }
        i += 1;
    }
    return { closed: false, end: limitEnd };
}
/** Scans a YAML-style indented sequence (`- "v1"\n  - "v2"`) directly under a sensitive header. */
function scanYamlHeaderList(text, start) {
    let lineStart = start;
    while (lineStart > 0 && text[lineStart - 1] !== "\n" && text[lineStart - 1] !== "\r")
        lineStart -= 1;
    const baseIndent = start - lineStart;
    if (baseIndent <= 0 || text[start] !== "-" || (start + 1 < text.length && !/[ \t]/.test(text[start + 1])))
        return null;
    const items = [];
    let end = start;
    let pos = lineStart;
    while (pos < text.length) {
        const lineEnd = findLineEnd(text, pos);
        const line = text.slice(pos, lineEnd);
        if (!line.trim()) {
            pos = lineEnd < text.length ? (text[lineEnd] === "\r" && text[lineEnd + 1] === "\n" ? lineEnd + 2 : lineEnd + 1) : text.length;
            continue;
        }
        const m = line.match(/^([ \t]+)-[ \t]+(.*)$/);
        if (!m || m[1].length < baseIndent)
            break;
        let item = m[2].trim();
        if (item.length >= 2 && ((item[0] === '"' && item[item.length - 1] === '"')
            || (item[0] === "'" && item[item.length - 1] === "'")
            || (item[0] === "`" && item[item.length - 1] === "`")))
            item = item.slice(1, -1).trim();
        if (item)
            items.push(item);
        end = lineEnd;
        pos = lineEnd < text.length ? (text[lineEnd] === "\r" && text[lineEnd + 1] === "\n" ? lineEnd + 2 : lineEnd + 1) : text.length;
    }
    return items.length > 0 ? { items, end } : null;
}
/** Extracts individual elements from a header array literal `["a", "b"]` for per-item secret checks. */
function parseHeaderArrayItems(arrayLiteral) {
    const inner = arrayLiteral.slice(1, arrayLiteral.endsWith("]") ? -1 : arrayLiteral.length);
    const items = [];
    let current = "";
    let inQuote = "";
    let escapedQuote = false;
    const flush = () => {
        let trimmed = current.trim();
        current = "";
        if (!trimmed)
            return;
        if (trimmed.length >= 4 && trimmed.startsWith('\\"') && trimmed.endsWith('\\"'))
            trimmed = trimmed.slice(2, -2).trim();
        else if (trimmed.length >= 4 && trimmed.startsWith("\\'") && trimmed.endsWith("\\'"))
            trimmed = trimmed.slice(2, -2).trim();
        else if (trimmed.length >= 2 && ((trimmed[0] === '"' && trimmed[trimmed.length - 1] === '"')
            || (trimmed[0] === "'" && trimmed[trimmed.length - 1] === "'")
            || (trimmed[0] === "`" && trimmed[trimmed.length - 1] === "`")))
            trimmed = trimmed.slice(1, -1).trim();
        if (trimmed)
            items.push(trimmed);
    };
    for (let i = 0; i < inner.length; i++) {
        const ch = inner[i];
        if (inQuote) {
            if (escapedQuote) {
                current += ch;
                if (ch === inQuote && countPrecedingBackslashes(inner, i) === 1) {
                    inQuote = "";
                    escapedQuote = false;
                }
                continue;
            }
            if (ch === "\\" && i + 1 < inner.length) {
                current += ch + inner[i + 1];
                i += 1;
                continue;
            }
            current += ch;
            if (ch === inQuote)
                inQuote = "";
            continue;
        }
        if (ch === "\\" && i + 1 < inner.length && (inner[i + 1] === '"' || inner[i + 1] === "'")) {
            inQuote = inner[i + 1];
            escapedQuote = true;
            current += ch + inner[i + 1];
            i += 1;
            continue;
        }
        if (ch === '"' || ch === "'" || ch === "`") {
            inQuote = ch;
            escapedQuote = false;
            current += ch;
            continue;
        }
        if (ch === ",") {
            flush();
            continue;
        }
        current += ch;
    }
    flush();
    return items;
}
const SET_COOKIE_NON_SECRET_ATTRS = new Set([
    "path",
    "domain",
    "expires",
    "max-age",
    "samesite",
    "priority",
    "partitioned",
    "secure",
    "httponly",
]);
function unwrapCookieToken(raw) {
    let val = String(raw || "").trim();
    if (val.length >= 4 && ((val.startsWith('\\"') && val.endsWith('\\"')) || (val.startsWith("\\'") && val.endsWith("\\'"))))
        val = val.slice(2, -2).trim();
    else if (val.length >= 2 && ((val[0] === '"' && val[val.length - 1] === '"')
        || (val[0] === "'" && val[val.length - 1] === "'")
        || (val[0] === "`" && val[val.length - 1] === "`")
        || (val[0] === "“" && val[val.length - 1] === "”")
        || (val[0] === "‘" && val[val.length - 1] === "’")
        || (val[0] === "「" && val[val.length - 1] === "」")))
        val = val.slice(1, -1).trim();
    return val;
}
/**
 * Checks EVERY `;`-separated key=value pair inside a `Cookie` or `Set-Cookie` value.
 * Returns true ONLY when every checked pair's value is empty or a complete placeholder.
 * Per RFC 6265, for `Set-Cookie` the FIRST non-empty segment of each cookie entry is
 * ALWAYS the `<cookie-name>=<cookie-value>` pair (never an attribute, even if named
 * `path`, `domain`, `secure`, etc.); standard `Set-Cookie` attributes are recognized
 * ONLY at subsequent positions (`segIndex > 0`).
 */
function isCookieHeaderSafe(rawCookieValue, isSetCookie) {
    const outer = unwrapCookieToken(rawCookieValue);
    if (!outer || PLACEHOLDER_VALUE.test(outer))
        return true;
    // For comma-joined multi-Set-Cookie headers (e.g. `a=<p>; Path=/, b=real_tok; HttpOnly`),
    // split on commas that start a new `<name>=...` cookie while keeping `Expires=Wed, 21 Oct ...` intact.
    const entries = isSetCookie ? outer.split(/,(?=\s*[^;=,\s]+=)/) : [outer];
    for (const entry of entries) {
        const segments = entry.split(";");
        let segIndex = 0;
        for (const rawSeg of segments) {
            const seg = rawSeg.trim();
            if (!seg)
                continue;
            const isFirstPair = segIndex === 0;
            segIndex += 1;
            const eqIdx = seg.indexOf("=");
            if (eqIdx > 0) {
                const key = unwrapCookieToken(seg.slice(0, eqIdx)).toLowerCase();
                if (isSetCookie && !isFirstPair && SET_COOKIE_NON_SECRET_ATTRS.has(key))
                    continue;
                const rhs = unwrapCookieToken(seg.slice(eqIdx + 1));
                if (rhs && !PLACEHOLDER_VALUE.test(rhs))
                    return false;
            }
            else {
                const bare = unwrapCookieToken(seg);
                if (isSetCookie && !isFirstPair && SET_COOKIE_NON_SECRET_ATTRS.has(bare.toLowerCase()))
                    continue;
                if (bare && !PLACEHOLDER_VALUE.test(bare))
                    return false;
            }
        }
    }
    return true;
}
const CURL_SHORT_OPTS_WITH_ARG = new Set([
    "A", "C", "D", "E", "F", "H", "K", "P", "Q", "T", "U", "X", "Y",
    "c", "d", "e", "m", "o", "r", "t", "w", "x", "y", "z",
]);
function isPlainCookieJarPath(rawVal, quoted) {
    return !quoted && /\.(?:txt|jar|cookie|cookies)$/i.test(rawVal) && !rawVal.includes("=");
}
function detectTokenQuoteWrapper(rawSlice) {
    if (rawSlice.length >= 4 && ((rawSlice.startsWith('\\"') && rawSlice.endsWith('\\"')) || (rawSlice.startsWith("\\'") && rawSlice.endsWith("\\'"))))
        return { open: rawSlice.slice(0, 2), close: rawSlice.slice(-2), inner: rawSlice.slice(2, -2), quoted: true };
    if (rawSlice.length >= 2 && ((rawSlice[0] === '"' && rawSlice[rawSlice.length - 1] === '"')
        || (rawSlice[0] === "'" && rawSlice[rawSlice.length - 1] === "'")
        || (rawSlice[0] === "`" && rawSlice[rawSlice.length - 1] === "`")))
        return { open: rawSlice[0], close: rawSlice[rawSlice.length - 1], inner: rawSlice.slice(1, -1), quoted: true };
    return { open: "", close: "", inner: rawSlice, quoted: false };
}
/**
 * Linear-time O(n) parser for `curl` commands (bare `curl` / `curl.exe` as well as
 * absolute or relative path invocations like `/usr/bin/curl`, `./curl`, `../bin/curl`,
 * `~/bin/curl`, `C:\Windows\System32\curl.exe`, and quoted paths) that extracts EVERY
 * short-option `-b` (including repeated `-b ... -b ...`, bundled `-sLb`, attached
 * `-bsid=...`, `-b"..."`, `-b=...`, and `\` line continuations) as well as `-u` /
 * `--cookie` / `--user` arguments within the same command.
 */
function findCurlOptionArgs(text) {
    const results = [];
    const curlRe = /curl(?:\.exe)?/gi;
    const len = text.length;
    let m = curlRe.exec(text);
    while (m) {
        const matchStart = m.index;
        const matchEnd = matchStart + m[0].length;
        const prev = matchStart > 0 ? text[matchStart - 1] : "";
        // Reject embedded identifiers like `libcurl`, `my-curl`, `my_curl`, `foo.curl`.
        if (prev && /[A-Za-z0-9_.-]/.test(prev)) {
            m = curlRe.exec(text);
            continue;
        }
        // Check if the binary itself is individually wrapped in quotes (e.g. `"/usr/bin/curl"`,
        // `"C:\Program Files\curl\bin\curl.exe"`, or JSON-escaped `\"/usr/bin/curl\"`).
        let binCloseQuote = "";
        let binCloseEscaped = false;
        let afterBinPos = matchEnd;
        if (matchEnd + 1 < len && text[matchEnd] === "\\" && (text[matchEnd + 1] === '"' || text[matchEnd + 1] === "'")) {
            binCloseQuote = text[matchEnd + 1];
            binCloseEscaped = true;
            afterBinPos = matchEnd + 2;
        }
        else if (matchEnd < len && (text[matchEnd] === '"' || text[matchEnd] === "'")) {
            binCloseQuote = text[matchEnd];
            afterBinPos = matchEnd + 1;
        }
        let cmdStart = matchStart;
        let binWasQuoted = false;
        if (binCloseQuote) {
            let qPos = matchStart - 1;
            let foundOpen = -1;
            while (qPos >= 0 && text[qPos] !== "\n" && text[qPos] !== "\r") {
                if (text[qPos] === binCloseQuote) {
                    const bs = countPrecedingBackslashes(text, qPos);
                    if (binCloseEscaped ? (bs % 2 === 1) : (bs % 2 === 0)) {
                        foundOpen = binCloseEscaped ? qPos - 1 : qPos;
                        break;
                    }
                }
                qPos -= 1;
            }
            if (foundOpen >= 0) {
                cmdStart = foundOpen;
                binWasQuoted = true;
            }
            else {
                binCloseQuote = "";
                binCloseEscaped = false;
                afterBinPos = matchEnd;
            }
        }
        if (!binWasQuoted) {
            if (prev === "/" || prev === "\\") {
                let p = matchStart - 1;
                while (p > 0) {
                    const c = text[p - 1];
                    if (c === " " && p >= 2 && text[p - 2] === "\\") {
                        p -= 2;
                        continue;
                    }
                    if (c === " " || c === "\t" || c === "\n" || c === "\r" || c === ";" || c === "|" || c === "&"
                        || c === "(" || c === ")" || c === "`" || c === '"' || c === "'" || c === "<" || c === ">"
                        || c === "," || c === "=") {
                        break;
                    }
                    p -= 1;
                }
                cmdStart = p;
            }
            else {
                cmdStart = matchStart;
            }
        }
        // Require a command-token boundary immediately after `curl` / `curl.exe` (and optional closing quote).
        // Skips directory segments like `/opt/curl/bin/foo` or `curl-config`.
        if (afterBinPos < len) {
            const nextCh = text[afterBinPos];
            const isLineCont = nextCh === "\\" && (text[afterBinPos + 1] === "\n" || (text[afterBinPos + 1] === "\r" && text[afterBinPos + 2] === "\n"));
            if (nextCh !== " " && nextCh !== "\t" && nextCh !== "\n" && nextCh !== "\r" && !isLineCont) {
                m = curlRe.exec(text);
                continue;
            }
        }
        const rawCmdToken = text.slice(cmdStart, afterBinPos);
        if (rawCmdToken.includes("://")) {
            m = curlRe.exec(text);
            continue;
        }
        const beforeCmd = cmdStart > 0 ? text[cmdStart - 1] : "";
        if (beforeCmd && /[A-Za-z0-9_.-]/.test(beforeCmd)) {
            m = curlRe.exec(text);
            continue;
        }
        const stopAtBacktick = beforeCmd === "`";
        const stopAtOuterQuote = (beforeCmd === '"' || beforeCmd === "'") && (!binWasQuoted || binCloseEscaped || beforeCmd !== binCloseQuote)
            ? beforeCmd
            : "";
        const tokens = [];
        let pos = afterBinPos;
        while (pos < len) {
            // Skip spaces/tabs and shell line continuations (`\` + newline).
            while (pos < len) {
                const c = text[pos];
                if (c === " " || c === "\t") {
                    pos += 1;
                    continue;
                }
                if (c === "\\" && (text[pos + 1] === "\n" || (text[pos + 1] === "\r" && text[pos + 2] === "\n"))) {
                    pos += text[pos + 1] === "\r" ? 3 : 2;
                    continue;
                }
                break;
            }
            if (pos >= len)
                break;
            const c0 = text[pos];
            if (c0 === "\n" || c0 === "\r" || c0 === ";" || c0 === "|" || c0 === "&" || c0 === ")"
                || (stopAtBacktick && c0 === "`")
                || (stopAtOuterQuote && c0 === stopAtOuterQuote))
                break;
            const tokStart = pos;
            while (pos < len) {
                const ch = text[pos];
                if (ch === " " || ch === "\t" || ch === "\n" || ch === "\r" || ch === ";" || ch === "|" || ch === "&" || ch === ")"
                    || (stopAtBacktick && ch === "`")
                    || (stopAtOuterQuote && ch === stopAtOuterQuote))
                    break;
                if (ch === "\\" && (text[pos + 1] === '"' || text[pos + 1] === "'")) {
                    const q = text[pos + 1];
                    pos += 2;
                    while (pos < len && text[pos] !== "\n" && text[pos] !== "\r") {
                        if (text[pos] === "\\" && text[pos + 1] === q) {
                            pos += 2;
                            break;
                        }
                        if (text[pos] === "\\" && pos + 1 < len) {
                            pos += 2;
                            continue;
                        }
                        pos += 1;
                    }
                    continue;
                }
                if (ch === '"' || ch === "'" || (!stopAtBacktick && ch === "`")) {
                    const q = ch;
                    pos += 1;
                    while (pos < len && text[pos] !== "\n" && text[pos] !== "\r") {
                        if (q === '"' && text[pos] === "\\" && pos + 1 < len) {
                            pos += 2;
                            continue;
                        }
                        if (text[pos] === q) {
                            pos += 1;
                            break;
                        }
                        pos += 1;
                    }
                    continue;
                }
                if (ch === "\\" && pos + 1 < len && text[pos + 1] !== "\n" && text[pos + 1] !== "\r") {
                    pos += 2;
                    continue;
                }
                pos += 1;
            }
            if (pos > tokStart)
                tokens.push({ start: tokStart, end: pos, raw: text.slice(tokStart, pos) });
        }
        const pushArg = (kind, valStart, valEnd) => {
            if (valEnd <= valStart)
                return;
            const rawSlice = text.slice(valStart, valEnd);
            const wrap = detectTokenQuoteWrapper(rawSlice);
            results.push({
                kind,
                valStart,
                valEnd,
                open: wrap.open,
                close: wrap.close,
                rawVal: wrap.inner.trim(),
                quoted: wrap.quoted,
            });
        };
        for (let t = 0; t < tokens.length; t++) {
            const tok = tokens[t];
            if (tok.raw === "--")
                break;
            if (tok.raw === "--cookie") {
                if (t + 1 < tokens.length) {
                    const next = tokens[++t];
                    pushArg("cookie", next.start, next.end);
                }
                continue;
            }
            if (/^--cookie=/i.test(tok.raw)) {
                pushArg("cookie", tok.start + 9, tok.end);
                continue;
            }
            if (tok.raw === "--user") {
                if (t + 1 < tokens.length) {
                    const next = tokens[++t];
                    pushArg("user", next.start, next.end);
                }
                continue;
            }
            if (/^--user=/i.test(tok.raw)) {
                pushArg("user", tok.start + 7, tok.end);
                continue;
            }
            if (tok.raw.length >= 2 && tok.raw[0] === "-" && tok.raw[1] !== "-") {
                for (let i = 1; i < tok.raw.length; i++) {
                    const opt = tok.raw[i];
                    if (opt === "b" || opt === "u") {
                        const kind = opt === "b" ? "cookie" : "user";
                        if (i + 1 < tok.raw.length) {
                            let vStart = tok.start + i + 1;
                            const tail = tok.raw.slice(i + 1);
                            if (tail.startsWith("=") && (tail.length > 1) && (/^=(?:\\?["'`]|[^=\s]+=|[^:\s]*:)/.test(tail)))
                                vStart += 1;
                            pushArg(kind, vStart, tok.end);
                        }
                        else if (t + 1 < tokens.length) {
                            const next = tokens[++t];
                            pushArg(kind, next.start, next.end);
                        }
                        break;
                    }
                    if (CURL_SHORT_OPTS_WITH_ARG.has(opt)) {
                        if (i + 1 === tok.raw.length && t + 1 < tokens.length)
                            t += 1;
                        break;
                    }
                }
            }
        }
        curlRe.lastIndex = Math.max(pos, afterBinPos);
        m = curlRe.exec(text);
    }
    return results;
}
function redactCurlOptions(text) {
    const hits = findCurlOptionArgs(text);
    if (hits.length === 0)
        return text;
    let out = "";
    let cursor = 0;
    for (const hit of hits) {
        if (hit.valStart < cursor)
            continue;
        if (hit.kind === "cookie") {
            if (!hit.rawVal || isPlainCookieJarPath(hit.rawVal, hit.quoted))
                continue;
            out += text.slice(cursor, hit.valStart) + hit.open + REDACTED_TEXT + hit.close;
            cursor = hit.valEnd;
        }
        else if (hit.kind === "user") {
            const colonIdx = hit.rawVal.indexOf(":");
            if (colonIdx < 0 || colonIdx === hit.rawVal.length - 1)
                continue;
            const userPart = hit.rawVal.slice(0, colonIdx);
            out += text.slice(cursor, hit.valStart) + hit.open + `${userPart}:${REDACTED_TEXT}` + hit.close;
            cursor = hit.valEnd;
        }
    }
    out += text.slice(cursor);
    return out;
}
function extractCookieHeaderSpan(text, matchIndex, valStart, closeSlashes, closeQuote) {
    const lineEnd = findLineEnd(text, valStart);
    if (valStart >= lineEnd)
        return { value: "", nextPos: lineEnd };
    const prevChar = matchIndex > 0 ? text[matchIndex - 1] : "";
    const openQuote = (prevChar === '"' || prevChar === "'" || prevChar === "`") ? prevChar : "";
    const openSlashCount = openQuote ? countPrecedingBackslashes(text, matchIndex - 1) : 0;
    const openEscaped = openQuote !== "" && openSlashCount % 2 === 1;
    const closeEscaped = closeQuote !== "" && closeSlashes.length % 2 === 1;
    if (openQuote !== "" && closeQuote === "") {
        const span = scanOuterQuoted(text, valStart, lineEnd, openQuote, openEscaped);
        return { value: text.slice(valStart, span.end), nextPos: span.end + (span.closed ? span.closingLen : 0) };
    }
    const escapedValOpen = (openEscaped || closeEscaped)
        && valStart + 1 < lineEnd
        && text[valStart] === "\\"
        && (text[valStart + 1] === '"' || text[valStart + 1] === "'");
    const directQuote = MATCHING_CLOSE_QUOTE[text[valStart]] !== undefined ? text[valStart] : "";
    if (escapedValOpen || directQuote) {
        const valQuote = escapedValOpen ? text[valStart + 1] : directQuote;
        const valOpenLen = escapedValOpen ? 2 : 1;
        const innerStart = valStart + valOpenLen;
        const span = scanOuterQuoted(text, innerStart, lineEnd, valQuote, escapedValOpen);
        const structuredKey = openQuote !== "" && closeQuote !== "";
        const afterClose = span.closed ? text.slice(span.end + span.closingLen, lineEnd) : "";
        const isParamQuoteNotOuter = !structuredKey && span.closed && HEADER_CONTINUATION.test(afterClose);
        if (!isParamQuoteNotOuter) {
            return { value: text.slice(innerStart, span.end), nextPos: span.end + (span.closed ? span.closingLen : 0) };
        }
    }
    return { value: text.slice(valStart, lineEnd), nextPos: lineEnd };
}
function isHeaderItemPlaceholder(item, headerName = "") {
    const val = String(item || "").trim();
    if (!val || PLACEHOLDER_VALUE.test(val))
        return true;
    const hdr = String(headerName || "").toLowerCase();
    if (hdr === "cookie" || hdr === "set-cookie")
        return isCookieHeaderSafe(val, hdr === "set-cookie");
    const scheme = val.match(/^(?:Bearer|Basic|Digest|Token|ApiKey|Api-Key|OAuth|Signature|HMAC)\s+(.+)$/i);
    if (scheme && PLACEHOLDER_VALUE.test(unwrapCookieToken(scheme[1])))
        return true;
    // Generic `;`-delimited key=value list (e.g. X-Cookie / X-Session-Cookie): EVERY pair must be a placeholder.
    if (val.includes("="))
        return isCookieHeaderSafe(val, false);
    return false;
}
/**
 * Masks whole sensitive header values (`Authorization`, `Proxy-Authorization`,
 * `Cookie`, `Set-Cookie`, `X-Auth-Token`, `X-Session-Id`, etc.) while properly
 * separating outer wrapper quotes from inner/parameter quotes and standalone
 * quoted auth values (`Authorization: Bearer "secret"`). Also collapses legacy
 * partially-masked headers such as `Authorization: [redacted]"secret"` or
 * `Authorization: '[redacted]"secret"'` into a single `[redacted]`.
 */
function redactHeaderValues(text) {
    SENSITIVE_HEADER_PREFIX.lastIndex = 0;
    let out = "";
    let cursor = 0;
    let match = SENSITIVE_HEADER_PREFIX.exec(text);
    while (match) {
        const prevChar = match.index > cursor ? text[match.index - 1] : "";
        const openQuote = (prevChar === '"' || prevChar === "'" || prevChar === "`") ? prevChar : "";
        const openSlashCount = openQuote ? countPrecedingBackslashes(text, match.index - 1) : 0;
        const closeSlashes = match[2] || "";
        const closeQuote = match[3] || "";
        const valStart = match.index + match[0].length;
        const lineEnd = findLineEnd(text, valStart);
        // Copy everything up to the start of the header value untouched.
        out += text.slice(cursor, valStart);
        if (valStart >= lineEnd) {
            cursor = valStart;
            SENSITIVE_HEADER_PREFIX.lastIndex = cursor;
            match = SENSITIVE_HEADER_PREFIX.exec(text);
            continue;
        }
        const openEscaped = openQuote !== "" && openSlashCount % 2 === 1;
        const closeEscaped = closeQuote !== "" && closeSlashes.length % 2 === 1;
        // Mode 1: Header itself is wrapped in an outer quote (e.g. `curl -H 'Authorization: Bearer "tok"'`).
        if (openQuote !== "" && closeQuote === "") {
            const span = scanOuterQuoted(text, valStart, lineEnd, openQuote, openEscaped);
            out += REDACTED_TEXT;
            const closingEnd = span.end + (span.closed ? span.closingLen : 0);
            out += text.slice(span.end, closingEnd);
            cursor = closingEnd;
            SENSITIVE_HEADER_PREFIX.lastIndex = cursor;
            match = SENSITIVE_HEADER_PREFIX.exec(text);
            continue;
        }
        // Mode 2: Value starts with an opening quote (regular, fullwidth, or JSON-escaped `\"`/`\'`).
        const escapedValOpen = (openEscaped || closeEscaped)
            && valStart + 1 < lineEnd
            && text[valStart] === "\\"
            && (text[valStart + 1] === '"' || text[valStart + 1] === "'");
        const directQuote = MATCHING_CLOSE_QUOTE[text[valStart]] !== undefined ? text[valStart] : "";
        if (escapedValOpen || directQuote) {
            const valQuote = escapedValOpen ? text[valStart + 1] : directQuote;
            const valOpenLen = escapedValOpen ? 2 : 1;
            const innerStart = valStart + valOpenLen;
            const span = scanOuterQuoted(text, innerStart, lineEnd, valQuote, escapedValOpen);
            const structuredKey = openQuote !== "" && closeQuote !== "";
            const afterClose = span.closed ? text.slice(span.end + span.closingLen, lineEnd) : "";
            const isParamQuoteNotOuter = !structuredKey && span.closed && HEADER_CONTINUATION.test(afterClose);
            if (!isParamQuoteNotOuter) {
                out += text.slice(valStart, innerStart) + REDACTED_TEXT;
                const closingEnd = span.end + (span.closed ? span.closingLen : 0);
                out += text.slice(span.end, closingEnd);
                cursor = closingEnd;
                SENSITIVE_HEADER_PREFIX.lastIndex = cursor;
                match = SENSITIVE_HEADER_PREFIX.exec(text);
                continue;
            }
            // Otherwise, the leading quote was a parameter/token quote inside an unquoted
            // header (e.g. `Authorization: "Bearer" "secret"` or `Cookie: "sid"="secret"`):
            // fall through to Mode 4 to mask the entire header value through lineEnd.
        }
        // Mode 3: JSON array of header values (e.g. `{"Set-Cookie": ["a=1", "b=2"]}` or
        // `Authorization:\n["Bearer tok"]`), excluding legacy `[redacted]...` prefixes.
        // Scans the complete array (even multiline/unclosed) and emits quoted `"[redacted]"`.
        if (text[valStart] === "[" && !text.slice(valStart).toLowerCase().startsWith(REDACTED_TEXT)) {
            const arr = scanHeaderArray(text, valStart, text.length);
            out += `"${REDACTED_TEXT}"`;
            cursor = arr.end;
            SENSITIVE_HEADER_PREFIX.lastIndex = cursor;
            match = SENSITIVE_HEADER_PREFIX.exec(text);
            continue;
        }
        // Mode 3b: YAML indented sequence under a sensitive header (`Authorization:\n  - Bearer tok`).
        const yamlList = scanYamlHeaderList(text, valStart);
        if (yamlList) {
            out += REDACTED_TEXT;
            cursor = yamlList.end;
            SENSITIVE_HEADER_PREFIX.lastIndex = cursor;
            match = SENSITIVE_HEADER_PREFIX.exec(text);
            continue;
        }
        // Mode 4: Unquoted header value (may contain standalone quoted auth values,
        // Digest/OAuth/Cookie `k="v"` parameters, session params, or legacy `[redacted]` tails).
        out += REDACTED_TEXT;
        cursor = lineEnd;
        SENSITIVE_HEADER_PREFIX.lastIndex = cursor;
        match = SENSITIVE_HEADER_PREFIX.exec(text);
    }
    out += text.slice(cursor);
    SENSITIVE_HEADER_PREFIX.lastIndex = 0;
    return out;
}
/** Finds credential-looking values; each return value is a human-readable blocker. */
function scanSecrets(text) {
    const blockers = [];
    for (const item of TOKEN_PATTERNS) {
        if (item.pattern.test(text))
            blockers.push(`疑似包含${item.label}`);
    }
    // Check array-valued sensitive headers (single-line, multiline after colon-newline,
    // and YAML indented sequences) item by item across the full array, AND check every
    // single key=value pair inside non-array Cookie / Set-Cookie headers.
    SENSITIVE_HEADER_PREFIX.lastIndex = 0;
    let hdrMatch = SENSITIVE_HEADER_PREFIX.exec(text);
    while (hdrMatch) {
        const headerName = String(hdrMatch[1] || "").toLowerCase();
        const valStart = hdrMatch.index + hdrMatch[0].length;
        if (valStart < text.length && text[valStart] === "[" && !text.slice(valStart).toLowerCase().startsWith(REDACTED_TEXT)) {
            const arr = scanHeaderArray(text, valStart, text.length);
            const items = parseHeaderArrayItems(text.slice(valStart, arr.end));
            const hasRealCred = items.some(item => !isHeaderItemPlaceholder(item, headerName));
            if (hasRealCred) {
                blockers.push(`疑似包含数组形式敏感请求头凭据（${headerName}），请改用占位符`);
                break;
            }
            SENSITIVE_HEADER_PREFIX.lastIndex = arr.end;
        }
        else if (valStart < text.length) {
            const yamlList = scanYamlHeaderList(text, valStart);
            if (yamlList) {
                const hasRealCred = yamlList.items.some(item => !isHeaderItemPlaceholder(item, headerName));
                if (hasRealCred) {
                    blockers.push(`疑似包含数组形式敏感请求头凭据（${headerName}），请改用占位符`);
                    break;
                }
                SENSITIVE_HEADER_PREFIX.lastIndex = yamlList.end;
            }
            else if (headerName === "cookie" || headerName === "set-cookie") {
                const { value: rawCookieVal, nextPos } = extractCookieHeaderSpan(text, hdrMatch.index, valStart, hdrMatch[2] || "", hdrMatch[3] || "");
                if (rawCookieVal && !isCookieHeaderSafe(rawCookieVal, headerName === "set-cookie")) {
                    blockers.push(`疑似包含 Cookie 凭据（${headerName}），请确保所有键值对均使用占位符`);
                    break;
                }
                SENSITIVE_HEADER_PREFIX.lastIndex = nextPos;
            }
        }
        hdrMatch = SENSITIVE_HEADER_PREFIX.exec(text);
    }
    SENSITIVE_HEADER_PREFIX.lastIndex = 0;
    BEARER_SCAN_PATTERN.lastIndex = 0;
    let bearerMatch = BEARER_SCAN_PATTERN.exec(text);
    while (bearerMatch) {
        const quoted = bearerMatch[8] === undefined;
        const val = String(bearerMatch[1] ?? bearerMatch[2] ?? bearerMatch[3] ?? bearerMatch[4] ?? bearerMatch[5] ?? bearerMatch[6] ?? bearerMatch[7] ?? bearerMatch[8] ?? "").trim();
        if (val && !PLACEHOLDER_VALUE.test(val) && val.length >= (quoted ? 1 : 8)) {
            blockers.push("疑似包含Bearer 令牌");
            break;
        }
        bearerMatch = BEARER_SCAN_PATTERN.exec(text);
    }
    BEARER_SCAN_PATTERN.lastIndex = 0;
    BASIC_TOKEN_CANDIDATE.lastIndex = 0;
    let basicMatch = BASIC_TOKEN_CANDIDATE.exec(text);
    while (basicMatch) {
        const quoted = basicMatch[8] === undefined;
        const val = String(basicMatch[1] ?? basicMatch[2] ?? basicMatch[3] ?? basicMatch[4] ?? basicMatch[5] ?? basicMatch[6] ?? basicMatch[7] ?? basicMatch[8] ?? "").trim();
        if (val && !PLACEHOLDER_VALUE.test(val) && looksLikeBase64Credential(val, quoted)) {
            blockers.push("疑似包含Basic 认证凭据");
            break;
        }
        basicMatch = BASIC_TOKEN_CANDIDATE.exec(text);
    }
    BASIC_TOKEN_CANDIDATE.lastIndex = 0;
    CLI_USER_CRED_REDACT.lastIndex = 0;
    let cliUserMatch = CLI_USER_CRED_REDACT.exec(text);
    while (cliUserMatch) {
        const pwd = String(cliUserMatch[3] ?? cliUserMatch[5] ?? cliUserMatch[7] ?? cliUserMatch[9] ?? "").trim();
        if (pwd && !PLACEHOLDER_VALUE.test(pwd)) {
            blockers.push("疑似包含命令行明文账号密码（-u/--user）");
            break;
        }
        cliUserMatch = CLI_USER_CRED_REDACT.exec(text);
    }
    CLI_USER_CRED_REDACT.lastIndex = 0;
    let cookieBlocked = false;
    let userBlocked = false;
    for (const hit of findCurlOptionArgs(text)) {
        if (hit.kind === "cookie") {
            if (hit.rawVal && !isPlainCookieJarPath(hit.rawVal, hit.quoted) && !isCookieHeaderSafe(hit.rawVal, false)) {
                cookieBlocked = true;
            }
        }
        else if (hit.kind === "user") {
            const colonIdx = hit.rawVal.indexOf(":");
            if (colonIdx >= 0) {
                const pwd = hit.rawVal.slice(colonIdx + 1).trim();
                if (pwd && !PLACEHOLDER_VALUE.test(pwd))
                    userBlocked = true;
            }
        }
    }
    if (userBlocked)
        blockers.push("疑似包含命令行明文账号密码（-u/--user）");
    if (!cookieBlocked) {
        CLI_COOKIE_REDACT.lastIndex = 0;
        let cookieMatch = CLI_COOKIE_REDACT.exec(text);
        while (cookieMatch) {
            const rawVal = String(cookieMatch[2] ?? cookieMatch[3] ?? cookieMatch[4] ?? cookieMatch[5] ?? "").trim();
            const isCookieFile = cookieMatch[5] !== undefined && isPlainCookieJarPath(rawVal, false);
            if (rawVal && !isCookieFile && !isCookieHeaderSafe(rawVal, false)) {
                cookieBlocked = true;
                break;
            }
            cookieMatch = CLI_COOKIE_REDACT.exec(text);
        }
        CLI_COOKIE_REDACT.lastIndex = 0;
    }
    if (cookieBlocked)
        blockers.push("疑似包含命令行 Cookie 凭据（--cookie/-b）");
    URL_CREDENTIAL_PATTERN.lastIndex = 0;
    let urlMatch = URL_CREDENTIAL_PATTERN.exec(text);
    while (urlMatch) {
        const pwd = String(urlMatch[2] || "").trim();
        if (pwd && !PLACEHOLDER_VALUE.test(pwd)) {
            blockers.push("疑似包含URL 内嵌凭据");
            break;
        }
        urlMatch = URL_CREDENTIAL_PATTERN.exec(text);
    }
    URL_CREDENTIAL_PATTERN.lastIndex = 0;
    SECRET_ASSIGNMENT.lastIndex = 0;
    let match = SECRET_ASSIGNMENT.exec(text);
    let assignmentHit = "";
    while (match) {
        const inlineCode = match[1] !== undefined;
        const keyword = String(inlineCode ? match[1] : (match[3] || "")).toLowerCase();
        const quoted = inlineCode || match[15] === undefined;
        const value = String(inlineCode
            ? (match[2] ?? "")
            : (match[4] ?? match[5] ?? match[6] ?? match[7] ?? match[8] ?? match[9] ?? match[10] ?? match[11] ?? match[12] ?? match[13] ?? match[14] ?? match[15] ?? "")).trim();
        let placeholder = PLACEHOLDER_VALUE.test(value);
        // Allow documented auth/cookie header placeholders when ALL values are complete placeholders.
        if (!placeholder && (keyword === "cookie" || keyword === "set-cookie")) {
            if (quoted) {
                if (isCookieHeaderSafe(value, keyword === "set-cookie"))
                    placeholder = true;
            }
            else {
                const valStart = match.index + match[0].length - value.length;
                let keyStart = match.index;
                if (text[keyStart] === "\\" && (text[keyStart + 1] === '"' || text[keyStart + 1] === "'"))
                    keyStart += 2;
                else if (text[keyStart] === '"' || text[keyStart] === "'" || text[keyStart] === "`")
                    keyStart += 1;
                const { value: fullVal } = extractCookieHeaderSpan(text, keyStart, valStart, "", "");
                if (isCookieHeaderSafe(fullVal, keyword === "set-cookie"))
                    placeholder = true;
            }
        }
        if (!placeholder && (keyword === "authorization" || keyword === "proxy-authorization")) {
            if (quoted) {
                const schemeParts = value.match(/^(?:Bearer|Basic|Digest|Token|ApiKey|OAuth)\s+(.+)$/i);
                if (schemeParts && PLACEHOLDER_VALUE.test(schemeParts[1].trim()))
                    placeholder = true;
            }
            else if (/^(?:Bearer|Basic|Digest|Token|ApiKey|OAuth)$/i.test(value)) {
                const after = text.slice(match.index + match[0].length);
                const nextToken = after.match(/^[ \t]+(?:(<[^>]+>)|"([^"\r\n]+)"|'([^'\r\n]+)'|`([^`\r\n]+)`|([^\s"'`,;，。；\r\n]+))/);
                const candidate = nextToken ? String(nextToken[1] ?? nextToken[2] ?? nextToken[3] ?? nextToken[4] ?? nextToken[5] ?? "").trim() : "";
                if (candidate && PLACEHOLDER_VALUE.test(candidate))
                    placeholder = true;
            }
        }
        // Quoted values and Chinese keywords are rejected at 1+ chars (short annotated
        // passwords such as `密码是abc` count too); bare English assignments need 4+.
        const minimum = quoted || /[\u4e00-\u9fff]/.test(keyword) ? 1 : 4;
        if (!placeholder && value.length >= minimum) {
            assignmentHit = keyword;
            break;
        }
        match = SECRET_ASSIGNMENT.exec(text);
    }
    SECRET_ASSIGNMENT.lastIndex = 0;
    if (assignmentHit)
        blockers.push(`疑似明文凭据赋值（关键字 ${assignmentHit}），请改用占位符`);
    if (PHONE_PATTERN.test(text))
        blockers.push("疑似包含中国大陆手机号");
    if (ID_PATTERN.test(text)) {
        blockers.push("疑似包含身份证号");
    }
    return Array.from(new Set(blockers));
}
/**
 * Masks credential/PII-looking substrings with `[redacted]`. Used before anything
 * (skill name, attachment path, reason, job title/error/result, notifications…)
 * is written to logs, persisted state, or cross-chat status output.
 */
function redactSecrets(text) {
    if (typeof text !== "string" || !text)
        return text;
    let out = text;
    // 0. Whole-block multiline PEM private keys first (closed AND unclosed/truncated blocks),
    // so multi-line key material never survives past the BEGIN line.
    out = out.replace(PRIVATE_KEY_BLOCK_REDACT, REDACTED_TEXT);
    // 1. Whole-value sensitive headers (Authorization, Proxy-Authorization,
    // Cookie, Set-Cookie, X-Auth-Token, X-Session-Id, etc.): separates outer wrapper
    // quotes from parameter/value quotes and collapses legacy partial headers too.
    out = redactHeaderValues(out);
    // 1.5 Collapse legacy `[redacted]` immediately followed by a quoted value anywhere
    // BEFORE plain assignment redaction so `[redacted]\"...\"` keeps its escape intact.
    for (const legacyPattern of LEGACY_REDACTED_QUOTED_PATTERNS)
        out = out.replace(legacyPattern, REDACTED_TEXT);
    out = out.replace(LEGACY_SCHEME_REDACTED_QUOTED, (_m, head) => head);
    // 2. Known token formats, URL credentials, standalone Bearer/Basic, phone & ID.
    for (const pattern of TOKEN_REDACT_PATTERNS)
        out = out.replace(pattern, REDACTED_TEXT);
    out = out.replace(URL_CREDENTIAL_PATTERN, (_m, head, _pwd, tail) => `${head}${REDACTED_TEXT}${tail}`);
    out = redactCurlOptions(out);
    out = out.replace(CLI_USER_CRED_REDACT, (_m, prefix, dqUser, _dqPass, sqUser, _sqPass, btUser, _btPass, bareUser) => {
        if (dqUser !== undefined)
            return `${prefix}"${dqUser}:${REDACTED_TEXT}"`;
        if (sqUser !== undefined)
            return `${prefix}'${sqUser}:${REDACTED_TEXT}'`;
        if (btUser !== undefined)
            return `${prefix}\`${btUser}:${REDACTED_TEXT}\``;
        return `${prefix}${bareUser}:${REDACTED_TEXT}`;
    });
    out = out.replace(CLI_COOKIE_REDACT, (full, prefix, dq, sq, bt, bare) => {
        const rawVal = String(dq ?? sq ?? bt ?? bare ?? "").trim();
        if (bare !== undefined && isPlainCookieJarPath(rawVal, false))
            return full;
        return `${prefix}${REDACTED_TEXT}`;
    });
    out = out.replace(BEARER_REDACT_PATTERN, REDACTED_TEXT);
    out = out.replace(BASIC_TOKEN_CANDIDATE, (full, g1, g2, g3, g4, g5, g6, g7, g8) => {
        const quoted = g8 === undefined;
        const val = g1 ?? g2 ?? g3 ?? g4 ?? g5 ?? g6 ?? g7 ?? g8 ?? "";
        return looksLikeBase64Credential(val, quoted) ? REDACTED_TEXT : full;
    });
    out = out.replace(PHONE_REDACT_PATTERN, REDACTED_TEXT);
    out = out.replace(ID_REDACT_PATTERN, REDACTED_TEXT);
    // 3. Orphaned auth/Digest/OAuth parameter assignments (quoted & unquoted).
    out = out.replace(AUTH_PARAM_QUOTED_REDACT, (_m, key) => `${key}=${REDACTED_TEXT}`);
    out = out.replace(AUTH_PARAM_UNQUOTED_REDACT, (_m, key) => `${key}=${REDACTED_TEXT}`);
    // 4. Plain, inline-code & quoted credential / session parameter assignments:
    // inline code (`password=secret`), escaped JSON quotes, double/single/backtick/
    // Chinese/HTML quotes, scheme+quoted values, unclosed quotes, and bare tokens.
    out = out.replace(SECRET_INLINE_CODE_REDACT, (_m, bt1, key, sep, _val, bt2) => `${bt1}${key}${sep}${REDACTED_TEXT}${bt2}`);
    out = out.replace(SECRET_ESC_DQ_REDACT, (_m, q1, key, q2, sep, qt, _inner, qt2) => `${q1}${key}${q2}${sep}${qt}${REDACTED_TEXT}${qt2}`);
    out = out.replace(SECRET_ESC_SQ_REDACT, (_m, q1, key, q2, sep, qt, _inner, qt2) => `${q1}${key}${q2}${sep}${qt}${REDACTED_TEXT}${qt2}`);
    out = out.replace(SECRET_DQ_REDACT, (_m, q1, key, q2, sep, qt, _inner, qt2) => `${q1}${key}${q2}${sep}${qt}${REDACTED_TEXT}${qt2}`);
    out = out.replace(SECRET_SQ_REDACT, (_m, q1, key, q2, sep, qt, _inner, qt2) => `${q1}${key}${q2}${sep}${qt}${REDACTED_TEXT}${qt2}`);
    out = out.replace(SECRET_DBL_BT_REDACT, (_m, q1, key, q2, sep, qt, _inner, qt2) => `${q1}${key}${q2}${sep}${qt}${REDACTED_TEXT}${qt2}`);
    out = out.replace(SECRET_BT_REDACT, (_m, q1, key, q2, sep, qt, _inner, qt2) => `${q1}${key}${q2}${sep}${qt}${REDACTED_TEXT}${qt2}`);
    out = out.replace(SECRET_MD_EMPH_REDACT, (_m, q1, key, q2, sep, b1, _v1, b2, u1, _v2, u2) => {
        const open = b1 || u1 || "";
        const close = b2 || u2 || "";
        return `${q1}${key}${q2}${sep}${open}${REDACTED_TEXT}${close}`;
    });
    out = out.replace(SECRET_CN_DQ_REDACT, (_m, q1, key, q2, sep, qt, _inner, qt2) => `${q1}${key}${q2}${sep}${qt}${REDACTED_TEXT}${qt2}`);
    out = out.replace(SECRET_CN_SQ_REDACT, (_m, q1, key, q2, sep, qt, _inner, qt2) => `${q1}${key}${q2}${sep}${qt}${REDACTED_TEXT}${qt2}`);
    out = out.replace(SECRET_CN_BRACKET_REDACT, (_m, q1, key, q2, sep, qt, _inner, qt2) => `${q1}${key}${q2}${sep}${qt}${REDACTED_TEXT}${qt2}`);
    out = out.replace(SECRET_HTML_QUOTE_REDACT, (_m, q1, key, q2, sep, h1, _v1, h2, h3, _v2, h4) => {
        const open = h1 || h3 || "";
        const close = h2 || h4 || "";
        return `${q1}${key}${q2}${sep}${open}${REDACTED_TEXT}${close}`;
    });
    out = out.replace(SECRET_SCHEME_QUOTED_REDACT, (_m, q1, key, q2, sep) => `${q1}${key}${q2}${sep}${REDACTED_TEXT}`);
    out = out.replace(SECRET_UNCLOSED_ESC_DQ_REDACT, (_m, q1, key, q2, sep, qt) => `${q1}${key}${q2}${sep}${qt}${REDACTED_TEXT}`);
    out = out.replace(SECRET_UNCLOSED_ESC_SQ_REDACT, (_m, q1, key, q2, sep, qt) => `${q1}${key}${q2}${sep}${qt}${REDACTED_TEXT}`);
    out = out.replace(SECRET_UNCLOSED_DQ_REDACT, (_m, q1, key, q2, sep, qt) => `${q1}${key}${q2}${sep}${qt}${REDACTED_TEXT}`);
    out = out.replace(SECRET_UNCLOSED_SQ_REDACT, (_m, q1, key, q2, sep, qt) => `${q1}${key}${q2}${sep}${qt}${REDACTED_TEXT}`);
    out = out.replace(SECRET_UNCLOSED_BT_REDACT, (_m, q1, key, q2, sep, qt) => `${q1}${key}${q2}${sep}${qt}${REDACTED_TEXT}`);
    out = out.replace(SECRET_UNCLOSED_CN_REDACT, (_m, q1, key, q2, sep, qt1, qt2, qt3) => `${q1}${key}${q2}${sep}${qt1 || qt2 || qt3 || ""}${REDACTED_TEXT}`);
    out = out.replace(SECRET_ASSIGNMENT_REDACT, (_m, q1, key, q2, sep) => `${q1}${key}${q2}${sep}${REDACTED_TEXT}`);
    return out;
}
/**
 * Applies {@link redactSecrets} to every string inside a status payload
 * (title / error / reply summary / nested skill summary). Objects and arrays
 * are copied, never mutated; depth is bounded so cyclic structures cannot loop.
 */
function redactDeep(value, depth = 0) {
    if (typeof value === "string")
        return redactSecrets(value);
    if (Array.isArray(value)) {
        if (depth >= 6)
            return value.slice();
        return value.map(item => redactDeep(item, depth + 1));
    }
    if (value && typeof value === "object") {
        if (depth >= 6)
            return { ...value };
        const out = {};
        for (const [key, item] of Object.entries(value))
            out[key] = redactDeep(item, depth + 1);
        return out;
    }
    return value;
}
/** Finds prompt-override / jailbreak phrasing that must not enter injected skills. */
function scanInjection(text) {
    const found = [];
    for (const item of INJECTION_PATTERNS) {
        if (item.pattern.test(text))
            found.push(`包含疑似提示注入语句（${item.label}）`);
    }
    return found;
}
/** Token set used for the similarity hint (ASCII words + CJK bigrams). */
function tokenSet(text) {
    const tokens = new Set();
    const lower = text.toLowerCase();
    for (const word of lower.match(/[a-z0-9_]{2,}/g) ?? [])
        tokens.add(word);
    const cjk = lower.replace(/[^\u4e00-\u9fff]+/g, " ");
    for (const chunk of cjk.split(/\s+/)) {
        for (let i = 0; i < chunk.length - 1; i++)
            tokens.add(chunk.slice(i, i + 2));
    }
    return tokens;
}
/** Jaccard similarity between two token sets. */
function jaccard(left, right) {
    if (left.size === 0 || right.size === 0)
        return 0;
    let shared = 0;
    for (const token of left)
        if (right.has(token))
            shared += 1;
    return shared / (left.size + right.size - shared);
}
const SENSITIVE_ID_PATTERN = /^(?:bearer|basic|token|oauth|digest)[._-][A-Za-z0-9+/=._-]{6,}$/i;
const EMBEDDED_ID_TOKEN_PATTERN = /(?:^|[._-])(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|(?:sk|pk|rk)-[A-Za-z0-9_-]{16,}|(?:AKIA|ASIA)[0-9A-Z]{16}|xox[abprs]-[A-Za-z0-9-]{10,}|eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,})(?:$|[._-])/i;
/** True when a skill id itself embeds credential/PII/injection content. */
function isSensitiveSkillId(id) {
    if (typeof id !== "string" || !id.trim())
        return false;
    const trimmed = id.trim();
    if (SENSITIVE_ID_PATTERN.test(trimmed) || EMBEDDED_ID_TOKEN_PATTERN.test(trimmed))
        return true;
    if (scanSecrets(trimmed).length > 0 || scanInjection(trimmed).length > 0)
        return true;
    return redactSecrets(trimmed) !== trimmed;
}
/** Safe label for notifications, status messages, and logs (never reveals secret skill IDs). */
function safeSkillLabel(id) {
    if (typeof id !== "string" || !id.trim())
        return "[redacted]";
    const trimmed = id.trim();
    if (!isSensitiveSkillId(trimmed))
        return trimmed;
    const masked = redactSecrets(trimmed);
    return masked !== trimmed ? masked : "[敏感技能名已遮盖]";
}
/**
 * Scans the catalog-visible metadata (skill name, tags, category, attachment
 * paths) with the same secret/injection rules as the body: these fields are
 * printed into the system-prompt catalog, so they must be checked before save
 * and before any patch/attachment write/rollback.
 */
function lintMetadata(input) {
    const fields = [
        { label: "技能名", text: typeof input.id === "string" ? input.id : "" },
        { label: "标签", text: Array.isArray(input.tags) ? input.tags.filter(tag => typeof tag === "string").join("\n") : "" },
        { label: "触发短语", text: Array.isArray(input.triggers) ? input.triggers.filter(item => typeof item === "string").join("\n") : "" },
        { label: "类别", text: typeof input.category === "string" ? input.category : "" },
        { label: "平台", text: Array.isArray(input.platforms) ? input.platforms.filter(item => typeof item === "string").join("\n") : "" },
        { label: "所需工具", text: Array.isArray(input.requiresTools) ? input.requiresTools.filter(item => typeof item === "string").join("\n") : "" },
        {
            label: "附件路径",
            text: [
                ...(input.files ?? []).map(file => (file && typeof file.path === "string" ? file.path : "")),
                typeof input.path === "string" ? input.path : "",
            ].join("\n"),
        },
    ];
    const blockers = [];
    if (typeof input.id === "string" && (SENSITIVE_ID_PATTERN.test(input.id.trim()) || EMBEDDED_ID_TOKEN_PATTERN.test(input.id.trim())))
        blockers.push("技能名：疑似包含认证凭据标识");
    for (const field of fields) {
        if (!field.text)
            continue;
        for (const hit of [...scanSecrets(field.text), ...scanInjection(field.text)])
            blockers.push(`${field.label}：${hit}`);
    }
    return Array.from(new Set(blockers));
}
/**
 * Deep safety inspection across an entire persisted skill (metadata, description,
 * body, attachments, and every history snapshot). Used before cross-device Space
 * sync, history archiving, and system-prompt catalog injection so legacy skills
 * carrying credentials stay local-only until cleaned.
 */
function inspectSkillSafety(skill) {
    if (!skill || typeof skill !== "object") {
        return {
            unsafe: false,
            metaUnsafe: false,
            descUnsafe: false,
            bodyUnsafe: false,
            filesUnsafe: false,
            historyUnsafe: false,
            areas: [],
            blockers: [],
        };
    }
    const metaBlockers = lintMetadata(skill);
    const descText = typeof skill.description === "string" ? skill.description : "";
    const bodyText = typeof skill.content === "string" ? skill.content : "";
    const descBlockers = descText ? [...scanSecrets(descText), ...scanInjection(descText)] : [];
    const bodyBlockers = bodyText ? [...scanSecrets(bodyText), ...scanInjection(bodyText)] : [];
    const filesBlockers = [];
    if (Array.isArray(skill.files)) {
        for (const file of skill.files) {
            if (!file || typeof file.content !== "string" || !file.content)
                continue;
            filesBlockers.push(...scanSecrets(file.content), ...scanInjection(file.content));
        }
    }
    const historyBlockers = [];
    if (Array.isArray(skill.history)) {
        for (const snap of skill.history) {
            if (!snap || typeof snap !== "object")
                continue;
            const snapText = `${typeof snap.description === "string" ? snap.description : ""}\n${typeof snap.content === "string" ? snap.content : ""}`;
            if (!snapText.trim())
                continue;
            historyBlockers.push(...scanSecrets(snapText), ...scanInjection(snapText));
        }
    }
    const areas = [];
    if (descBlockers.length > 0 || bodyBlockers.length > 0)
        areas.push("正文");
    if (filesBlockers.length > 0)
        areas.push("附件");
    if (historyBlockers.length > 0)
        areas.push("历史");
    if (metaBlockers.length > 0)
        areas.push("元数据");
    const blockers = Array.from(new Set([...metaBlockers, ...descBlockers, ...bodyBlockers, ...filesBlockers, ...historyBlockers]));
    return {
        unsafe: blockers.length > 0,
        metaUnsafe: metaBlockers.length > 0,
        descUnsafe: descBlockers.length > 0,
        bodyUnsafe: bodyBlockers.length > 0,
        filesUnsafe: filesBlockers.length > 0,
        historyUnsafe: historyBlockers.length > 0,
        areas,
        blockers,
    };
}
/** Runs blockers + advisory warnings on a candidate skill. */
function lintSkill(input) {
    const files = input.files ?? [];
    const combined = [input.description, input.content, ...files.map(file => file.content)].join("\n");
    const blockers = Array.from(new Set([...lintMetadata(input), ...scanSecrets(combined), ...scanInjection(combined)]));
    const warnings = [];
    for (const heading of HEADING_PATTERNS) {
        if (!heading.pattern.test(input.content))
            warnings.push(`正文缺少「## ${heading.label}」小节`);
    }
    if (input.content.length < 120 && !PROCEDURAL_STEP_PATTERN.test(input.content)) {
        warnings.push("正文偏短且缺少可执行步骤或命令，疑似静态事实/个人偏好；静态事实更适合写入记忆而非技能库");
    }
    if (PR_REF_PATTERN.test(combined))
        warnings.push("含 PR/issue 等一次性事件痕迹，考虑删去或改为通用描述");
    if (DATE_PATTERN.test(combined))
        warnings.push("含具体日期，确认不是一次性信息");
    if (EMAIL_PATTERN.test(combined))
        warnings.push("含邮箱地址，确认已脱敏");
    if (TODO_PATTERN.test(combined))
        warnings.push("含 TODO/待补充 占位，建议补全或删去");
    const unverified = (combined.match(/未验证/g) ?? []).length;
    if (unverified > 3)
        warnings.push(`多处（${unverified}）标注“未验证”，确认值得沉淀`);
    const ownTokens = tokenSet(`${input.description}\n${input.content}`);
    let best;
    for (const other of input.library.skills) {
        if (input.id && other.id === input.id)
            continue;
        if (isSensitiveSkillId(other.id) || inspectSkillSafety(other).unsafe)
            continue;
        const score = jaccard(ownTokens, tokenSet(`${other.description}\n${other.content}`));
        if (!best || score > best.score)
            best = { id: other.id, score };
    }
    const result = { blockers, warnings };
    if (best && best.score >= 0.35) {
        result.similarity = { id: best.id, score: Math.round(best.score * 100) / 100 };
        if (best.score >= 0.55) {
            warnings.push(`与已有技能「${best.id}」相似度 ${Math.round(best.score * 100)}%，优先用 distilled_skill_patch 合并进它而不是另建/重写`);
        }
    }
    return result;
}
/** Compact human-readable warning list for tool results. */
function formatLintFeedback(result) {
    return result.warnings.map(warning => (0, model_js_1.truncateText)(warning, 160));
}
