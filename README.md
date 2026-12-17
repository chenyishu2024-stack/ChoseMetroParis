# 地铁抽签 MetroDraw

随机抽一个巴黎地铁站，抽到哪去哪。到了站点附近用手机定位点亮，成就页记下抽中和点亮的日期。抽过的站不会再抽到。

- 范围：巴黎地铁全部在运营的线路（1–14 号线、3bis、7bis），含巴黎市外的站，共 321 站。换乘站算一个站。
- 规则：一次只有一个待去的站；点亮之后才能抽下一站。
- 点亮：手机离这一站任意一条线的站点位置 200 米以内（`app.js` 里的 `RADIUS_M`）。在地下定位不准，到地面上点。
- 记录存在浏览器本地（localStorage）。iPhone 上建议「添加到主屏幕」再用，并不时在成就页导出备份。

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
