import * as d3 from 'd3';

const COLORS = {
  kmeans: '#e50914',
  genetic: '#ff4444',
  grid: '#2a2a2a',
  axis: '#666',
  target: 'rgba(229, 9, 20, 0.45)',
  dot: 'rgba(229, 9, 20, 0.35)',
};

const TARGET = 0.8;

export function createAccuracyChart(container, options = {}) {
  const { xLabel = 'Step' } = options;
  const el = typeof container === 'string' ? document.querySelector(container) : container;

  const margin = { top: 14, right: 16, bottom: 28, left: 42 };
  let width = 0;
  let height = 0;

  const svg = d3.select(el).append('svg');
  const g = svg.append('g');

  const xScale = d3.scaleLinear();
  const yScale = d3.scaleLinear().range([0, 0]);

  const gridG = g.append('g').attr('class', 'grid');
  const targetG = g.append('g').attr('class', 'target-line');
  const xAxisG = g.append('g').attr('class', 'x-axis');
  const yAxisG = g.append('g').attr('class', 'y-axis');
  const xLabelG = g.append('text').attr('class', 'axis-label');

  const lineGen = d3
    .line()
    .x((d) => xScale(d.x))
    .y((d) => yScale(d.y))
    .curve(d3.curveMonotoneX);

  const areaGen = d3
    .area()
    .x((d) => xScale(d.x))
    .y0(() => yScale(yScale.domain()[0]))
    .y1((d) => yScale(d.y))
    .curve(d3.curveMonotoneX);

  const paths = {};
  const areas = {};
  const dotGroups = {};

  function yDomainFor(data) {
    const ys = data.map((d) => d.y);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    const span = maxY - minY || 0.1;
    const pad = Math.max(span * 0.12, 0.03);
    const lo = Math.max(0, minY - pad);
    const hi = Math.min(1, Math.max(TARGET + 0.02, maxY + pad));
    return [lo, hi];
  }

  function resize() {
    const rect = el.getBoundingClientRect();
    width = rect.width - margin.left - margin.right;
    height = rect.height - margin.top - margin.bottom;

    svg.attr('width', rect.width).attr('height', rect.height);
    g.attr('transform', `translate(${margin.left},${margin.top})`);

    xScale.range([0, width]);
    yScale.range([height, 0]);

    redraw();
  }

  function drawGrid() {
    const yTicks = yScale.ticks(4);
    gridG
      .selectAll('line')
      .data(yTicks)
      .join('line')
      .attr('x1', 0)
      .attr('x2', width)
      .attr('y1', (d) => yScale(d))
      .attr('y2', (d) => yScale(d))
      .attr('stroke', COLORS.grid)
      .attr('stroke-dasharray', '2,4');

    const [y0, y1] = yScale.domain();
    if (TARGET >= y0 && TARGET <= y1) {
      targetG
        .selectAll('line')
        .data([TARGET])
        .join('line')
        .attr('x1', 0)
        .attr('x2', width)
        .attr('y1', (d) => yScale(d))
        .attr('y2', (d) => yScale(d))
        .attr('stroke', COLORS.target)
        .attr('stroke-width', 1.5)
        .attr('stroke-dasharray', '6,4');

      targetG
        .selectAll('text')
        .data([TARGET])
        .join('text')
        .attr('x', width - 4)
        .attr('y', (d) => yScale(d) - 5)
        .attr('text-anchor', 'end')
        .attr('fill', COLORS.target)
        .attr('font-size', '9px')
        .attr('font-family', 'JetBrains Mono, monospace')
        .text('80% target');
    } else {
      targetG.selectAll('*').remove();
    }
  }

  function drawAxes() {
    xAxisG
      .attr('transform', `translate(0,${height})`)
      .call(d3.axisBottom(xScale).ticks(5).tickFormat((d) => `${d}`))
      .call((sel) => sel.selectAll('text').attr('fill', COLORS.axis).attr('font-size', '9px'))
      .call((sel) => sel.selectAll('line, path').attr('stroke', COLORS.grid));

    yAxisG
      .call(
        d3
          .axisLeft(yScale)
          .ticks(4)
          .tickFormat((d) => `${(d * 100).toFixed(0)}%`)
      )
      .call((sel) => sel.selectAll('text').attr('fill', COLORS.axis).attr('font-size', '9px'))
      .call((sel) => sel.selectAll('line, path').attr('stroke', COLORS.grid));

    xLabelG
      .attr('x', width / 2)
      .attr('y', height + 24)
      .attr('text-anchor', 'middle')
      .attr('fill', COLORS.axis)
      .attr('font-size', '9px')
      .text(xLabel);
  }

  let seriesData = {};

  function ensureSeries(key, color) {
    if (!paths[key]) {
      areas[key] = g
        .append('path')
        .attr('fill', color)
        .attr('fill-opacity', 0.12)
        .attr('stroke', 'none');

      paths[key] = g
        .append('path')
        .attr('fill', 'none')
        .attr('stroke', color)
        .attr('stroke-width', 2)
        .attr('stroke-linejoin', 'round');

      dotGroups[key] = g.append('g').attr('class', `dots-${key}`);
    }
  }

  function redraw() {
    Object.entries(seriesData).forEach(([key, data]) => {
      if (!data.length) return;
      const color = key === 'kmeans' ? COLORS.kmeans : COLORS.genetic;
      ensureSeries(key, color);

      const maxX = d3.max(data, (d) => d.x) || 1;
      xScale.domain([1, Math.max(maxX, 2)]);
      yScale.domain(yDomainFor(data));

      paths[key]
        .transition()
        .duration(100)
        .ease(d3.easeCubicOut)
        .attr('d', lineGen(data));

      areas[key]
        .transition()
        .duration(100)
        .ease(d3.easeCubicOut)
        .attr('d', areaGen(data));

      dotGroups[key]
        .selectAll('circle')
        .data(data)
        .join(
          (enter) =>
            enter
              .append('circle')
              .attr('cx', (d) => xScale(d.x))
              .attr('cy', (d) => yScale(d.y))
              .attr('r', 0)
              .attr('fill', COLORS.dot)
              .attr('stroke', 'none')
              .call((sel) =>
                sel.transition().duration(80).attr('r', (d) => (d.refinement ? 2.5 : 2))
              ),
          (update) =>
            update
              .attr('fill', (d) => (d.refinement ? color : COLORS.dot))
              .call((sel) =>
                sel
                  .transition()
                  .duration(80)
                  .attr('cx', (d) => xScale(d.x))
                  .attr('cy', (d) => yScale(d.y))
                  .attr('r', (d) => (d.refinement ? 2.5 : 2))
              )
        );

      const last = data[data.length - 1];
      dotGroups[key]
        .selectAll('.head')
        .data([last])
        .join(
          (enter) =>
            enter
              .append('circle')
              .attr('class', 'head')
              .attr('cx', (d) => xScale(d.x))
              .attr('cy', (d) => yScale(d.y))
              .attr('r', 0)
              .attr('fill', color)
              .attr('stroke', '#0a0a0a')
              .attr('stroke-width', 2)
              .call((sel) => sel.transition().duration(150).ease(d3.easeBackOut).attr('r', 5)),
          (update) =>
            update
              .call((sel) =>
                sel
                  .transition()
                  .duration(100)
                  .attr('cx', (d) => xScale(d.x))
                  .attr('cy', (d) => yScale(d.y))
              )
        );

      drawGrid();
      drawAxes();
    });
  }

  const ro = new ResizeObserver(resize);
  ro.observe(el);
  resize();

  return {
    addPoint(key, x, y, extra = {}) {
      if (!seriesData[key]) seriesData[key] = [];
      seriesData[key].push({ x, y, ...extra });
      redraw();
    },
    reset(key) {
      if (key) {
        delete seriesData[key];
        if (paths[key]) {
          paths[key].remove();
          areas[key].remove();
          dotGroups[key].remove();
          delete paths[key];
          delete areas[key];
          delete dotGroups[key];
        }
      } else {
        seriesData = {};
        Object.keys(paths).forEach((k) => {
          paths[k]?.remove();
          areas[k]?.remove();
          dotGroups[k]?.remove();
          delete paths[k];
          delete areas[k];
          delete dotGroups[k];
        });
      }
      redraw();
    },
    getData(key) {
      return seriesData[key] || [];
    },
  };
}
