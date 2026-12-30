/** Top view to scale, in metres. Tip extensions and solar cells follow the build. */
export default function Planform({ spanExt, solarArea, span }: { spanExt: number; solarArea: number; span: number }) {
  const e = spanExt / 2, le = (x: number) => 0.27 + (x - 0.16) * 0.42, tip = 1.05;
  const half = `0,0 0.07,0.02 0.12,0.12 0.16,0.27 ${tip},${le(tip)} ${tip},${le(tip) + 0.22} 0.16,0.7 0.1,0.79 0,0.79`;
  const reach = 0.2 + Math.min(0.78, solarArea / 2 / 0.3); // cells start at the root and work outward
  const te = (x: number) => 0.7 + ((x - 0.16) * (le(tip) + 0.22 - 0.7)) / (tip - 0.16);
  const side = (
    <>
      <polyline points={half} className="body" />
      {e > 0 && <polygon className="ext" points={`${tip},${le(tip)} ${tip + e},${le(tip + e)} ${tip + e},${le(tip + e) + 0.2} ${tip},${le(tip) + 0.22}`} />}
      {solarArea > 0 && <polygon className="cells" points={`0.2,${le(0.2) + 0.04} ${reach},${le(reach) + 0.04} ${reach},${te(reach) - 0.09} 0.2,${te(0.2) - 0.09}`} />}
    </>
  );
  return (
    <figure className="planform">
      <svg viewBox="-1.5 -0.05 3 1.1" role="img" aria-label={`Top view of the aircraft, wingspan ${span.toFixed(2)} metres`}>
        <g>{side}</g><g transform="scale(-1,1)">{side}</g>
        <line x1={-span / 2} x2={span / 2} y1={1} y2={1} className="dim" />
      </svg>
      <figcaption>{span.toFixed(2)} m span</figcaption>
    </figure>
  );
}
