/**
 * 实时油价查询脚本（Surge / Loon）
 * 原作者：@RS0485
 *
 * 地区优先级：脚本参数 > 持久化存储(yj) > 默认值
 * 地区格式示例：shanxi-3/xian
 */

const CONFIG = {
    defaultRegion: 'shanxi-3/xian',
    baseUrl: 'http://m.qiyoujiage.com',
    regionKey: 'yj',
    cacheKey: 'yj_cache',
    timeoutSec: 4,   // 单次请求超时
    retries: 1,      // 失败后重试次数
    // 显示顺序：0号、92号、95号
    fuels: [/(^|[^\d-])0号/, /92号/, /95号/]
};

const isLoon = typeof $loon !== 'undefined';

function readStore(key) {
    try {
        return $persistentStore.read(key) || '';
    } catch (e) {
        return '';
    }
}

function writeStore(value, key) {
    try {
        $persistentStore.write(value, key);
    } catch (e) {
        console.log('写入缓存失败: ' + e.message);
    }
}

function getRegion() {
    const arg = typeof $argument === 'string' ? $argument.trim() : '';
    const region = arg || readStore(CONFIG.regionKey).trim() || CONFIG.defaultRegion;
    return region.replace(/^region=/, '').replace(/^\/+|\/+$|\.shtml$/g, '');
}

function parsePrices(html) {
    const regex = /<dt>([^<]*?油)<\/dt>\s*<dd>\s*([\d.]+)\s*\(元\)<\/dd>/g;
    const prices = [];
    let m;
    while ((m = regex.exec(html)) !== null) {
        prices.push({ name: m[1].trim(), value: m[2] });
    }
    return prices;
}

function parseAdjustment(html) {
    const block = html.match(/<div class="tishi">([\s\S]*?)<\/div>/);
    if (!block) return '暂无调价信息';
    const text = block[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

    const date = text.match(/(\d{1,2}月\d{1,2}日)(\d{1,2}时)?/);
    const trend = /下调|下降|下跌|降低|降价/.test(text) ? '下调'
        : /上调|上升|上涨|升高|涨价/.test(text) ? '上调' : '';
    const range = text.match(/([\d.]+)元\/升\s*[-~～至到]\s*([\d.]+)元\/升/);
    const single = text.match(/[\d.]+元\/(升|吨)/);
    const amount = range ? `${range[1]}-${range[2]}元/升` : single ? single[0] : '';
    const stalled = /搁浅/.test(text) ? '(搁浅)' : '';

    const parts = [];
    if (date) parts.push(date[1] + (date[2] || '24时'));
    if (amount || stalled) parts.push(trend + amount + stalled);
    return parts.join(' ') || '调价信息待更新';
}

function formatContent(prices, adjustment) {
    let picked = CONFIG.fuels
        .map(re => prices.find(p => re.test(p.name)))
        .filter(Boolean);
    if (picked.length === 0) picked = prices; // 名称对不上时全部显示
    return picked
        .map(p => `${p.name}  ${p.value} 元/升`)
        .concat(adjustment)
        .join('\n');
}

function panel(title, content, ok) {
    return {
        title,
        content,
        icon: ok ? 'fuelpump.fill' : 'exclamationmark.triangle.fill',
        'icon-color': ok ? '#CA3A05' : '#FF3B30'
    };
}

// 查询失败时优先显示同一地区上次成功的结果
function fail(region, message) {
    console.log('查询失败: ' + message);
    try {
        const cache = JSON.parse(readStore(CONFIG.cacheKey));
        if (cache.region === region) {
            return $done(panel(`油价（缓存 ${cache.time}）`, cache.content, true));
        }
    } catch (e) {
        // 没有缓存
    }
    $done(panel('油价查询失败', message, false));
}

function query(region, retriesLeft) {
    const url = `${CONFIG.baseUrl}/${region}.shtml`;
    console.log('查询URL: ' + url);

    $httpClient.get({
        url,
        // Surge 的超时单位是秒，Loon 是毫秒
        timeout: isLoon ? CONFIG.timeoutSec * 1000 : CONFIG.timeoutSec,
        headers: {
            'referer': CONFIG.baseUrl + '/',
            'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
        }
    }, (error, response, data) => {
        try {
            const status = response && (response.status || response.statusCode);
            if (error || status !== 200 || !data) {
                if (retriesLeft > 0) return query(region, retriesLeft - 1);
                return fail(region, error ? '网络请求失败' : `服务器响应异常 (${status})`);
            }

            const prices = parsePrices(data);
            if (prices.length === 0) {
                return fail(region, '数据解析失败，请检查地区配置');
            }

            const content = formatContent(prices, parseAdjustment(data));
            const now = new Date();
            const time = `${now.getMonth() + 1}/${now.getDate()}`;
            writeStore(JSON.stringify({ region, content, time }), CONFIG.cacheKey);
            $done(panel('今日油价', content, true));
        } catch (e) {
            fail(region, '数据处理失败: ' + e.message);
        }
    });
}

try {
    query(getRegion(), CONFIG.retries);
} catch (e) {
    $done(panel('油价查询失败', '脚本执行异常: ' + e.message, false));
}
