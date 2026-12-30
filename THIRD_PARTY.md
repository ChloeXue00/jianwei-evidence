# 第三方资源和复核入口

| 资源 | 上游与说明 | 随附声明 |
|---|---|---|
| BGE-small-zh-v1.5 | [BAAI 中文语义模型](https://huggingface.co/BAAI/bge-small-zh-v1.5) 和 [Xenova 的 ONNX 量化权重](https://huggingface.co/Xenova/bge-small-zh-v1.5/blob/main/onnx/model_quantized.onnx)，经 [ModelScope](https://www.modelscope.cn/models/Xenova/bge-small-zh-v1.5) 取得。权重与词表保留原始字节，语料向量另行离线计算 | [MIT](public/model/LICENSE.txt) |
| ONNX Runtime Web | [Microsoft 1.22.0](https://github.com/microsoft/onnxruntime/tree/v1.22.0)，仅使用单线程 WASM 路径 | [MIT](public/licenses/onnx-license.txt) 和 [第三方声明](public/licenses/onnx-ThirdPartyNotices.txt) |
| Noto Sans SC | [Google Fonts](https://fonts.google.com/noto/specimen/Noto+Sans+SC) 提供的 ExtraBold 800 简体标题子集，47 个映射字形。网站不请求外部字体 | [SIL OFL 1.1](public/fonts/OFL.txt) |
| React、React DOM、Scheduler | [React](https://github.com/facebook/react) | [React](public/licenses/react.txt)、[DOM](public/licenses/react-dom.txt)、[Scheduler](public/licenses/scheduler.txt) |
| Lucide React | [Lucide](https://lucide.dev/) 界面图标 | [许可](public/licenses/lucide-react.txt) |
| fflate | [fflate 0.8.2](https://github.com/101arrowz/fflate) 读取用户选定的 XLSX 表格中的代码列 | [MIT](public/licenses/fflate.txt) |
| PDF.js | [Mozilla PDF.js](https://github.com/mozilla/pdf.js) 的 PDF 文字提取及字符映射 | [Apache 2.0](public/licenses/pdfjs-dist.txt)、[Adobe CMaps](public/licenses/adobe-cmaps.txt) |

模型文件约 24.0 MB。权重 SHA-256 为 `15b717c382bcb518ba457b93ea6850ede7f4f1cd8937454aa06972366cd19bcc`。其余摘要见 [编码器](src/core/encoder.ts)。软件版本由 [锁文件](package-lock.json) 固定。

[证据索引](docs/SOURCES.md) 指回各发布者。仅展示核对所需的短句或数字，分析和分组由本项目整理。档案中的媒体观点、推测和未证传言不代表公司披露。检索用的例句、路由问题及测试输入均为构造语料，未作为事实写入档案。
