import { code128Bars } from "@/lib/barcode";

/** Scannable Code 128 barcode as inline SVG (prints crisply at any size). */
export function Barcode({ value, height = 56, className }: { value: string; height?: number; className?: string }) {
  const { bars, width } = code128Bars(value);
  return (
    <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" className={className} role="img" aria-label={`Barcode ${value}`} shapeRendering="crispEdges">
      <rect width={width} height={height} fill="#fff" />
      {bars.map(([x, w]) => <rect key={x} x={x} y={0} width={w} height={height} fill="#000" />)}
    </svg>
  );
}
