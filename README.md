# 厦门同城住宿满意度分项归因

基于 695 家住宿、34,159 条在线点评的静态交互网页，用于 20 分钟课堂汇报。

## 本地预览

```bash
cd D:\shujufenxi1116\最后1214
python -m http.server 8000
```

浏览器打开 `http://localhost:8000`。

## 部署到 GitHub Pages

1. 创建 GitHub 仓库，将以下文件推送到 `main` 分支：
   - `index.html`
   - `assets/` (css, js, vendor)
   - `data/` (所有 JSON)
   - `README.md`
2. 仓库 Settings → Pages → Source 选择 `main` 分支 → `/ (root)`
3. 等待部署完成，访问 `https://<username>.github.io/<repo>/`

> 源数据文件 (`.csv`, `.xlsx`, `.docx`, `.png`) 不需要部署。可放入 `.gitignore` 或 `_source/` 子目录。

## 数据更新

所有数据为静态 JSON，位于 `data/` 目录。更新流程：

1. 修改源数据 (`厦门住宿_评分数据.csv` / `原始数据/评论数据.xlsx`)
2. 运行 `python generate_data.py` 重新生成 JSON
3. 刷新页面即可

### JSON 文件说明

| 文件 | 内容 |
|------|------|
| `sample_summary.json` | 样本概况：家数、点评数、四维统计、品类/行政区结构 |
| `regression_main.json` | 基准回归：原始/标准化/偏相关/Shapley 系数、VIF、控制变量 |
| `bootstrap_rank.json` | Bootstrap 1000 次：环境第一占比、系数 CI |
| `robustness.json` | 5 种稳健性设定：基准/剔除<3.0/点评≥300/仅思明区/剔除设施 |
| `category_regression.json` | 5 品类回归系数、主导维度、显著性注脚 |
| `map_districts.json` | 12 商圈：质心坐标、家数、总分均值、品类构成 |
| `review_pipeline.json` | 评论管线：原始/去重/酒店数、语言分布、人工抽检(待补) |
| `review_dictionary.json` | 四维词典示例：关键词、正面/负面词、否定/程度/转折规则 |
| `review_agg.json` | 酒店级聚合：提及率、负面率、净情感 (694 家) |
| `review_validation.json` | 交叉验证：设施评分 vs 负面率相关、差评四维占比 |
| `review_samples.json` | 每维 3–5 条匿名短句示例 |

## GeoJSON 来源

`assets/vendor/xiamen.geojson` 来自阿里云 DataV 地图选择器：
- URL: `https://geo.datav.aliyun.com/areas_v3/bound/350200_full.json`
- 厦门市 6 区：思明区、湖里区、集美区、海沧区、同安区、翔安区
- 坐标系：GCJ-02（与商圈质心坐标一致）

## 商圈经纬度维护

商圈坐标由 `zone` 字段分组后取单店坐标均值（质心）。如需修改：
- 编辑 `generate_data.py` 中 map_districts 生成逻辑
- 或直接编辑 `data/map_districts.json` 中的 `lng`/`lat` 字段
- 坐标为商圈示意中心点，非精确行政边界

## 隐私说明

- **单店精确位置不展示**。地图上仅显示商圈级气泡（质心坐标），不展示任何单店经纬度。
- 评论样本 (`review_samples.json`) 不含用户名、订单号、手机号等个人信息。
- 评论数据中的 `hotel_id` 为平台公开 ID，非用户个人信息。

## 技术栈

- 纯静态 HTML + CSS + 原生 JavaScript
- ECharts 5.6.0（自托管 `assets/vendor/echarts.min.js`）
- 厦门 GeoJSON（自托管 `assets/vendor/xiamen.geojson`）
- 无 CDN 依赖、无后端、无数据库

## 识别边界

主回归因变量是平台总分，自变量是四个分项评分。总分由四个分项确定性加权合成（R²=0.9936，四系数和≈0.992），回归接近反解平台加权规则。系数为"平台合成权重近似"，非因果效应。