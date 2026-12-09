import type { Config } from "tailwindcss";

/*
 * Design system: Minfy brand, flat Swiss-style app UI.
 *
 *   brand-800  #0A2540  primary navy: header, primary buttons, headings
 *   brand-600  #1A3A5C  secondary navy: hover / active surfaces
 *   gold       #F9C642  accent yellow: only as a FILL (with navy text) or on navy,
 *                       never as text on white (1.6:1 contrast)
 *   ink        #333333  body text
 *   page       #F5F5F5  page background; surfaces are white
 *
 * Raw Tailwind blue/indigo/violet/purple/cyan were folded into `brand`, so new
 * code should use brand-* (or the shadcn tokens) rather than reintroducing them.
 */
const brand = {
  50: "#F2F5F9",
  100: "#E1E8F0",
  200: "#C3D1E0",
  300: "#97AFC8",
  400: "#6A8BAD",
  500: "#3A6390",
  600: "#1A3A5C",
  700: "#12304F",
  800: "#0A2540",
  900: "#071B30",
  950: "#04111F",
  DEFAULT: "#0A2540",
};

export default {
  darkMode: ["class"],
  content: ["./pages/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./app/**/*.{ts,tsx}", "./src/**/*.{ts,tsx}"],
  prefix: "",
  theme: {
    container: {
      center: true,
      padding: "1.5rem",
      screens: {
        "2xl": "1280px",
      },
    },
    extend: {
      fontFamily: {
        display: ["Schibsted Grotesk", "Public Sans", "system-ui", "sans-serif"],
        body: ["Public Sans", "system-ui", "sans-serif"],
        sans: ["Public Sans", "system-ui", "sans-serif"],
        mono: ["JetBrains Mono", "ui-monospace", "monospace"],
      },
      colors: {
        brand,
        gold: {
          DEFAULT: "#F9C642",
          soft: "#FEF6DC",
          deep: "#E8AE1C",
        },
        ink: "#333333",
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        primary: {
          DEFAULT: "hsl(var(--primary))",
          foreground: "hsl(var(--primary-foreground))",
        },
        secondary: {
          DEFAULT: "hsl(var(--secondary))",
          foreground: "hsl(var(--secondary-foreground))",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
        },
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        accent: {
          DEFAULT: "hsl(var(--accent))",
          foreground: "hsl(var(--accent-foreground))",
        },
        popover: {
          DEFAULT: "hsl(var(--popover))",
          foreground: "hsl(var(--popover-foreground))",
        },
        card: {
          DEFAULT: "hsl(var(--card))",
          foreground: "hsl(var(--card-foreground))",
        },
        sidebar: {
          DEFAULT: "hsl(var(--sidebar-background))",
          foreground: "hsl(var(--sidebar-foreground))",
          primary: "hsl(var(--sidebar-primary))",
          "primary-foreground": "hsl(var(--sidebar-primary-foreground))",
          accent: "hsl(var(--sidebar-accent))",
          "accent-foreground": "hsl(var(--sidebar-accent-foreground))",
          border: "hsl(var(--sidebar-border))",
          ring: "hsl(var(--sidebar-ring))",
        },
        // Semantic tokens
        "bg-page": "hsl(var(--bg-page))",
        "bg-card": "hsl(var(--bg-card))",
        "text-primary": "hsl(var(--text-primary))",
        "text-secondary": "hsl(var(--text-secondary))",
        "border-soft": "hsl(var(--border-soft))",
        "accent-primary": "hsl(var(--accent-primary))",

        // Legacy tokens, remapped onto the brand palette (kept so older pages still compile)
        page: "hsl(var(--page))",
        "surface-1": "hsl(var(--surface-1))",
        "surface-2": "hsl(var(--surface-2))",
        "surface-3": "hsl(var(--surface-3))",
        glass: "hsl(var(--glass))",
        "blue-electric": "hsl(var(--blue-electric))",
        "blue-bright": "hsl(var(--blue-bright))",
        "blue-deep": "hsl(var(--blue-deep))",
        "blue-border": "hsl(var(--blue-border))",
        "blue-muted": "hsl(var(--blue-muted))",
        "white-90": "hsl(var(--white-90))",
        "white-60": "hsl(var(--white-60))",
        "white-30": "hsl(var(--white-30))",
        "white-40": "hsl(var(--white-40))",
        "cyan-spark": "hsl(var(--cyan-spark))",
        "indigo-soft": "hsl(var(--indigo-soft))",
        "violet-pulse": "hsl(var(--violet-pulse))",
        success: "hsl(var(--success))",
        warning: "hsl(var(--warning))",
        error: "hsl(var(--error))",
      },
      borderRadius: {
        // One scale: controls 8px (lg), containers 12px (xl), pills full.
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
      },
      boxShadow: {
        card: "0 1px 2px rgba(10, 37, 64, 0.06)",
        raised: "0 6px 20px -6px rgba(10, 37, 64, 0.18)",
      },
      keyframes: {
        "accordion-down": {
          from: { height: "0" },
          to: { height: "var(--radix-accordion-content-height)" },
        },
        "accordion-up": {
          from: { height: "var(--radix-accordion-content-height)" },
          to: { height: "0" },
        },
        "fade-in": {
          "0%": { opacity: "0", transform: "translateY(6px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
        "scale-in": {
          "0%": { opacity: "0", transform: "scale(0.97)" },
          "100%": { opacity: "1", transform: "scale(1)" },
        },
      },
      animation: {
        "accordion-down": "accordion-down 0.2s ease-out",
        "accordion-up": "accordion-up 0.2s ease-out",
        "fade-in": "fade-in 0.3s ease-out forwards",
        "scale-in": "scale-in 0.2s ease-out forwards",
      },
    },
  },
  plugins: [require("tailwindcss-animate"), require("@tailwindcss/typography")],
} satisfies Config;
