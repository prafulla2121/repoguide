// eslint-config-next 16 ships flat configs; the old FlatCompat bridge no longer loads.
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = [
  ...nextVitals,
  ...nextTs,
  // eslint-plugin-react cannot auto-detect the React version under ESLint 10.
  { settings: { react: { version: "19.0" } } },
  // React Compiler rules (react-hooks v7) flag upstream deepwiki-open components that predate them.
  // Kept visible as warnings; RepoGuide's own files pass them.
  {
    rules: {
      "react-hooks/set-state-in-effect": "warn",
      "react-hooks/immutability": "warn",
      "react-hooks/purity": "warn",
      "react-hooks/refs": "warn",
    },
  },
  { ignores: [".next/**", "node_modules/**", ".venv/**", "public/**", "next-env.d.ts"] },
];

export default eslintConfig;
