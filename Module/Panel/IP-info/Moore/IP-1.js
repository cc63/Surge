// IP 信息查询面板脚本，接口：ip-api.com
const URL = "http://ip-api.com/json?lang=zh-CN&fields=status,message,country,countryCode,city,isp,query";

$httpClient.get(URL, (error, response, data) => {
    try {
        if (error) throw new Error(String(error));
        if (response.status !== 200) throw new Error(`HTTP ${response.status}`);

        const info = JSON.parse(data);
        if (info.status !== "success") throw new Error(info.message || "查询失败");

        done(
            "节点信息",
            [
                `IP地址：${info.query}`,
                `运营商：${cleanIsp(info.isp)}`,
                `所在地：${formatLocation(info)}`
            ].join("\n"),
            "globe.asia.australia",
            "#3D90ED"
        );
    } catch (e) {
        console.log(`IP查询失败：${e.message}`);
        done("节点信息", `查询失败：${e.message}`, "exclamationmark.triangle", "#FF9500");
    }
});

function done(title, content, icon, color) {
    $done({ title, content, icon, "icon-color": color });
}

// 城市为空或与国家同名（如新加坡、香港）时只显示国家
function formatLocation({ country, countryCode = "", city }) {
    const flag = getFlag(countryCode);
    return !city || city === country
        ? `${flag} │ ${country}`
        : `${flag} ${countryCode} │ ${city}`;
}

function getFlag(code) {
    let cc = code.toUpperCase();
    if (cc === "TW") cc = "CN";
    if (!/^[A-Z]{2}$/.test(cc)) return "🌐";
    return String.fromCodePoint(...[...cc].map(c => 127397 + c.charCodeAt(0)));
}

// 精简运营商名称；如果全部被清掉，则保留原名
function cleanIsp(isp = "") {
    const cleaned = isp
        .replace(/telecommunications?/gi, "Telecom")
        .replace(/\b(Mass internet|Communications?|Company|Information|International|Technolog(y|ies)|E?Solutions?|Services Limited|Magix Services|Limited|Ltd|Co|Inc|LLC)\b\.?/gi, "")
        .replace(/\.com\b|,/gi, "")
        .replace(/\s+/g, " ")
        .replace(/[\s.&-]+$/, "")
        .trim();
    return cleaned || isp || "未知";
}
