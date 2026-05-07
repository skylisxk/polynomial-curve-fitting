/**
 * 多项式曲线拟合 - 前端交互与绘图
 * 使用 Canvas API，通过 fetch 请求后端计算拟合系数
 */

(function() {
    // ---------- 获取 DOM 元素 ----------
    const canvas = document.getElementById('plotCanvas');      // 画布
    const ctx = canvas.getContext('2d');                       // 2D 绘图上下文
    const degreeInput = document.getElementById('degreeInput');// 阶数输入框
    const clearBtn = document.getElementById('clearBtn');      // 清除按钮
    const equationDisplay = document.getElementById('equationDisplay'); // 方程显示
    const infoText = document.getElementById('infoText');      // 提示信息

    // ---------- 全局状态变量 ----------
    let points = [];            // 存储用户添加的点 [{x, y}, ...]
    let currentCoeffs = null;   // 当前拟合系数数组（升幂）
    let requestId = 0;          // 请求 ID，防止过时的响应覆盖最新结果

    // 画布尺寸和绘图区域边距
    const WIDTH = canvas.width;
    const HEIGHT = canvas.height;
    const MARGIN = 60;                     // 四周边距（留给坐标轴和刻度）
    const plotLeft = MARGIN;
    const plotRight = WIDTH - MARGIN;
    const plotTop = MARGIN;
    const plotBottom = HEIGHT - MARGIN;

    // ================== 多项式工具函数 ==================

    /**
     * 根据系数计算多项式在 x 处的值
     * coeffs: 升幂系数 [a0, a1, a2, ...]
     */
    function polyEval(coeffs, x) {
        let result = 0;
        for (let i = 0; i < coeffs.length; i++) {
            result += coeffs[i] * Math.pow(x, i);
        }
        return result;
    }

    /**
     * 将系数格式化为可读的多项式字符串
     * 例如: "1.0000 + 2.5000 x - 0.3000 x^2"
     */
    function formatPolynomial(coeffs) {
        const terms = [];
        for (let i = 0; i < coeffs.length; i++) {
            const a = coeffs[i];
            // 忽略接近 0 的系数
            if (Math.abs(a) < 1e-10) continue;

            let term = '';
            if (i === 0) {
                term = a.toFixed(4);                // 常数项
            } else if (i === 1) {
                term = (a >= 0 ? '+' : '') + a.toFixed(4) + ' x';  // 一次项
            } else {
                term = (a >= 0 ? '+' : '') + a.toFixed(4) + ' x^' + i; // 高次项
            }
            terms.push(term);
        }
        return terms.length ? terms.join(' ') : '0';
    }

    // ================== 坐标变换 ==================

    /**
     * 根据数据点和拟合曲线动态计算世界坐标系的范围和缩放比例
     * 返回 { xMin, xMax, yMin, yMax, scaleX, scaleY }
     */
    function getTransform(points, coeffs) {
        // 默认范围
        let xMin = -5, xMax = 5, yMin = -5, yMax = 5;

        if (points.length > 0) {
            const xs = points.map(p => p.x);
            const ys = points.map(p => p.y);
            xMin = Math.min(...xs);
            xMax = Math.max(...xs);
            yMin = Math.min(...ys);
            yMax = Math.max(...ys);

            // 如果有拟合曲线，采样曲线点，扩展 y 范围以显示完整曲线
            if (coeffs && coeffs.length > 0) {
                const samples = 200;
                const dx = (xMax - xMin) / samples;
                let cMin = Infinity, cMax = -Infinity;
                for (let i = 0; i <= samples; i++) {
                    const x = xMin + i * dx;
                    const y = polyEval(coeffs, x);
                    if (isFinite(y)) {
                        cMin = Math.min(cMin, y);
                        cMax = Math.max(cMax, y);
                    }
                }
                if (isFinite(cMin)) {
                    yMin = Math.min(yMin, cMin);
                    yMax = Math.max(yMax, cMax);
                }
            }

            // 扩展 10% 的边距，让图形不贴边
            const xRange = xMax - xMin || 2;
            const yRange = yMax - yMin || 2;
            xMin -= xRange * 0.1;
            xMax += xRange * 0.1;
            yMin -= yRange * 0.1;
            yMax += yRange * 0.1;
        }

        // 计算从世界坐标到画布坐标的缩放比例
        const scaleX = (plotRight - plotLeft) / (xMax - xMin);
        const scaleY = (plotBottom - plotTop) / (yMax - yMin);

        return { xMin, xMax, yMin, yMax, scaleX, scaleY };
    }

    // 世界坐标 -> 画布 x 坐标
    function toCanvasX(wx, tr) {
        return plotLeft + (wx - tr.xMin) * tr.scaleX;
    }

    // 世界坐标 -> 画布 y 坐标（注意 y 轴反向）
    function toCanvasY(wy, tr) {
        return plotBottom - (wy - tr.yMin) * tr.scaleY;
    }

    // 画布 x 坐标 -> 世界 x 坐标
    function toWorldX(cx, tr) {
        return tr.xMin + (cx - plotLeft) / tr.scaleX;
    }

    // 画布 y 坐标 -> 世界 y 坐标
    function toWorldY(cy, tr) {
        return tr.yMin + (plotBottom - cy) / tr.scaleY;
    }

    // ================== 绘图函数 ==================

    /**
     * 绘制网格、刻度线和坐标轴
     */
    function drawGrid(ctx, tr) {
        ctx.save();
        ctx.strokeStyle = '#e0e0e0';
        ctx.lineWidth = 0.5;
        ctx.fillStyle = '#555';
        ctx.font = '11px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';

        /**
         * 计算“美观”的刻度步长
         * 例如范围 0~10 时步长选 1、2 或 5
         */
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
        const xStart = Math.ceil(tr.xMin / xStep) * xStep; // 起始刻度值（向上取整）
        const yStart = Math.ceil(tr.yMin / yStep) * yStep;

        // 绘制垂直网格线（对应 x 刻度）
        for (let x = xStart; x <= tr.xMax; x += xStep) {
            const cx = toCanvasX(x, tr);
            ctx.beginPath();
            ctx.moveTo(cx, plotTop);
            ctx.lineTo(cx, plotBottom);
            ctx.stroke();
            // 显示 x 刻度标签（去掉多余的小数末尾零）
            ctx.fillText(x.toFixed(4).replace(/\.?0+$/, ''), cx, plotBottom + 5);
        }

        // 绘制水平网格线（对应 y 刻度）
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

        // 绘制坐标轴（x=0 和 y=0），颜色加黑加粗
        ctx.strokeStyle = '#000';
        ctx.lineWidth = 1.5;

        // Y 轴（x=0）
        const axisX = toCanvasX(0, tr);
        if (axisX >= plotLeft && axisX <= plotRight) {
            ctx.beginPath();
            ctx.moveTo(axisX, plotTop);
            ctx.lineTo(axisX, plotBottom);
            ctx.stroke();
        }

        // X 轴（y=0）
        const axisY = toCanvasY(0, tr);
        if (axisY >= plotTop && axisY <= plotBottom) {
            ctx.beginPath();
            ctx.moveTo(plotLeft, axisY);
            ctx.lineTo(plotRight, axisY);
            ctx.stroke();
        }

        ctx.restore();
    }

    /**
     * 绘制数据点（红色实心圆）
     */
    function drawPoints(ctx, pts, tr) {
        ctx.fillStyle = '#e74c3c';
        for (const p of pts) {
            ctx.beginPath();
            // 绘制半径为 5px 的圆
            ctx.arc(toCanvasX(p.x, tr), toCanvasY(p.y, tr), 5, 0, 2 * Math.PI);
            ctx.fill();
        }
    }

    /**
     * 绘制拟合曲线（蓝色折线段，采样点足够多时即为平滑曲线）
     */
    function drawCurve(ctx, coeffs, tr) {
        if (!coeffs || coeffs.length === 0) return;
        ctx.strokeStyle = '#2980b9';
        ctx.lineWidth = 2;
        ctx.beginPath();

        const steps = 500; // 采样点数，越大曲线越平滑
        const dx = (tr.xMax - tr.xMin) / steps;
        let first = true;
        for (let i = 0; i <= steps; i++) {
            const wx = tr.xMin + i * dx;
            const wy = polyEval(coeffs, wx);
            // 跳过无效值（如无穷大）
            if (!isFinite(wy)) continue;
            const cx = toCanvasX(wx, tr);
            const cy = toCanvasY(wy, tr);
            if (first) {
                ctx.moveTo(cx, cy);    // 第一个点移动到起点
                first = false;
            } else {
                ctx.lineTo(cx, cy);    // 后续点连线
            }
        }
        ctx.stroke();
    }

    // ================== 与后端通信 ==================

    /**
     * 向后端发送拟合请求，获取系数并更新图表
     */
    async function fetchFit() {
        const degree = parseInt(degreeInput.value, 10);
        // 如果输入无效或点不足，清除系数并重新渲染
        if (isNaN(degree) || degree < 0 || points.length <= degree) {
            currentCoeffs = null;
            render();
            return;
        }

        // 生成一个新的请求 ID，用于忽略过时的响应
        const thisReq = ++requestId;
        equationDisplay.textContent = '计算中...'; // 提示等待

        try {
            const resp = await fetch('/fit', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ points, degree })
            });

            const data = await resp.json();

            // 如果在这段时间内又发起了新请求，则忽略本次结果
            if (thisReq !== requestId) return;

            if (data.error) {
                equationDisplay.textContent = '错误: ' + data.error;
                currentCoeffs = null;
            } else {
                currentCoeffs = data.coefficients;
            }
        } catch (err) {
            // 同样忽略过时的错误
            if (thisReq !== requestId) return;
            equationDisplay.textContent = '请求失败: ' + err.message;
            currentCoeffs = null;
        }

        // 无论成功或失败，都重新渲染界面
        render();
    }

    /**
     * 重新绘制整个画面
     */
    function render() {
        // 清空画布
        ctx.clearRect(0, 0, WIDTH, HEIGHT);

        // 根据最新数据计算坐标变换
        const tr = getTransform(points, currentCoeffs);

        // 先画网格（最底层），再画曲线，最后画数据点（最上层）
        drawGrid(ctx, tr);
        if (currentCoeffs) {
            drawCurve(ctx, currentCoeffs, tr);
        }
        drawPoints(ctx, points, tr);

        // 更新方程显示
        if (currentCoeffs) {
            equationDisplay.textContent = 'y = ' + formatPolynomial(currentCoeffs);
        } else if (points.length === 0) {
            equationDisplay.textContent = '点击画布添加点';
        } else {
            const deg = parseInt(degreeInput.value, 10);
            if (points.length <= deg) {
                equationDisplay.textContent =
                    `点数量 (${points.length}) 必须大于阶数 (${deg})`;
            } else {
                equationDisplay.textContent = '计算中...';
            }
        }

        // 更新底部提示信息
        infoText.textContent =
            `已添加 ${points.length} 个点 | 点击添加 | 右键附近可删除 | 阶数: ${degreeInput.value}`;
    }

    // ================== 用户交互监听 ==================

    /**
     * 画布鼠标事件处理
     * 左键：添加点
     * 右键（button === 2）：删除最近点
     */
    canvas.addEventListener('mousedown', function(e) {
        // 获取画布在页面中的实际位置和缩放（处理高分屏）
        const rect = canvas.getBoundingClientRect();
        const scaleX = canvas.width / rect.width;
        const scaleY = canvas.height / rect.height;
        const cx = (e.clientX - rect.left) * scaleX;
        const cy = (e.clientY - rect.top) * scaleY;

        // 转换为世界坐标（使用当前变换）
        const tr = getTransform(points, currentCoeffs);
        const wx = toWorldX(cx, tr);
        const wy = toWorldY(cy, tr);

        if (e.button === 2) {   // 右键
            e.preventDefault();  // 阻止默认上下文菜单
            if (!points.length) return;

            // 寻找距离鼠标位置最近的点的索引
            let minIdx = 0, minDist = Infinity;
            points.forEach((p, i) => {
                const d = Math.hypot(p.x - wx, p.y - wy);
                if (d < minDist) { minDist = d; minIdx = i; }
            });

            // 设置删除阈值（世界坐标距离），大约对应 15 像素
            const threshold = 15 / Math.min(tr.scaleX, tr.scaleY);
            if (minDist < threshold) {
                points.splice(minIdx, 1);  // 删除该点
                fetchFit();                // 重新请求拟合
            }
        } else {               // 左键添加点
            points.push({ x: wx, y: wy });
            fetchFit();        // 添加后重新拟合
        }
    });

    // 阻止画布上弹出右键菜单
    canvas.addEventListener('contextmenu', e => e.preventDefault());

    // 清除所有点按钮
    clearBtn.addEventListener('click', () => {
        points = [];
        fetchFit();  // 重新请求（会因点数不足而显示提示）
    });

    // 阶数输入框内容改变时，重新拟合
    degreeInput.addEventListener('input', fetchFit);

    // 首次加载时进行一次空渲染
    render();
})();