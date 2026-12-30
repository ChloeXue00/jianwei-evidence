# 分开检验找材料、核对结论和逐句引用

用仓库根目录、Node.js 22.13 以上版本和本机模型文件。脚本只读随仓库提供的公开档案与冻结问卷。四个事件共收录 26 份材料，隔离 1 份，实际可用上限为 25 份、45 条原文摘录。检索文本仅含公司名和原文摘句。旧版脚本的短标签、全精度重算向量及旧指标详见 [首轮方案](PROTOCOL.md)。

## 复跑

先安装依赖。新结果必须使用空目录。公开后的所有复跑以及首轮 blind 题都记作回归。

~~~sh
npm ci
node tools/retrieval/aggregate.mjs --self-test
node --experimental-strip-types tools/retrieval/run.mjs --suite blind --phase regression --out reports/old-regression
node --experimental-strip-types tools/retrieval/run.mjs --suite second,hops --phase regression --out reports/combined-regression
node tools/retrieval/aggregate.mjs --input reports/combined-regression
~~~

只有在查看新题和成绩之前锁定版本的第一次评测才具备留出意义。复跑不会恢复独立性。首次记录使用了下列入口，它要求受测核心代码、数据、问卷、模型及脚本已提交且无本地改动。结果保存当前提交、环境、问卷和档案哈希、模型与脚本哈希。

~~~sh
node --experimental-strip-types tools/retrieval/run.mjs --suite second,hops --phase holdout --lock "$(git rev-parse HEAD)" --out reports/first-locked
~~~

[首轮冻结清单](freeze.json)、[第二组冻结清单](second-freeze.json) 和 [多跳补充清单](hops-freeze.json) 记录题型、语料和范围。第二组含 24 道正文、4 道精确编号、4 道缺件、8 道范围外题。补充组含 12 道跨材料正文、4 道缺件题。脚本逐题验证原句编号、日期、字段、跳序。对标准化后已完整出现在历史 blind 问卷、三个问答测试文件、候选问题源码或本轮更早题中的问句，首次评分从分母剔除并保留原行及 overlap.json。此检查不覆盖语义近似、其他题库或线下讨论。

## 如何读结果

summary.json 中 combined 汇总合并样本，suites 分开列出各组。空分母写 null。rows.json 保留问题、口径、标准原句、各路前三、漏项、路径、答案、引用、折叠前后字段及反例。time.json 保留逐题耗时。manifest.json 含原始结果校验值。自动报告不会推定结论正确。

| 指标位置 | 计量方式 |
| --- | --- |
| event | event、eventBge 用当前股票页和归属器。intake 是不借用股票页的旧输入入口。answer 等按问答实际是否识别事件统计，单纯保留当前页名称不算归属。正例分别报命中、未归入、归错，范围外题归入任何已收录事项均算误并。 |
| number | 在同一主体、时点下单独检验公告编号唯一定位，另列实际回答是否引到所需文件和原句。 |
| body.scores | 固定题设主体和披露上限，问题可进一步收紧上限。归属失败也保留受控检索和实际问答各自结果。每题按前三命中的标准条数除以本题标准条数，再按题宏平均。原句键由材料 ID 和摘录下标组成。文件榜单先按首个片段去重，再截前三。full 与 filesFull 是全命中的题数。 |
| body.pools | 单列候选少于三条、至多三条、标准原句不可用、向量失效退回重排的题目或数量。 |
| body.scores.*.multi | 仅在有逐跳标注的题上计分。complete 表示前三集齐，ordered 还要求符合举证顺序。linked 要求实际有可复查且未报告缺件的路径，逐边能回到相邻原句，时间不越界，按顺序覆盖标准原句。路径可多于三条摘句。关系含义由评审另判。没有返回图路径的普通检索器只适合比较前两项。 |
| gapVisibleOnly | 缺件题中已标注可见材料的子集。只衡量已有依据是否找齐，题目要求的未知部分必须继续存疑。所有缺件题还进入问答评分。 |
| body.compression | 取入选摘句对应文件的全部可见摘录作折叠前文本，再对比入选逐字原句。排序器取前三句，回答取实际全部引用。仅同一原句的冻结字段命中才计数。beforeRate 与 afterRate 的分母均为全部标准字段，amongRetrieved 的分母为折叠前找到的字段。rawChars 与 keptChars 按 Unicode 字符计量。主体、页码、时间等另查，表头口径和语义另审。 |
| answers.*.automatic | exact 逐引用核验材料 ID、主体、原句、来源、披露时间和页码，exactAndTimely 加查问答上限。空引用不取得分。truncated 再删除查询上限之后的全部记录，比较四份问答的完整对象，包括建议问题与证据步骤。若回答还自动缩窄了日期，narrowed 也检查这个更早上限。 |
| checks | unsafe 列出候选、图边、返回原句或引用中的直接越时。scopeErrors 查错主体，badRefs 查失配，signals 是日期之外的疑似泄漏线索，包括未见公告号和长摘句。多项均需回看具体行，不足以排除所有隐含泄漏。 |
| latencies / contentLatencies | 分别列全部适用题及正文题的样本数、中位数和最接近上界名次的 P95。encode 仅测模型已启动后的单问编码。各排序器 Total 为本题候选构建、对应排序、按需加模型查询和图构建、路径搜索的实测耗时之和。answer 是直接调用默认问答耗时，含推荐问题。answerBgeWithQuery 加入一次 BGE 查询。模型启动和首问预热单列。结果不含网络、界面渲染或本机可选生成服务。 |

受控排序使用相同的可见原句、同源复本处理和时间上限。keyword 是相邻字重叠，bm25 是中文 BM25，keywordBge 为 0.25 倍词面分加 0.75 倍 BGE 余弦分。fusion 按排名倒数相加，常数 60。reordered 在 BM25 后加字段、时间、版本及来源重排。hybrid 在融合后重排。hybridGraph 和 defaultGraph 分别在 hybrid 和 reordered 后使用产品相同的有界路径搜索。BGE 查询用原有量化模型，原句向量用仓库预制的 512 维 int8 投影，读取时校对原文。事件归属、原句排序和结论采纳各自计量。

answer 调用默认问答。answerNoGraph 使用同一问答关闭路径扩展和据此组装结论。answerBge 和 answerBgeNoGraph 对照传入完整查询向量后的两种结果，属于离线实验。去图版本仍执行相同的引用校验和已有规则，也保留推荐问题流程，因此不代表删除全部图代码的性能。各路答复可以相同。body.pairs 记录原句召回的逐题增减，reviewerPairs 在评分后记录结论的逐题增减。

## 盲评与复核

只交给独立评审 answers-for-review.json。同题、同结论、同引用的重复答复只评一次。文件含冻结要点、参考原句、可见来源、实际回答与直接引用。排列由问卷哈希和答复内容确定，方法名与对应表另存 review-key.json。评审不接触榜单、映射表和运行输出。

每条评分写入 JSON 数组，保留原始 id。correct 取布尔值。按题核对主体、事项、截止时点、金额、单位、期间、否定、缺件和冲突。多步题要覆盖每个必要事实。漏答关键事实、误并、把传闻当确认、编造引用、超前披露都记错。超范围或材料不足题须解释相应边界。reason 简述具体依据或失败原因。total 等于本条 answer.citations 的条数，supported 数出确实支持所引事实或限制条件的引用。零引用填两个 0。即使个别引用支持事实，只要整体结论缺失或错误，correct 仍为 false。

~~~sh
node tools/retrieval/aggregate.mjs --input reports/first-locked --grades reports/reviews.json --reviewer agent
~~~

默认评审类型 agent，真人复核用 human，混合用 mixed。脚本检查结果哈希、题目全覆盖、重复评分和引用分母，再生成 reviewed.json。answers.*.reviewed 按题型列结论正确率、引用支持率及失败题号。评分是评审判断，不能把单一智能体判断表述为多人或真人评价。冻结题仍覆盖同四个历史事件和相同材料，未衡量新股票、实时数据、完整公告全文或真实交易效果。
