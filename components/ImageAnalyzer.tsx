"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as exifr from "exifr";
import Tesseract from "tesseract.js";

export default function ImageAnalyzer() {
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string>("");
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [ocrText, setOcrText] = useState<string>("");
  const [objects, setObjects] = useState<Array<{ label: string; score: number; bbox: [number, number, number, number]; }>>([]);
  const [exif, setExif] = useState<Record<string, any> | null>(null);
  const [colors, setColors] = useState<string[]>([]);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const overlayRef = useRef<HTMLCanvasElement | null>(null);

  const onPickFile = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setFileName(f.name);
    const url = URL.createObjectURL(f);
    setImageUrl(url);
    // Reset state
    setOcrText("");
    setObjects([]);
    setExif(null);
    setColors([]);
  }, []);

  const onDrop = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const f = e.dataTransfer.files?.[0];
    if (!f) return;
    setFileName(f.name);
    const url = URL.createObjectURL(f);
    setImageUrl(url);
    setOcrText("");
    setObjects([]);
    setExif(null);
    setColors([]);
  }, []);

  const prevent = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
  }, []);

  const drawBoxes = useCallback(() => {
    const img = imgRef.current;
    const canvas = overlayRef.current;
    if (!img || !canvas) return;
    canvas.width = img.clientWidth;
    canvas.height = img.clientHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.lineWidth = 2;
    ctx.font = "12px system-ui";

    for (const det of objects) {
      const [x, y, w, h] = det.bbox;
      ctx.strokeStyle = "#22c55e";
      ctx.fillStyle = "rgba(34,197,94,0.15)";
      ctx.strokeRect(x, y, w, h);
      ctx.fillRect(x, y, w, h);
      const label = `${det.label} ${(det.score * 100).toFixed(0)}%`;
      const pad = 4;
      const textWidth = ctx.measureText(label).width + pad * 2;
      ctx.fillStyle = "#22c55e";
      ctx.fillRect(x, Math.max(0, y - 18), textWidth, 16);
      ctx.fillStyle = "#0b0f14";
      ctx.fillText(label, x + pad, Math.max(10, y - 6));
    }
  }, [objects]);

  useEffect(() => {
    drawBoxes();
  }, [objects, drawBoxes]);

  const analyze = useCallback(async () => {
    if (!imageUrl || !imgRef.current) return;
    setIsAnalyzing(true);
    try {
      // 1) EXIF
      try {
        // exifr can fetch from URL (blob) directly
        const exifData = await exifr.parse(imageUrl).catch(() => undefined);
        if (exifData) setExif(exifData);
      } catch {}

      // 2) Colors (dominant palette via canvas sampling + kmeans-lite)
      try {
        const palette = await extractDominantColors(imgRef.current, 6);
        setColors(palette.map(rgbToHex));
      } catch {}

      // 3) OCR (English baseline)
      try {
        const result = await Tesseract.recognize(imageUrl, "eng", { logger: () => {} });
        const text = result?.data?.text?.trim?.() || "";
        setOcrText(text);
      } catch {}

      // 4) Object detection (COCO-SSD)
      try {
        const cocoSsd = await import("@tensorflow-models/coco-ssd");
        await import("@tensorflow/tfjs");
        const model = await cocoSsd.load({ base: "lite_mobilenet_v2" });

        // Need a canvas at display size for correct coords
        const img = imgRef.current!;
        const scale = img.naturalWidth ? img.clientWidth / img.naturalWidth : 1;
        const predictions = await model.detect(img);
        const mapped = predictions.map(p => ({
          label: p.class,
          score: p.score,
          bbox: [p.bbox[0] * scale, p.bbox[1] * scale, p.bbox[2] * scale, p.bbox[3] * scale] as [number, number, number, number]
        }));
        setObjects(mapped);
      } catch {}
    } finally {
      setIsAnalyzing(false);
    }
  }, [imageUrl]);

  const hasResults = useMemo(() => {
    return (ocrText && ocrText.length > 0) || objects.length > 0 || (exif && Object.keys(exif).length > 0) || colors.length > 0;
  }, [ocrText, objects, exif, colors]);

  return (
    <div className="grid">
      <div className="card">
        <div className="drop" onDrop={onDrop} onDragOver={prevent}>
          <p>???? ????? ???? ??? ?? ???? ?????</p>
          <input type="file" accept="image/*" onChange={onPickFile} />
          {fileName && <div className="sub">?????: {fileName}</div>}
        </div>
        {imageUrl && (
          <div style={{ marginTop: 16 }}>
            <div className="canvas-wrap">
              <img ref={imgRef} src={imageUrl} alt="preview" style={{ maxWidth: "100%", borderRadius: 12, display: "block" }} onLoad={() => setTimeout(drawBoxes, 50)} />
              <canvas ref={overlayRef} className="overlay" />
            </div>
            <div style={{ marginTop: 12, display: "flex", gap: 8 }}>
              <button onClick={analyze} disabled={isAnalyzing}>{isAnalyzing ? "???? ???????..." : "???? ???????"}</button>
              <a href={imageUrl} download>
                <button>????? ??????</button>
              </a>
            </div>
          </div>
        )}
      </div>

      <div className="card">
        <h3 style={{ marginTop: 0 }}>???????? ????????</h3>
        {objects.length === 0 ? <div className="sub">?? ???? ????? ???.</div> : (
          <div>
            {objects.map((o, i) => (
              <span className="badge" key={i}>{o.label} {(o.score * 100).toFixed(0)}%</span>
            ))}
          </div>
        )}
      </div>

      <div className="card">
        <h3 style={{ marginTop: 0 }}>???? ???????? (OCR)</h3>
        {ocrText ? <pre style={{ whiteSpace: "pre-wrap" }}>{ocrText}</pre> : <div className="sub">?? ???? ????? ???.</div>}
      </div>

      <div className="card">
        <h3 style={{ marginTop: 0 }}>????? ?????</h3>
        {colors.length === 0 ? <div className="sub">?? ???? ????? ???.</div> : (
          <div className="colors">
            {colors.map((c, i) => (
              <div key={i} className="swatch" title={c} style={{ backgroundColor: c }} />
            ))}
          </div>
        )}
      </div>

      <div className="card">
        <h3 style={{ marginTop: 0 }}>?????? EXIF</h3>
        {!exif ? <div className="sub">?? ???? ????? ???.</div> : (
          <div className="list">
            {renderExif(exif)}
          </div>
        )}
      </div>
    </div>
  );
}

function renderExif(data: Record<string, any>) {
  const topKeys = [
    "Make", "Model", "LensModel", "CreateDate", "ModifyDate", "DateTimeOriginal", "Orientation", "ISO", "FNumber", "FocalLength", "ExposureTime", "ExposureProgram", "Flash", "GPSLatitude", "GPSLongitude"
  ];
  const entries: Array<[string, any]> = [];
  for (const k of topKeys) if (k in data) entries.push([k, data[k]]);
  // fallback: include a few more keys if empty
  if (entries.length === 0) {
    for (const [k, v] of Object.entries(data).slice(0, 20)) entries.push([k, v]);
  }
  return (
    <ul>
      {entries.map(([k, v]) => (
        <li key={k}><strong>{k}:</strong> {String(v)}</li>
      ))}
    </ul>
  );
}

function rgbToHex(rgb: [number, number, number]): string {
  const [r, g, b] = rgb.map(x => Math.max(0, Math.min(255, Math.round(x)))) as [number, number, number];
  return "#" + [r, g, b].map(x => x.toString(16).padStart(2, "0")).join("");
}

async function extractDominantColors(img: HTMLImageElement, k: number): Promise<[number, number, number][]> {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) return [];
  const maxSide = 256;
  const ratio = img.naturalWidth > img.naturalHeight ? maxSide / img.naturalWidth : maxSide / img.naturalHeight;
  const w = Math.max(1, Math.floor(img.naturalWidth * ratio));
  const h = Math.max(1, Math.floor(img.naturalHeight * ratio));
  canvas.width = w; canvas.height = h;
  ctx.drawImage(img, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);

  // Collect samples (skip alpha=0)
  const samples: [number, number, number][] = [];
  for (let i = 0; i < data.length; i += 4 * 8) { // stride to reduce points
    const a = data[i + 3];
    if (a < 250) continue;
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    samples.push([r, g, b]);
  }
  if (samples.length === 0) return [];

  // K-means lite
  const centroids = initCentroids(samples, k);
  const maxIters = 12;
  for (let iter = 0; iter < maxIters; iter++) {
    const clusters: [number, number, number][][] = Array.from({ length: k }, () => []);
    for (const p of samples) {
      const idx = nearestCentroid(p, centroids);
      clusters[idx].push(p);
    }
    let moved = false;
    for (let ci = 0; ci < k; ci++) {
      if (clusters[ci].length === 0) continue;
      const mean = averageColor(clusters[ci]);
      if (!equalsRgb(mean, centroids[ci])) {
        centroids[ci] = mean;
        moved = true;
      }
    }
    if (!moved) break;
  }

  // Sort by population / brightness
  const scored = centroids
    .map(c => ({ c, score: brightness(c) }))
    .sort((a, b) => b.score - a.score)
    .map(x => x.c);
  return scored;
}

function initCentroids(samples: [number, number, number][], k: number): [number, number, number][] {
  const cs: [number, number, number][] = [];
  const used = new Set<number>();
  while (cs.length < k && used.size < samples.length) {
    const idx = Math.floor(Math.random() * samples.length);
    if (used.has(idx)) continue;
    used.add(idx);
    cs.push(samples[idx].slice() as [number, number, number]);
  }
  return cs;
}

function nearestCentroid(p: [number, number, number], cs: [number, number, number][]): number {
  let bi = 0; let bd = Infinity;
  for (let i = 0; i < cs.length; i++) {
    const d = distSq(p, cs[i]);
    if (d < bd) { bd = d; bi = i; }
  }
  return bi;
}

function averageColor(points: [number, number, number][]): [number, number, number] {
  let r = 0, g = 0, b = 0;
  for (const p of points) { r += p[0]; g += p[1]; b += p[2]; }
  const n = Math.max(1, points.length);
  return [r / n, g / n, b / n];
}

function equalsRgb(a: [number, number, number], b: [number, number, number]): boolean {
  return Math.abs(a[0] - b[0]) < 1 && Math.abs(a[1] - b[1]) < 1 && Math.abs(a[2] - b[2]) < 1;
}

function distSq(a: [number, number, number], b: [number, number, number]): number {
  const dr = a[0] - b[0];
  const dg = a[1] - b[1];
  const db = a[2] - b[2];
  return dr * dr + dg * dg + db * db;
}

function brightness(c: [number, number, number]): number {
  // perceived brightness weighting
  return 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
}
