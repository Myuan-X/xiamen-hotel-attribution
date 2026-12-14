/* ═══════════════════════════════════════════════════════
   厦门同城住宿满意度分项归因 — main.js
   Pure vanilla JS + ECharts, no frameworks
   ═══════════════════════════════════════════════════════ */

(function () {
  'use strict';

  const DATA_DIR = 'data/';
  const DIMS = ['卫生', '设施', '环境', '服务'];
  const DIM_COLORS = { '卫生': '#6B87A2', '设施': '#B07979', '环境': '#7C9678', '服务': '#917FA8', '总分': '#8E8E93' };
  const DIM_LABELS = { '卫生': '卫生', '设施': '设施', '环境': '环境', '服务': '服务', '总分': '总分' };

  let D = {}; // all loaded data
  let charts = {}; // ECharts instances
  let reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ═══ Utilities ═══

  function $(sel) { return document.querySelector(sel); }
  function $$(sel) { return document.querySelectorAll(sel); }

  function fmt(n, d) {
    if (n === null || n === undefined) return '待补';
    return Number(n).toFixed(d !== undefined ? d : 2);
  }
  function fmtPct(n) {
    if (n === null || n === undefined) return '待补';
    return (n * 100).toFixed(1) + '%';
  }
  function fmtNum(n) {
    if (n === null || n === undefined) return '待补';
    return n.toLocaleString('zh-CN');
  }

  function fetchJSON(name) {
    return fetch(DATA_DIR + name)
      .then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      })
      .catch(function (e) {
        console.error('Failed to load ' + name + ':', e);
        return null;
      });
  }

  function showError(el, msg) {
    if (!el) return;
    el.innerHTML = '<div class="error-state"><div class="error-icon">⚠</div><div>' + msg + '</div>' +
      '<div style="margin-top:8px;font-size:13px;color:#8E8E93">请通过 python -m http.server 8000 启动本地服务器访问</div></div>';
  }

  // ═══ Load All Data ═══

  var FILES = [
    'sample_summary.json', 'regression_main.json', 'bootstrap_rank.json',
    'robustness.json', 'category_regression.json', 'map_districts.json',
    'review_pipeline.json', 'review_dictionary.json', 'review_agg.json',
    'review_validation.json', 'review_samples.json'
  ];

  function loadAll() {
    return Promise.all(FILES.map(function (f) { return fetchJSON(f); }))
      .then(function (results) {
        var keys = ['sample_summary', 'regression_main', 'bootstrap_rank', 'robustness',
          'category_regression', 'map_districts', 'review_pipeline', 'review_dictionary',
          'review_agg', 'review_validation', 'review_samples'];
        keys.forEach(function (k, i) { D[k] = results[i]; });
        // Check for failures
        var failed = keys.filter(function (k, i) { return results[i] === null; });
        if (failed.length > 0) {
          console.warn('Missing data files:', failed);
        }
        return D;
      });
  }

  // ═══ Navigation ═══

  function initNav() {
    // Sidebar items
    $$('.sidebar-item').forEach(function (item) {
      item.addEventListener('click', function (e) {
        e.preventDefault();
        var target = this.getAttribute('data-target');
        scrollToSection(target);
      });
    });

    // Mobile menu
    var menuBtn = $('#menuBtn');
    if (menuBtn) {
      menuBtn.addEventListener('click', openMobileMenu);
    }

    // Scroll progress + active section
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
  }

  function scrollToSection(id) {
    var el = document.getElementById(id);
    if (el) {
      var top = el.getBoundingClientRect().top + window.pageYOffset - 70;
      window.scrollTo({ top: top, behavior: reducedMotion ? 'auto' : 'smooth' });
    }
    closeMobileMenu();
  }
  window.scrollToSection = scrollToSection;

  function onScroll() {
    // Progress bar
    var scrollTop = window.pageYOffset;
    var docHeight = document.documentElement.scrollHeight - window.innerHeight;
    var pct = docHeight > 0 ? (scrollTop / docHeight) * 100 : 0;
    var bar = $('#progressBar');
    if (bar) bar.style.width = pct + '%';

    // Active sidebar
    var sections = $$('.section');
    var current = '';
    sections.forEach(function (s) {
      var rect = s.getBoundingClientRect();
      if (rect.top <= 120) current = s.id;
    });
    $$('.sidebar-item').forEach(function (item) {
      item.classList.toggle('active', item.getAttribute('data-target') === current);
    });
  }

  function openMobileMenu() {
    $('#mobileMenuOverlay').classList.add('open');
    $('#mobileMenu').classList.add('open');
    // Populate mobile menu
    var menu = $('#mobileMenu');
    if (menu.children.length === 0) {
      $$('.sidebar-item').forEach(function (item) {
        var a = document.createElement('a');
        a.className = 'sidebar-item';
        a.textContent = item.textContent;
        a.setAttribute('data-target', item.getAttribute('data-target'));
        a.addEventListener('click', function (e) {
          e.preventDefault();
          scrollToSection(this.getAttribute('data-target'));
        });
        menu.appendChild(a);
      });
    }
  }

  function closeMobileMenu() {
    var ov = $('#mobileMenuOverlay');
    var mn = $('#mobileMenu');
    if (ov) ov.classList.remove('open');
    if (mn) mn.classList.remove('open');
  }
  window.closeMobileMenu = closeMobileMenu;

  // ═══ Drawer ═══

  var DRAWERS = {
    collect: {
      title: '采集合规',
      body: '<p>数据来源：携程移动端 + Trip.com 12 个多语言站点（中/英/日/韩/法/德/西/意/俄/泰/印尼/越）。</p>' +
        '<p>仅采集公开可访问数据，遵守各平台 robots.txt 与服务条款。不采集用户个人信息、订单号或联系方式。</p>' +
        '<p>每家住宿采集其全部可见点评，记录 review_id、日期、评分、文本、语言、房型、出行类型、照片数。</p>'
    },
    dedup: {
      title: '去重合并',
      body: '<p>以 review_id 为全局唯一键进行去重。同一 review_id 在不同语言站点出现时只保留一条。</p>' +
        '<p>合并后：34,159 条唯一点评，覆盖 695 家住宿。</p>'
    },
    clean: {
      title: '数据清洗',
      body: '<p>剔除评分缺失或越界（超出 0.5–5.0 范围）的记录。</p>' +
        '<p>剔除文本为空或仅含表情的点评（不进入文本分析，但评分保留）。</p>' +
        '<p>语言检测：基于 Unicode 范围与字符频率，分为 16 种语言。</p>'
    },
    classify: {
      title: '品类与商圈归类',
      body: '<p>品类分类采用规则方法（非 ML）：基于名称关键词、星级、品牌标识进行确定性分类。</p>' +
        '<p>六类：民宿/客栈、精品/商务酒店、经济/中端连锁、高星级酒店、公寓/服务式公寓、青年旅舍。</p>' +
        '<p>商圈基于 zone 字段，为住宿所在地理片区（如曾厝垵/黄厝、鼓浪屿、中山路/老城等），非行政区划。</p>'
    }
  };

  function openDrawer(key) {
    var d = DRAWERS[key];
    if (!d) return;
    $('#drawerTitle').textContent = d.title;
    $('#drawerBody').innerHTML = d.body;
    $('#drawerOverlay').classList.add('open');
    $('#drawer').classList.add('open');
  }
  window.openDrawer = openDrawer;

  function closeDrawer() {
    $('#drawerOverlay').classList.remove('open');
    $('#drawer').classList.remove('open');
  }
  window.closeDrawer = closeDrawer;

  // ═══ Collapsible ═══

  function toggleCollapse(id) {
    var el = document.getElementById(id);
    if (!el) return;
    el.classList.toggle('open');
    var header = el.previousElementSibling;
    if (header) {
      var span = header.querySelector('span');
      if (span) {
        span.textContent = el.classList.contains('open') ? '▾ 点击收起' : '▸ 点击展开';
      }
    }
  }
  window.toggleCollapse = toggleCollapse;

  // ═══ Scroll Animations ═══

  function initScrollAnimations() {
    if (reducedMotion) {
      $$('.aos-hidden').forEach(function (el) { el.classList.add('aos-visible'); });
      return;
    }
    var observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add('aos-visible');
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.15 });

    $$('.section').forEach(function (s) {
      s.classList.add('aos-hidden');
      observer.observe(s);
    });
  }

  // ═══ Number Counter Animation ═══

  function animateNumbers() {
    if (reducedMotion) {
      $$('#coverNumbers .num').forEach(function (el) {
        el.textContent = fmtNum(parseInt(el.getAttribute('data-count')));
      });
      return;
    }
    var observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          var nums = entry.target.querySelectorAll('.num');
          nums.forEach(function (el) {
            var target = parseInt(el.getAttribute('data-count'));
            animateNum(el, target, 1500);
          });
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.5 });

    var cover = $('#coverNumbers');
    if (cover) observer.observe(cover);
  }

  function animateNum(el, target, duration) {
    var start = performance.now();
    function tick(now) {
      var progress = Math.min((now - start) / duration, 1);
      var eased = 1 - Math.pow(1 - progress, 3); // ease-out cubic
      el.textContent = fmtNum(Math.round(target * eased));
      if (progress < 1) requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  }

  // ═══ ECharts Theme ═══

  function chartTheme() {
    return {
      backgroundColor: 'transparent',
      textStyle: { fontFamily: '-apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif', fontSize: 13 },
      grid: { left: 60, right: 30, top: 30, bottom: 40 },
      tooltip: {
        backgroundColor: '#fff', borderColor: 'rgba(60,60,67,0.18)', borderWidth: 1,
        textStyle: { color: '#1C1C1E', fontSize: 13 },
        extraCssText: 'border-radius:12px;box-shadow:0 4px 16px rgba(0,0,0,0.08);'
      },
      xAxis: { axisLine: { show: false }, axisTick: { show: false }, splitLine: { lineStyle: { color: 'rgba(60,60,67,0.06)' } } },
      yAxis: { axisLine: { show: false }, axisTick: { show: false }, splitLine: { lineStyle: { color: 'rgba(60,60,67,0.06)' } } }
    };
  }

  function initChart(id, option) {
    var el = document.getElementById(id);
    if (!el) return null;
    var c = echarts.init(el);
    c.setOption(option);
    charts[id] = c;
    return c;
  }

  window.addEventListener('resize', function () {
    Object.values(charts).forEach(function (c) { if (c) c.resize(); });
  });

  // ═══ S0: Cover ═══

  function renderCover() {
    var s = D.sample_summary;
    if (!s) return;
    // Numbers are in HTML, just ensure correct values
    var nums = $$('#coverNumbers .num');
    if (nums[0]) nums[0].setAttribute('data-count', s.n_stays);
    if (nums[1]) nums[1].setAttribute('data-count', s.n_reviews);
    if (nums[2]) nums[2].setAttribute('data-count', 6);
  }

  // ═══ S2: Funnel ═══

  function renderFunnel() {
    var p = D.review_pipeline;
    if (!p) return;
    var stays = $('#funnelStays');
    var reviews = $('#funnelReviews');
    var avg = $('#funnelAvg');
    if (stays) stays.textContent = fmtNum(p.hotels || 695);
    if (reviews) reviews.textContent = fmtNum(p.raw_reviews || 34159);
    if (avg) avg.textContent = fmt(p.avg_reviews_per_hotel, 1);
  }

  // ═══ S3: Category + District ═══

  function renderCategory() {
    var s = D.sample_summary;
    if (!s) return;

    var cats = s.category_structure || [];
    var names = cats.map(function (c) { return c.name; });
    var counts = cats.map(function (c) { return c.count; });
    var means = cats.map(function (c) { return c.mean_total; });

    initChart('chartCategory', Object.assign(chartTheme(), {
      tooltip: Object.assign(chartTheme().tooltip, {
        trigger: 'axis', axisPointer: { type: 'shadow' },
        formatter: function (p) {
          var i = p[0].dataIndex;
          return '<div style="font-weight:600">' + names[i] + '</div>' +
            '<div>N = ' + counts[i] + '</div>' +
            '<div>总分均值 = ' + fmt(means[i], 3) + '</div>';
        }
      }),
      grid: { left: 100, right: 20, top: 10, bottom: 20 },
      xAxis: { type: 'value', show: false },
      yAxis: { type: 'category', data: names, inverse: true, axisLabel: { fontSize: 13 } },
      series: [{
        type: 'bar', data: counts, barWidth: 22,
        itemStyle: { borderRadius: [0, 6, 6, 0], color: '#6B87A2' },
        label: { show: true, position: 'right', fontSize: 12, color: '#6C6C70' }
      }]
    }));

    // Click to show mean
    var chart = charts['chartCategory'];
    if (chart) {
      chart.on('click', function (p) {
        var idx = p.dataIndex;
        var display = $('#categoryMeanDisplay');
        if (display) {
          display.innerHTML = '<span style="color:' + DIM_COLORS['总分'] + ';font-weight:500">' + names[idx] + '</span> 总分均值 ' + fmt(means[idx], 3);
        }
      });
    }
  }

  function renderDistrict() {
    var s = D.sample_summary;
    if (!s) return;
    var dists = s.district_structure || [];
    var names = dists.map(function (d) { return d.name; });
    var counts = dists.map(function (d) { return d.count; });

    initChart('chartDistrict', Object.assign(chartTheme(), {
      tooltip: Object.assign(chartTheme().tooltip, {
        trigger: 'axis', axisPointer: { type: 'shadow' },
        formatter: function (p) {
          var i = p[0].dataIndex;
          return '<div style="font-weight:600">' + names[i] + '</div>' +
            '<div>N = ' + counts[i] + '</div>' +
            '<div>占比 = ' + fmtPct(dists[i].share) + '</div>';
        }
      }),
      grid: { left: 70, right: 20, top: 10, bottom: 20 },
      xAxis: { type: 'value', show: false },
      yAxis: { type: 'category', data: names, inverse: true, axisLabel: { fontSize: 12 } },
      series: [{
        type: 'bar', data: counts, barWidth: 18,
        itemStyle: { borderRadius: [0, 6, 6, 0], color: '#7C9678' },
        label: { show: true, position: 'right', fontSize: 12, color: '#6C6C70' }
      }]
    }));
  }

  // ═══ S3b: Map ═══

  function renderMap() {
    var zones = D.map_districts;
    if (!zones) return;

    // Load GeoJSON
    fetch('assets/vendor/xiamen.geojson')
      .then(function (r) { return r.json(); })
      .then(function (geo) {
        echarts.registerMap('xiamen', geo);

        var validZones = zones.filter(function (z) { return z.lng && z.lat && z.n; });
        var maxN = Math.max.apply(null, validZones.map(function (z) { return z.n; }));
        var minMean = Math.min.apply(null, validZones.map(function (z) { return z.mean_total; }));
        var maxMean = Math.max.apply(null, validZones.map(function (z) { return z.mean_total; }));

        var scatterData = validZones.map(function (z) {
          return {
            name: z.name,
            value: [z.lng, z.lat, z.n, z.mean_total],
            symbolSize: Math.max(12, Math.sqrt(z.n / maxN) * 40),
            itemStyle: {
              color: meanToColor(z.mean_total, minMean, maxMean),
              borderColor: '#fff', borderWidth: 2
            }
          };
        });

        initChart('chartMap', {
          tooltip: Object.assign(chartTheme().tooltip, {
            trigger: 'item',
            formatter: function (p) {
              if (!p.data) return '';
              var v = p.data.value;
              return '<div style="font-weight:600">' + p.name + '</div>' +
                '<div>N = ' + v[2] + '</div>' +
                '<div>总分均值 = ' + fmt(v[3], 3) + '</div>';
            }
          }),
          geo: {
            map: 'xiamen', roam: false, zoom: 1.1,
            itemStyle: { areaColor: '#E8E8ED', borderColor: '#C7C7CC', borderWidth: 1 },
            emphasis: { itemStyle: { areaColor: '#D9D9DE' }, label: { show: false } },
            label: { show: true, fontSize: 11, color: '#8E8E93' }
          },
          series: [{
            type: 'scatter', coordinateSystem: 'geo', data: scatterData,
            emphasis: { scale: 1.3 }
          }]
        });

        var mapChart = charts['chartMap'];
        if (mapChart) {
          mapChart.on('click', function (p) {
            if (!p.data) return;
            var v = p.data.value;
            var zone = zones.find(function (z) { return z.name === p.name; });
            $('#mapZoneName').textContent = p.name;
            var detail = '';
            detail += '<div style="font-size:28px;font-weight:700;font-family:var(--font-mono);margin-bottom:8px">' + v[2] + ' <span style="font-size:15px;font-weight:400;color:#6C6C70">家</span></div>';
            detail += '<div style="font-size:15px;color:#6C6C70;margin-bottom:12px">总分均值 ' + fmt(v[3], 3) + '</div>';
            if (zone && zone.category_mix) {
              detail += '<div style="font-size:13px;color:#8E8E93;margin-bottom:8px">品类构成：</div>';
              detail += '<div style="display:flex;flex-wrap:wrap;gap:6px">';
              Object.keys(zone.category_mix).forEach(function (cat) {
                detail += '<span style="background:rgba(107,135,162,0.14);padding:2px 8px;border-radius:6px;font-size:12px">' + cat + ' ' + zone.category_mix[cat] + '</span>';
              });
              detail += '</div>';
            }
            $('#mapZoneDetail').innerHTML = detail;
          });
        }
      })
      .catch(function (e) {
        console.error('GeoJSON load failed:', e);
        showError($('#chartMap').parentElement, '地图数据加载失败');
      });
  }

  function meanToColor(mean, min, max) {
    if (mean === null) return '#8E8E93';
    var t = max > min ? (mean - min) / (max - min) : 0.5;
    // Morandi dusty blue (low) to sage (high)
    var r = Math.round(107 + t * (124 - 107));
    var g = Math.round(135 + t * (150 - 135));
    var b = Math.round(162 - t * (162 - 120));
    return 'rgb(' + r + ',' + g + ',' + b + ')';
  }

  // ═══ S4: Weakness ═══

  function renderWeakness() {
    var s = D.sample_summary;
    if (!s) return;
    var dims = s.dimensions;
    var names = DIMS;
    var means = names.map(function (d) { return dims[d] ? dims[d].mean : null; });
    var sds = names.map(function (d) { return dims[d] ? dims[d].sd : null; });
    var colors = names.map(function (d) { return DIM_COLORS[d]; });

    initChart('chartWeakness', Object.assign(chartTheme(), {
      tooltip: Object.assign(chartTheme().tooltip, {
        trigger: 'axis',
        formatter: function (p) {
          var i = p[0].dataIndex;
          return '<div style="font-weight:600;color:' + colors[i] + '">' + names[i] + '</div>' +
            '<div>均值 = ' + fmt(means[i], 3) + '</div>' +
            '<div>SD = ' + fmt(sds[i], 3) + '</div>';
        }
      }),
      grid: { left: 50, right: 30, top: 20, bottom: 30 },
      xAxis: { type: 'category', data: names, axisLabel: { fontSize: 13 } },
      yAxis: { type: 'value', min: 4.0, max: 4.8, axisLabel: { fontSize: 12 }, splitNumber: 4 },
      series: [{
        type: 'bar', data: means, barWidth: 40,
        itemStyle: {
          borderRadius: [6, 6, 0, 0],
          color: function (p) { return colors[p.dataIndex]; }
        },
        markLine: {
          silent: true, symbol: 'none',
          data: [
            { yAxis: 4.5, lineStyle: { color: '#8E8E93', type: 'dashed', width: 1 }, label: { formatter: '4.5', fontSize: 11, color: '#8E8E93' } }
          ]
        },
        // Error bars via custom series
      }, {
        type: 'custom',
        renderItem: function (params, api) {
          var idx = params.dataIndex;
          var mean = api.value(0);
          var sd = sds[idx];
          if (!sd) return;
          var start = api.coord([idx, mean - sd]);
          var end = api.coord([idx, mean + sd]);
          var w = 20;
          return {
            type: 'group',
            children: [
              { type: 'line', shape: { x1: start[0], y1: start[1], x2: end[0], y2: end[1] }, style: { stroke: '#6C6C70', lineWidth: 1.5 } },
              { type: 'line', shape: { x1: start[0] - w / 2, y1: start[1], x2: start[0] + w / 2, y2: start[1] }, style: { stroke: '#6C6C70', lineWidth: 1.5 } },
              { type: 'line', shape: { x1: end[0] - w / 2, y1: end[1], x2: end[0] + w / 2, y2: end[1] }, style: { stroke: '#6C6C70', lineWidth: 1.5 } }
            ]
          };
        },
        data: means.map(function (m) { return [m]; }),
        z: 10
      }]
    }));
  }

  // ═══ S5: Correlation ═══

  function renderCorrelation() {
    var r = D.regression_main;
    if (!r) return;
    var matrix = r.correlation_matrix;
    if (!matrix) return;

    var labels = ['总分', '卫生', '设施', '环境', '服务'];
    var data = [];
    for (var i = 0; i < matrix.length; i++) {
      for (var j = 0; j < matrix[i].length; j++) {
        data.push([j, i, matrix[i][j]]);
      }
    }

    initChart('chartCorrelation', Object.assign(chartTheme(), {
      tooltip: Object.assign(chartTheme().tooltip, {
        formatter: function (p) {
          return labels[p.value[1]] + ' × ' + labels[p.value[0]] + ' = ' + fmt(p.value[2], 3);
        }
      }),
      grid: { left: 50, right: 60, top: 10, bottom: 30 },
      xAxis: { type: 'category', data: labels, splitArea: { show: false }, axisLabel: { fontSize: 12 } },
      yAxis: { type: 'category', data: labels, splitArea: { show: false }, axisLabel: { fontSize: 12 } },
      visualMap: {
        min: 0.9, max: 1, calculable: false, orient: 'vertical', right: 0, top: 'center',
        inRange: { color: ['#E8E8ED', '#6B87A2'] }, textStyle: { fontSize: 11 }
      },
      series: [{
        type: 'heatmap', data: data,
        label: { show: true, fontSize: 11, formatter: function (p) { return fmt(p.value[2], 2); } },
        itemStyle: { borderWidth: 2, borderColor: '#fff', borderRadius: 4 }
      }]
    }));
  }

  // ═══ S6: Regression ═══

  var currentMetric = 'raw';

  function renderRegression() {
    var r = D.regression_main;
    if (!r) return;

    // Segmented control
    $$('#regMetricControl .segmented-option').forEach(function (btn) {
      btn.addEventListener('click', function () {
        $$('#regMetricControl .segmented-option').forEach(function (b) { b.classList.remove('active'); });
        this.classList.add('active');
        currentMetric = this.getAttribute('data-metric');
        updateRegressionChart();
      });
    });

    updateRegressionChart();
  }

  function updateRegressionChart() {
    var r = D.regression_main;
    if (!r) return;
    var metricData = r[currentMetric];
    if (!metricData) return;

    var names = DIMS;
    var values = names.map(function (d) { return metricData[d]; });
    var ses = currentMetric === 'raw' ? names.map(function (d) { return r.raw_se ? r.raw_se[d] : null; }) : names.map(function () { return null; });
    var colors = names.map(function (d) { return DIM_COLORS[d]; });
    var maxVal = currentMetric === 'partial_corr' ? 0.8 : (currentMetric === 'shapley_r2_share' ? 30 : 0.35);

    var explainText = {
      raw: '原始系数：环境 0.273 最高，表示在控制其他分项后，环境评分每提高 1 分，总分提高约 0.273 分。',
      standardized: '标准化系数：环境 0.287 最高，约为卫生 (0.239) 的 1.2 倍。消除了量纲差异后的相对重要性。',
      partial_corr: '偏相关：服务 0.693 最高，因为服务的 VIF 最小 (9.6)，与其他分项共线程度最低。',
      shapley_r2_share: 'Shapley R² 占比：四者在 24.2%–25.5% 之间，几乎相等，说明在联合解释力上差异极小。'
    };

    var chart = charts['chartRegression'];
    if (!chart) {
      chart = initChart('chartRegression', {});
    }
    if (!chart) return;

    chart.setOption({
      tooltip: Object.assign(chartTheme().tooltip, {
        trigger: 'axis',
        formatter: function (p) {
          var i = p[0].dataIndex;
          var se = ses[i];
          return '<div style="font-weight:600;color:' + colors[i] + '">' + names[i] + '</div>' +
            '<div>' + (currentMetric === 'shapley_r2_share' ? 'R²占比' : (currentMetric === 'partial_corr' ? '偏相关' : '系数')) + ' = ' + fmt(values[i], currentMetric === 'shapley_r2_share' ? 1 : 3) + '</div>' +
            (se ? '<div>HC1 SE = ' + fmt(se, 4) + '</div>' : '');
        }
      }),
      grid: { left: 50, right: 30, top: 20, bottom: 30 },
      xAxis: { type: 'value', min: 0, max: maxVal, axisLabel: { fontSize: 12 }, splitLine: { lineStyle: { color: 'rgba(60,60,67,0.06)' } } },
      yAxis: { type: 'category', data: names, inverse: true, axisLabel: { fontSize: 13 } },
      series: [{
        type: 'bar', data: values, barWidth: 28,
        itemStyle: { borderRadius: [0, 6, 6, 0], color: function (p) { return colors[p.dataIndex]; } },
        label: { show: true, position: 'right', fontSize: 12, color: '#6C6C70', formatter: function (p) { return fmt(p.value, currentMetric === 'shapley_r2_share' ? 1 : 3); } },
        markLine: currentMetric === 'raw' ? {
          silent: true, symbol: 'none',
          data: [{ xAxis: values[2], lineStyle: { color: '#7C9678', type: 'dashed', width: 1 }, label: { formatter: '环境', fontSize: 11 } }]
        } : undefined
      }]
    });

    // Error bars for raw
    if (currentMetric === 'raw' && ses[0] !== null) {
      chart.setOption({
        series: [{
          type: 'custom',
          renderItem: function (params, api) {
            var idx = params.dataIndex;
            var val = api.value(0);
            var se = ses[idx];
            if (!se) return;
            var lo = api.coord([val - 1.96 * se, idx]);
            var hi = api.coord([val + 1.96 * se, idx]);
            return {
              type: 'group',
              children: [
                { type: 'line', shape: { x1: lo[0], y1: lo[1], x2: hi[0], y2: hi[1] }, style: { stroke: '#6C6C70', lineWidth: 1.5 } },
                { type: 'line', shape: { x1: lo[0], y1: lo[1] - 6, x2: lo[0], y2: lo[1] + 6 }, style: { stroke: '#6C6C70', lineWidth: 1.5 } },
                { type: 'line', shape: { x1: hi[0], y1: hi[1] - 6, x2: hi[0], y2: hi[1] + 6 }, style: { stroke: '#6C6C70', lineWidth: 1.5 } }
              ]
            };
          },
          data: values.map(function (v) { return [v]; }),
          z: 10
        }]
      });
    }

    var explain = $('#metricExplain');
    if (explain) explain.textContent = explainText[currentMetric] || '';
  }

  // ═══ S7: Review Pipeline + Dictionary + Validation ═══

  function renderPipeline() {
    var steps = $$('#textPipeline .pipeline-step');
    var details = [
      '采集：携程移动端 + Trip.com 12 语言站点，review_id 全局去重 → 34,159 条',
      '清洗：语言检测（中/英/日/韩等 16 种），剔除空文本，保留有效句',
      '分句维度识别：规则词典匹配四维关键词，一句多维度分别标注',
      '情感极性：好评/差评/中评三分类，否定词反转极性，程度词加权，转折词重算',
      '酒店聚合：提及率=提及句数/有效句数；负面率=负面句数/提及句数；净情感=(正-负)/提及'
    ];
    var currentStep = -1;

    function highlightStep(idx) {
      steps.forEach(function (s, i) {
        s.classList.remove('active', 'done', 'current');
        if (i < idx) s.classList.add('done');
        if (i === idx) s.classList.add('current');
      });
      var detail = $('#pipelineDetail');
      if (detail) detail.textContent = details[idx] || '';
    }

    // Auto-animate on scroll into view
    var observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting && !reducedMotion) {
          var i = 0;
          var interval = setInterval(function () {
            if (i >= steps.length) { clearInterval(interval); return; }
            highlightStep(i);
            i++;
          }, 800);
          observer.unobserve(entry.target);
        } else if (entry.isIntersecting) {
          highlightStep(steps.length - 1);
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.3 });

    var pipelineEl = $('#textPipeline');
    if (pipelineEl) observer.observe(pipelineEl);

    steps.forEach(function (s, i) {
      s.addEventListener('click', function () { highlightStep(i); });
    });
  }

  function renderDictionary() {
    var dict = D.review_dictionary;
    if (!dict) return;
    var container = $('#dictDisplay');
    if (!container) return;

    var html = '';
    DIMS.forEach(function (d) {
      var dd = dict.dimensions[d];
      if (!dd) return;
      var color = DIM_COLORS[d];
      html += '<div class="card-col" style="min-width:200px">';
      html += '<div style="font-weight:600;color:' + color + ';margin-bottom:8px;font-size:15px">' + d + '</div>';
      html += '<div style="font-size:13px;color:#6C6C70;margin-bottom:4px">关键词：</div>';
      html += '<div style="display:flex;flex-wrap:wrap;gap:4px;margin-bottom:8px">';
      (dd.terms || []).forEach(function (t) {
        html += '<span style="background:rgba(118,118,128,0.08);padding:2px 8px;border-radius:6px;font-size:12px">' + t + '</span>';
      });
      html += '</div>';
      html += '<div style="font-size:13px;color:#6C6C70;margin-bottom:4px">正面词：</div>';
      html += '<div style="display:flex;flex-wrap:wrap;gap:4px;margin-bottom:8px">';
      (dd.positive || []).forEach(function (t) {
        html += '<span style="background:rgba(124,150,120,0.18);padding:2px 8px;border-radius:6px;font-size:12px;color:#5F7A5C">' + t + '</span>';
      });
      html += '</div>';
      html += '<div style="font-size:13px;color:#6C6C70;margin-bottom:4px">负面词：</div>';
      html += '<div style="display:flex;flex-wrap:wrap;gap:4px">';
      (dd.negative || []).forEach(function (t) {
        html += '<span style="background:rgba(176,121,121,0.18);padding:2px 8px;border-radius:6px;font-size:12px;color:#A06B6B">' + t + '</span>';
      });
      html += '</div></div>';
    });
    container.innerHTML = html;

    // Human check display
    var p = D.review_pipeline;
    var hcEl = $('#humanCheckDisplay');
    if (hcEl && p) {
      if (p.human_check_n) {
        hcEl.textContent = '抽检 ' + p.human_check_n + ' 条，一致率 ' + fmt(p.agreement, 2) + '，kappa ' + fmt(p.kappa, 2);
      } else {
        hcEl.textContent = '待补';
      }
    }
  }

  function renderReviewValidation() {
    var v = D.review_validation;
    var agg = D.review_agg;
    if (!v) return;

    // 1. Negative rate by dimension
    var negShares = v.negative_share_by_dimension || {};
    var dimNames = DIMS;
    var negRates = dimNames.map(function (d) { return negShares[d] !== null && negShares[d] !== undefined ? (negShares[d] * 100) : 0; });

    // Compute actual negative rates from agg
    var computedNeg = {};
    if (agg && agg.length > 0) {
      DIMS.forEach(function (d) {
        var totalM = 0, totalNeg = 0;
        agg.forEach(function (h) {
          if (h.negative_rate && h.negative_rate[d] !== null) {
            totalNeg += h.negative_rate[d];
            totalM++;
          }
        });
        computedNeg[d] = totalM > 0 ? (totalNeg / totalM * 100) : 0;
      });
    }

    initChart('chartNegRate', Object.assign(chartTheme(), {
      tooltip: Object.assign(chartTheme().tooltip, { trigger: 'axis' }),
      grid: { left: 50, right: 20, top: 20, bottom: 30 },
      xAxis: { type: 'category', data: dimNames },
      yAxis: { type: 'value', axisLabel: { formatter: '{value}%' } },
      series: [{
        type: 'bar', data: negRates, barWidth: 36,
        itemStyle: { borderRadius: [6, 6, 0, 0], color: function (p) { return DIM_COLORS[dimNames[p.dataIndex]]; } },
        label: { show: true, position: 'top', fontSize: 12, formatter: function (p) { return fmt(p.value, 1) + '%'; } }
      }]
    }));

    // 2. Negative share pie
    initChart('chartNegShare', Object.assign(chartTheme(), {
      tooltip: Object.assign(chartTheme().tooltip, { trigger: 'item' }),
      series: [{
        type: 'pie', radius: ['35%', '65%'], center: ['50%', '50%'],
        data: dimNames.map(function (d) {
          return { name: d, value: negRates[dimNames.indexOf(d)], itemStyle: { color: DIM_COLORS[d] } };
        }),
        label: { fontSize: 12, formatter: '{b}\n{d}%' },
        itemStyle: { borderRadius: 6, borderColor: '#fff', borderWidth: 2 }
      }]
    }));

    // 3. Facility scatter
    if (agg && agg.length > 0) {
      var scatterData = [];
      agg.forEach(function (h) {
        if (h.negative_rate && h.negative_rate['设施'] !== null && h.scores && h.scores['设施'] !== null) {
          scatterData.push([h.scores['设施'], h.negative_rate['设施'] * 100]);
        }
      });

      var fv = v.facility_rating_vs_negative_rate;
      var statsEl = $('#scatterStats');
      if (statsEl && fv) {
        statsEl.textContent = 'r = ' + fmt(fv.r, 3) + ', N = ' + fv.N + ', p ' + (fv.p !== null && fv.p < 0.001 ? '< 0.001' : '= ' + fmt(fv.p, 4));
      }

      initChart('chartFacilityScatter', Object.assign(chartTheme(), {
        tooltip: Object.assign(chartTheme().tooltip, { trigger: 'item', formatter: function (p) { return '设施评分=' + fmt(p.value[0], 1) + '<br>负面率=' + fmt(p.value[1], 1) + '%'; } }),
        grid: { left: 50, right: 20, top: 20, bottom: 40 },
        xAxis: { type: 'value', name: '设施评分', nameFontSize: 12, min: 0, max: 5, axisLabel: { fontSize: 11 } },
        yAxis: { type: 'value', name: '负面率(%)', nameFontSize: 12, axisLabel: { fontSize: 11 } },
        series: [{
          type: 'scatter', data: scatterData, symbolSize: 5,
          itemStyle: { color: 'rgba(176,121,121,0.45)' }
        }]
      }));
    }
  }

  // ═══ S9: Robustness ═══

  function renderRobustness() {
    var rob = D.robustness;
    if (!rob || !rob.settings) return;

    var settings = rob.settings;

    $$('#robustControl .segmented-option').forEach(function (btn) {
      btn.addEventListener('click', function () {
        $$('#robustControl .segmented-option').forEach(function (b) { b.classList.remove('active'); });
        this.classList.add('active');
        updateRobustness(parseInt(this.getAttribute('data-idx')));
      });
    });

    updateRobustness(0);
  }

  function updateRobustness(idx) {
    var rob = D.robustness;
    if (!rob) return;
    var s = rob.settings[idx];
    if (!s) return;

    var names = DIMS;
    var values = names.map(function (d) { return s.coefficients[d]; });
    var colors = names.map(function (d) { return DIM_COLORS[d]; });

    var chart = charts['chartRobustness'];
    if (!chart) {
      chart = initChart('chartRobustness', {});
    }
    if (!chart) return;

    chart.setOption({
      tooltip: Object.assign(chartTheme().tooltip, { trigger: 'axis' }),
      grid: { left: 50, right: 30, top: 20, bottom: 30 },
      xAxis: { type: 'value', min: 0, max: 0.45, axisLabel: { fontSize: 12 } },
      yAxis: { type: 'category', data: names, inverse: true, axisLabel: { fontSize: 13 } },
      series: [{
        type: 'bar', data: values, barWidth: 26,
        itemStyle: { borderRadius: [0, 6, 6, 0], color: function (p) { return values[p.dataIndex] === null ? '#E8E8ED' : colors[p.dataIndex]; } },
        label: { show: true, position: 'right', fontSize: 12, color: '#6C6C70', formatter: function (p) { return p.value === null ? '已剔除' : fmt(p.value, 3); } }
      }]
    });

    $('#robN').textContent = s.N !== null ? s.N : '待补';
    $('#robR2').textContent = s.r2 !== null ? fmt(s.r2, 4) : '待补';
    $('#robNote').textContent = s.note || '';
  }

  // ═══ S10: Category Heterogeneity ═══

  function renderCategoryReg() {
    var cr = D.category_regression;
    if (!cr || !cr.categories) return;

    var cats = cr.categories;
    var container = $('#catCards');
    if (!container) return;

    // Build category cards
    var html = '';
    cats.forEach(function (c, i) {
      var color = DIM_COLORS[c.dominant] || '#6B87A2';
      html += '<div class="cat-card" data-idx="' + i + '" onclick="selectCategory(' + i + ')">';
      html += '<div class="cat-name">' + c.name + '</div>';
      html += '<div class="cat-n">N = ' + c.n + '</div>';
      html += '<div class="cat-dominant" style="color:' + color + '">主导：' + c.dominant + '</div>';
      html += '</div>';
    });
    container.innerHTML = html;

    selectCategory(0);
  }

  function selectCategory(idx) {
    var cr = D.category_regression;
    if (!cr) return;
    var c = cr.categories[idx];
    if (!c) return;

    // Highlight card
    $$('.cat-card').forEach(function (card, i) {
      card.classList.toggle('active', i === idx);
    });

    var names = DIMS;
    var values = names.map(function (d) { return c.coefficients[d]; });
    var colors = names.map(function (d) { return DIM_COLORS[d]; });

    var chart = charts['chartCategoryReg'];
    if (!chart) {
      chart = initChart('chartCategoryReg', {});
    }
    if (!chart) return;

    chart.setOption({
      tooltip: Object.assign(chartTheme().tooltip, {
        trigger: 'axis',
        formatter: function (p) {
          var i = p[0].dataIndex;
          return '<div style="font-weight:600;color:' + colors[i] + '">' + names[i] + '</div>' +
            '<div>系数 = ' + fmt(values[i], 3) + '</div>';
        }
      }),
      grid: { left: 50, right: 30, top: 30, bottom: 30 },
      xAxis: { type: 'category', data: names, axisLabel: { fontSize: 13 } },
      yAxis: { type: 'value', min: 0, max: 0.4, axisLabel: { fontSize: 12 } },
      series: [{
        type: 'bar', data: values, barWidth: 36,
        itemStyle: { borderRadius: [6, 6, 0, 0], color: function (p) { return colors[p.dataIndex]; } },
        label: { show: true, position: 'top', fontSize: 12, color: '#6C6C70', formatter: function (p) { return fmt(p.value, 3); } },
        markPoint: {
          data: [{ type: 'max', name: '主导' }],
          symbol: 'pin', symbolSize: 40,
          itemStyle: { color: colors[names.indexOf(c.dominant)] || '#6B87A2' },
          label: { fontSize: 11, color: '#fff' }
        }
      }]
    });

    var note = $('#catSignificanceNote');
    if (note) note.textContent = c.significance_note || '';
  }
  window.selectCategory = selectCategory;

  // ═══ S12: Appendix ═══

  function renderAppendix() {
    var items = [
      { title: '采集合规', body: '数据来源为携程移动端与 Trip.com 12 个多语言站点的公开页面。仅采集可公开访问的住宿信息与点评数据，不涉及用户隐私信息（用户名、订单号、联系方式等均已脱敏）。遵守各平台 robots.txt 与服务条款。' },
      { title: '变量定义', body: '<strong>因变量</strong>：平台总分 (score_5)，范围 0.5–5.0。<br><strong>自变量</strong>：卫生、设施、环境、服务四个分项评分。<br><strong>控制变量</strong>：ln(评论数) 取自然对数；星级 (star_level)。<br><strong>品类</strong>：六类规则分类（民宿/客栈、精品/商务、经济/中端连锁、高星级、公寓、青年旅舍）。' },
      { title: '模型公式', body: 'score_5 = β₀ + β₁·卫生 + β₂·设施 + β₃·环境 + β₄·服务 + β₅·ln(评论数) + β₆·星级 + ε<br><br>OLS 估计，HC1 稳健标准误。基准模型 (M1) 仅含四维分项，R²=0.9936。' },
      { title: 'HC1 稳健标准误', body: 'HC1 是异方差一致标准误的一种，对小样本进行自由度修正 (n/(n-k))。在分项间高度共线的情况下，HC1 提供更可靠的推断。' },
      { title: 'Bootstrap 1000 次', body: '非参数 Bootstrap：从 695 家住宿中有放回重抽样 1000 次，每次重新估计 OLS。环境排名第一的占比 82.8%，系数 95% CI [0.246, 0.300]。Bootstrap 不做动画展示。' },
      { title: 'Shapley R² 分解', body: '基于 LMG (Lindeman, Merenda, Gold) 方法，将 R² 按所有可能的变量加入顺序进行平均分解。四维占比：环境 25.5%、设施 25.3%、卫生 25.0%、服务 24.2%，差异极小。' },
      { title: 'VIF 共线性诊断', body: '方差膨胀因子 VIF = 1/(1-R²ᵢ)，其中 R²ᵢ 为第 i 个分项对其余三个分项回归的决定系数。VIF 范围 9.6–23.4，均远超 5 的常用阈值，说明存在严重共线性。服务 VIF 最小 (9.6)，偏相关最高 (0.693)。' },
      { title: '情感规则与词典', body: '基于规则的情感分析：四维关键词词典匹配维度；正面/负面词表判断极性；否定词（不/没/无/未/别）反转极性；程度词（很/非常/太/特别/有点）加权；转折词（但/不过/然而）后分句重新计算极性。规则 baseline + LLM few-shot 补充隐含表达。一句多维度分别标注；同维度多极性取证据最强并记置信度。' },
      { title: '人工抽检', body: '计划抽检 200–300 条标注结果，报告一致率与 Cohen\'s Kappa。<span style="color:#C0946F">当前状态：待补</span>。' },
      { title: '样本偏差', body: '样本为厦门同城住宿的便利样本，非随机抽样。仅覆盖携程与 Trip.com 平台，未包含 Airbnb、美团、飞猪等其他 OTA。点评以好评为主 (86.6%)，差评比例有限 (3.7%)，可能低估负面体验的维度分布。' },
      { title: '截面数据不能识别因果', body: '本研究为截面数据，无法识别时间先后与因果方向。R²=0.9936 与四系数之和≈0.992 说明总分由分项确定性合成，回归接近反解平台加权函数。系数应解读为"平台合成权重近似"，而非边际支付意愿或因果效应。' },
      { title: '跨平台评分差异', body: '携程与 Trip.com 的评分体系可能存在差异（如 5 分制 vs 10 分制转换、评价维度定义等）。本研究统一为 5 分制，但跨平台比较需谨慎。' }
    ];

    var container = $('#appendixContainer');
    if (!container) return;
    var html = '';
    items.forEach(function (item, i) {
      html += '<div class="appendix-section">';
      html += '<div class="appendix-header" onclick="toggleAppendix(this,\'app' + i + '\')">' + item.title + '</div>';
      html += '<div class="appendix-body" id="app' + i + '">' + item.body + '</div>';
      html += '</div>';
    });
    container.innerHTML = html;
  }

  function toggleAppendix(header, bodyId) {
    var body = document.getElementById(bodyId);
    if (!body) return;
    body.classList.toggle('open');
    header.classList.toggle('open');
  }
  window.toggleAppendix = toggleAppendix;

  // ═══ S1: Dimension Cards Click ═══

  function initDimCards() {
    $$('.dim-card').forEach(function (card) {
      card.addEventListener('click', function () {
        var dim = this.getAttribute('data-dim');
        var color = DIM_COLORS[dim];
        $$('.dim-card').forEach(function (c) {
          c.style.borderTopColor = 'var(--separator)';
          c.style.background = 'var(--card)';
        });
        this.style.borderTopColor = color;
        this.style.background = color + '08';
      });
    });
  }

  // ═══ Init ═══

  function init() {
    loadAll().then(function () {
      initNav();
      initDimCards();
      renderCover();
      renderFunnel();
      renderCategory();
      renderDistrict();
      renderMap();
      renderWeakness();
      renderCorrelation();
      renderRegression();
      renderPipeline();
      renderDictionary();
      renderReviewValidation();
      renderRobustness();
      renderCategoryReg();
      renderAppendix();
      animateNumbers();
      initScrollAnimations();
      console.log('All data loaded and rendered.');
    }).catch(function (e) {
      console.error('Init failed:', e);
      $$('.chart-container').forEach(function (el) {
        showError(el.parentElement, '数据加载失败：' + e.message);
      });
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();