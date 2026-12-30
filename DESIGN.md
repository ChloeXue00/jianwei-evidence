---
name: "见微 · 投资事件追踪"
description: "沿披露时间核对一条消息，读懂判断和原文的关系。"
colors:
  blue: "#164af3"
  link: "#1342cc"
  decision: "#1045e7"
  focus: "#245bff"
  event: "#e0ebff"
  evidence: "#e6efff"
  button-hover: "#073bd5"
  button-pressed: "#082fb5"
  mark: "#ffe895"
  gold: "#905018"
  green: "#007559"
  red: "#ac3330"
  opinion: "#645392"
  ink: "#0c172e"
  text: "#111c32"
  sub: "#51617b"
  paper: "#ffffff"
  library: "#f4f7fc"
  soft: "#f3f6fb"
  line: "#d8e1ef"
  rule: "#e5ebf4"
  context: "#edf4ff"
  caution: "#fff1db"
  caution-text: "#7a3d05"
  quoted: "#f5f8fd"
  excerpt: "#0a1326"
  marked-text: "#131b2b"
  grade: "#edf3ff"
  summary: "#35445c"
typography:
  display:
    fontFamily: "\"Noto Sans SC Headline\", \"PingFang SC\", \"Microsoft YaHei\", sans-serif"
    fontSize: "32px"
    fontWeight: 800
    lineHeight: 1.36
    letterSpacing: "-0.015em"
  headline:
    fontFamily: "-apple-system, BlinkMacSystemFont, \"PingFang SC\", \"Microsoft YaHei\", \"Noto Sans CJK SC\", sans-serif"
    fontSize: "26px"
    fontWeight: 650
    lineHeight: 1.38
  title:
    fontFamily: "-apple-system, BlinkMacSystemFont, \"PingFang SC\", \"Microsoft YaHei\", \"Noto Sans CJK SC\", sans-serif"
    fontSize: "21px"
    fontWeight: 650
    lineHeight: 1.4
  quotation-mark:
    fontFamily: "Georgia, serif"
    fontSize: "24px"
    fontWeight: 700
    lineHeight: 1
  quote:
    fontFamily: "-apple-system, BlinkMacSystemFont, \"PingFang SC\", \"Microsoft YaHei\", \"Noto Sans CJK SC\", sans-serif"
    fontSize: "19px"
    fontWeight: 500
    lineHeight: 1.74
    letterSpacing: "0.01em"
  body:
    fontFamily: "-apple-system, BlinkMacSystemFont, \"PingFang SC\", \"Microsoft YaHei\", \"Noto Sans CJK SC\", sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.55
  summary:
    fontFamily: "-apple-system, BlinkMacSystemFont, \"PingFang SC\", \"Microsoft YaHei\", \"Noto Sans CJK SC\", sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.75
  row:
    fontFamily: "-apple-system, BlinkMacSystemFont, \"PingFang SC\", \"Microsoft YaHei\", \"Noto Sans CJK SC\", sans-serif"
    fontSize: "16px"
    fontWeight: 610
    lineHeight: 1.5
    letterSpacing: "normal"
  label:
    fontFamily: "-apple-system, BlinkMacSystemFont, \"PingFang SC\", \"Microsoft YaHei\", \"Noto Sans CJK SC\", sans-serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.45
  search:
    fontFamily: "-apple-system, BlinkMacSystemFont, \"PingFang SC\", \"Microsoft YaHei\", \"Noto Sans CJK SC\", sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.55
  grade:
    fontFamily: "-apple-system, BlinkMacSystemFont, \"PingFang SC\", \"Microsoft YaHei\", \"Noto Sans CJK SC\", sans-serif"
    fontSize: "12px"
    fontWeight: 400
    lineHeight: 1.6
  tab:
    fontFamily: "-apple-system, BlinkMacSystemFont, \"PingFang SC\", \"Microsoft YaHei\", \"Noto Sans CJK SC\", sans-serif"
    fontSize: "16px"
    fontWeight: 650
    lineHeight: 2.15
rounded:
  mark: "3px"
  grade: "4px"
  short: "5px"
  icon: "6px"
  control: "7px"
  row: "8px"
  dialog: "15px"
  sheet: "17px"
  circle: "50%"
spacing:
  compact: "5px"
  icon: "7px"
  label: "9px"
  field: "12px"
  pair: "13px"
  row: "15px"
  inset: "17px"
  section: "24px"
  dialog: "29px"
components:
  button-primary:
    backgroundColor: "{colors.blue}"
    textColor: "{colors.paper}"
    rounded: "{rounded.control}"
    padding: "8px 17px"
  button-primary-hover:
    backgroundColor: "{colors.button-hover}"
  button-primary-active:
    backgroundColor: "{colors.button-pressed}"
  button-secondary:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "8px 17px"
  button-inline:
    textColor: "{colors.link}"
  button-icon:
    size: "34px"
    textColor: "{colors.sub}"
    rounded: "{rounded.icon}"
  button-play:
    size: "36px"
    textColor: "{colors.blue}"
    rounded: "{rounded.circle}"
  input-search:
    height: "40px"
    backgroundColor: "{colors.paper}"
    typography: "{typography.search}"
    rounded: "{rounded.control}"
    padding: "0 12px"
  view-current:
    textColor: "{colors.link}"
    typography: "{typography.tab}"
  source-grade:
    textColor: "{colors.link}"
    backgroundColor: "{colors.grade}"
    typography: "{typography.grade}"
    padding: "0 7px"
    rounded: "{rounded.grade}"
  evidence-current:
    textColor: "{colors.ink}"
    backgroundColor: "{colors.evidence}"
    rounded: "{rounded.row}"
    padding: "12px 30px 12px 15px"
  excerpt:
    backgroundColor: "{colors.quoted}"
    textColor: "{colors.excerpt}"
    typography: "{typography.quote}"
  quote-mark:
    backgroundColor: "{colors.mark}"
    textColor: "{colors.marked-text}"
    padding: "1px 3px"
    rounded: "{rounded.mark}"
  event-current:
    backgroundColor: "{colors.event}"
    textColor: "{colors.ink}"
    rounded: "{rounded.row}"
    padding: "16px 14px"
  dialog:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.dialog}"
---

# Design System: 见微 · 投资事件追踪

## Overview

**Creative North Star: "新闻电讯稿"**

读者核对一条消息时，先看问题和截至当时的判断，再沿日期找到出处。事件库用浅灰底，正文和原件用白底。栏间的细线把三种阅读任务分开，找到一行材料后，视线可以直接移到原句。

回放轴回答“当时有哪些材料”，时间线的选中行回答“现在读的是哪一份”。两处日期可以不同。读者打开一篇更晚的报道，仍可通过“查看依据”返回支撑判断的早期公告。

**Key Characteristics**

- 问题用最重的黑体，判断紧随其后，图标和文字一起说明状态。
- 时间线保留日期列。来源、材料性质和证据等级跟随标题。
- 原句保留上下文，黄色标出影响判断的字词。

## Colors

冷白和蓝灰构成阅读底色。蓝色引导操作和定位，黄底让眼睛在原句上停下来。

### Primary

- **追踪蓝**用于主按钮、选中的导航、进度线和时间节点。悬停、按下时逐级加深。链接蓝用于小字操作，焦点蓝用于输入框边线。
- **结论蓝**可配合“公司已否认”等明确状态。事件库选中底色比材料行略深，两者都配深蓝标题。选中的材料在时标线上另有实心节点。

### Secondary

- **原句黄**配深色摘录文字。**提示棕**用于传闻、旧版和待核提示，保留完整状态词。原文上方的浅蓝区列出回放日期和材料作用。旧版及冲突改用浅琥珀底，修正日和后续原件入口紧随状态。

### Tertiary

- **完成绿**标示对价付清、回购完成等状态。**警示红**用于冲突、报错或删除，**观点紫**区分观点和推测。

### Neutral

- **标题墨色**用于问题和材料标题。正文、判断摘要、辅助说明依次减轻，原文保持深色。
- **索引灰**铺满事件库。正文白贯穿时间线和核对栏，浅灰用于悬停或说明区域。分栏线划分阅读区域，行间线分隔同一组内的记录。

**The 原句标记 Rule.** 只有能在摘录中逐字找到的片段才加黄底。找不到时保留原句，不补写高亮内容。

## Typography

内置事件的问题使用 Noto Sans SC Headline，缺字时依次回退到苹方、微软雅黑和无衬线字体。正文使用系统中文无衬线字体。数字启用等宽数字（`tabular-nums`），方便上下对照。

| 用途 | 基准字号与字重 | 用法 |
| --- | --- | --- |
| 事件问题 | 32px，800 | 字距略收，长题自然换行 |
| 当前判断 | 26px，650 | 图标与状态词在同一行 |
| 事件库标题 | 21px，650 | 数量在右侧弱化 |
| 原文摘录 | 19px，500 | 行高 1.74，左侧留出引号位置，短引文均衡换行 |
| 判断摘要 | 16px，400 | 行高 1.75，说明结论覆盖的范围 |
| 材料标题 | 16px，610 | 下接一行可换行的出处信息 |
| 来源信息 | 13px，400 | 细竖线分隔字段 |

表中是基础样式。以宽 1440px、高 960px 的视口为例，问题约 39px，判断 30px，引文 21px。宽 390px 时分别为 25px、22px 和 18px，原文在弹窗里仍有足够的行距。

**The 时间精度 Rule.** 日期和时分分行排。只知道日期的记录保留年份，不补零点。

## Layout

工作区居中，最大宽度 1890px。桌面端各栏独立滚动，正文和原文共用水平内边距。材料行从左到右分为时间、节点、内容三格。图标和文字通常相隔 7px，标题与出处相隔 5px，正文段落之间留出更大的空白。

| 视口宽度 | 阅读区域 | 时间列与节点列 |
| --- | --- | --- |
| 1500px 及以上 | 左栏与右栏随视口变化，正文两侧各留 30px | 69px、31px |
| 1271–1499px | 左栏占 20.5vw，右栏占 33vw，中栏使用剩余空间 | 62px、28px |
| 1101–1270px | 左栏固定 235px，右栏占 32% | 52px、25px |
| 801–1100px | 事件库占 27%，原文按需打开 | 52px、25px |
| 591–800px | 单栏滚动，从“事件库”切换事件 | 52px、25px |
| 590px 及以下 | 截至时间在播放控件上方，对照材料改为上下排列 | 44px、21px |

宽度超过 1100px 且高度不超过 810px 时，压缩标题、工具栏和材料行的上下间距。手机正文两侧各留 17px，宽度不超过 389px 时收至 13px。窄屏保留回放、出处和筛选操作。

## Elevation & Depth

模态窗口使用柔和的下投影（`0 20px 88px #10214c29`），背景覆盖半透明深蓝（`rgb(15 28 56 / 36%)`）。选中节点外圈、输入焦点和原句定位使用贴近内容的色环或短暂下划线。

**The 平面阅读 Rule.** 常驻栏用底色和细线分开，浮起的阴影留给模态窗口。

## Shapes

原句标记、证据等级和证券代码用小圆角（3–5px）。图标按钮、常规按钮和可选行依次为 6px、7px 和 8px。播放键、进度点和时间节点为圆形。桌面弹窗四角为 15px，手机底部弹窗仅上方两角为 17px。

## Components

### 导航与事件库

主导航和材料视图统一用蓝字与底线标出当前栏目。桌面上主导航与中栏正文左侧对齐，切换选项时保持同一字号。事件库每行显示公司与事件、代码与日期、圆点与状态词。星标独立操作，已关注时填充蓝色。

### 二级页面

四页共用返回位置、页面标题与正文左边线。桌面可并排看两个时点或列表与原件。窄屏公告页把预览展开在对应行下方，浏览器返回先收起列表内的预览。关注页区分星标、已读位置和变化数。个人提问必须能看到核对时点与保存时间，缺来源的线索给出补充操作。切页时清掉上一页的提示。

### 按钮与键盘焦点

主按钮蓝底白字，次按钮白底描边，两者基础内边距为上下 8px、左右 17px，最小高度 42px。文字操作悬停时加下划线。图标按钮保留可读名称，播放键悬停时反转前景与背景。常规键盘焦点显示 2px 蓝色外框并向外偏移 3px。主导航和材料视图采用内框。不可用操作减淡并禁用。

### 搜索与线索核对

搜索框由放大镜、输入区和按需出现的清空键组成，聚焦时整框显示蓝色描边。线索输入区下方排示例和文件操作。核对结果把建议归属、引用材料和保存动作分开，确认前仍可调整归属。输入性质随原话列出，核对时点放在事件判断上方。相近历史事件默认折叠。结果区独立滚动，底部先说明仅存本机和归档去向，再放重试与保存。窄屏表单改为单列，主要输入字段放大到 16px。

### 回放与时间线

回放轴用实心点表示已经过的节点，空心蓝圈标出当前时点。最多 15 个节点时可用左右方向键逐点移动，Home 和 End 跳至两端。更多节点改用滑杆。桌面给“回到末条”和时间各留一行。中栏变窄时把时间提到整条回放轴上方。590px 及以下用下拉框显示当前序号与总条数，可按披露时间选择，前后按钮和播放键各为 38px。时间线选中行配浅蓝底、蓝色日期和带白边的实心节点。展开同源材料时保留来源标识。

### 原文核对

手机详情、旧版和非当前依据先列回放日期、版本作用及适用判断。发布方、材料性质和可用的公告编号排在原句前。引文、页码与单位共用浅底，解读紧接引文。短标记少于 7 个字符时整段保留，较长标记换行时每行延续黄底。解读和同源材料下方用两列区分事件或落款、披露、抓取和更新。

按钮变色约 160ms，回放进度过渡 180ms，原句定位在 550ms 内由深黄过渡到浅黄。系统要求减少动态效果时关闭动画和过渡，仍保留最终选中样式。

### 弹窗与说法对照

桌面弹窗上限为 620px，核对线索为 690px，说法对照为 825px。标题和关闭键固定在内容上方，正文独立滚动。每组对照先给出问题，两段材料用相同底色，分别列来源、引文与时间。解释放在下方。手机分享面板保留完整的复制链接与导出核对报告两个按钮。手机底部弹窗最高占 92dvh，操作区留出安全边距。

## Do's and Don'ts

### Do

- **Do** 把状态词放在图标旁。即使忽略颜色，也能读出当前判断。
- **Do** 把材料份数和来源组数并列显示，保留展开同源报道的入口。
- **Do** 核对手机布局时，依次检查问题、判断、查看依据和原文位置能否顺畅读到。

### Don't

- **Don't** 不要把回放截至时间当作当前引文的披露时间。
- **Don't** 不要用高亮标记分析者的概括，也不要把未确认的措辞从原句里删掉。
- **Don't** 不要用涨跌配色解释证据等级，或让本机线索看起来像公开披露。
