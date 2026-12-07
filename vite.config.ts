import path from "path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
    base: "/",
    server: {
        host: "0.0.0.0",
        port: 5000,
        allowedHosts: true,
        hmr: true,
    },
    plugins: [react()],
    build: {
        rollupOptions: {
            // 利用 index.html 中的 importmap 從 CDN (ESM.sh) 載入大型庫，縮小打包體積
            external: [
                "react",
                "react-dom/client",
                "lucide-react",
                "firebase/app",
                "firebase/firestore",
            ],
        },
    },
    resolve: {
        alias: {
            "@": path.resolve(__dirname, "."),
        },
    },
});
