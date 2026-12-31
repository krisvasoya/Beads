interface ShayonaBrandMarkProps {
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_CLASSES = {
  sm: 'h-8 w-8 rounded-lg',
  md: 'h-9.5 w-9.5 rounded-xl',
  lg: 'h-12 w-12 rounded-2xl',
};

/**
 * High-contrast emerald gem & monogram brand emblem designed for both
 * Pure Black Dark Mode and Off-White Light Mode without fading or clipping.
 */
export function ShayonaBrandMark({ size = 'md', className = '' }: ShayonaBrandMarkProps) {
  return (
    <div
      className={`relative flex shrink-0 items-center justify-center border border-[#32D6A0]/40 bg-gradient-to-br from-[#14B89A] via-[#0F9D83] to-[#086E5C] text-white shadow-sm ${SIZE_CLASSES[size]} ${className}`}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 40 40"
        className="h-[72%] w-[72%]"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        {/* Outer faceted jewel hexagon */}
        <path
          d="M20 3.5L34 11.5V28.5L20 36.5L6 28.5V11.5L20 3.5Z"
          stroke="rgba(255,255,255,0.38)"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        {/* Inner bead/crown facets */}
        <path
          d="M20 7.5L30.5 13.5V26.5L20 32.5L9.5 26.5V13.5L20 7.5Z"
          fill="rgba(255,255,255,0.08)"
          stroke="rgba(255,255,255,0.2)"
          strokeWidth="1.1"
          strokeLinejoin="round"
        />
        {/* Clean stylized S monogram */}
        <path
          d="M24.8 14.8C24.8 12.9 22.8 11.7 20 11.7C17 11.7 15 13.1 15 15.2C15 17.5 17.1 18.4 20.1 19.1C23.2 19.8 25.3 20.8 25.3 23.4C25.3 25.9 23 27.6 19.7 27.6C16.7 27.6 14.6 26.2 14.4 24.1"
          stroke="#FFFFFF"
          strokeWidth="2.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* Top jewel accent bead */}
        <circle cx="20" cy="6.2" r="1.4" fill="#FFFFFF" fillOpacity="0.9" />
      </svg>
    </div>
  );
}
