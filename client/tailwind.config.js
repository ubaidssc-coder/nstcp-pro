/** @type {import('tailwindcss').Config} */
export default {
  darkMode: "class",
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        navy: "#0B1739",
        indigoPro: "#4F46E5",
        tealPro: "#0F766E"
      }
    }
  },
  plugins: []
};
