/**
 * ESA 边缘函数：even-tools
 *
 * 【ESA 控制台配置】
 * - 部署函数名：even-tools（对应请求路径 https://api.sloveg.store/even-tools）
 * - 运行模式：fetch（入口 export default.fetch(request, context, env)）
 * - 依赖资源：EdgeKV 命名空间 kv_etools，需先在控制台创建并绑定给本函数
 * - 客户端 IP：优先读 request.info.remote_addr（ESA 边缘函数原生提供，无需配入站请求头改写）
 *   可选兜底：规则 → 转换规则 → 修改请求头 → 「客户端到 ESA」→ 动态「添加」
 *   名称 True-Client-IP-IN、值 ip.src；不要配在「ESA 到源站」（fetch 模式会拿到节点内网 IP）
 * - 函数变量：见下方「环境变量」；变量与版本绑定，新增或修改后须重新发布版本才生效
 *
 * 【请求格式】仅支持 POST（OPTIONS 为 CORS 预检）
 *   { "action": "suggestions", "limit": 100 }                      // 获取留言/建议列表
 *   { "action": "addSuggest", "content": "...", "contact": "..." } // 添加留言/建议
 *
 * 【环境变量（函数变量，均为可选；控制台改动须重新发布版本）】
 * - EDGEKV_NAMESPACE：EdgeKV 命名空间，默认 kv_etools；须与控制台已绑定命名空间一致
 * - REQUIRE_SIGNATURE：设为字符串 "true" 开启 addSuggest 签名鉴权；默认关闭
 * - FEEDBACK_SIGN_SECRET：签名密钥，仅开启 REQUIRE_SIGNATURE 时必配，建议加密存储
 * - DAILY_RATE_LIMIT：写接口单个 IP 每个自然日（北京时间 UTC+8）最大提交次数，默认 100
 * - GET_RATE_LIMIT_PER_MINUTE：读接口单个 IP 在窗口内最大读取次数，默认 30
 * - GET_RATE_LIMIT_WINDOW_SECONDS：读接口限流窗口长度（秒），默认 120
 * - DEBUG_CLIENT_IP：设为字符串 "true" 时响应头回显 X-Debug-Client-IP，便于排查 IP；默认关闭
 *
 * 【安全说明】
 * - 开启 REQUIRE_SIGNATURE 后，addSuggest 必须携带 X-Timestamp、X-Nonce、X-Signature
 * - X-Timestamp 使用毫秒级时间戳，与服务器时间偏差不超过 SIGN_TIMESTAMP_WINDOW_MS
 * - 签名算法：SHA-256(timestamp + ":" + nonce + ":" + FEEDBACK_SIGN_SECRET)
 * - 纯静态前端无法安全保管 FEEDBACK_SIGN_SECRET；未开启签名时依赖限流 + honeypot + 字段校验
 */

// —— EdgeKV ——
/** 默认命名空间；EDGEKV_NAMESPACE 未配置时使用，须与控制台已绑定命名空间一致 */
const DEFAULT_KV_NAMESPACE = 'kv_etools';

// —— 写接口限流（addSuggest，按客户端 IP + 北京时间自然日分桶）——
/** 单个 IP 每个自然日允许的最大提交次数，对应环境变量 DAILY_RATE_LIMIT */
const DEFAULT_DAILY_RATE_LIMIT = 100;

// —— 读接口限流（suggestions，独立桶，不占用写额度）——
/** 单个 IP 在读窗口内允许的最大读取次数，对应环境变量 GET_RATE_LIMIT_PER_MINUTE */
const DEFAULT_GET_RATE_LIMIT = 30;
/** 读限流窗口长度（秒），对应环境变量 GET_RATE_LIMIT_WINDOW_SECONDS */
const DEFAULT_GET_RATE_WINDOW_SECONDS = 120;

// —— 内容约束 ——
/** addSuggest.content 最大长度（字符），超出返回 400 */
const MAX_CONTENT_LENGTH = 2000;
/** addSuggest.contact 最大长度（字符），超出直接截断不报错 */
const MAX_CONTACT_LENGTH = 200;
/** suggestions_list 最多保留的留言条数，超出裁掉最旧条目 */
const MAX_LIST_LENGTH = 500;
/** readKvJson 解包 { value: ... } 的最大层数，防止异常数据导致死循环 */
const MAX_KV_UNWRAP_DEPTH = 3;

// —— 签名鉴权（仅 REQUIRE_SIGNATURE = "true" 时生效）——
/** X-Timestamp 允许的最大时间偏差（毫秒），默认 5 分钟；用于防重放 */
const SIGN_TIMESTAMP_WINDOW_MS = 5 * 60 * 1000;

export default {
    async fetch(request, context, env) {
        const envVars = env || {};

        // 1. CORS 预检
        if (request.method === 'OPTIONS') {
            return corsPreflightResponse();
        }

        // 2. 仅支持 POST
        if (request.method !== 'POST') {
            return jsonResponse({ error: 'Method Not Allowed' }, 405);
        }

        // 3. 解析请求体
        let body;
        try {
            body = await request.json();
        } catch (e) {
            return jsonResponse({ error: '请求格式无效' }, 400);
        }

        if (!body || typeof body !== 'object' || Array.isArray(body)) {
            return jsonResponse({ error: '请求格式无效' }, 400);
        }

        const action = body.action;

        // 4. EdgeKV 初始化与分发（纳入 try，避免抛裸 500 且丢失 CORS 头）
        try {
            const kv = new EdgeKV({
                // 函数变量 EDGEKV_NAMESPACE，未配置时回退默认 kv_etools
                namespace: envVars.EDGEKV_NAMESPACE || DEFAULT_KV_NAMESPACE,
            });

            // 客户端 IP 只解析一次，供限流、审计与调试共用
            const clientIp = getClientIp(request, context);

            let response;
            switch (action) {
                case 'suggestions':
                    response = await handleGetSuggestions(request, body, envVars, kv, clientIp);
                    break;

                case 'addSuggest':
                    response = await handleAddSuggest(request, body, envVars, kv, clientIp);
                    break;

                default:
                    response = jsonResponse({ error: '未知 action' }, 400);
            }

            // 诊断开关：控制台设 DEBUG_CLIENT_IP = "true" 后，响应头回显实际取到的 IP
            if (envVars.DEBUG_CLIENT_IP === 'true') {
                response.headers.set('X-Debug-Client-IP', clientIp);
            }

            return response;
        } catch (e) {
            console.error('ESA Edge Function error:', e);
            return jsonResponse({ error: '服务端异常' }, 500);
        }
    },
};

/* ==================== action: suggestions ==================== */

/**
 * 获取留言/建议列表
 * 请求体：
 *   { "action": "suggestions", "limit": 100 }
 * limit 为 0 或未传时返回全部（仍受 MAX_LIST_LENGTH 约束）
 */
async function handleGetSuggestions(request, body, env, kv, clientIp) {
    // 读取接口做轻量限流，避免刷爆 KV 读配额（IP 由入口解析传入）

    // 读限流次数上限：非正整数或缺失时回退默认 30
    const limit = toPositiveInteger(env.GET_RATE_LIMIT_PER_MINUTE, DEFAULT_GET_RATE_LIMIT);
    const windowSeconds = toPositiveInteger(
        // 读限流窗口秒数：非正整数或缺失时回退默认 120
        env.GET_RATE_LIMIT_WINDOW_SECONDS,
        DEFAULT_GET_RATE_WINDOW_SECONDS
    );

    // bucket = 'get'，与写入限流桶 'add' 隔离
    const rateLimitResult = await checkRateLimit(
        kv,
        'get',
        clientIp,
        limit,
        windowSeconds
    );

    if (!rateLimitResult.allowed) {
        return jsonResponse(
            { error: '请求过于频繁，请稍后再试' },
            429,
            {
                'X-RateLimit-Remaining': '0',
            }
        );
    }

    const rawList = await kv.get('suggestions_list');
    const parsedList = readKvJson(rawList, []);
    const list = Array.isArray(parsedList) ? parsedList : [];

    const limitCount = Math.min(toPositiveInteger(body.limit, 0), MAX_LIST_LENGTH);
    const sliced = limitCount > 0 ? list.slice(0, limitCount) : list;
    // 兼容旧留言：无 sourceIp 的条目补空字符串，保证每条留言结构一致
    const data = sliced.map((item) =>
        item && typeof item === 'object'
            ? Object.assign({}, item, {
                sourceIp: typeof item.sourceIp === 'string' ? item.sourceIp : '',
            })
            : item
    );

    return jsonResponse(
        {
            ok: true,
            total: list.length,
            data,
        },
        200,
        {
            'X-RateLimit-Remaining': String(rateLimitResult.remaining),
        }
    );
}

/* ==================== action: addSuggest ==================== */

async function handleAddSuggest(request, body, env, kv, clientIp) {
    // A. 可选签名校验：开启后可在消耗 KV 前快速拒绝未授权请求
    // 仅当函数变量 REQUIRE_SIGNATURE 严格等于字符串 "true" 时开启签名鉴权
    if (env.REQUIRE_SIGNATURE === 'true') {
        const sigValid = await verifySignature(request, env);
        if (!sigValid) {
            return jsonResponse({ error: '未授权请求' }, 401);
        }
    }

    // B. 客户端 IP 由入口 getClientIp() 统一解析传入

    // C. Honeypot 检测：识别自动化脚本（前置，不消耗 KV 配额）
    if (body.website && String(body.website).trim() !== '') {
        return jsonResponse({ error: '请求被拒绝' }, 403);
    }

    // D. 字段白名单与内容校验（前置，非法请求不消耗 KV 配额）
    const content =
        typeof body.content === 'string' ? body.content.trim() : '';

    const contact =
        typeof body.contact === 'string'
            ? body.contact.trim().slice(0, MAX_CONTACT_LENGTH)
            : '';

    if (!content || content.length > MAX_CONTENT_LENGTH) {
        return jsonResponse(
            { error: `建议内容无效（需为 1-${MAX_CONTENT_LENGTH} 字符）` },
            400
        );
    }

    // 基础 HTML 标签检测，降低存储型 XSS 风险
    if (/<[^>]*>/.test(content)) {
        return jsonResponse({ error: '建议内容包含非法字符' }, 400);
    }

    // E. 按自然日限流（每人每天 100 条，北京时间 UTC+8 零点重置）
    // 每日提交上限：非正整数或缺失时回退默认 100
    const dailyLimit = toPositiveInteger(env.DAILY_RATE_LIMIT, DEFAULT_DAILY_RATE_LIMIT);

    const rateLimitResult = await checkDailyRateLimit(kv, clientIp, dailyLimit);
    if (!rateLimitResult.allowed) {
        return jsonResponse(
            { error: '今日提交已达上限，请明天再试' },
            429,
            {
                'X-RateLimit-Remaining': '0',
            }
        );
    }

    // F. 写入 EdgeKV
    const id = generateId();
    const createdAt = new Date().toISOString();

    const record = {
        id,
        content,
        contact,
        createdAt,
        sourceIp: clientIp, // 随每条留言公开返回，便于核对来源
    };

    // F1. 先写独立 Key，保证单条数据不丢失
    await kv.put(`suggestion:${id}`, JSON.stringify({
        value: record,
    }));

    // F2. 再更新列表 Key，读-改-写
    // 注意：EdgeKV 读-改-写非原子，高并发下列表可能丢失个别条目；
    // 但独立 Key 已留存，需要时可按 suggestion:${id} 逐条找回。
    const rawList = await kv.get('suggestions_list');
    const parsedList = readKvJson(rawList, null);
    const list = Array.isArray(parsedList) ? parsedList : [];

    list.unshift({
        id,
        content,
        contact,
        createdAt,
        sourceIp: clientIp,
    });

    if (list.length > MAX_LIST_LENGTH) {
        list.length = MAX_LIST_LENGTH;
    }

    await kv.put('suggestions_list', JSON.stringify({
        value: list,
    }));

    // G. 直接返回新记录，前端可立即局部更新，绕过 KV 最终一致性延迟
    const publicRecord = {
        id,
        content,
        contact,
        createdAt,
        sourceIp: clientIp,
    };

    return jsonResponse(
        {
            ok: true,
            data: publicRecord,
        },
        200,
        {
            'X-RateLimit-Remaining': String(rateLimitResult.remaining),
        }
    );
}

/* ==================== 安全组件 ==================== */

/**
 * 签名校验
 *
 * 前端请求头需携带：
 * - X-Timestamp（毫秒级）
 * - X-Nonce
 * - X-Signature
 *
 * 签名算法：
 * SHA-256(timestamp + ":" + nonce + ":" + FEEDBACK_SIGN_SECRET)
 */
async function verifySignature(request, env) {
    const timestamp = trimHeader(request.headers.get('X-Timestamp'));
    const nonce = trimHeader(request.headers.get('X-Nonce'));
    const signature = trimHeader(request.headers.get('X-Signature'));

    if (!timestamp || !nonce || !signature) {
        return false;
    }

    // 时间窗口：5 分钟
    const ts = Number(timestamp);
    if (!Number.isFinite(ts) || Math.abs(Date.now() - ts) > SIGN_TIMESTAMP_WINDOW_MS) {
        return false;
    }

    // 函数变量 FEEDBACK_SIGN_SECRET（建议加密存储）；未配置则一律校验失败，避免意外放行
    const secret = env.FEEDBACK_SIGN_SECRET;
    if (!secret) {
        // 如果未配置密钥，视为校验失败，避免意外放行
        return false;
    }

    const payload = `${timestamp}:${nonce}:${secret}`;
    const expected = await sha256Hex(payload);

    // 常量时间比较，避免时序攻击
    return timingSafeEqual(expected, signature.toLowerCase());
}

/**
 * 基于 EdgeKV 的自然日限流（写接口专用）
 *
 * 使用窗口状态对象：
 * {
 *   count: number,
 *   day: 'YYYY-MM-DD'   // 北京时间自然日
 * }
 *
 * Key 带日期：ratelimit:add:${day}:${ip}
 * 跨天后自动进入新桶，无需依赖 EdgeKV expirationTtl 或手动清理。
 * 旧日期的 key 会留在 KV 中，需要时可按 ratelimit:add:YYYY-MM-DD: 前缀清理。
 * 注意：EdgeKV 读-改-写不是原子操作，高并发下可能出现少量超频。
 */
async function checkDailyRateLimit(kv, ip, limit) {
    const day = getBeijingDay();
    const key = `ratelimit:add:${day}:${ip}`;

    const raw = await kv.get(key);
    const state = readKvJson(raw, null);

    const valid =
        state &&
        typeof state === 'object' &&
        typeof state.count === 'number' &&
        state.day === day;

    const count = valid ? state.count : 0;
    if (count >= limit) {
        return {
            allowed: false,
            remaining: 0,
        };
    }

    const nextCount = count + 1;
    await kv.put(key, JSON.stringify({
        value: {
            count: nextCount,
            day,
        },
    }));

    return {
        allowed: true,
        remaining: Math.max(limit - nextCount, 0),
    };
}

/** 返回北京时间（UTC+8）的自然日字符串 YYYY-MM-DD */
function getBeijingDay() {
    return new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/**
 * 基于 EdgeKV 的轻量速率限制
 *
 * 使用窗口状态对象：
 * {
 *   count: number,
 *   windowStart: number
 * }
 *
 * bucket = 'get'，仅用于读接口，与写接口的自然日限流桶隔离。
 * 不依赖 EdgeKV expirationTtl。
 * 注意：EdgeKV 读-改-写不是原子操作，高并发下可能出现少量超频。
 */
async function checkRateLimit(kv, bucket, ip, limit, windowSeconds) {
    const key = `ratelimit:${bucket}:${ip}`;
    const now = Date.now();

    const raw = await kv.get(key);
    const state = readKvJson(raw, null);

    const valid =
        state &&
        typeof state === 'object' &&
        typeof state.count === 'number' &&
        typeof state.windowStart === 'number';

    const windowMs = windowSeconds * 1000;

    // 新窗口或状态无效，重置计数
    if (!valid || now - state.windowStart >= windowMs) {
        const newState = {
            count: 1,
            windowStart: now,
        };

        await kv.put(key, JSON.stringify({
            value: newState,
        }));

        return {
            allowed: true,
            remaining: Math.max(limit - 1, 0),
        };
    }

    // 超过限制
    if (state.count >= limit) {
        return {
            allowed: false,
            remaining: 0,
        };
    }

    const nextCount = state.count + 1;
    const newState = {
        count: nextCount,
        windowStart: state.windowStart,
    };

    await kv.put(key, JSON.stringify({
        value: newState,
    }));

    return {
        allowed: true,
        remaining: Math.max(limit - nextCount, 0),
    };
}

/**
 * 常量时间字符串比较，适用于十六进制签名
 */
function timingSafeEqual(a, b) {
    if (typeof a !== 'string' || typeof b !== 'string') {
        return false;
    }

    if (a.length !== b.length) {
        return false;
    }

    let diff = 0;
    for (let i = 0; i < a.length; i++) {
        diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
    }

    return diff === 0;
}

/* ==================== 工具函数 ==================== */

/**
 * 获取客户端真实 IP
 *
 * ESA 边缘函数原生提供 request.info.remote_addr，无需配置入站请求头改写。
 * 若控制台配了「客户端到 ESA」的动态头 True-Client-IP-IN = ip.src，也会作为兜底。
 * X-Forwarded-For 可由客户端伪造，仅在前述来源全部缺失时作为最后兜底。
 * 过滤私有/回环/节点内网地址，避免访客全部落入同一个限流桶。
 */
function getClientIp(request, context) {
    const candidates = [
        request?.info?.remote_addr,
        context?.clientIp,
        headerValue(request, 'True-Client-IP-IN'),
        headerValue(request, 'True-Client-IP'),
        headerValue(request, 'ali-real-client-ip'),
        headerValue(request, 'X-Forwarded-For'),
    ];

    for (const candidate of candidates) {
        const ip = normalizeClientIp(candidate);
        if (ip !== 'unknown' && !isPrivateIp(ip)) {
            return ip;
        }
    }

    return 'unknown';
}

function headerValue(request, name) {
    try {
        return typeof request?.headers?.get === 'function'
            ? request.headers.get(name)
            : null;
    } catch (e) {
        return null;
    }
}

/**
 * 过滤 ESA fetch 模式可能带出的边缘节点内网 IP 及常见私有/回环地址
 */
function isPrivateIp(ip) {
    if (ip === 'unknown') return true;
    if (/^127\./.test(ip)) return true;          // 回环
    if (/^10\./.test(ip)) return true;           // 10/8
    if (/^192\.168\./.test(ip)) return true;     // 192.168/16
    if (/^169\.254\./.test(ip)) return true;     // 链路本地
    if (/^0\./.test(ip)) return true;
    if (/^172\.(1[6-9]|2\d|3[01])\./.test(ip)) return true; // 172.16/12
    if (/^fc|^fd|^fe80:/i.test(ip)) return true; // IPv6 ULA / link-local
    if (/^::1$/.test(ip)) return true;
    return false;
}

function normalizeClientIp(rawIp) {
    const first = String(rawIp || 'unknown').split(',')[0].trim();
    return (first || 'unknown').slice(0, 128);
}

function trimHeader(value) {
    return typeof value === 'string' ? value.trim() : value;
}

function toPositiveInteger(value, fallback) {
    const n = Number(value);
    if (!Number.isFinite(n) || n <= 0) {
        return fallback;
    }
    return Math.floor(n);
}

function generateId() {
    let random = '';

    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
        const bytes = new Uint8Array(6);
        crypto.getRandomValues(bytes);
        random = Array.from(bytes, byteToHex).join('');
    } else {
        random = Math.random().toString(16).slice(2, 14);
    }

    return `${Date.now()}-${random}`;
}

function byteToHex(byte) {
    const hex = byte.toString(16);
    return hex.length === 1 ? `0${hex}` : hex;
}

/**
 * 兼容 EdgeKV 返回：
 * - undefined / null
 * - JSON 字符串（含 { value: ... } 包装，可能多层）
 * - { value: ... } 对象（可能多层）
 * - 直接存放的数组 / 对象 / 字符串
 */
function readKvJson(raw, fallback) {
    const text = extractKvValue(raw, 0);

    if (text === null || text === undefined) {
        return fallback;
    }

    if (typeof text === 'object') {
        return text;
    }

    if (typeof text !== 'string') {
        return fallback;
    }

    try {
        return JSON.parse(text);
    } catch (e) {
        return fallback;
    }
}

function extractKvValue(raw, depth) {
    if (raw === undefined || raw === null) {
        return null;
    }

    if (depth >= MAX_KV_UNWRAP_DEPTH) {
        return raw;
    }

    let candidate = raw;

    if (typeof candidate === 'string') {
        try {
            candidate = JSON.parse(candidate);
        } catch (e) {
            return raw;
        }
    }

    if (
        candidate &&
        typeof candidate === 'object' &&
        !Array.isArray(candidate) &&
        'value' in candidate
    ) {
        return extractKvValue(candidate.value, depth + 1);
    }

    return candidate;
}

async function sha256Hex(text) {
    const encoder = new TextEncoder();
    const data = encoder.encode(text);
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);

    return Array.from(new Uint8Array(hashBuffer), byteToHex).join('');
}

function jsonResponse(data, status = 200, extraHeaders = {}) {
    const headers = {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, X-Timestamp, X-Nonce, X-Signature',
        'Access-Control-Expose-Headers': 'X-RateLimit-Remaining, X-Debug-Client-IP',
    };

    return new Response(JSON.stringify(data), {
        status,
        headers: Object.assign({}, headers, extraHeaders),
    });
}

function corsPreflightResponse() {
    return new Response(null, {
        status: 204,
        headers: {
            'Access-Control-Allow-Origin': '*',
            'Access-Control-Allow-Methods': 'POST, OPTIONS',
            'Access-Control-Allow-Headers': 'Content-Type, X-Timestamp, X-Nonce, X-Signature',
            'Access-Control-Expose-Headers': 'X-RateLimit-Remaining, X-Debug-Client-IP',
            'Access-Control-Max-Age': '86400',
        },
    });
}
