# Life Web 旅行地图

旅行页优先加载高德地图。高德未配置、加载失败或 10 秒内未完成初始化时，网页尝试 Google 地图。两家都不可用时，日程和相对坐标预览仍能使用。两家都配置后可在地图上手动切换，切换失败会尝试返回原地图。重新进入旅行页时仍优先用高德。

## 地点和路线

- 地点与导入的 GPX 保留 WGS-84 原值。高德标记、轨迹、日程连线和导航链接仅在展示时转换坐标。适用范围按 [Natural Earth 1:10m](https://www.naturalearthdata.com/downloads/10m-cultural-vectors/10m-admin-0-countries/) 简化轮廓在本地近似判断，边界和近岸小岛附近可能有误差。Google 使用原始坐标。
- 高德橙色虚线示意停留顺序。当天地点清单按段提供[高德路线规划](https://lbs.amap.com/api/uri-api/guide/travel/route)和 Google 备用入口。Google 底图保留驾车路线、距离和预计时间，算路失败不补画直线。蓝线仅展示导入轨迹。
- 全程视图不跨天连线。备选地点和缺少坐标的停留点会断开连线，未绑定地点的用餐和休息安排可跳过。地图切换不写入到访记录。

## 构建和验证

构建工具通过 `AMAP_PROPERTIES_FILE` 读取仓库外的网页专用 properties 文件。使用配对字段 `js_api_key`、`js_api_jscode`，也兼容独立网页配置中的 `key`、`jscode`。Google 继续沿用 `GOOGLE_MAPS_WEB_API_KEY`。网页配置会进入前端资源，应单独限制允许的网站来源。不要使用服务端密钥。参见[高德 JS API 安全配置](https://lbs.amap.com/api/javascript-api-v2/guide/abc/jscode)。

在仓库根目录运行 `pnpm test:travel-maps:offline`。浏览器加载真实的 SDK 加载器，测试替换外部脚本，验证主备切换、超时、坐标和预览。测试不访问在线底图或真实路线服务。
