/** @type {import('tailwindcss').Config} */
export default {
  darkMode: "class",
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        navy: "#0B1739",
        midnight: "#070D1F",
        indigoPro: "#4F46E5",
        tealPro: "#0F766E"
      },
      boxShadow: {
        glass: "0 8px 32px -12px rgba(15, 23, 42, 0.14)",
        elevated: "0 20px 50px -20px rgba(15, 23, 42, 0.22)"
      }
    }
  },
  plugins: []
};
