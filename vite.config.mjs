import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";

const policy = [
  "default-src 'self'",
  "img-src 'self' data:",
  "style-src 'self' 'unsafe-inline'",
  "connect-src https://generativelanguage.googleapis.com",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join("; ");

/** The hosted copy is served by GitHub Pages, which cannot set headers, so the policy ships in the page. */
const contentSecurityPolicy = {
  name: "content-security-policy",
  apply: "build",
  transformIndexHtml(html) {
    return html.replace("</head>", `  <meta http-equiv="Content-Security-Policy" content="${policy}" />
  </head>`);
  },
};

export default defineConfig({
  base: "./",
  plugins: [react(), tailwind(), contentSecurityPolicy],
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
});
