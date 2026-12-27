import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        canvas: "#FAF8F5",
        surface: "#FFFFFF",
        ink: {
          DEFAULT: "#171614",
          muted: "#66615A",
          subtle: "#8C867D"
        },
        line: "#E8E3DC",
        spice: {
          DEFAULT: "#D94F21",
          hover: "#BF4016",
          soft: "#FCEEE9"
        },
        safe: {
          DEFAULT: "#1E7F4F",
          soft: "#EAF6F0"
        },
        egg: {
          DEFAULT: "#B4690E",
          soft: "#FDF4E6"
        },
        danger: {
          DEFAULT: "#B42318",
          soft: "#FDECEC"
        }
      },
      fontFamily: {
        sans: ["var(--font-plus-jakarta)", "system-ui", "sans-serif"],
        mono: ["var(--font-jetbrains-mono)", "ui-monospace", "monospace"]
      },
      boxShadow: {
        card: "0 1px 2px rgba(23, 22, 20, 0.04), 0 8px 24px -12px rgba(23, 22, 20, 0.08)",
        lifted: "0 4px 12px rgba(23, 22, 20, 0.06), 0 18px 36px -14px rgba(23, 22, 20, 0.14)"
      }
    }
  },
  plugins: []
};

export default config;
