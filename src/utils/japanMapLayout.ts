export interface MapPoint { lon: number; lat: number }
export type MapView = [number, number, number, number];
export const ALL_JAPAN_VIEW: MapView = [-540, 0, 3080, 2200];
export const projectJapanPoint = (point: MapPoint) => [(point.lon - 122) * 80, (46 - point.lat) * 100];

export function fitJapanRoute(points: MapPoint[]): MapView {
  if (!points.length) return ALL_JAPAN_VIEW;
  const positions = points.map(projectJapanPoint);
  const xs = positions.map(p => p[0]), ys = positions.map(p => p[1]);
  const centerX = (Math.min(...xs) + Math.max(...xs)) / 2;
  const centerY = (Math.min(...ys) + Math.max(...ys)) / 2;
  // Reserve 22.5% of each dimension on either side, including room for labels.
  const height = Math.max(180, (Math.max(...ys) - Math.min(...ys)) / .55, (Math.max(...xs) - Math.min(...xs)) / (1.4 * .55));
  return [centerX - height * .7, centerY - height / 2, height * 1.4, height];
}

export function pointInJapanView(point: MapPoint, view: MapView) {
  const [x, y] = projectJapanPoint(point);
  return x >= view[0] && x <= view[0] + view[2] && y >= view[1] && y <= view[1] + view[3];
}

/** Clip each non-zero segment so a legend describes only visible line features. */
export function lineInJapanView(points: MapPoint[], view: MapView): boolean {
  return points.slice(1).some((point, index) => {
    const [x, y] = projectJapanPoint(points[index]);
    const [endX, endY] = projectJapanPoint(point);
    const dx = endX - x, dy = endY - y;
    if (Math.abs(dx) + Math.abs(dy) < .0001) return false;
    const p = [-dx, dx, -dy, dy];
    const q = [x - view[0], view[0] + view[2] - x, y - view[1], view[1] + view[3] - y];
    let lower = 0, upper = 1;
    for (let edge = 0; edge < 4; edge++) {
      if (p[edge] === 0) { if (q[edge] < 0) return false; }
      else {
        const ratio = q[edge] / p[edge];
        if (p[edge] < 0) lower = Math.max(lower, ratio);
        else upper = Math.min(upper, ratio);
        if (lower > upper) return false;
      }
    }
    return true;
  });
}

interface LabelMarker extends MapPoint { id: string; name: string; localName: string; number: string }
export interface JapanMapLabel { id: string; x: number; y: number; width: number; height: number; pointX: number; pointY: number }

/** Screen-space label placement keeps text readable as the map or route changes. */
export function layoutJapanLabels(markers: LabelMarker[], view: MapView, width: number, airports: MapPoint[] = []): JapanMapLabel[] {
  const height = width / 1.4;
  const labelSize = (marker: LabelMarker) => Math.max(`${marker.number} ${marker.name}`.length * 6.4, marker.localName.length * 10) + 12;
  const positions = markers.filter(marker => pointInJapanView(marker, view)).sort((a, b) => labelSize(b) - labelSize(a)).map(marker => {
    const [x, y] = projectJapanPoint(marker);
    return { marker, x: (x - view[0]) / view[2] * width, y: (y - view[1]) / view[3] * height };
  });
  const placed: JapanMapLabel[] = [];
  const airportObstacles = airports.filter(airport => pointInJapanView(airport, view)).map(airport => {
    const [x, y] = projectJapanPoint(airport);
    return { x: (x - view[0]) / view[2] * width + 14, y: (y - view[1]) / view[3] * height - 6 };
  });
  for (const { marker, x, y } of positions) {
    const labelWidth = labelSize(marker);
    const labelHeight = 34;
    let chosen: JapanMapLabel | undefined;
    const available = (candidateX: number, candidateY: number) => {
      if (candidateX < 6 || candidateY < 6 || candidateX + labelWidth > width - 6 || candidateY + labelHeight > height - 6) return false;
      if (placed.some(label => candidateX < label.x + label.width + 5 && candidateX + labelWidth + 5 > label.x && candidateY < label.y + label.height + 5 && candidateY + labelHeight + 5 > label.y)) return false;
      if (positions.some(position => position.x + 14 > candidateX && position.x - 14 < candidateX + labelWidth && position.y + 14 > candidateY && position.y - 14 < candidateY + labelHeight)) return false;
      return !airportObstacles.some(position => position.x + 24 > candidateX && position.x - 24 < candidateX + labelWidth && position.y + 24 > candidateY && position.y - 24 < candidateY + labelHeight);
    };
    for (let ring = 0; ring < 12 && !chosen; ring++) {
      const distance = 20 + ring * 22;
      const candidates = [
        [x + distance, y - labelHeight - 4], [x - labelWidth - distance, y - labelHeight - 4],
        [x + distance, y + 8], [x - labelWidth - distance, y + 8],
        [x - labelWidth / 2, y - labelHeight - distance], [x - labelWidth / 2, y + distance],
        [x + distance, y - distance - labelHeight], [x - labelWidth - distance, y + distance],
      ];
      for (const [candidateX, candidateY] of candidates) {
        if (!available(candidateX, candidateY)) continue;
        chosen = { id: marker.id, x: candidateX, y: candidateY, width: labelWidth, height: labelHeight, pointX: x, pointY: y };
        break;
      }
    }
    if (!chosen) {
      let bestDistance = Infinity;
      for (let candidateY = 6; candidateY + labelHeight <= height - 6; candidateY += 3) {
        for (let candidateX = 6; candidateX + labelWidth <= width - 6; candidateX += 3) {
          if (!available(candidateX, candidateY)) continue;
          const distance = Math.hypot(candidateX + labelWidth / 2 - x, candidateY + labelHeight / 2 - y);
          if (distance < bestDistance) {
            bestDistance = distance;
            chosen = { id: marker.id, x: candidateX, y: candidateY, width: labelWidth, height: labelHeight, pointX: x, pointY: y };
          }
        }
      }
    }
    // Extremely dense routes still retain every label; stop-focus controls allow inspection.
    placed.push(chosen ?? { id: marker.id, x: Math.max(6, Math.min(width - labelWidth - 6, x + 18)), y: Math.max(6, Math.min(height - labelHeight - 6, y - labelHeight)), width: labelWidth, height: labelHeight, pointX: x, pointY: y });
  }
  return placed;
}
