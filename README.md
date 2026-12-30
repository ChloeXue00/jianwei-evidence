# 见微 · 投资事件情报与证据时间线

[打开产品](https://chloexue00.github.io/jianwei-evidence/) · [桌面与手机演示](https://chloexue00.github.io/jianwei-evidence/demo.html) · [源码](https://github.com/ChloeXue00/jianwei-evidence) · [AI 使用与验证](docs/AI.md) · [测试说明](docs/TESTING.md)

**群里说三花智控拿到 6.85 亿美元的机器人订单，三家媒体都报道了，算三份证明吗？** 见微让自选股用户从一条消息回到原句，分清谁先说、谁在转述、公司当时回应了什么。这个金额只来自传闻，澄清公告没有披露客户或金额。

免登录，使用 4 个历史事件的 26 份公开材料，其中 16 份为公司披露，1 篇报道因修订时间不明隔离。按北京时间回放公开披露。**没有实时推送、交易建议或收益预测。** [材料目录](docs/SOURCES.md) · [单文件体验](https://chloexue00.github.io/jianwei-evidence/offline.html)

## 先核对一条消息

1. 打开[三花智控 10 月 15 日下午](https://chloexue00.github.io/jianwei-evidence/#s=sanhua-order&t=2025-10-15+15%3A06%3A28&r=ths)，点「来源追溯」。财联社、天天基金和同花顺财经都指向 21 财经同一次采访，3 份材料计 1 组来源。
2. 比较[当晚的媒体转述](https://chloexue00.github.io/jianwei-evidence/#s=sanhua-order&t=2025-10-15+22%3A32&r=tp2)和[次日收录的公告](https://chloexue00.github.io/jianwei-evidence/#s=sanhua-order&t=2025-10-16&r=sanhua)。问“公司确认过订单金额吗？”展开「如何得出」，点编号核对报道和公告。回答下方可点选下一问，或直接追问原句。
3. 打开[赛力斯过户时点](https://chloexue00.github.io/jianwei-evidence/#s=seres-yinwang&t=2025-04-01&r=se5)，问“股权过户时，钱付清了吗？”同一份公告分别写明股权登记与剩余第三期 34.50 亿元待付。再看 9 月 30 日披露的终期付款。
4. 在[资讯示例](https://chloexue00.github.io/jianwei-evidence/integration.html#news)选中赛力斯过户公告，切到[问财示例](https://chloexue00.github.io/jianwei-evidence/integration.html#wencai)继续问。请在示例页内切换，保留标的与时点。它演示可嵌入的核对卡，未接入同花顺账号或正式客户端。

桌面可折叠、拉伸左右栏，手机点出处看原句，返回继续问。点股票名称或代码可跳往行情。导入自选股后，只匹配档案已覆盖的事件。关注记录、个人线索与保存的提问留在浏览器，清除站点数据会丢失。请勿输入账户、持仓或密钥。

## 本地启动

使用 Node.js 22.13 以上，默认无需环境变量。项目采用 React、TypeScript 和 Vite。

```sh
git clone https://github.com/ChloeXue00/jianwei-evidence.git
cd jianwei-evidence
npm ci
npm run dev
```

打开终端给出的地址。运行 `npm run build` 后用 `npm run preview` 预览，部署整个 `dist/` 到 HTTPS。可双击 `dist/offline.html` 核对内置材料。外部原件需要网络，完整 BGE 和陌生 PDF 文字提取请用网页版。

## 判断如何产生

- **归属与检索分开。** 先核主体、期间和事项，再在当时可见的摘句中查找。精确编号单列，中文 BM25 与轻量语义检索辅助定位，可选完整 BGE 复查。索引覆盖 45 条摘录，未覆盖原件全文。
- **沿证据核查。** [时间快照](src/core/temporal.ts)区分事件发生、公开披露、抓取和档案更新。仅知日期时按日末计入。回放不能还原当时实际采集的全部网页。[证据图](src/core/evidenceGraph.ts)与[路径搜索](src/core/graphSearch.ts)追踪转引、否认、更正及付款等关系。缺环、冲突或到期时保留判断边界。
- **采信有条件。** 事实、观点、推测、传闻描述陈述性质。A 至 D 区分公司原件、采访转述、分析观点和无原件传言，U 为本机线索。相似度和转载量均不证明真实性。公开版用摘句、字段和规则回答。已装本地 Ollama 与 Qwen 的用户可在构建后运行 `npm run local:explain`，按[本机说明](docs/LOCAL-EXPLAIN.md)体验逐句核验的受约束解释。

数据取自深交所、巨潮资讯、证券时报电子报及公开媒体。已核对[扶摇](https://fuyao.aicubes.cn/docs/)与 [iFinD MCP](https://mcp.51ifind.com/)的可用条件，未获得授权数据。扶摇仅在本机终端提供 `FUYAO_API_KEY` 后可尝试 `npm run fuyao -- 002050.SZ --check-first`，标题索引仍待核实。iFinD 未接入。见[文件与版本核验](docs/INGEST.md)及[第三方许可](THIRD_PARTY.md)。

## 验证与已知不足

冻结版 `85a4003` 在本机通过 851 项单元测试及 182 项浏览器测试。旧版逐字快照仍有 47/75 项不一致。新留出测试中，给定当前股票页时，归属模块命中 29/48，完整问答流程识别事件 28/48，另 8 例异案误并 0 例。完整结论正确 18/56，4 例把比较日期误作截止日，引用支持 46/48。建议先核对页面显示的公司和截止时间，再查原句。样本由项目构造，不能外推到真实市场。

[运行测试与失败记录](docs/TESTING.md) · [检索与证据图对照](docs/RETRIEVAL.md) · [页面导图](docs/PAGES.md) · [产品选择](PRODUCT.md)
