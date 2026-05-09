# 多项式曲线拟合可视化工具

基于 Flask 和 Canvas 的交互式最小二乘多项式拟合工具。

## 功能特点

-  **点击画布添加点**，右键删除点
-  实时调整多项式阶数，**自动调用后端计算**并显示拟合曲线
-  带有刻度、轴线和网格的**坐标系统**
-  显示拟合多项式方程
-  前后端分离架构，**前端纯静态**，计算由 Python 完成

## 环境要求

- Python 3.6+
- Flask
- NumPy

## 文件结构
.
├── app.py                # *Flask 后端，提供 API /fit 和主页 /*
├── templates/
│   └── index.html        # *前端 HTML 骨架*
├── static/
│   ├── style.css         # *页面样式*
│   └── script.js         # *前端绘图与交互逻辑*
└── README.md             # *本文件*

## 使用说明

- 在页面顶部输入多项式阶数 n（默认为 3）
- 在黑色画布内左键点击添加数据点，曲线实时更新
- 在某个点附近右键点击可删除该点
- 修改阶数后，曲线会自动重新拟合
- 拟合多项式方程显示在画布下方
- 点击“清除所有点”按钮重置

## 技术原理

- 前端：**HTML5 Canvas 绘制坐标系，使用 fetch 请求后端 API**

-后端：**Flask 接收点坐标和阶数，构造范德蒙矩阵，调用 numpy.linalg.lstsq 进行最小二乘求解**

坐标自适应：前端根据数据点和曲线范围自动调整显示区域

## github 

- *https://github.com/skylisxk/polynomial-curve-fitting/tree/main/static*