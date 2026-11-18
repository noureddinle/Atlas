// Tailwind first, then every px size becomes rem (1px hairlines stay px), so the whole UI
// scales from the root font size in styles.css (--ui-scale).
export default {
  plugins: {
    "@tailwindcss/postcss": {},
    "postcss-pxtorem": {
      rootValue: 16,
      propList: ["*"],
      minPixelValue: 2,
      mediaQuery: false,
      // rounded-full is "infinity px": leave it alone
      selectorBlackList: [/rounded(-[a-z]+)?-full/],
    },
  },
};
