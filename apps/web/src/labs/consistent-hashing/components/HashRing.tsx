import { useEffect } from 'react';
import { motion, useMotionValue, useTransform, animate } from 'framer-motion';
import type { StorageNode } from '../core/ConsistentHashing';

export interface ActiveMessage {
  id: string;
  key: string;
  hash: number;
  targetNodeHash: number;
  createdAt: number;
}

interface HashRingProps {
  ringSize: number;
  nodes: StorageNode[];
  activeMessages: ActiveMessage[];
}

export function HashRing({ ringSize, nodes, activeMessages }: HashRingProps) {
  // SVG Configuration
  const radius = 280;
  const center = radius + 80;
  
  // Angle starts at top (12 o'clock => -90 degrees)
  const getAngle = (hash: number) => (hash / ringSize) * 360;
  
  const getCoordinates = (angleDegrees: number, offsetRadius = radius) => {
    const rad = (angleDegrees - 90) * (Math.PI / 180);
    return {
      x: center + offsetRadius * Math.cos(rad),
      y: center + offsetRadius * Math.sin(rad)
    };
  };

  return (
    <div className="relative w-full h-full flex items-center justify-center scale-[0.65] sm:scale-75 md:scale-90 lg:scale-100 origin-center transition-transform">
      <svg width={center * 2} height={center * 2} className="overflow-visible">
        {/* The ring */}
        <circle 
          cx={center} 
          cy={center} 
          r={radius} 
          className="fill-none stroke-stone-900 dark:stroke-stone-300 stroke-3" 
        />

        {/* Hash Slots (Ticks & Labels) */}
        {Array.from({ length: ringSize }).map((_, i) => {
          const angle = getAngle(i);
          const p1 = getCoordinates(angle, radius);
          const p2 = getCoordinates(angle, radius - 10);
          const p3 = getCoordinates(angle, radius - 25);
          
          return (
            <g key={`slot-${i}`}>
              <line 
                x1={p1.x} 
                y1={p1.y} 
                x2={p2.x} 
                y2={p2.y} 
                className="stroke-stone-300 dark:stroke-stone-600 stroke-2"
              />
              <text
                x={p3.x}
                y={p3.y}
                textAnchor="middle"
                alignmentBaseline="middle"
                className="font-mono text-[10px] fill-stone-400 dark:fill-stone-500 font-bold"
              >
                {i}
              </text>
            </g>
          );
        })}

        {/* Messages */}
        {activeMessages.map(msg => (
          <DataMarker 
            key={msg.id}
            msg={msg}
            getAngle={getAngle}
            center={center}
            radius={radius}
          />
        ))}

        {/* Nodes */}
        {nodes.map((node) => {
          const angle = getAngle(node.hash);
          const { x, y } = getCoordinates(angle);
          
          const rectWidth = 100;
          const rectHeight = 44;

          return (
            <motion.g 
              key={node.ip}
              initial={{ scale: 0, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0, opacity: 0 }}
              transition={{ type: "spring", stiffness: 300, damping: 20 }}
            >
              <rect 
                x={x - rectWidth / 2} 
                y={y - rectHeight / 2} 
                width={rectWidth} 
                height={rectHeight} 
                style={{
                  fill: 'var(--bg-surface)',
                  stroke: 'var(--border-color)',
                  strokeWidth: 2,
                  filter: 'drop-shadow(4px 4px 0px var(--shadow-color))',
                }}
              />
              <text 
                x={x} 
                y={y - 2} 
                textAnchor="middle" 
                alignmentBaseline="middle"
                style={{ fill: 'var(--ink-primary)' }}
                className="font-mono text-xs font-black"
              >
                {node.name}
              </text>
              <text 
                x={x} 
                y={y + 12} 
                textAnchor="middle" 
                style={{ fill: 'var(--ink-muted)' }}
                className="font-mono text-[10px] font-bold"
              >
                h:{node.hash}
              </text>
            </motion.g>
          );
        })}
      </svg>
    </div>
  );
}

function DataMarker({ 
  msg, 
  getAngle,
  center,
  radius
}: { 
  msg: ActiveMessage;
  getAngle: (hash: number) => number;
  center: number;
  radius: number;
}) {
  const startAngle = getAngle(msg.hash);
  let endAngle = getAngle(msg.targetNodeHash);

  if (endAngle < startAngle) {
    endAngle += 360;
  }

  const angle = useMotionValue(startAngle);
  
  const cx = useTransform(angle, a => center + radius * Math.cos((a - 90) * (Math.PI / 180)));
  const cy = useTransform(angle, a => center + radius * Math.sin((a - 90) * (Math.PI / 180)));

  useEffect(() => {
    const controls = animate(angle, endAngle, { 
      duration: 1.2, 
      ease: "easeInOut" 
    });
    return () => controls.stop();
  }, [angle, endAngle]);

  return (
    <motion.circle 
      cx={cx} 
      cy={cy} 
      r={10} 
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ opacity: { duration: 0.3 } }}
      className="fill-orange-500 stroke-stone-900 dark:stroke-stone-200 stroke-2"
      style={{
        filter: 'drop-shadow(2px 2px 0px var(--shadow-color))'
      }}
    />
  );
}
