# 地铁抽签 ChooseMetro

随机抽一个巴黎地铁站，抽到哪去哪。到了站点附近用手机定位点亮，成就页记下抽中和点亮的日期。抽过的站不会再抽到。

- 范围：巴黎地铁全部在运营的线路（1–14 号线、3bis、7bis），含巴黎市外的站，共 321 站。换乘站算一个站。
- 规则：一次只有一个待去的站；点亮之后才能抽下一站。
- 点亮：手机离这一站任意一条线的站点位置 200 米以内（`app.js` 里的 `RADIUS_M`）。在地下定位不准，到地面上点。
- 记录存在浏览器本地（localStorage）。iPhone 上建议「添加到主屏幕」再用，并不时在成就页导出备份。

## 换成自己画的图标

`art/` 里是占位图，直接用同名文件替换即可（SVG 最好；PNG 的话改一下 `index.html`、`app.js` 里的扩展名）。黑线、透明底，图形尽量撑满画布。

| 文件 | 用在哪 | 显示大小 |
|---|---|---|
| `art/star-lit.svg` | 点亮的标记：点亮时盖在站名框角上、成就卡片右上角 | 68px / 40px |
| `art/star-empty.svg` | 还没去的站：成就卡片右上角 | 40px |
| `art/draw-circle.svg` | 「抽一站」按钮的圆，字压在中间 | 216px |
| `art/pin.svg` | 「地图」按钮的小图标 | 20px |
| `icons/` | 手机主屏幕图标（180/192/512 PNG + SVG） | — |

框、格子、按钮、进度条的线是 `sketch.js` 用代码画的，跟着内容伸缩。

## 更新站点数据

新线路开通（比如 18 号线）后，重新生成一次：

```
python3 -I scripts/build_stations.py
```

脚本只收录官方线路表里状态为 active 的线路。

## 数据来源

Île-de-France Mobilités 开放数据：
[emplacement-des-gares-idf](https://data.iledefrance-mobilites.fr/explore/dataset/emplacement-des-gares-idf/)（Licence Ouverte v2.0），
[referentiel-des-lignes](https://data.iledefrance-mobilites.fr/explore/dataset/referentiel-des-lignes/)（ODbL，取线路颜色）。
