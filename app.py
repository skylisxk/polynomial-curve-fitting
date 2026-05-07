"""
多项式曲线拟合后端服务
使用 Flask 提供 REST API 与主页
"""
from flask import Flask, request, jsonify, render_template
import numpy as np

# 创建 Flask 应用
app = Flask(__name__)

# ------------------ 核心拟合函数 ------------------
def polynomial_fit(xs, ys, degree):
    """
    最小二乘多项式拟合
    参数:
        xs: x 坐标列表
        ys: y 坐标列表
        degree: 多项式阶数
    返回:
        系数列表 [a0, a1, ..., an] (升幂排列)
    """
    # 检查数据点数量是否足够
    if len(xs) <= degree:
        raise ValueError("点数量必须大于多项式阶数")

    # 构造范德蒙矩阵 A, 大小为 m × (degree+1)
    # A[i][j] = x_i^j, increasing=True 表示列按升幂排列
    A = np.vander(xs, degree + 1, increasing=True)

    # 使用最小二乘法求解 A * coeffs = ys
    # rcond=None 使用默认机器精度
    coeffs, _, _, _ = np.linalg.lstsq(A, ys, rcond=None)

    # 返回系数列表 (tolist 将 numpy 数组转为 Python 列表，方便 JSON 序列化)
    return coeffs.tolist()

# ------------------ API 端点：计算拟合 ------------------
@app.route('/fit', methods=['POST'])
def fit():
    """
    接收前端发来的点坐标和阶数，返回拟合多项式系数
    请求体 JSON 格式: { "points": [{"x": ..., "y": ...}, ...], "degree": n }
    """
    try:
        data = request.get_json()          # 解析请求的 JSON 数据
        points = data.get('points', [])    # 提取点列表，默认为空
        degree = int(data.get('degree', 1)) # 提取阶数，默认为 1

        # 如果没有点，返回错误信息
        if not points:
            return jsonify({'error': '没有提供数据点'}), 400

        # 从点列表中分离 x 坐标和 y 坐标
        xs = [p['x'] for p in points]
        ys = [p['y'] for p in points]

        # 调用拟合函数计算系数
        coeffs = polynomial_fit(xs, ys, degree)

        # 以 JSON 格式返回系数
        return jsonify({'coefficients': coeffs})

    except Exception as e:
        # 捕获所有异常，将错误信息返回给前端
        return jsonify({'error': str(e)}), 400

# ------------------ 主页 ------------------
@app.route('/')
def index():
    """返回前端页面"""
    # Flask 自动在 templates 文件夹下查找 index.html
    return render_template('index.html')

# ------------------ 启动服务 ------------------
if __name__ == '__main__':
    # debug=True 会在代码修改时自动重启，方便开发
    app.run(debug=True)