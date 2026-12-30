# MeshShift · 3MF 转 GLB

在浏览器里将 3MF 打印模型转换成 GLB 2.0，支持多色模型、内嵌贴图、零件拆分和批量导出。单个 HTML 可离线运行，无需安装依赖，模型始终在本机处理。

**[下载离线版](https://github.com/CaoShenZhou/3mf-to-glb/raw/refs/heads/main/dist/index.html)** · [查看源码](src) · [MIT 许可证](LICENSE)

## 使用

1. 用新版 Chrome 或 Edge 打开下载的 HTML。点击「试用示例」可直接转换内置的多色机器人。
2. 将一个或多个 .3mf 文件直接拖入页面，无需解压。也可以点击「导入文件夹」递归查找模型。
3. 选择导出方式和配色选项，点击「开始转换」。单个源文件可以修改输出名称。
4. 在右侧预览结果。左键旋转，右键平移，滚轮缩放，双击复位。工具栏提供自动旋转、线框、复位与全屏。
5. 点击「下载 GLB」。多个结果可在导出列表中切换预览、分别下载或打包下载 ZIP。如果个别文件失败，ZIP 只包含成功的结果。

| 模式 | 输出 |
| --- | --- |
| 合并为 GLB | 每个 3MF 生成一个 GLB，每个网格实例保留独立节点 |
| 按零件拆分 | 每个网格实例生成一个 GLB，以源文件名、序号和零件名命名 |

拆分时会保留原装配位置。将各零件按相同原点导入即可重新组装。已合为同一网格的多个连通区域不会自动拆开。

## 支持范围

- 读取 ZIP 存储和 DEFLATE 压缩的 3MF，支持常见的构建列表、组件嵌套、跨文件组件引用和镜像变换。转换时将变换写入顶点，按三角面生成平面法线。支持微米、毫米、厘米、米、英寸和英尺，输出单位为米，坐标从 Z 轴向上转为 Y 轴向上。
- 支持基础材质的显示颜色、颜色组的逐面及顶点颜色、透明度、二维贴图组和包内 PNG/JPEG。关闭「保留颜色与贴图」可导出统一灰色模型。
- 部分 Bambu Studio 工程可读取耗材色表、对象与零件的耗材编号、整面涂色。三角面内部的细分涂色会提示并回退到整面或零件颜色。复合材质、厂商自定义效果及外部贴图可能丢失。
- 仅导出构建列表中的静态三角网格。多盘项目会按原布局一起导出。暂不执行负零件布尔运算，不还原切片器修改器、打印参数、支撑策略和 G-code。仅含切片的文件无法转换。
- 预览需要 WebGL 2。单文件大小和读取资源解压总量各限 384 MiB，每个模型最多 300 万面、5000 个网格实例，批次输出上限 512 MiB。可处理规模还取决于浏览器可用内存。大型项目建议分批转换。

## 开发与测试

使用 Node.js 22，在项目根目录运行以下命令。无需 npm install。

```sh
node build.cjs
node --test test/smoke.cjs
```

构建产物为 [dist/index.html](dist/index.html)。测试直接读取构建产物里的转换代码，覆盖多零件往返、压缩和校验、单位和坐标、颜色与 UV、异常资源等情况。

| 文件 | 职责 |
| --- | --- |
| src/archive.js、src/inflate.js | ZIP 目录、解压、CRC 校验和 XML 事件读取 |
| src/model.js | 解析 3MF 对象与材质，展开组件和构建实例 |
| src/convert.js、src/pack.js | 生成网格、材质、GLB 与 ZIP |
| src/worker.js、src/files.js、src/ui.js | 后台转换、文件导入与结果下载 |
| src/glb.js、src/render.js、src/preview.js | GLB 回读与 WebGL 预览 |
| src/demo.js | 以代码生成内置机器人 3MF 示例 |

格式参考 [3MF 规范](https://3mf.io/spec/) 和 [glTF 2.0](https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html)。沿用 [YDD-to-GLB](https://github.com/CaoShenZhou/ydd-to-glb) 与 [GLB Viewer](https://github.com/CaoShenZhou/glb-viewer) 的界面、打包和预览代码。仓库不包含用户模型。
