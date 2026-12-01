# Blender 纸片光影小样

2026-11-30。输出目录：`previews/blender-paper-swatches/`（工作区根目录下）。

- `paper-swatches.blend`：Blender 4.5.9 LTS 制作的可编辑场景，七张独立网格、七套独立节点材质。
- `paper-swatches-left.png` / `paper-swatches-right.png`：统一纸白，在相反斜侧光下比较。
- `paper-swatches-original-colour.png`：采用素材原底色。
- `paper-swatches-closeup.png`：水彩纸与棉纸的近景。

打开场景后按小键盘0进入总览相机，F12渲染。时间轴帧1/2/3分别是左光白纸、右光白纸、左光原底色。还保留了第二台近景相机。选择“纸材控制”物体，在自定义属性调 `normal_strength`（默认0.6，演示设定）。`source_colour` 为原底色混合比例，已在帧1/2/3分别设为0/0/1。

七种材质按次序为：揉皱白纸、白色纹理纸、灰色再生纸、本色和纸、水彩纸、手工棉纸、桑皮纸。素材地址、SHA-256、制作方式及CC0材质许可说明保存在场景文本块“纸材来源清单”，各材质也有来源自定义属性。21张图像和中文字体均已打包，不依赖下载目录。

纸片几何尺寸90×125毫米，厚0.22毫米，统一轻微翘边；法线改变表面受光，几何决定薄边与投影。法线和粗糙度按Non-Color读入，底色按sRGB读入；粗糙度范围映射至0.70—0.95。照明使用能量一致的平行斜侧光，配少量环境填光。Cycles用OptiX在RTX 3070上渲染。

纸厚、翘曲、纹理覆盖范围及法线强度均为展示设定，没有经过实物测量。没有把未经标定的高度图当作真实几何位移。灰色再生纸与本色和纸的法线完全相同，因此白纸模式的纹理应相同；原底色模式可查看两者原有颜色。原底色可能带素材中已有的固定明暗。

生成脚本：`prototype/scripts/build-paper-swatches-blender.py`。本次便携版路径：`.tools/blender/blender-4.5.9-windows-x64/blender.exe`。在工作区根目录用PowerShell运行：

```powershell
& '.tools/blender/blender-4.5.9-windows-x64/blender.exe' --background --python prototype/scripts/build-paper-swatches-blender.py
```

加 `-- --draft` 可仅输出低分辨率左光预览。运行会重建小样场景，修改了.blend后应另存文件以保留手动调整。

## 三种纹理增强版

用户要求白色纹理纸、灰色再生纸、本色和纸效果加重，并放大纹理。运行同一脚本，加 `-- --boost-selected`，输出到独立目录 `previews/blender-paper-swatches-boosted/`，原版保留。

这三种法线强度从0.6提高至1.8（3倍），纹理尺寸放大4倍（UV以原取样区域中心缩至1/4）；其余四种材质、光照、总览相机、纸片几何和纸白设定均沿用原版。灰色再生纸与本色和纸仍共用同一来源法线，白纸模式下相同是预期结果。增强版近景相机改看白色纹理纸和灰色再生纸。增强后的厚度仍是0.22毫米，未将法线当成几何位移。
