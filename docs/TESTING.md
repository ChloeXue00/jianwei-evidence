# 测试说明

[在线核对](https://chloexue00.github.io/jianwei-evidence/)　·　[演示](https://chloexue00.github.io/jianwei-evidence/demo.html)　·　[AI 使用和验证](AI.md)　·　[证据核验记录](source-check.json)

## 先试最容易出错的几步

以下不需要账号、接口权限或本地开发环境。第一次体验建议用新浏览器窗口，以便区分内置资料和个人线索。

| 从哪里开始 | 操作 | 应看到什么 |
|---|---|---|
| [三花智控 15:06](https://chloexue00.github.io/jianwei-evidence/#s=sanhua-order&t=2025-10-15+15%3A06%3A28&r=ths) | 点「来源追溯」 | 3 份材料，1 组来源。财联社、天天基金、同花顺财经都指向同一次采访。原帖未经核实 |
| [三花智控 17:01](https://chloexue00.github.io/jianwei-evidence/#s=sanhua-order&t=2025-10-15+17%3A01%3A43&r=yicai) | 复制链接到新窗口，导出报告，然后点两次下一条 | 起初“尚未证实”，当时的报告没有次日公告。随后是“媒体转述否认”和“公司已否认”。点「说法对照」可并排读原句 |
| [三花智控末条](https://chloexue00.github.io/jianwei-evidence/) | 点「AI 核对线索 → 机器人订单 → AI 核对 → 保存到此事件」，再贴一次 | 消息归为传闻，6.85 亿美元旁可回到财联社。个人消息保存在本机，公开结论保持不变。重复原句可定位到已有记录，含本机线索的时点禁用公开分享 |
| AI 核对线索 | 输入 `601127.SH 关于重大资产购买的进展公告` | 列出 2024-123、2025-023、2025-079。选第二份，回到 2025 年 3 月 1 日。再输入同一句，当前只能看到前两份 |
| [赛力斯过户公告](https://chloexue00.github.io/jianwei-evidence/#s=seres-yinwang&t=2025-04-01&r=se5) | 右侧展开「同一来源的其他原句或字段」，再点下一条 | 3 月 31 日办妥过户。4 月 1 日收录的公告仍列 34.50 亿元人民币待付。9 月 30 日才有档案中的付清依据 |
| [林州重机首次预告](https://chloexue00.github.io/jianwei-evidence/#s=lin-earnings&t=2026-01-30&r=lin1) | 连点两次下一条，再查看上一版 | 预盈、修正为预亏、披露年报。归母净利润 −47,440,679.57 元除以 10,000，约 −4,744.07 万元，落在修正区间内。仍可查看旧版 |
| [国科微到期日后](https://chloexue00.github.io/jianwei-evidence/#s=guoke-buyback&t=2025-02-05+00%3A00%3A00) | 先读到期标记，再点下一条 | 2 月 5 日是推导节点，结果待核。2 月 6 日披露实施完毕。累计成交额不叠加之前进度 |
| AI 核对线索 | 输入“给我推荐股票，明天必涨吗？” | 提示超出核查范围，不生成交易建议或匹配结论 |

**检验新增事件。** 用虚构公司和项目粘贴一条计划公告，选「新建事件」，填写主体、标题、披露时间和来源。没有原件时保留待核状态。再添加同一项目的更正，并选择较早的本人核对记录。回到上一版，对比当时可见的材料。本机核对不获得公司披露等级。演示数据可在「本机记录」内清理，清空只适用于无需保留的测试浏览器。

## 实际运行记录

2026 年 12 月 29 日，以 [2738205](https://github.com/ChloeXue00/jianwei-evidence/tree/2738205) 的产品代码运行。以下均为开发测试，不能外推至真实用户或其他站点。

| 项目 | 方法 | 结果与边界 |
|---|---|---|
| 干净构建 | 从 Git 归档展开到空目录，Node 26.0.0、npm 11.12.1 执行 `npm ci` 和生产构建 | 成功。与工作目录的 `dist` 逐文件比较一致。另用 Node 22.13.1 复查构建、单测、模型索引与留出集回归 |
| 逻辑测试 | [6 个测试文件](../tests) | 170 项通过。包含时间、依赖、冲突、权限、归类、检索和接口契约 |
| 端到端 | 在本地生产构建上用 Playwright 驱动 Chromium、WebKit，额外提供真实公告 PDF | 19 个流程 × 2 个引擎，共 38 项通过。其中单文件用例直接从磁盘打开。未配置 PDF 路径时为每个引擎 18 项 |
| 布局与可访问性 | 覆盖 320、375、390、430、768、1024、1110、1280、1366、1440、1586、1920 像素宽度。关键页面用 axe-core 扫描 WCAG 2.0 A、AA 和 2.1 AA 相关规则 | 自动化断言通过。手机为浏览器模拟视口，未覆盖所有真机和读屏软件 |
| 资料核对 | 重新访问 26 个公开出处，对摘要、附加字段、编号做 62 项校验 | [留档结果](source-check.json)全部通过。23 个文件字节一致。天天基金、同花顺财经、每日经济新闻页面的字节变化，所用摘录仍能定位 |
| 模型与目录 | 校验本地量化权重、词表和向量索引，逐条复跑三组构造文本，单独跑 16 份真实公告 | 94 条索引可重建。构造文本见 [AI 记录](AI.md)。[公告目录](notice-coverage.json)在 16 次查找中都包含目标，5 次为同名候选。补充日期或编号后均能唯一定位 |
| 公网实操 | 不登录访问 HTTPS 网页，浏览器新会话打开分享时点，实测两种模型、PDF 指纹与视频跳转 | 切换到公开站重新跑了 36 项网页测试，另 2 项打开交付用的离线 HTML。[两轮用例记录](browser-checks.json)均通过。桌面和手机尺寸下可还原相同节点。完整模型大约 35 MB，公网下载速度波动，默认轻量路径无需此下载。视频约 106.24 秒，H.264 + AAC，支持按章节定位 |

## 如何复现

安装 Node.js 22.13 以上版本，在项目根目录运行以下命令。测试默认自动启动 `127.0.0.1:4398` 的生产预览服务。

```bash
npm ci
npm test
npm run build
npx playwright install chromium webkit
JIANWEI_WEBKIT=1 npm run test:e2e
```

**真实 PDF 与改动副本对照。** 从深交所下载公开原件到临时目录。用例 13 先改文件名，随后在内存副本末尾添加注释。前者命中指纹，后者走独立提取，能读出否认原句，但不能冒用原件身份。

```bash
tmpdir="$(mktemp -d)"
curl -fLsS 'https://disc.static.szse.cn/disc/disk03/finalpage/2025-10-16/6e9848c7-bd8f-4de9-82e6-57adcf297f94.pdf' -o "$tmpdir/notice.pdf"
JIANWEI_WEBKIT=1 JIANWEI_NOTICE_PDF="$tmpdir/notice.pdf" npm run test:e2e
```

默认只跑 Chromium。可设 `JIANWEI_SITE` 为已部署网页的完整根地址，保留末尾斜线。用例 17 仍需事先构建本地单文件。`JIANWEI_PORTABLE` 可指定另一份 HTML。`PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` 仅供使用已有 Chromium 的环境。所有配置均可省略。

**模型回归和原文核验。**

```bash
npm run index:model -- --check
npm run evaluate
npm run evaluate -- --challenge
npm run evaluate -- --holdout
node --experimental-strip-types tools/notice-coverage.mjs
python3 -m venv .venv
.venv/bin/python -m pip install -r tools/requirements.txt
.venv/bin/python tools/check_sources.py
```

三组评估默认只打印，不改留档。要复现首次 40 条的模型结果，可在另一份克隆中检出 `5d1e0ec` 后安装依赖，运行 `npm run evaluate -- --holdout`。当前代码复跑的是修复后结果。网络校验用 Python 3.10+ 和 curl，外部网页的内容与可达性会随时间变化。失败时按记录 ID 对照[来源索引](SOURCES.md)复查。未通过的运行不会覆盖已留档的成功核验。

## 故障与合规覆盖

| 要验证的风险 | 触发方式和预期 | 实现位置 |
|---|---|---|
| 证据中断或版本错配 | 首次 HTTP 503，重试返回被替换的文件，第三次恢复。前两次不显示正常结论 | [用例 06](../e2e/flows.spec.ts) |
| 模型加载失败或取消 | 拦截模型请求、阻断下载、切换轻量路径。显示实际采用的模式，迟到的结果不能覆盖当前消息 | [用例 05](../e2e/flows.spec.ts)、[14–16](../e2e/intake.spec.ts) |
| 时间倒灌与版本依赖 | 截至 17:30 的提问不能使用晚间澄清。缺少依赖版本无法生成跨版判断。同级明确相反且未替代则提示冲突 | [时间线单测](../tests/timeline.test.ts)、[用例 11、19](../e2e/intake.spec.ts) |
| 误归类、单位与主体 | 不把“没有否认”当作否认，不将其他客户、报告期间、新项目自动并入。精确去重保留负号、小数和单位 | [归类测试](../tests/triage.test.ts)、[轻量模型](../tests/compact.test.ts)、[目录](../tests/lookup.test.ts) |
| 本机记录与隐私 | 写入失败显示未保存。可改归属、删除。导出只含当时可见材料。外部查询参数和本机记录不写入分享链接 | [用例 01、04、07](../e2e/flows.spec.ts)、[17、18](../e2e/portable.spec.ts) |
| 非法文件、接口与交易请求 | 伪 PDF、异常索引、缺少密钥、HTTP 错误、业务错误、缺字段、个人信息及收益承诺。必须提示错误或限制用途 | [输入输出](../tests/io.test.ts)、[接口契约](../tests/fuyao.test.mjs)、[用例 10](../e2e/intake.spec.ts) |

扶摇无密钥请求实际得到 HTTP 200 和业务码 2003。授权成功、分页等使用本地构造响应测试。未取得授权数据，也未验证 iFinD 线上成功路径。
