import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: "class",
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ["var(--font-jakarta)", "var(--font-inter)", "system-ui", "sans-serif"],
      },
      colors: {
        navy: "#0A192F",
        emeraldBrand: "#10B981",
      },
    },
  },
  plugins: [],
};
export default config;
