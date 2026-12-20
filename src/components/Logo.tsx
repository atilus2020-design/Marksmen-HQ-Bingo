export function Logo({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" focusable="false">
      <circle cx="32" cy="32" r="26" fill="none" stroke="#D4A843" strokeWidth="5" />
      <circle cx="32" cy="32" r="14" fill="none" stroke="#fff" strokeWidth="4" />
      <circle cx="32" cy="32" r="4" fill="#D4A843" />
      <path d="M32 2v14M32 48v14M2 32h14M48 32h14" stroke="#fff" strokeWidth="4" strokeLinecap="round" />
    </svg>
  );
}
