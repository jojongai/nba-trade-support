import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ["var(--font-sans)", "ui-sans-serif", "system-ui", "sans-serif"],
        mono: ["var(--font-mono)", "ui-monospace", "SFMono-Regular", "monospace"],
      },
      colors: {
        // Neutral surfaces: elevation comes from shade, not shadows.
        canvas: "#0b0b0d",
        surface: "#121215",
        raised: "#18181c",
        line: "#24242a",
        "line-strong": "#33333b",
        ink: {
          DEFAULT: "#ededf0",
          // All text levels clear WCAG AA (4.5:1) on canvas, surface and raised.
          muted: "#b4b4bc",
          faint: "#94949e",
          ghost: "#82828c",
        },
        // Single accent: court orange, used sparingly.
        accent: {
          DEFAULT: "#f26b1d",
          hover: "#ff7a2e",
          soft: "rgba(242, 107, 29, 0.12)",
          // Text on solid accent: white is only 3:1 on this orange, near-black is 6.5:1.
          ink: "#140b05",
          text: "#ff8a4c",
        },
        win: { DEFAULT: "#22c55e", text: "#4ade80" },
        loss: { DEFAULT: "#ef4444", text: "#f87171" },
        even: { DEFAULT: "#eab308", text: "#facc15" },
      },
      fontSize: {
        "2xs": ["11px", { lineHeight: "14px" }],
      },
      borderRadius: {
        DEFAULT: "6px",
      },
      keyframes: {
        "fade-in": { from: { opacity: "0" }, to: { opacity: "1" } },
        "slide-up": {
          from: { opacity: "0", transform: "translateY(4px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
      },
      animation: {
        "fade-in": "fade-in 120ms ease-out",
        "slide-up": "slide-up 160ms ease-out",
      },
    },
  },
  plugins: [],
};
export default config;
