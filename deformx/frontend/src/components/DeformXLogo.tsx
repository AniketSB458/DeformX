import React from "react";

interface DeformXLogoProps {
  size?: number;
  showText?: boolean;
}

export const DeformXLogo: React.FC<DeformXLogoProps> = ({ size = 36, showText = true }) => {
  return (
    <div className="inline-flex items-center gap-3 select-none">
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-label="DeformX Logo"
      >
        <defs>
          <linearGradient id="deformxGrad" x1="6" y1="8" x2="58" y2="56" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#00E5FF" />
            <stop offset="55%" stopColor="#3B82F6" />
            <stop offset="100%" stopColor="#8B5CF6" />
          </linearGradient>
        </defs>
        {/* Outer deformed plate contour */}
        <path
          d="M10 14C24 12 40 12 54 14C56 26 56 38 54 50C40 52 24 52 10 50C8 38 8 26 10 14Z"
          stroke="url(#deformxGrad)"
          strokeWidth="2.5"
          fill="rgba(0, 229, 255, 0.06)"
        />
        {/* Stress concentration rings around central circular hole */}
        <circle cx="32" cy="32" r="16" stroke="#3B82F6" strokeOpacity="0.45" strokeWidth="1.5" strokeDasharray="4 3" />
        <circle cx="32" cy="32" r="11.5" stroke="#00E5FF" strokeOpacity="0.75" strokeWidth="1.8" />
        {/* True void circular hole */}
        <circle cx="32" cy="32" r="6.5" fill="#050914" stroke="url(#deformxGrad)" strokeWidth="2.4" />
        {/* Principal tensile vectors */}
        <path d="M12 32H20M44 32H52" stroke="#00E5FF" strokeWidth="2" strokeLinecap="round" />
      </svg>
      {showText && (
        <div className="flex flex-col leading-tight">
          <span className="text-lg font-bold tracking-tight text-white">
            Deform<span className="text-[#00E5FF]">X</span>
          </span>
          <span className="text-[10px] font-medium uppercase tracking-[0.18em] text-slate-400">
            Simulate · Predict · Optimize
          </span>
        </div>
      )}
    </div>
  );
};
