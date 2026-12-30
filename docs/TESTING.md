# 测试说明

[在线核对](https://chloexue00.github.io/jianwei-evidence/)　·　[演示](https://chloexue00.github.io/jianwei-evidence/demo.html)　·　[AI 使用和验证](AI.md)　·　[证据核验记录](source-check.json)　·　[错误复测](REVIEW.md)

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

## 发布版本复核

[查看逐条执行结果和构建摘要](browser-checks.json)　·　[公开产品](https://chloexue00.github.io/jianwei-evidence/)　·　[页面与任务路径](PAGES.md)

用 [应用版本 11a6240](https://github.com/ChloeXue00/jianwei-evidence/tree/11a62406785b628d9f036b82b9fe4d1e6c3fc21e) 运行完整本地流程。随后在公开站重放同一组，Chromium 与 WebKit 各通过 64 条，共 128 次。用例 17 和 N04 始终直接打开独立 HTML，其他流程以站点为入口。故障场景包含刻意中断请求或加载测试材料。手机布局用视口模拟。

公开回归期间更新了视频与封面，产品脚本和样式保持一致。[录制版 f84b15b](https://github.com/ChloeXue00/jianwei-evidence/tree/f84b15b4ad0c5ff5d19e8ece1b316b00cc76cb03) 解至空目录后，用 Node 22.23.2 和已有的 npm 缓存执行 `npm ci --offline`，重新运行逻辑测试与构建。生成文件与发布目录逐一相同。两个引擎又分别试播六个章节，下载的 MP4 与本地 106 秒成片完全一致。

## 实际运行记录

2026 年 12 月 30 日（北京时间），对修订的生产构建运行。以下均为开发测试，不能外推至真实用户或其他站点。

| 项目 | 方法 | 结果与边界 |
|---|---|---|
| 逻辑测试 | [11 个测试文件](../tests) | 409 项通过。包含时间、依赖、冲突、权限、归类、检索和接口契约 |
| 端到端 | 在本地生产构建上用 Playwright 驱动 Chromium、WebKit，额外提供真实公告 PDF | 64 个流程 × 2 个引擎，共 128 项通过。两个单文件用例直接从磁盘打开。未配置 PDF 路径时为每个引擎 63 项 |
| 独立页面 | [时点对比](../e2e/compare.spec.ts)、[关注变化](../e2e/watch.spec.ts)、[公告库](../e2e/notices.spec.ts)、[本机记录与导航](../e2e/navigation.spec.ts) | 28 条流程已计入上行。覆盖跨页保留筛选、无进度、存储失败、清空竞态、私人链接和移动端返回 |
| 组合边界 | [4 个事件可选的 81 对时点](../tests/compare.test.ts)与[公告目录](../tests/notices.test.ts) | 逐对核对区间变化。公告库另在两个浏览器对 16 份原件检查可见时刻前后一秒、原文地址及页码，使用本地档案 |
| 布局与可访问性 | 覆盖 320、375、390、430、768、1024、1110、1280、1366、1440、1586、1920 像素宽度。关键页面用 axe-core 扫描 WCAG 2.0 A、AA 和 2.1 AA 相关规则 | 自动化断言通过。手机为浏览器模拟视口，未覆盖所有真机和读屏软件 |
| 资料核对 | 重新访问 26 个公开出处，对摘要、附加字段、编号做 62 项校验 | [留档结果](source-check.json)全部通过。23 个文件字节一致。天天基金、同花顺财经、每日经济新闻页面的字节变化，所用摘录仍能定位 |
| 模型与目录 | 校验本地量化权重、词表和向量索引，逐条复跑三组构造文本，单独跑 16 份真实公告 | 94 条索引可重建。构造文本见 [AI 记录](AI.md)。[公告目录](notice-coverage.json)在 16 次查找中都包含目标，5 次为同名候选。补充日期或编号后均能唯一定位 |
| 定向检查 | [46 题](boundary.json)和[另两组 75 条](REVIEW.md)分开统计 | 46 题中未再引用未来材料。75 条网页输出与修订后快照一致，共 56 处直接引文、60 个原文链接。快照仅用于回归 |
| 写入竞态 | 关注后立即刷新、双页同时编辑、保存排队时刷新，两个引擎各连续复测 7 轮 | 3 个流程 × 2 个引擎 × 7 轮，共 42 次通过。额外模拟缓存持续返回旧版本时，提示未保存并拒绝覆盖 |

## 如何复现

安装 Node.js 22.13 以上版本，在项目根目录运行以下命令。测试默认自动启动 `127.0.0.1:4398` 的生产预览服务。

```bash
npm ci
npm test
npm run build
npx playwright install chromium webkit
npm run check:review
JIANWEI_WEBKIT=1 npm run test:e2e
```

**真实 PDF 与改动副本对照。** 从深交所下载公开原件到临时目录。用例 13 先改文件名，随后在内存副本末尾添加注释。前者命中指纹，后者走独立提取，能读出否认原句，但不能冒用原件身份。

```bash
tmpdir="$(mktemp -d)"
curl -fLsS 'https://disc.static.szse.cn/disc/disk03/finalpage/2025-10-16/6e9848c7-bd8f-4de9-82e6-57adcf297f94.pdf' -o "$tmpdir/notice.pdf"
JIANWEI_WEBKIT=1 JIANWEI_NOTICE_PDF="$tmpdir/notice.pdf" npm run test:e2e
```

`check:review` 使用 Chromium，默认临时启动生产预览或访问设置的 `JIANWEI_SITE`。操作测试 `test:e2e` 默认只跑 Chromium。可设 `JIANWEI_SITE` 为已部署网页的完整根地址，保留末尾斜线。用例 17 仍需事先构建本地单文件。`JIANWEI_PORTABLE` 可指定另一份 HTML。`PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` 仅供使用已有 Chromium 的环境。所有配置均可省略。

**模型回归和原文核验。**

```bash
npm run index:model -- --check
npm run evaluate
npm run evaluate -- --challenge
npm run evaluate -- --holdout
npm run boundary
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
| 回访与时点 | 指定盘中时刻核对并保存，刷新、重选、导出仍停在原时点。首条披露前显示空态，提问本身不能多算证据 | [用例 20–22、28、30–32](../e2e/revision.spec.ts) |
| 错配与定位 | 新金额、股权方向变化、母公司口径、无依据的首发推断。PDF 合订本页码依据具体原句选择 | [用例 24–29、33](../e2e/revision.spec.ts)、[逐题回归](../tools/check-review.mjs) |
| 同时操作 | 双页写入串行，异步排队的关注被刷新时在当前标签页短时恢复。持续返回旧快照时应暂停覆盖，受限浏览器验证单页保存 | [用例 23、34–36](../e2e/revision.spec.ts)、[写入逻辑](../src/core/ledger.ts) |
| 非法文件、接口与交易请求 | 伪 PDF、异常索引、缺少密钥、HTTP 错误、业务错误、缺字段、个人信息及收益承诺。必须提示错误或限制用途 | [输入输出](../tests/io.test.ts)、[接口契约](../tests/fuyao.test.mjs)、[用例 10](../e2e/intake.spec.ts) |

扶摇无密钥请求实际得到 HTTP 200 和业务码 2003。授权成功、分页等使用本地构造响应测试。未取得授权数据，也未验证 iFinD 线上成功路径。
