(function() {
    // ---------- DOM 元素 ----------
    const canvas = document.getElementById('plotCanvas');
    const ctx = canvas.getContext('2d');
    const degreeInput = document.getElementById('degreeInput');
    const clearBtn = document.getElementById('clearBtn');
    const resetViewBtn = document.getElementById('resetViewBtn');
    const equationDisplay = document.getElementById('equationDisplay');
    const infoText = document.getElementById('infoText');

    // ---------- 全局数据 ----------
    let points = [];                // 数据点世界坐标
    let currentCoeffs = null;      // 拟合系数（升幂）
    let requestId = 0;             // 防止过时响应

    // ---------- 视图状态（新增）----------
    let view = {
        centerX: 0,                // 画布中心对应的世界坐标 X
        centerY: 0,                // 画布中心对应的世界坐标 Y
        scale: 1                   // 缩放比例（像素/世界单位）
    };
    let autoFit = true;            // 是否自动调整视图（用户手动操作后变为 false）

    // 拖拽相关状态
    let isMouseDown = false;
    let dragStartCanvas = { x: 0, y: 0 };
    let dragStartView = { centerX: 0, centerY: 0 };
    let hasDragged = false;
    const DRAG_THRESHOLD = 3;      // 像素，小于此距离视为点击

    // ---------- 画布参数 ----------
    const WIDTH = canvas.width;
    const HEIGHT = canvas.height;
    const MARGIN = 60;
    const plotLeft = MARGIN;
    const plotRight = WIDTH - MARGIN;
    const plotTop = MARGIN;
    const plotBottom = HEIGHT - MARGIN;
    const canvasCenterX = (plotLeft + plotRight) / 2;
    const canvasCenterY = (plotTop + plotBottom) / 2;

    // ==================== 多项式工具（不变）====================
    function polyEval(coeffs, x) {
        let result = 0;
        for (let i = 0; i < coeffs.length; i++) {
            result += coeffs[i] * Math.pow(x, i);
        }
        return result;
    }

    function formatPolynomial(coeffs) {
        const terms = [];
        for (let i = 0; i < coeffs.length; i++) {
            const a = coeffs[i];
            if (Math.abs(a) < 1e-10) continue;
            let term = '';
            if (i === 0) term = a.toFixed(4);
            else if (i === 1) term = (a >= 0 ? '+' : '') + a.toFixed(4) + ' x';
            else term = (a >= 0 ? '+' : '') + a.toFixed(4) + ' x^' + i;
            terms.push(term);
        }
        return terms.length ? terms.join(' ') : '0';
    }

    // ==================== 视图与坐标变换（核心修改）====================

    /**
     * 根据当前 view 计算可视世界范围
     */
    function getVisibleRange() {
        const halfW = (plotRight - plotLeft) / 2 / view.scale;
        const halfH = (plotBottom - plotTop) / 2 / view.scale;
        return {
            xMin: view.centerX - halfW,
            xMax: view.centerX + halfW,
            yMin: view.centerY - halfH,
            yMax: view.centerY + halfH
        };
    }

    /**
     * 获取变换对象（兼容原有接口）
     */
    function getTransform() {
        const range = getVisibleRange();
        return {
            ...range,
            scaleX: view.scale,
            scaleY: view.scale
        };
    }

    // 世界坐标 -> 画布坐标
    function toCanvasX(wx, tr) {
        return canvasCenterX + (wx - view.centerX) * view.scale;
    }
    function toCanvasY(wy, tr) {
        return canvasCenterY - (wy - view.centerY) * view.scale; // Y轴反向
    }

    // 画布坐标 -> 世界坐标
    function toWorldX(cx, tr) {
        return view.centerX + (cx - canvasCenterX) / view.scale;
    }
    function toWorldY(cy, tr) {
        return view.centerY - (cy - canvasCenterY) / view.scale;
    }

    /**
     * 自动调整视图以完整显示所有点（和曲线）
     */
    function autoFitView() {
        if (points.length === 0) {
            view.centerX = 0;
            view.centerY = 0;
            view.scale = 1;
            return;
        }

        // 数据点的范围
        let xMin = Math.min(...points.map(p => p.x));
        let xMax = Math.max(...points.map(p => p.x));
        let yMin = Math.min(...points.map(p => p.y));
        let yMax = Math.max(...points.map(p => p.y));

        // 如果有拟合曲线，采样扩展范围
        if (currentCoeffs) {
            const steps = 100;
            const dx = (xMax - xMin) / steps || 0.1;
            for (let i = 0; i <= steps; i++) {
                const x = xMin + i * dx;
                const y = polyEval(currentCoeffs, x);
                if (isFinite(y)) {
                    if (y < yMin) yMin = y;
                    if (y > yMax) yMax = y;
                }
            }
        }

        // 增加 10% 边距
        const xRange = xMax - xMin || 2;
        const yRange = yMax - yMin || 2;
        xMin -= xRange * 0.1;
        xMax += xRange * 0.1;
        yMin -= yRange * 0.1;
        yMax += yRange * 0.1;

        // 计算中心
        view.centerX = (xMin + xMax) / 2;
        view.centerY = (yMin + yMax) / 2;

        // 计算缩放，使数据范围完全落入绘图区域
        const scaleX = (plotRight - plotLeft) / (xMax - xMin);
        const scaleY = (plotBottom - plotTop) / (yMax - yMin);
        view.scale = Math.min(scaleX, scaleY);
    }

    // ==================== 绘图函数（微调，使用新变换）====================

    function drawGrid(ctx, tr) {
        ctx.save();
        ctx.strokeStyle = '#e0e0e0';
        ctx.lineWidth = 0.5;
        ctx.fillStyle = '#555';
        ctx.font = '11px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';

        function niceStep(range, maxTicks = 10) {
            const rough = range / maxTicks;
            const exp = Math.floor(Math.log10(rough));
            const frac = rough / Math.pow(10, exp);
            let nice = 1;
            if (frac <= 1.5) nice = 1;
            else if (frac <= 3) nice = 2;
            else if (frac <= 7) nice = 5;
            else nice = 10;
            return nice * Math.pow(10, exp);
        }

        const xStep = niceStep(tr.xMax - tr.xMin);
        const yStep = niceStep(tr.yMax - tr.yMin);
        const xStart = Math.ceil(tr.xMin / xStep) * xStep;
        const yStart = Math.ceil(tr.yMin / yStep) * yStep;

        // 垂直网格线
        for (let x = xStart; x <= tr.xMax; x += xStep) {
            const cx = toCanvasX(x, tr);
            ctx.beginPath();
            ctx.moveTo(cx, plotTop);
            ctx.lineTo(cx, plotBottom);
            ctx.stroke();
            ctx.fillText(x.toFixed(4).replace(/\.?0+$/, ''), cx, plotBottom + 5);
        }

        // 水平网格线
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        for (let y = yStart; y <= tr.yMax; y += yStep) {
            const cy = toCanvasY(y, tr);
            ctx.beginPath();
            ctx.moveTo(plotLeft, cy);
            ctx.lineTo(plotRight, cy);
            ctx.stroke();
            ctx.fillText(y.toFixed(4).replace(/\.?0+$/, ''), plotLeft - 8, cy);
        }

        // 坐标轴
        ctx.strokeStyle = '#000';
        ctx.lineWidth = 1.5;
        const axisX = toCanvasX(0, tr);
        if (axisX >= plotLeft && axisX <= plotRight) {
            ctx.beginPath();
            ctx.moveTo(axisX, plotTop);
            ctx.lineTo(axisX, plotBottom);
            ctx.stroke();
        }
        const axisY = toCanvasY(0, tr);
        if (axisY >= plotTop && axisY <= plotBottom) {
            ctx.beginPath();
            ctx.moveTo(plotLeft, axisY);
            ctx.lineTo(plotRight, axisY);
            ctx.stroke();
        }
        ctx.restore();
    }

    function drawPoints(ctx, pts, tr) {
        ctx.fillStyle = '#e74c3c';
        for (const p of pts) {
            ctx.beginPath();
            ctx.arc(toCanvasX(p.x, tr), toCanvasY(p.y, tr), 5, 0, 2 * Math.PI);
            ctx.fill();
        }
    }

    function drawCurve(ctx, coeffs, tr) {
        if (!coeffs || coeffs.length === 0) return;
        ctx.strokeStyle = '#2980b9';
        ctx.lineWidth = 2;
        ctx.beginPath();
        const steps = 500;
        const dx = (tr.xMax - tr.xMin) / steps;
        let first = true;
        for (let i = 0; i <= steps; i++) {
            const wx = tr.xMin + i * dx;
            const wy = polyEval(coeffs, wx);
            if (!isFinite(wy)) continue;
            const cx = toCanvasX(wx, tr), cy = toCanvasY(wy, tr);
            if (first) { ctx.moveTo(cx, cy); first = false; }
            else ctx.lineTo(cx, cy);
        }
        ctx.stroke();
    }

    // ==================== 后端请求（不变）====================
    async function fetchFit() {
        const degree = parseInt(degreeInput.value, 10);
        if (isNaN(degree) || degree < 0 || points.length <= degree) {
            currentCoeffs = null;
            render();
            return;
        }
        const thisReq = ++requestId;
        equationDisplay.textContent = '计算中...';
        try {
            const resp = await fetch('/fit', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ points, degree })
            });
            const data = await resp.json();
            if (thisReq !== requestId) return;
            if (data.error) {
                equationDisplay.textContent = '错误: ' + data.error;
                currentCoeffs = null;
            } else {
                currentCoeffs = data.coefficients;
            }
        } catch (err) {
            if (thisReq !== requestId) return;
            equationDisplay.textContent = '请求失败: ' + err.message;
            currentCoeffs = null;
        }
        // 如果此时是自动拟合模式，且用户没有手动操作，保持自适应
        if (autoFit) autoFitView();
        render();
    }

    // ==================== 主渲染 ====================
    function render() {
        ctx.clearRect(0, 0, WIDTH, HEIGHT);
        // 如果处于自动适配模式（例如刚启动或点了重置），更新视图
        if (autoFit) autoFitView();
        const tr = getTransform();

        drawGrid(ctx, tr);
        if (currentCoeffs) drawCurve(ctx, currentCoeffs, tr);
        drawPoints(ctx, points, tr);

        // 方程显示
        if (currentCoeffs) {
            equationDisplay.textContent = 'y = ' + formatPolynomial(currentCoeffs);
        } else if (points.length === 0) {
            equationDisplay.textContent = '点击画布添加点';
        } else {
            const deg = parseInt(degreeInput.value, 10);
            if (points.length <= deg) {
                equationDisplay.textContent = `点数量 (${points.length}) 必须大于阶数 (${deg})`;
            } else {
                equationDisplay.textContent = '计算中...';
            }
        }
        // 底部提示
        infoText.textContent = `点: ${points.length} | 左键拖拽平移 | 滚轮缩放 | 右键删除点 | 阶数: ${degreeInput.value}`;
    }

    // ==================== 交互事件 ====================

    // 鼠标按下
    canvas.addEventListener('mousedown', function(e) {
        e.preventDefault();  // 阻止拖拽时选中文本或图片

        const rect = canvas.getBoundingClientRect();
        const scaleX = canvas.width / rect.width;
        const scaleY = canvas.height / rect.height;
        const cx = (e.clientX - rect.left) * scaleX;
        const cy = (e.clientY - rect.top) * scaleY;

        if (e.button === 2) {   // 右键删除
            const tr = getTransform();
            const wx = toWorldX(cx, tr);
            const wy = toWorldY(cy, tr);
            if (points.length === 0) return;
            let minIdx = 0, minDist = Infinity;
            points.forEach((p, i) => {
                const d = Math.hypot(p.x - wx, p.y - wy);
                if (d < minDist) { minDist = d; minIdx = i; }
            });
            const threshold = 15 / Math.min(tr.scaleX, tr.scaleY);
            if (minDist < threshold) {
                points.splice(minIdx, 1);
                fetchFit(); // 内部会根据 autoFit 决定是否重新适配视图
            }
            return;
        }

        // 左键：准备拖拽或点击
        if (e.button === 0) {
            isMouseDown = true;
            hasDragged = false;
            dragStartCanvas = { x: cx, y: cy };
            dragStartView = {
                centerX: view.centerX,
                centerY: view.centerY
            };
        }
    });

    // 鼠标移动
    canvas.addEventListener('mousemove', function(e) {
        if (!isMouseDown) return;

        const rect = canvas.getBoundingClientRect();
        const scaleX = canvas.width / rect.width;
        const scaleY = canvas.height / rect.height;
        const cx = (e.clientX - rect.left) * scaleX;
        const cy = (e.clientY - rect.top) * scaleY;

        const dx = cx - dragStartCanvas.x;
        const dy = cy - dragStartCanvas.y;

        if (!hasDragged && (Math.abs(dx) > DRAG_THRESHOLD || Math.abs(dy) > DRAG_THRESHOLD)) {
            hasDragged = true;
            canvas.style.cursor = 'grabbing';
        }

        if (hasDragged) {
            // 平移：将画布位移转换为世界坐标位移
            const worldDx = dx / view.scale;
            const worldDy = -dy / view.scale; // Y轴注意反向
            view.centerX = dragStartView.centerX - worldDx;
            view.centerY = dragStartView.centerY - worldDy;
            autoFit = false;   // 手动操作后关闭自动适配
            render();
        }
    });

    // 鼠标松开
    canvas.addEventListener('mouseup', function(e) {
        if (!isMouseDown) return;

        if (!hasDragged && e.button === 0) {
            // 未发生拖拽，视为点击添加点
            const rect = canvas.getBoundingClientRect();
            const scaleX = canvas.width / rect.width;
            const scaleY = canvas.height / rect.height;
            const cx = (e.clientX - rect.left) * scaleX;
            const cy = (e.clientY - rect.top) * scaleY;
            const tr = getTransform();
            const wx = toWorldX(cx, tr);
            const wy = toWorldY(cy, tr);
            points.push({ x: wx, y: wy });
            fetchFit();  // fetchFit 内部会判断 autoFit，若 autoFit 为 false 则不会重新适配视图
        }

        // 重置拖拽状态
        isMouseDown = false;
        hasDragged = false;
        canvas.style.cursor = 'crosshair';
    });

    // 鼠标离开画布时，如果仍在拖拽中，终止拖拽
    canvas.addEventListener('mouseleave', function() {
        isMouseDown = false;
        hasDragged = false;
        canvas.style.cursor = 'crosshair';
    });

    // 右键菜单禁用
    canvas.addEventListener('contextmenu', e => e.preventDefault());

    // 滚轮缩放
    canvas.addEventListener('wheel', function(e) {
        e.preventDefault();

        const rect = canvas.getBoundingClientRect();
        const scaleX = canvas.width / rect.width;
        const scaleY = canvas.height / rect.height;
        const cx = (e.clientX - rect.left) * scaleX;
        const cy = (e.clientY - rect.top) * scaleY;

        // 缩放前，鼠标指向的世界坐标
        const worldX = view.centerX + (cx - canvasCenterX) / view.scale;
        const worldY = view.centerY - (cy - canvasCenterY) / view.scale;

        // 缩放因子：向上滚动放大，向下缩小
        const factor = e.deltaY < 0 ? 1.1 : 0.9;
        const newScale = view.scale * factor;

        // 限制缩放范围（防止过大或过小）
        if (newScale < 0.01 || newScale > 1000) return;

        // 调整中心，使鼠标处世界坐标保持不变
        view.centerX = worldX - (cx - canvasCenterX) / newScale;
        view.centerY = worldY + (cy - canvasCenterY) / newScale;
        view.scale = newScale;

        autoFit = false;
        render();
    }, { passive: false });  // 必须禁用 passive 才能 preventDefault

    // 重置视图按钮
    resetViewBtn.addEventListener('click', function() {
        autoFit = true;
        render();  // render 内检测到 autoFit 会调用 autoFitView()
    });

    // 清除所有点
    clearBtn.addEventListener('click', function() {
        points = [];
        currentCoeffs = null;
        autoFit = true;   // 清除后重置视图
        render();
    });

    // 阶数输入改变
    degreeInput.addEventListener('input', function() {
        fetchFit(); // 内部保持当前视图（除非 autoFit 为真）
    });

    // 初始渲染
    autoFitView();
    render();
})();