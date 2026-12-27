"use client";

import React, { useMemo } from "react";
import QRCode from "qrcode";

const MODULE_PALETTE = [
  "#0F172A", // deep navy
  "#0284C7", // sky blue
  "#E11D48", // coral pink
  "#15803D", // emerald green
  "#C2410C", // warm orange
  "#1D4ED8", // royal blue
];

function isFinderModule(r: number, c: number, size: number): boolean {
  const inTopLeft = r < 7 && c < 7;
  const inTopRight = r < 7 && c >= size - 7;
  const inBottomLeft = r >= size - 7 && c < 7;
  return inTopLeft || inTopRight || inBottomLeft;
}

export function ArtisticDownloadQR({
  url,
  sizePx = 250,
}: {
  url: string;
  sizePx?: number;
}) {
  const { size, data } = useMemo(() => {
    const qr = QRCode.create(url, { errorCorrectionLevel: "M" });
    return {
      size: qr.modules.size,
      data: qr.modules.data,
    };
  }, [url]);

  const quiet = 3;
  const viewSize = size + quiet * 2;

  const finderSpecs = [
    { x: quiet, y: quiet, outerA: "#E11D48", outerB: "#0284C7", inner: "#0284C7" },
    { x: quiet + size - 7, y: quiet, outerA: "#0284C7", outerB: "#EA580C", inner: "#16A34A" },
    { x: quiet, y: quiet + size - 7, outerA: "#0284C7", outerB: "#DC2626", inner: "#7F1D1D" },
  ];

  const dataCells: React.ReactNode[] = [];
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (isFinderModule(r, c, size)) continue;
      if (!data[r * size + c]) continue;
      const color = MODULE_PALETTE[(r * 7 + c * 13) % MODULE_PALETTE.length];
      dataCells.push(
        <rect
          key={`${r}-${c}`}
          x={quiet + c + 0.08}
          y={quiet + r + 0.08}
          width={0.84}
          height={0.84}
          rx={0.28}
          fill={color}
        />
      );
    }
  }

  return (
    <svg
      width={sizePx}
      height={sizePx}
      viewBox={`0 0 ${viewSize} ${viewSize}`}
      role="img"
      aria-label={`QR code to download KIET Healthcare APK from ${url}`}
      className="select-none"
    >
      <rect x={0} y={0} width={viewSize} height={viewSize} rx={2.5} fill="#FFFFFF" />

      {/* Decorative pastel splashes strictly in the outer margin */}
      <circle cx={1.2} cy={1.3} r={0.7} fill="#BAE6FD" opacity={0.75} />
      <circle cx={viewSize - 1.1} cy={1.5} r={0.65} fill="#FDE68A" opacity={0.8} />
      <circle cx={1.4} cy={viewSize - 1.2} r={0.75} fill="#FBCFE8" opacity={0.75} />
      <circle cx={viewSize - 1.3} cy={viewSize - 1.3} r={0.65} fill="#BBF7D0" opacity={0.8} />
      <circle cx={viewSize / 2} cy={1.0} r={0.45} fill="#E0F2FE" opacity={0.9} />
      <circle cx={viewSize / 2} cy={viewSize - 1.0} r={0.45} fill="#BAE6FD" opacity={0.9} />

      {/* Colorful 7x7 finder patterns with crisp white inner ring */}
      {finderSpecs.map((f, idx) => (
        <g key={idx}>
          <rect x={f.x} y={f.y} width={7} height={7} rx={1.1} fill={f.outerA} />
          <path
            d={`M ${f.x + 7} ${f.y + 1.1} L ${f.x + 7} ${f.y + 5.9} A 1.1 1.1 0 0 1 ${f.x + 5.9} ${f.y + 7} L ${f.x + 1.1} ${f.y + 7} L ${f.x + 7} ${f.y + 1.1} Z`}
            fill={f.outerB}
          />
          <rect x={f.x + 1} y={f.y + 1} width={5} height={5} rx={0.65} fill="#FFFFFF" />
          <rect x={f.x + 2} y={f.y + 2} width={3} height={3} rx={0.55} fill={f.inner} />
        </g>
      ))}

      {/* High-contrast colorful data modules */}
      {dataCells}
    </svg>
  );
}
