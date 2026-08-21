# Entangled Particle Sphere

一个使用 Three.js + GLSL 实现的可嵌入网页尘埃粒子场组件。

## 运行

需要通过本地 HTTP 服务打开，不能直接双击 `index.html`，因为页面通过 CDN 加载 Three.js ES Module：

```bash
cd "/Users/apple/Documents/小玩意儿/entangled-particle-sphere"
python3 -m http.server 4173
```

然后访问 <http://localhost:4173>。

## 互动

- 移动鼠标：局部排斥与旋涡扰动
- 按住并拖拽：增强力场
- 点击：触发一次脉冲
- 页面中间：单团尘埃粒子场，约 360 个粒子、历史残像和少量连续轨迹线
- 按 `Space`：恢复粒子球和默认参数

调参会自动保存在当前浏览器；点击 `RESET` 或按 `Space` 会清除保存的参数。

## 参数入口

组件可以独立嵌入网页：

```html
<div class="entangled-field" data-theme="dark"></div>
<script type="module">
  import { createEntangledField } from "./main.js";
  createEntangledField(document.querySelector(".entangled-field"), {
    particleCount: 360,
    trailLength: 40,
    flowSpeed: 0.38,
    pointerStrength: 0.7,
    trailOpacity: 0.56,
    transparent: true,
  });
</script>
```

可调整参数：

- `particleCount`：粒子数量，默认 360
- `trailLength`：历史尘埃采样周期参数，默认 40
- `flowSpeed`：流场速度
- `pointerStrength`：鼠标力场强度
- `trailOpacity`：历史残像和连续轨迹线的透明度
- `transparent`：是否使用透明 Canvas

当前版本是桌面网页的单团线场视觉复刻，不包含原作的跨链配对、钱包连接或双窗口同步逻辑。
